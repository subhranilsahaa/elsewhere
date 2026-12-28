// Site-wide model priority, stored by the existing private Durable Object.
// Only the admin Worker route can write it. No arbitrary models or paid
// OpenRouter routes can be injected via chat requests.
export const MODEL='@cf/google/gemma-4-26b-a4b-it';
export const GROQ_MODEL='openai/gpt-oss-120b';
export const GROQ_QWEN_MODEL='qwen/qwen3.8-27b';
export const GROQ_MODELS=[GROQ_MODEL,'openai/gpt-oss-20b',GROQ_QWEN_MODEL];
export const CLOUD_MODELS=[MODEL,'@cf/qwen/qwen3.8-27b','@cf/openai/gpt-oss-120b','@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
export const GEMINI_FLASH_LITE_MODEL='gemini-3.5-flash-lite';
export const GEMINI_MODELS=['gemini-helium','gemini-3.8-flash','gemini-4-hydrogen',GEMINI_FLASH_LITE_MODEL];
const row=(provider,model,label,configured)=>({id:provider+':'+model,provider,model,label,configured});
export function routingCatalog(env,local={}){
 return [
  row('gemini','gemini-helium','Gemini · Helium',!!env.GEMINI_API_KEY),
  row('cloud',MODEL,'Gemma 4 26B',!!env.AI),
  row('groq',GROQ_QWEN_MODEL,'Qwen 3.8 27B',!!env.GROQ_API_KEY),
  row('gemini',GEMINI_FLASH_LITE_MODEL,'Gemini 3.5 Flash-Lite',!!env.GEMINI_API_KEY),
  {id:'local',provider:'local',model:local.model||'',label:'Local laptop',configured:!!local.online&&!local.busy},
  row('groq',GROQ_MODEL,'GPT-OSS 120B',!!env.GROQ_API_KEY),
  row('groq','openai/gpt-oss-20b','GPT-OSS 20B',!!env.GROQ_API_KEY),
  row('gemini','gemini-3.8-flash','Gemini 3.8 Flash',!!env.GEMINI_API_KEY),
  row('gemini','gemini-4-hydrogen','Gemini · Hydrogen',!!env.GEMINI_API_KEY),
  ...CLOUD_MODELS.filter(m=>m!==MODEL).map(m=>row('cloud',m,m.replace(/^@cf\//,''),!!env.AI))
 ];
}
export function defaultRouting(env,local={}){
 const catalog=routingCatalog(env,local);
 const primary=GEMINI_MODELS.includes(env.GEMINI_MODEL)?env.GEMINI_MODEL:GEMINI_MODELS[0];
 const ids=[ 'gemini:'+primary,'cloud:'+MODEL,'groq:'+GROQ_QWEN_MODEL,'gemini:'+GEMINI_FLASH_LITE_MODEL,'local'];
 const enabled=[...new Set(ids)];
 return [...enabled.map(id=>({id,enabled:true})),...catalog.filter(x=>!enabled.includes(x.id)).map(x=>({id:x.id,enabled:false}))];
}
export function validateRouting(env,local,entries){
 const catalog=routingCatalog(env,local),allowed=new Set(catalog.map(x=>x.id));
 if(!Array.isArray(entries)||entries.length!==catalog.length)throw new Error('The model list changed. Reload and try again.');
 const seen=new Set();
 for(const entry of entries){
  if(!entry||!allowed.has(entry.id)||typeof entry.enabled!=='boolean'||seen.has(entry.id))throw new Error('Invalid or duplicate model.');
  seen.add(entry.id);
 }
 if(!entries.some(x=>x.enabled&&x.id!=='local'&&catalog.find(c=>c.id===x.id)?.configured))throw new Error('Enable at least one configured cloud model. For a local-only connection, select Local only mode.');
 return entries.map(({id,enabled})=>({id,enabled}));
}
export function routingState(env,local={},saved=local.routing){
 const catalog=routingCatalog(env,local);
 const defaults=defaultRouting(env,local);
 if(saved!=null&&(!Number.isInteger(saved.revision)||saved.revision<1||!Array.isArray(saved.entries)))throw Error('Invalid saved model priority');
 // A removed model is ignored and newly introduced ones stay disabled.
 // Never silently enable a provider after admin customizes the policy.
 const stored=saved?.entries??defaults,seen=new Set(),entries=[];
 for(const x of stored){
  if(!x||typeof x.id!=='string'||typeof x.enabled!=='boolean'||seen.has(x.id))throw Error('Invalid saved model priority');
  seen.add(x.id);
  const item=catalog.find(c=>c.id===x.id);
  if(item)entries.push({...item,enabled:x.enabled});
 }
 for(const item of catalog)if(!seen.has(item.id))entries.push({...item,enabled:false});
 return {revision:saved?.revision||0,entries,defaults,mode:local.mode||'cloud'};
}
export function providerPlan(env,mode,local={}){
 if(local.routingUnavailable)return [];
 try{
  const state=routingState(env,local);
  if(mode==='local')return state.entries.filter(x=>x.provider==='local'&&x.configured);
  return state.entries.filter(x=>x.enabled&&x.configured&&(x.provider!=='local'||mode==='auto'));
 }catch{return []}
}

// Personal OpenRouter allowlist: actual catalog IDs only, never paid/auto/online aliases.
export const isFreeOpenRouterModel=model=>typeof model==='string'&&model.length<=180&&/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i.test(model);
