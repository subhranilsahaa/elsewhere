import {bridgeStub} from './local-bridge.js';
export const MODEL='@cf/google/gemma-4-26b-a4b-it';
export const GROQ_MODEL='openai/gpt-oss-120b';
export const GROQ_QWEN_MODEL='qwen/qwen3.8-27b';
export const GROQ_MODELS=[GROQ_MODEL,'openai/gpt-oss-20b',GROQ_QWEN_MODEL];
export const CLOUD_MODELS=[MODEL,'@cf/qwen/qwen3.8-27b','@cf/openai/gpt-oss-120b','@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
export const OPENROUTER_MODELS=['google/gemma-4-31b-it:free','z-ai/glm-5.3-20260816:free'];
export const GEMINI_FLASH_LITE_MODEL='gemini-3.5-flash-lite';
export const GEMINI_MODELS=['gemini-helium','gemini-3.8-flash','gemini-4-hydrogen',GEMINI_FLASH_LITE_MODEL];
const extras={openrouter:OPENROUTER_MODELS,gemini:GEMINI_MODELS};
export function modelChoices(env,local={}){
 return [{provider:'groq',models:[...new Set([providerModel(env,'groq'),...GROQ_MODELS])],configured:!!env.GROQ_API_KEY},
 {provider:'cloud',models:[...new Set([providerModel(env,'cloud'),...CLOUD_MODELS])],configured:!!env.AI},
 {provider:'openrouter',models:OPENROUTER_MODELS,configured:!!env.OPENROUTER_API_KEY},
 {provider:'gemini',models:GEMINI_MODELS,configured:!!env.GEMINI_API_KEY},
 {provider:'local',models:local.model?[local.model]:[],configured:!!local.online&&!local.busy}];
}
export function evaluationSelection(env,local,provider,model){
 if(!provider||provider==='auto')return model?null:{provider:'auto'};
 const option=modelChoices(env,local).find(x=>x.provider===provider);
 if(!option||!option.models.includes(model))return null;
 return {provider,model,configured:option.configured};
}
export class GroqError extends Error {
 constructor(status,reason){super('Groq '+reason);this.status=status;this.reason=reason;}
}
export function groqFailure(status,payload){
 const code=String(payload?.error?.code||'').toLowerCase(),msg=String(payload?.error?.message||'').toLowerCase();
 if(status===401)return 'rejected the API key (HTTP 401).';
 if(status===403)return 'denied access to this model or project (HTTP 403).';
 if(status===429)return 'rate limit or token quota reached (HTTP 429).';
 if(status===404||['model_not_found','model_decommissioned','model_not_available'].includes(code))return 'model is unavailable (HTTP '+status+').';
 if(status===400&&/reasoning[_ ]effort/.test(msg))return 'rejected the reasoning setting (HTTP 400).';
 if(status===400&&/max[_ ](completion[_ ])?tokens/.test(msg))return 'rejected the completion token limit (HTTP 400).';
 if(status===400||status===422)return 'rejected the request parameters (HTTP '+status+').';
 return 'request failed (HTTP '+status+').';
}

export function providerPlan(env,mode,local={}){
 const providers=[];
 if(mode!=='local'){if(env.GROQ_API_KEY)providers.push('groq');if(env.GEMINI_API_KEY){providers.push('gemini');if(providerModel(env,'gemini')!==GEMINI_FLASH_LITE_MODEL)providers.push('gemini-lite')}if(env.GROQ_API_KEY&&providerModel(env,'groq')!==GROQ_QWEN_MODEL)providers.push('groq-qwen');if(env.AI)providers.push('cloud')}
 if((mode==='local'||mode==='auto')&&local.online&&!local.busy)providers.push('local');
 return providers;
}
export function providerModel(env,provider,local={}){
 return provider==='gemini-lite'?GEMINI_FLASH_LITE_MODEL:provider==='groq-qwen'?GROQ_QWEN_MODEL:provider==='groq'?env.GROQ_MODEL||GROQ_MODEL:provider==='local'?local.model||'':provider==='cloud'?env.CLOUDFLARE_MODEL||env.QWEN_MODEL||MODEL:provider==='gemini'?env.GEMINI_MODEL||GEMINI_MODELS[0]:provider==='openrouter'?OPENROUTER_MODELS[0]:'';
}
export function cloudSettings(env){return {groqConfigured:!!env.GROQ_API_KEY,groqModel:env.GROQ_MODEL||GROQ_MODEL,cloudModel:providerModel(env,'cloud'),cloudConfigured:!!env.AI,openrouterConfigured:!!env.OPENROUTER_API_KEY,geminiConfigured:!!env.GEMINI_API_KEY,geminiModel:providerModel(env,'gemini'),geminiFallbackModel:providerModel(env,'gemini')!==GEMINI_FLASH_LITE_MODEL?GEMINI_FLASH_LITE_MODEL:null,qwenModel:GROQ_QWEN_MODEL};}
// Per-model app guards mirror the verified free-project quotas. Both live chat
// and explicit evaluations share these counters. Keep Helium's old daily key
// so existing usage is not reset by deployment.
export function geminiQuotaPlan(model){
 const lite=model===GEMINI_FLASH_LITE_MODEL,helium=model==='gemini-helium';
 return [
  {key:'gemini-minute:'+model,limit:lite?15:5,seconds:60},
  {key:helium?'gemini-eval-global':'gemini-daily:'+model,limit:lite?500:20,seconds:86400}
 ];
}
export function groqTransport(env,useGateway=true){
 const base='https://api.groq.com/openai/v1/chat/completions';
 const headers={Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'};
 if(!useGateway||!env.GROQ_GATEWAY_URL&&!env.GROQ_GATEWAY_TOKEN)return {url:base,headers};
 const url=String(env.GROQ_GATEWAY_URL||'');
 if(!env.GROQ_GATEWAY_TOKEN||!/^https:\/\/gateway\.ai\.cloudflare\.com\/v1\/[a-f0-9]{32}\/[a-z0-9-]{1,64}\/groq\/chat\/completions$/.test(url))throw new GroqError(0,'gateway configuration is incomplete or invalid.');
 headers['cf-aig-authorization']='Bearer '+env.GROQ_GATEWAY_TOKEN;
 headers['cf-aig-skip-cache']='true';
 headers['cf-aig-collect-log']='false';
 headers['cf-aig-collect-log-payload']='false';
 return {url,headers};
}
export async function* inferWithFallback(env,messages,signal,choice,options={}){
 let provider=choice.provider;
 while(provider){
  let started=false,firstTimer=null;
  // Keep the total caller deadline, but allow a slow primary to yield to the next
  // provider before the first visible token. Explicit evaluation keeps its full deadline.
  const attempt=new AbortController();
  const cancel=()=>attempt.abort();
  if(signal?.aborted)return;
  signal?.addEventListener('abort',cancel,{once:true});
  if(!choice.model&&(provider==='gemini'||provider==='gemini-lite'))firstTimer=setTimeout(()=>attempt.abort(),options.firstTextTimeoutMs??(provider==='gemini-lite'?10000:27000));
  try{
   const model=choice.model||providerModel(env,provider,choice.local);
   const transportProvider=provider==='groq-qwen'?'groq':provider==='gemini-lite'?'gemini':provider;
   for await(const delta of infer(env,messages,attempt.signal,{...options,provider:transportProvider,model})){
    if(signal?.aborted)return;
    if(!started){
     if(attempt.signal.aborted)throw new Error('Provider timed out before replying.');
     clearTimeout(firstTimer);started=true;yield {provider:transportProvider,model};
    }
    yield {delta};
   }
   if(signal?.aborted)return;
   if(started)return;
   throw new Error('Empty reply');
  }catch(e){
   if(started||signal?.aborted)throw e;
   provider=await choice.nextProvider();
   if(!provider){if(choice.model)throw e;throw new Error('All available inference providers failed.');}
  }finally{clearTimeout(firstTimer);signal?.removeEventListener('abort',cancel);attempt.abort();}
 }
}

export function extractDelta(payload){
 if(typeof payload?.choices?.[0]?.delta?.content==='string')return payload.choices[0].delta.content;
 if(typeof payload?.response==='string')return payload.response;
 if(typeof payload?.choices?.[0]?.message?.content==='string')return payload.choices[0].message.content;
 return '';
}
export async function* parseSSE(stream,extract=extractDelta){
 const reader=stream.getReader(), decoder=new TextDecoder();let buffer='';
 try{while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop();for(let line of lines){line=line.trim();if(!line.startsWith('data:'))continue;const data=line.slice(5).trim();if(data==='[DONE]')return;const payload=JSON.parse(data);if(payload.error)throw new Error('Inference service error');const delta=extract(payload);if(delta)yield delta}}}
 finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
function extractGeminiDelta(payload){
 return (payload?.candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('');
}
async function* inferGeminiNative(env,model,messages,signal,options){
 const system=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
 const contents=[];
 for(const m of messages){
  if(m.role!=='user'&&m.role!=='assistant')continue;
  const role=m.role==='assistant'?'model':'user',part={text:String(m.content||'')};
  if(!part.text)continue;
  if(contents.at(-1)?.role===role)contents.at(-1).parts.push(part);else contents.push({role,parts:[part]});
 }
 // Native Gemini accepts a separate system instruction, and 3.8 supports low, not minimal, thinking.
 const payload={contents,generationConfig:{maxOutputTokens:Math.max(1536,options.maxTokens||700),thinkingConfig:{thinkingLevel:'LOW',includeThoughts:false},temperature:0.75,topP:0.9}};
 if(system)payload.systemInstruction={parts:[{text:system}]};
 const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse';
 const init={method:'POST',redirect:'manual',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload),signal};
 let response;
 try{response=await (options.fetch||fetch)(url,init)}catch{throw new Error('Gemini network request failed.')}
 if(!response.ok||!response.body){try{await response.body?.cancel()}catch{}throw new Error('Gemini request failed (HTTP '+response.status+').'+(response.status===429?' Rate limit or quota reached.':''))}
 let returned=false;
 for await(const delta of parseSSE(response.body,extractGeminiDelta)){if(signal?.aborted)return;returned=true;yield delta}
 if(!returned&&!signal?.aborted)throw new Error('Gemini returned no visible dialogue.');
}
export async function* infer(env,messages,signal,options={}){
 if(options.provider==='local'){const stub=bridgeStub(env);if(!stub)throw Error('Local bridge not configured.');const response=await stub.fetch('http://local-bridge/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,maxTokens:options.maxTokens||700}),signal});if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'Local inference unavailable.')}for await(const delta of parseSSE(response.body)){if(signal?.aborted)break;yield delta}return;}

 if(options.provider==='groq'){
  if(!env.GROQ_API_KEY)throw Error('Groq is not configured.');
  const model=options.model||providerModel(env,'groq');
  const payload={model,messages,stream:true,max_completion_tokens:options.maxTokens||700,temperature:0.75,top_p:0.9};
  // Roleplay needs fast dialogue rather than hidden reasoning tokens. Other models may not support this option.
  if(model===GROQ_QWEN_MODEL){payload.reasoning_effort='none';payload.reasoning_format='hidden'}
  if(/^openai\/gpt-oss-(120b|20b)$/.test(model)){payload.reasoning_effort='low';payload.include_reasoning=false;payload.max_completion_tokens=Math.max(payload.max_completion_tokens,768)}
  async function request(useGateway){
   const transport=groqTransport(env,useGateway);
   const init={method:'POST',redirect:'manual',headers:transport.headers,body:JSON.stringify(payload),signal};
   // Older Workers compatibility dates do not support redirect:error. Never follow redirects.
   let response;
   try{response=options.fetch?await options.fetch(transport.url,init):await fetch(transport.url,init)}
   catch{throw new GroqError(0,signal?.aborted?'timed out.':'network request failed.')}
   if(response.status>=300&&response.status<400){try{await response.body?.cancel()}catch{}throw new GroqError(response.status,'returned an unexpected redirect; credentials were not forwarded.')}
   if(!response.ok||!response.body){const detail=await response.json().catch(()=>({}));throw new GroqError(response.status,groqFailure(response.status,detail))}
   options.onTransport?.(useGateway?'gateway':'direct');
   return response;
  }
  let response;
  try{response=await request(false)}
  catch(e){if(!signal?.aborted&&env.GROQ_GATEWAY_URL&&env.GROQ_GATEWAY_TOKEN&&e instanceof GroqError&&(e.status===0||(e.status>=300&&e.status<400)))response=await request(true);else throw e}
  for await(const delta of parseSSE(response.body)){if(signal?.aborted)break;yield delta}
  return;
 }
 if(options.provider==='gemini'||options.provider==='openrouter'){
  const provider=options.provider,gemini=provider==='gemini',label=gemini?'Gemini':'OpenRouter';
  const model=options.model||providerModel(env,provider),key=gemini?env.GEMINI_API_KEY:env.OPENROUTER_API_KEY;
  if(!key||!extras[provider].includes(model))throw new Error(label+' is not configured for this model.');
  if(gemini&&model==='gemini-3.8-flash'){yield* inferGeminiNative(env,model,messages,signal,options);return;}
  const url=gemini?'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions':'https://openrouter.ai/api/v1/chat/completions';
  const payload={model,messages,stream:true,max_tokens:Math.max(options.maxTokens||700,768),temperature:0.75,top_p:0.9};
  if(gemini)payload.reasoning_effort=model==='gemini-4-hydrogen'||model==='gemini-3.8-flash'?'low':'minimal';
  else payload.provider={data_collection:'deny',zdr:true,max_price:{prompt:0,completion:0}};
  const init={method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal};
  let response;
  try{response=await (options.fetch||fetch)(url,init)}catch{throw new Error(label+' network request failed.')}
  if(!response.ok||!response.body){try{await response.body?.cancel()}catch{}throw new Error(label+' request failed (HTTP '+response.status+').'+(response.status===429?' Rate limit or quota reached.':provider==='openrouter'&&response.status===404?' No eligible free privacy-filtered route.':''))}
  for await(const delta of parseSSE(response.body)){if(signal?.aborted)break;yield delta}
  return;
 }
 if(!env.AI)throw Error('Inference is not configured.');
 const model=options.model||providerModel(env,'cloud');
 const params={messages,stream:true,max_completion_tokens:options.maxTokens||700,temperature:0.75,top_p:0.9,store:false};
 if(model.startsWith('@cf/qwen/'))params.reasoning_effort='low';
 if(model.startsWith('@cf/google/gemma-4'))params.chat_template_kwargs={enable_thinking:false};
 if(model.startsWith('@cf/openai/gpt-oss')){params.reasoning_effort='low';params.max_completion_tokens=Math.max(params.max_completion_tokens,768)}
 const stream=await env.AI.run(model,params);
 if(stream?.getReader){for await(const delta of parseSSE(stream)){if(signal?.aborted)break;yield delta}}
 else {const delta=extractDelta(stream);if(delta&&!signal?.aborted)yield delta}
}
