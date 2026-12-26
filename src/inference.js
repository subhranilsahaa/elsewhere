import {bridgeStub} from './local-bridge.js';
export const MODEL='@cf/qwen/qwen3.8-27b';
export const GROQ_MODEL='qwen/qwen3.8-27b';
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
 if(mode!=='local'){if(env.GROQ_API_KEY)providers.push('groq');if(env.AI)providers.push('cloud')}
 if((mode==='local'||mode==='auto')&&local.online&&!local.busy)providers.push('local');
 return providers;
}
export function providerModel(env,provider,local={}){
 return provider==='groq'?env.GROQ_MODEL||GROQ_MODEL:provider==='local'?local.model||'':provider==='cloud'?env.QWEN_MODEL||MODEL:'';
}
export function cloudSettings(env){return {groqConfigured:!!env.GROQ_API_KEY,groqModel:env.GROQ_MODEL||GROQ_MODEL,cloudModel:env.QWEN_MODEL||MODEL,cloudConfigured:!!env.AI};}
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
  let started=false;
  try{
   for await(const delta of infer(env,messages,signal,{...options,provider})){
    if(signal?.aborted)return;
    if(!started){started=true;yield {provider,model:providerModel(env,provider,choice.local)}}
    yield {delta};
   }
   if(signal?.aborted)return;
   if(started)return;
   throw new Error('Empty reply');
  }catch(e){
   if(started||signal?.aborted)throw e;
   provider=await choice.nextProvider();
   if(!provider)throw new Error('All available inference providers failed.');
  }
 }
}

export function extractDelta(payload){
 if(typeof payload?.choices?.[0]?.delta?.content==='string')return payload.choices[0].delta.content;
 if(typeof payload?.response==='string')return payload.response;
 if(typeof payload?.choices?.[0]?.message?.content==='string')return payload.choices[0].message.content;
 return '';
}
export async function* parseSSE(stream){
 const reader=stream.getReader(), decoder=new TextDecoder();let buffer='';
 try{while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop();for(let line of lines){line=line.trim();if(!line.startsWith('data:'))continue;const data=line.slice(5).trim();if(data==='[DONE]')return;const payload=JSON.parse(data);if(payload.error)throw new Error('Inference service error');const delta=extractDelta(payload);if(delta)yield delta}}}
 finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
export async function* infer(env,messages,signal,options={}){
 if(options.provider==='local'){const stub=bridgeStub(env);if(!stub)throw Error('Local bridge not configured.');const response=await stub.fetch('http://local-bridge/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,maxTokens:options.maxTokens||700}),signal});if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'Local inference unavailable.')}for await(const delta of parseSSE(response.body)){if(signal?.aborted)break;yield delta}return;}

 if(options.provider==='groq'){
  if(!env.GROQ_API_KEY)throw Error('Groq is not configured.');
  const model=env.GROQ_MODEL||GROQ_MODEL;
  const payload={model,messages,stream:true,max_completion_tokens:options.maxTokens||700,temperature:0.75,top_p:0.9};
  // Roleplay needs fast dialogue rather than hidden reasoning tokens. Other models may not support this option.
  if(model===GROQ_MODEL)payload.reasoning_effort='none';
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
 if(!env.AI)throw Error('Inference is not configured.');
 const model=env.QWEN_MODEL||MODEL;
 const params={messages,stream:true,max_completion_tokens:options.maxTokens||700,temperature:0.75,top_p:0.9,reasoning_effort:'low',store:false};
 const stream=await env.AI.run(model,params);
 if(stream?.getReader){for await(const delta of parseSSE(stream)){if(signal?.aborted)break;yield delta}}
 else {const delta=extractDelta(stream);if(delta&&!signal?.aborted)yield delta}
}
