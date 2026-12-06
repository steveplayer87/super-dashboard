const ICONS = {
  sun: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="13" fill="#ffd166"/><g stroke="#ffd166" stroke-width="4" stroke-linecap="round"><path d="M32 5v8M32 51v8M5 32h8M51 32h8M13 13l6 6M45 45l6 6M51 13l-6 6M19 45l-6 6"/></g></svg>',
  cloud: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#c5d5e5" d="M17 49a13 13 0 1 1 3-25 17 17 0 0 1 33 7 10 10 0 0 1-3 18z"/></svg>',
  rain: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#c5d5e5" d="M14 39a12 12 0 1 1 3-23 16 16 0 0 1 31 7 9 9 0 0 1-3 16z"/><g stroke="#75c9ff" stroke-width="4" stroke-linecap="round"><path d="m21 45-3 8m17-8-3 8m17-8-3 8"/></g></svg>'
};

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(data, status, origin, extra = {}) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { ...cors(origin), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '*';
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });

    const iconMatch = url.pathname.match(/^\/api\/weather-icons\/(sun|cloud|rain)\.svg$/);
    if (request.method === 'GET' && iconMatch) {
      return new Response(ICONS[iconMatch[1]], { headers: { ...cors(origin), 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
    }

    if (url.pathname === '/api/weather' && request.method === 'GET') {
      if (!env.CWA_API_KEY) return json({ error: 'weather_service_not_configured' }, 503, origin);
      const city = (url.searchParams.get('city') || '臺北市').slice(0, 12);
      const district = (url.searchParams.get('district') || '中正區').slice(0, 12);
      const upstream = new URL('https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-061');
      upstream.searchParams.set('Authorization', env.CWA_API_KEY);
      upstream.searchParams.set('LocationName', district);
      upstream.searchParams.set('ElementName', '溫度,天氣現象,12小時降雨機率');
      const response = await fetch(upstream, { headers: { Accept: 'application/json' }, cf: { cacheTtl: 900, cacheEverything: true } });
      if (!response.ok) return json({ error: 'cwa_upstream_failed', status: response.status }, 502, origin);
      const body = await response.json();
      const location = body?.records?.Locations?.[0]?.Location?.find(x => x.LocationName === district) || body?.records?.Locations?.[0]?.Location?.[0];
      if (!location) return json({ error: 'cwa_location_missing' }, 502, origin);
      const element = (name) => location.WeatherElement?.find(x => x.ElementName === name)?.Time || [];
      const now = Date.now();
      const temperatures = element('溫度');
      const selected = temperatures.find(t => Date.parse(t.DataTime || t.StartTime) >= now) || temperatures[temperatures.length - 1];
      const temp = selected?.ElementValue?.[0]?.Temperature ?? selected?.ElementValue?.[0]?.value ?? null;
      const weather = element('天氣現象')[0]?.ElementValue?.[0]?.Weather ?? '多雲';
      const pop = element('12小時降雨機率')[0]?.ElementValue?.[0]?.ProbabilityOfPrecipitation ?? '0';
      const rainy = /雨|雷/.test(weather) || Number(pop) >= 35;
      const icon = rainy ? 'rain' : (/晴/.test(weather) ? 'sun' : 'cloud');
      return json({ city, district, temperature: temp === null ? null : Number(temp), weather, rainProbability: Number(pop) || 0, icon, iconUrl: `${url.origin}/api/weather-icons/${icon}.svg`, updatedAt: new Date().toISOString() }, 200, origin, { 'Cache-Control': 'public, max-age=900' });
    }

    if (url.pathname === '/api/database/items' && request.method === 'GET') {
      const stored = await env.DATABASE.get('items', 'json');
      return json({ version: 1, items: Array.isArray(stored) ? stored : [] }, 200, origin);
    }
    if (url.pathname === '/api/database/items' && request.method === 'POST') {
      if (!env.DATABASE_WRITE_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.DATABASE_WRITE_TOKEN}`) return json({ error: 'unauthorized' }, 401, origin);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'invalid_json' }, 400, origin); }
      const items = Array.isArray(body) ? body : body?.items;
      if (!Array.isArray(items) || items.length > 1000) return json({ error: 'items_must_be_array_max_1000' }, 400, origin);
      await env.DATABASE.put('items', JSON.stringify(items));
      return json({ version: 1, count: items.length, updatedAt: new Date().toISOString() }, 200, origin);
    }

    if (url.pathname === '/api/image-search' && request.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      if (!q) return json({ items: [] }, 200, origin);
      const out = await searchImages(q, env);
      return json({ query: q, source: out.source, items: out.items }, 200, origin, { 'Cache-Control': 'public, max-age=3600' });
    }

    if (url.pathname === '/api/image-proxy' && request.method === 'GET') {
      let target = (url.searchParams.get('url') || '').trim();
      if (!isSafeImageTarget(target)) return json({ error: 'invalid_url' }, 400, origin);
      try {
        let res;
        for (let hop = 0; hop < 4; hop++) {
          res = await fetch(target, {
            redirect: 'manual',
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SuperDashboardImageProxy/1.0)' },
            cf: { cacheTtl: 86400, cacheEverything: true }
          });
          if (![301, 302, 303, 307, 308].includes(res.status)) break;
          const location = res.headers.get('Location');
          if (!location || hop === 3) return json({ error: 'upstream_redirect_rejected' }, 502, origin);
          target = new URL(location, target).href;
          if (!isSafeImageTarget(target)) return json({ error: 'unsafe_redirect' }, 400, origin);
        }
        if (!res || !res.ok) return json({ error: 'upstream_failed', status: res?.status || 502 }, 502, origin);
        const ct = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (!ct.startsWith('image/')) return json({ error: 'not_an_image' }, 415, origin);
        const maxBytes = 12 * 1024 * 1024;
        const declaredSize = Number(res.headers.get('Content-Length') || 0);
        if (declaredSize > maxBytes) return json({ error: 'image_too_large' }, 413, origin);
        if (!res.body) return json({ error: 'empty_image' }, 502, origin);
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.byteLength;
          if (total > maxBytes) {
            await reader.cancel();
            return json({ error: 'image_too_large' }, 413, origin);
          }
          chunks.push(part.value);
        }
        const image = new Blob(chunks, { type: ct });
        return new Response(image, {
          status: 200,
          headers: {
            ...cors(origin),
            'Content-Type': ct,
            'Content-Length': String(total),
            'Cache-Control': 'public, max-age=86400',
            'X-Content-Type-Options': 'nosniff'
          }
        });
      } catch (e) {
        return json({ error: 'proxy_failed' }, 502, origin);
      }
    }

    return json({ error: 'not_found' }, 404, origin);
  }
};

function isSafeImageTarget(value) {
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    if (!host || !host.includes('.') || host.includes(':')) return false;
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return false;
    if (host === 'localhost' || /\.(?:localhost|local|internal|test|invalid|example)$/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function searchImages(q, env) {
  const results = [];
  const seen = new Set();
  const push = (item) => {
    if (!item || !item.link || !item.th || seen.has(item.link)) return;
    seen.add(item.link);
    results.push(item);
  };
  let source = 'wiki';

  // 1. Brave Search API (if BRAVE_SEARCH_API_KEY secret is configured)
  if (env && env.BRAVE_SEARCH_API_KEY) {
    try {
      const res = await fetch(`https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(q)}&count=15&safesearch=moderate`, {
        headers: {
          'Accept': 'application/json',
          'X-Subscription-Token': env.BRAVE_SEARCH_API_KEY
        },
        cf: { cacheTtl: 3600, cacheEverything: true }
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of (data.results || [])) {
          push({
            link: r.properties?.url || r.url,
            th: r.thumbnail?.src || r.properties?.url,
            w: Number(r.properties?.width) || 500,
            h: Number(r.properties?.height) || 400,
            ctx: `${r.title || ''} ${r.source || ''} ${r.url || ''}`
          });
        }
        if (results.length > 0) source = 'brave';
      }
    } catch (e) {}
  }

  // 2. Serper.dev Google Images (if SERPER_API_KEY secret is configured)
  if (results.length === 0 && env && env.SERPER_API_KEY) {
    try {
      const res = await fetch('https://google.serper.dev/images', {
        method: 'POST',
        headers: {
          'X-API-KEY': env.SERPER_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ q, gl: 'tw', hl: 'zh-tw', num: 15 })
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of (data.images || [])) {
          push({
            link: r.imageUrl,
            th: r.thumbnailUrl || r.imageUrl,
            w: Number(r.imageWidth) || 500,
            h: Number(r.imageHeight) || 400,
            ctx: `${r.title || ''} ${r.source || ''} ${r.link || ''}`
          });
        }
        if (results.length > 0) source = 'serper';
      }
    } catch (e) {}
  }

  // 3. Built-in zero-key fallback: Wikimedia Commons image files
  if (results.length < 4) {
    const cleanQ = q.replace(/\s+(標準字|logo|官方|主視覺|KV|banner|海報|樂團|照片)$/gi, '').trim() || q;
    const commons = await fetchCommonsImages(cleanQ);
    for (const it of commons) push(it);
    if (commons.length && source === 'wiki') source = 'commons';
  }

  // 4. Last-resort fallback: zh/en/ja Wikipedia article thumbnails
  if (results.length < 4) {
    const cleanQ = q.replace(/\s+(標準字|logo|官方|主視覺|KV|banner|海報|樂團|照片)$/gi, '').trim() || q;
    const wikis = await Promise.all([
      fetchWikiImages(cleanQ, 'zh'),
      fetchWikiImages(cleanQ, 'en'),
      fetchWikiImages(cleanQ, 'ja')
    ]);
    for (const list of wikis) {
      for (const it of list) push(it);
    }
  }

  // 5. Music-specific fallback: Apple iTunes album artwork (no API key)
  if (results.length < 4) {
    const itunes = await fetchITunesImages(q);
    for (const it of itunes) push(it);
    if (itunes.length && source === 'wiki') source = 'itunes';
  }

  return { source, items: results.slice(0, 15) };
}

async function fetchCommonsImages(q) {
  try {
    const api = new URL('https://commons.wikimedia.org/w/api.php');
    api.searchParams.set('action', 'query');
    api.searchParams.set('generator', 'search');
    api.searchParams.set('gsrsearch', q);
    api.searchParams.set('gsrnamespace', '6');
    api.searchParams.set('gsrlimit', '15');
    api.searchParams.set('prop', 'imageinfo');
    api.searchParams.set('iiprop', 'url|size');
    api.searchParams.set('iiurlwidth', '600');
    api.searchParams.set('format', 'json');
    const res = await fetch(api, {
      headers: { 'User-Agent': 'SuperDashboardLiveList/1.0 (https://steveplayer87.github.io/super-dashboard/)' },
      cf: { cacheTtl: 3600, cacheEverything: true }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const tokens = q.toLowerCase().split(/\s+/).filter(token => token.length > 2);
    return Object.values(data?.query?.pages || {}).map(page => {
      const info = page.imageinfo?.[0] || {};
      const th = info.thumburl || info.url || '';
      const title = (page.title || '').replace(/^File:/i, '');
      const normalizedTitle = title.toLowerCase().replace(/[\s_-]+/g, '');
      const normalizedQuery = q.toLowerCase().replace(/[\s_-]+/g, '');
      const matchedTokens = tokens.filter(token => title.toLowerCase().includes(token)).length;
      const relevant = normalizedTitle.includes(normalizedQuery) || (tokens.length > 1 && matchedTokens >= Math.min(2, tokens.length));
      return {
        link: info.url || th,
        th,
        w: info.width || 500,
        h: info.height || 500,
        ctx: `${title} wikimedia commons`,
        relevant
      };
    }).filter(item => item.link && item.th && item.relevant).map(({ relevant, ...item }) => item);
  } catch (e) {
    return [];
  }
}

async function fetchWikiImages(q, lang) {
  try {
    const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=5&prop=pageimages&piprop=thumbnail|original&pithumbsize=500&format=json`, {
      headers: { 'User-Agent': 'SuperDashboardLiveList/1.0 (https://steveplayer87.github.io/super-dashboard/)' },
      cf: { cacheTtl: 3600, cacheEverything: true }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    const tokens = q.toLowerCase().split(/\s+/).filter(token => token.length > 2);
    return pages.map(p => {
      const th = p.thumbnail?.source || '';
      const link = p.original?.source || th;
      const title = p.title || '';
      const relevant = title.toLowerCase().includes(q.toLowerCase()) || (tokens.length > 1 && tokens.filter(token => title.toLowerCase().includes(token)).length >= Math.min(2, tokens.length));
      return { link, th, w: p.thumbnail?.width || 500, h: p.thumbnail?.height || 500, ctx: `${title} wikipedia`, relevant };
    }).filter(x => x.th && x.relevant).map(({ relevant, ...item }) => item);
  } catch (e) {
    return [];
  }
}

async function fetchITunesImages(q) {
  try {
    const api = new URL('https://itunes.apple.com/search');
    api.searchParams.set('term', q.replace(/\s+(標準字|logo|官方|主視覺|KV|banner|海報|樂團|照片)$/gi, '').trim() || q);
    api.searchParams.set('country', 'TW');
    api.searchParams.set('media', 'music');
    api.searchParams.set('entity', 'album');
    api.searchParams.set('limit', '12');
    const res = await fetch(api, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map(item => {
      const thumb = item.artworkUrl100 || '';
      return {
        link: thumb.replace(/100x100bb/g, '800x800bb'),
        th: thumb.replace(/100x100bb/g, '300x300bb'),
        w: 800,
        h: 800,
        ctx: `${item.artistName || ''} ${item.collectionName || ''} itunes music`
      };
    }).filter(item => item.link && item.th);
  } catch (e) {
    return [];
  }
}
