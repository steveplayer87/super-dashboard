const ICONS = {
  sun: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="13" fill="#ffd166"/><g stroke="#ffd166" stroke-width="4" stroke-linecap="round"><path d="M32 5v8M32 51v8M5 32h8M51 32h8M13 13l6 6M45 45l6 6M51 13l-6 6M19 45l-6 6"/></g></svg>',
  cloud: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#c5d5e5" d="M17 49a13 13 0 1 1 3-25 17 17 0 0 1 33 7 10 10 0 0 1-3 18z"/></svg>',
  rain: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#c5d5e5" d="M14 39a12 12 0 1 1 3-23 16 16 0 0 1 31 7 9 9 0 0 1-3 16z"/><g stroke="#75c9ff" stroke-width="4" stroke-linecap="round"><path d="m21 45-3 8m17-8-3 8m17-8-3 8"/></g></svg>'
};
const json=(data,status=200,origin='*',extra={})=>new Response(JSON.stringify(data),{status,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Max-Age':'86400','Vary':'Origin','Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
const html=(body,status=200)=>new Response(body,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'"}});
const now=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
async function readBody(req){try{return await req.json()}catch{return null}}
function authorized(req,env){return !!env.DASHBOARD_ACCESS_TOKEN&&req.headers.get('Authorization')===`Bearer ${env.DASHBOARD_ACCESS_TOKEN}`}
async function requireAuth(req,env,origin){if(!authorized(req,env))return json({error:'unauthorized'},401,origin);return null}
async function respond(env,input){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);try{const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(input),signal:controller.signal});const data=await r.json().catch(()=>({}));if(!r.ok){console.error('[assistant] OpenAI upstream error',r.status,data.error?.code||'unknown');const e=new Error('assistant_upstream_error');e.status=502;e.upstreamStatus=r.status;throw e}return data}catch(e){if(e.name==='AbortError'){const timeout=new Error('assistant_upstream_timeout');timeout.status=504;throw timeout}throw e}finally{clearTimeout(timer)}}
function outputText(data){const parts=(data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text');const body=data.output_text||parts.map(x=>x.text).join('\n');const refs=parts.flatMap(x=>x.annotations||[]).filter(x=>x.type==='url_citation').map(x=>({title:x.title||x.url,url:x.url}));const unique=[...new Map(refs.map(x=>[x.url,x])).values()];return body+(unique.length?'\n\n資料來源：\n'+unique.map(x=>'- ['+x.title+']('+x.url+')').join('\n'):'')}
const toolDefs=[
 {type:'web_search'},
 {type:'function',name:'create_reminder',description:'Create a reminder only when the user clearly asks to be reminded or schedules a reminder. Return the reminder details.',parameters:{type:'object',properties:{title:{type:'string'},content:{type:'string'},due_at:{type:'string',description:'ISO 8601 datetime with timezone, or empty if no exact time was given'}},required:['title','content','due_at'],additionalProperties:false}},
 {type:'function',name:'capture_idea',description:'Save an unstructured idea or something the user explicitly wants remembered as a retrievable idea. Do not ask them to classify it.',parameters:{type:'object',properties:{title:{type:'string'},content:{type:'string'}},required:['title','content'],additionalProperties:false}},
 {type:'function',name:'save_long_term_memory',description:'Save only when the user explicitly asks to remember/save this, or when the user states an unmistakably stable long-term preference or ongoing fact that is clearly useful in future conversations. Never save temporary tasks, one-off details, or guesses. Save sensitive personal data only when the user explicitly asks you to remember it.',parameters:{type:'object',properties:{content:{type:'string'}},required:['content'],additionalProperties:false}}
];
async function executeTool(env,call,turnId){
 const a=JSON.parse(call.arguments||'{}'),stamp=now();
 if(call.name==='create_reminder'){
  const existing=await env.DB.prepare('SELECT id FROM assistant_items WHERE source_turn_id=?').bind(turnId).first();
  if(existing)return {ok:true,id:existing.id,label:'提醒已建立（重試時沿用原紀錄）'};
  const key=id();
  await env.DB.prepare('INSERT OR IGNORE INTO assistant_items(id,kind,title,content,due_at,created_at,source_turn_id) VALUES(?,?,?,?,?,?,?)').bind(key,'reminder',String(a.title||'提醒').slice(0,160),String(a.content||'').slice(0,4000),a.due_at||null,stamp,turnId).run();
  const saved=await env.DB.prepare('SELECT id FROM assistant_items WHERE source_turn_id=?').bind(turnId).first();
  return {ok:true,id:saved?.id||key,label:`已建立提醒：${a.title}${a.due_at?'（'+a.due_at+'）':''}`};
 }
 if(call.name==='capture_idea'){
  const existing=await env.DB.prepare('SELECT id FROM assistant_items WHERE source_turn_id=?').bind(turnId).first();
  if(existing)return {ok:true,id:existing.id,label:'想法已收錄（重試時沿用原紀錄）'};
  const key=id();
  await env.DB.prepare('INSERT OR IGNORE INTO assistant_items(id,kind,title,content,created_at,source_turn_id) VALUES(?,?,?,?,?,?)').bind(key,'idea',String(a.title||'未命名想法').slice(0,160),String(a.content||'').slice(0,6000),stamp,turnId).run();
  const saved=await env.DB.prepare('SELECT id FROM assistant_items WHERE source_turn_id=?').bind(turnId).first();
  return {ok:true,id:saved?.id||key,label:`已收錄想法：${a.title}`};
 }
 if(call.name==='save_long_term_memory'){
  const content=String(a.content||'').trim().slice(0,4000);
  if(!content)return {error:'empty_memory'};
  const existingTurn=await env.DB.prepare('SELECT id FROM memories WHERE source_turn_id=?').bind(turnId).first();
  if(existingTurn)return {ok:true,id:existingTurn.id,label:'長期記憶已存在（重試時沿用原紀錄）'};
  const existingContent=await env.DB.prepare('SELECT id FROM memories WHERE lower(trim(content))=lower(trim(?))').bind(content).first();
  if(existingContent)return {ok:true,id:existingContent.id,label:'這筆長期記憶已存在，未重複儲存'};
  const key=id();
  await env.DB.prepare('INSERT OR IGNORE INTO memories(id,content,created_at,source_turn_id) VALUES(?,?,?,?)').bind(key,content,stamp,turnId).run();
  const saved=await env.DB.prepare('SELECT id FROM memories WHERE source_turn_id=?').bind(turnId).first();
  return {ok:true,id:saved?.id||key,label:'已儲存長期記憶'};
 }
 return {error:'unknown_tool'};
}
async function defaultPage(){return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>廣場</title><style>*{box-sizing:border-box}html,body{width:100%;height:100%;min-height:100%;margin:0}body{display:grid;place-items:center;overflow:hidden;background:#101827;color:#e8edf5;font:14px -apple-system,BlinkMacSystemFont,sans-serif}.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:11px;text-align:center}.icon{width:34px;height:34px;color:#8d9bb0}.label{font-size:13px;font-weight:600;letter-spacing:.04em;color:#aab6c7}</style></head><body><main class="empty"><svg class="icon" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 16.5 14 22.5l10.5-6L14 10.5 3.5 16.5Z"/><path d="m8 19.1 10.5-6M10.5 20.5 21 14.5M14 10.5v12"/><path d="M7.2 13.5V7.2m-2 0h4m-3.2 0V5.8a1.2 1.2 0 0 1 2.4 0v1.4M20.8 13.5V5.8m-2 0h4m-3.2 0V4.4a1.2 1.2 0 0 1 2.4 0v1.4"/></svg><div class="label">目前沒有東西</div></main></body></html>'}
export default {async fetch(request,env){const url=new URL(request.url),origin=request.headers.get('Origin')||'*';if(request.method==='OPTIONS')return new Response(null,{headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Max-Age':'86400','Vary':'Origin'}});
 const iconMatch=url.pathname.match(/^\/api\/weather-icons\/(sun|cloud|rain)\.svg$/);if(request.method==='GET'&&iconMatch)return new Response(ICONS[iconMatch[1]],{headers:{'Access-Control-Allow-Origin':origin,'Content-Type':'image/svg+xml; charset=utf-8','Cache-Control':'public,max-age=86400'}});
 if(url.pathname==='/api/weather'&&request.method==='GET'){if(!env.CWA_API_KEY)return json({error:'weather_service_not_configured'},503,origin);const city=(url.searchParams.get('city')||'臺北市').slice(0,12),district=(url.searchParams.get('district')||'中正區').slice(0,12),upstream=new URL('https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-061');upstream.searchParams.set('Authorization',env.CWA_API_KEY);upstream.searchParams.set('LocationName',district);upstream.searchParams.set('ElementName','溫度,天氣現象,12小時降雨機率');const response=await fetch(upstream,{headers:{Accept:'application/json'},cf:{cacheTtl:900,cacheEverything:true}});if(!response.ok)return json({error:'cwa_upstream_failed',status:response.status},502,origin);const body=await response.json(),location=body?.records?.Locations?.[0]?.Location?.find(x=>x.LocationName===district)||body?.records?.Locations?.[0]?.Location?.[0];if(!location)return json({error:'cwa_location_missing'},502,origin);const element=name=>location.WeatherElement?.find(x=>x.ElementName===name)?.Time||[],temperatures=element('溫度'),selected=temperatures.find(t=>Date.parse(t.DataTime||t.StartTime)>=Date.now())||temperatures[temperatures.length-1],temp=selected?.ElementValue?.[0]?.Temperature??null,weather=element('天氣現象')[0]?.ElementValue?.[0]?.Weather??'多雲',pop=element('12小時降雨機率')[0]?.ElementValue?.[0]?.ProbabilityOfPrecipitation??'0',rainy=/雨|雷/.test(weather)||Number(pop)>=35,icon=rainy?'rain':(/晴/.test(weather)?'sun':'cloud');return json({city,district,temperature:temp===null?null:Number(temp),weather,rainProbability:Number(pop)||0,icon,iconUrl:`${url.origin}/api/weather-icons/${icon}.svg`,updatedAt:now()},200,origin,{'Cache-Control':'public,max-age=900'});}
 if(url.pathname==='/api/database/page'&&request.method==='GET'){const row=await env.DB.prepare('SELECT html FROM database_page WHERE id=?').bind('main').first();let page=row?.html||await defaultPage();page=page.replace("localStorage.getItem('superboard_access_token_v1')||''","decodeURIComponent((location.hash.match(/token=([^&]*)/)||[])[1]||'')");return html(page);}
 if(url.pathname.startsWith('/api/assistant/')){const auth=await requireAuth(request,env,origin);if(auth)return auth;if(!env.OPENAI_API_KEY&&url.pathname.startsWith('/api/assistant/chat'))return json({error:'openai_api_key_missing'},503,origin);
 if(url.pathname==='/api/assistant/settings'&&request.method==='GET'){const row=await env.DB.prepare('SELECT instructions,updated_at FROM assistant_settings WHERE id=?').bind('main').first();return json({instructions:row?.instructions||'',updated_at:row?.updated_at||null},200,origin)}
 if(url.pathname==='/api/assistant/settings'&&request.method==='PUT'){const b=await readBody(request);if(!b||typeof b.instructions!=='string'||b.instructions.length>12000)return json({error:'invalid_instructions'},400,origin);await env.DB.prepare('INSERT INTO assistant_settings(id,instructions,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET instructions=excluded.instructions,updated_at=excluded.updated_at').bind('main',b.instructions,now()).run();return json({ok:true},200,origin)}
 if(url.pathname==='/api/assistant/memories'&&request.method==='GET'){const {results}=await env.DB.prepare('SELECT id,content,created_at FROM memories ORDER BY created_at DESC LIMIT 100').all();return json({items:results},200,origin)}
 if(url.pathname==='/api/assistant/memories'&&request.method==='POST'){const b=await readBody(request);if(!b||typeof b.content!=='string'||!b.content.trim()||b.content.length>4000)return json({error:'invalid_memory'},400,origin);const content=b.content.trim(),existing=await env.DB.prepare('SELECT id,content,created_at FROM memories WHERE lower(trim(content))=lower(trim(?))').bind(content).first();if(existing)return json({ok:true,id:existing.id,duplicate:true},200,origin);const key=id();await env.DB.prepare('INSERT OR IGNORE INTO memories(id,content,created_at) VALUES(?,?,?)').bind(key,content,now()).run();const saved=await env.DB.prepare('SELECT id FROM memories WHERE lower(trim(content))=lower(trim(?))').bind(content).first();return json({ok:true,id:saved?.id||key},201,origin)}
 const memDelete=url.pathname.match(/^\/api\/assistant\/memories\/([\w-]+)$/);if(memDelete&&request.method==='DELETE'){await env.DB.prepare('DELETE FROM memories WHERE id=?').bind(memDelete[1]).run();return json({ok:true},200,origin)}
 if(url.pathname==='/api/assistant/data'&&request.method==='GET'){const {results}=await env.DB.prepare("SELECT id,kind,title,content,due_at,status,created_at FROM assistant_items UNION ALL SELECT id,'memory' AS kind,'長期記憶' AS title,content,NULL AS due_at,'active' AS status,created_at FROM memories ORDER BY created_at DESC LIMIT 200").all();return json({items:results},200,origin)}
 if(url.pathname==='/api/assistant/conversations'&&request.method==='GET'){const {results}=await env.DB.prepare('SELECT id,title,created_at,updated_at FROM conversations ORDER BY updated_at DESC,id DESC LIMIT 50').all();return json({items:results},200,origin)}
 const msgMatch=url.pathname.match(/^\/api\/assistant\/conversations\/([\w-]+)\/messages$/);if(msgMatch&&request.method==='GET'){const {results}=await env.DB.prepare('SELECT id,role,content,created_at FROM messages WHERE conversation_id=? ORDER BY created_at ASC,rowid ASC LIMIT 300').bind(msgMatch[1]).all();return json({items:results},200,origin)}
 if(url.pathname==='/api/assistant/realtime'&&request.method==='POST'){if(!env.OPENAI_API_KEY)return json({error:'openai_api_key_missing'},503,origin);const upstream=await fetch('https://api.openai.com/v1/realtime/client_secrets',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({session:{type:'transcription',audio:{input:{transcription:{model:'gpt-live-transcribe',language:'zh-tw'}}}}})});const d=await upstream.json().catch(()=>({}));if(!upstream.ok)return json({error:d.error?.message||'realtime_token_failed'},502,origin);return json({value:d.value||d.client_secret?.value,expires_at:d.expires_at},200,origin)}
 if(url.pathname==='/api/assistant/chat'&&request.method==='POST'){
  const b=await readBody(request);
  if(!b||typeof b.message!=='string'||!b.message.trim()||b.message.length>12000)return json({error:'invalid_message'},400,origin);
  const conversationId=typeof b.conversation_id==='string'&&/^[\w-]{1,80}$/.test(b.conversation_id)?b.conversation_id:id();
  const turnId=typeof b.turn_id==='string'&&/^[\w-]{1,100}$/.test(b.turn_id)?b.turn_id:id();
  const completed=await env.DB.prepare("SELECT content FROM messages WHERE conversation_id=? AND turn_id=? AND role='assistant'").bind(conversationId,turnId).first();
  if(completed)return json({conversation_id:conversationId,reply:completed.content,actions:[],replayed:true},200,origin);
  let conv=await env.DB.prepare('SELECT id,title FROM conversations WHERE id=?').bind(conversationId).first();
  if(!conv){await env.DB.prepare('INSERT INTO conversations(id,title,created_at,updated_at) VALUES(?,?,?,?)').bind(conversationId,b.message.trim().slice(0,48),now(),now()).run()}
  await env.DB.prepare("INSERT OR IGNORE INTO messages(id,conversation_id,role,content,created_at,turn_id) VALUES(?,?,?,?,?,?)").bind(id(),conversationId,'user',b.message.trim(),now(),turnId).run();
  const savedUser=await env.DB.prepare("SELECT content FROM messages WHERE conversation_id=? AND turn_id=? AND role='user'").bind(conversationId,turnId).first();
  if(savedUser&&savedUser.content!==b.message.trim())return json({error:'turn_id_conflict'},409,origin);
  await env.DB.prepare('UPDATE conversations SET updated_at=? WHERE id=?').bind(now(),conversationId).run();
  const {results:history}=await env.DB.prepare('SELECT role,content FROM messages WHERE conversation_id=? ORDER BY created_at DESC,rowid DESC LIMIT 16').bind(conversationId).all();
  const {results:memories}=await env.DB.prepare('SELECT content FROM memories ORDER BY created_at DESC LIMIT 30').all();
  const setting=await env.DB.prepare('SELECT instructions FROM assistant_settings WHERE id=?').bind('main').first();
  const localNow=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date());
  const instructions=["你是超級儀表板的個人 GPT 助理，使用繁體中文（台灣）。語氣自然、直接、清楚。提醒事項只有在使用者明確要求提醒時才建立，建立後要清楚告知；使用者隨口記錄的想法可直接收錄，不要要求分類；研究與搜尋應使用網路搜尋工具，整理重點並附上可點擊的來源連結；不可假裝已執行未執行的動作。長期記憶規則：使用者明確說『記住／幫我記住／存入長期記憶』時可以保存；即使沒有明說，只有在內容明確屬於長期穩定、未來反覆有用且高度確定時才可保存。不得保存一次性任務、短期狀態、推測或一般閒聊；敏感個資只有在使用者明確要求記住時才可保存。保存前檢查是否已有相同記憶；不要把普通聊天自動轉成提醒或長期記憶。",'目前台灣時間：'+localNow+'（Asia/Taipei）。建立提醒時請轉成含 +08:00 時區的 ISO 8601。',setting?.instructions||'',memories.length?'目前可用的長期記憶：\n'+memories.map(x=>'- '+x.content).join('\n'):'目前沒有已儲存的長期記憶。'].filter(Boolean).join('\n\n');
  const input=history.reverse().map(x=>({role:x.role,content:x.content}));
  let result,actions=[];
  try{
   result=await respond(env,{model:env.ASSISTANT_MODEL||'gpt-5.4',instructions,input,tools:toolDefs,tool_choice:'auto',parallel_tool_calls:false});
   for(let round=0;round<3;round++){
    const calls=(result.output||[]).filter(x=>x.type==='function_call');if(!calls.length)break;
    const outputs=[];
    for(const call of calls){let out;try{out=await executeTool(env,call,turnId);if(out.label)actions.push({label:out.label})}catch(e){out={error:e.message}}outputs.push({type:'function_call_output',call_id:call.call_id,output:JSON.stringify(out)})}
    result=await respond(env,{model:env.ASSISTANT_MODEL||'gpt-5.4',instructions,input:input.concat(result.output||[],outputs),tools:toolDefs,tool_choice:'auto',parallel_tool_calls:false});
   }
  }catch(error){try{await env.DB.prepare("DELETE FROM messages WHERE conversation_id=? AND turn_id=? AND role='user'").bind(conversationId,turnId).run()}catch(cleanupError){console.error('[assistant] failed to roll back pending user turn',cleanupError.message)}const status=error.status||502;const requestId=id();console.error('[assistant] request failed',requestId,error.message);return json({error:error.message==='assistant_upstream_timeout'?'assistant_timeout':'assistant_unavailable',message:error.message==='assistant_upstream_timeout'?'助理搜尋或生成逾時，請稍後重試。':'助理上游服務暫時無法使用，請稍後重試。',request_id:requestId},status,origin)}
  const reply=outputText(result)||'已收到。';
  await env.DB.prepare("INSERT OR IGNORE INTO messages(id,conversation_id,role,content,created_at,turn_id) VALUES(?,?,?,?,?,?)").bind(id(),conversationId,'assistant',reply,now(),turnId).run();
  const savedReply=await env.DB.prepare("SELECT content FROM messages WHERE conversation_id=? AND turn_id=? AND role='assistant'").bind(conversationId,turnId).first();
  await env.DB.prepare('UPDATE conversations SET updated_at=? WHERE id=?').bind(now(),conversationId).run();
  return json({conversation_id:conversationId,reply:savedReply?.content||reply,actions},200,origin);
 }
 }
 if(url.pathname==='/api/database/page-source'&&request.method==='GET'){const auth=await requireAuth(request,env,origin);if(auth)return auth;const row=await env.DB.prepare('SELECT html FROM database_page WHERE id=?').bind('main').first();return json({html:row?.html||''},200,origin)}
 if(url.pathname==='/api/database/page'&&request.method==='PUT'){const auth=await requireAuth(request,env,origin);if(auth)return auth;const b=await readBody(request);if(!b||typeof b.html!=='string'||b.html.length>500000)return json({error:'invalid_html'},400,origin);await env.DB.prepare('INSERT INTO database_page(id,html,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET html=excluded.html,updated_at=excluded.updated_at').bind('main',b.html,now()).run();return json({ok:true,updated_at:now()},200,origin)}
 if(url.pathname==='/api/database/items'&&request.method==='GET'){const stored=await env.DATABASE.get('items','json');return json({version:1,items:Array.isArray(stored)?stored:[]},200,origin)}
 if(url.pathname==='/api/database/items'&&request.method==='POST'){if(!env.DATABASE_WRITE_TOKEN||request.headers.get('Authorization')!==`Bearer ${env.DATABASE_WRITE_TOKEN}`)return json({error:'unauthorized'},401,origin);const body=await readBody(request),items=Array.isArray(body)?body:body?.items;if(!Array.isArray(items)||items.length>1000)return json({error:'items_must_be_array_max_1000'},400,origin);await env.DATABASE.put('items',JSON.stringify(items));return json({version:1,count:items.length,updatedAt:now()},200,origin)}
 return json({error:'not_found'},404,origin);
}};
