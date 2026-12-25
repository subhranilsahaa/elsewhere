import {bridgeStub} from './local-bridge.js';
export const MODEL='@cf/qwen/qwen3.8-27b';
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

 if(!env.AI)throw Error('Inference is not configured.');
 const model=env.QWEN_MODEL||MODEL;
 const params={messages,stream:true,max_completion_tokens:options.maxTokens||700,temperature:0.75,top_p:0.9,reasoning_effort:'low',store:false};
 const stream=await env.AI.run(model,params);
 if(stream?.getReader){for await(const delta of parseSSE(stream)){if(signal?.aborted)break;yield delta}}
 else {const delta=extractDelta(stream);if(delta&&!signal?.aborted)yield delta}
}
