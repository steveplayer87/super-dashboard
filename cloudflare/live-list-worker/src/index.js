function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function json(data, status, origin, extra = {}) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      ...cors(origin),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '*';
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });

    if (url.pathname === '/api/image-search' && request.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      if (!q) return json({ items: [] }, 200, origin);
      const out = await searchImages(q, env);
      return json({ query: q, source: out.source, items: out.items }, 200, origin, {
        'Cache-Control': 'public, max-age=3600'
      });
    }

    if (url.pathname === '/api/image-proxy' && request.method === 'GET') {
      let target = (url.searchParams.get('url') || '').trim();
      if (!isSafeImageTarget(target)) return json({ error: 'invalid_url' }, 400, origin);
      try {
        let res;
        for (let hop = 0; hop < 4; hop++) {
          res = await fetch(target, {
            redirect: 'manual',
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LiveListImageProxy/1.0)' },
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

  // 1. Serper.dev Google Images (if SERPER_API_KEY secret is configured)
  if (env && env.SERPER_API_KEY) {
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

  // 2. Brave Search API (if BRAVE_SEARCH_API_KEY secret is configured)
  if (results.length === 0 && env && env.BRAVE_SEARCH_API_KEY) {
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

  // 3. Built-in zero-key fallback: zh/en/ja Wikipedia PageImages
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

  return { source, items: results.slice(0, 15) };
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
    return pages.map(p => {
      const th = p.thumbnail?.source || '';
      const link = p.original?.source || th;
      return { link, th, w: p.thumbnail?.width || 500, h: p.thumbnail?.height || 500, ctx: `${p.title || ''} wikipedia` };
    }).filter(x => x.th);
  } catch (e) {
    return [];
  }
}
