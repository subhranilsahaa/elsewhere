import test from 'node:test';
import assert from 'node:assert/strict';
import {MODEL,GROQ_MODEL,GROQ_QWEN_MODEL,GEMINI_FLASH_LITE_MODEL,defaultRouting,routingState,providerPlan,validateRouting} from '../src/model-routing.js';
import {inferWithFallback} from '../src/inference.js';
import {LocalBridge,localStatus} from '../src/local-bridge.js';
import {moveEnabled,toggleModel,renderPriorityRows,prioritySummary} from '../public/model-priority.js';
const env={GEMINI_API_KEY:'test-gemini',GROQ_API_KEY:'test-groq',AI:{run:async()=>({response:'Gemma reply'})},OPENROUTER_API_KEY:'test-private'};
const ids=rs=>rs.map(x=>x.id);
const primary='gemini:gemini-helium',gemma='cloud:'+MODEL,qwen='groq:'+GROQ_QWEN_MODEL,gpt='groq:'+GROQ_MODEL,lite='gemini:'+GEMINI_FLASH_LITE_MODEL;
test('default live chain is Gemini, Gemma, Qwen, Flash-Lite; GPT and OpenRouter are not active',()=>{
 assert.deepEqual(ids(providerPlan(env,'cloud')),[primary,gemma,qwen,lite]);
 assert.deepEqual(ids(providerPlan(env,'auto',{online:true})),[primary,gemma,qwen,lite,'local']);
 assert.deepEqual(ids(providerPlan(env,'local',{online:true})),['local']);
 assert.equal(routingState(env).entries.find(x=>x.id===gpt).enabled,false);
 assert.ok(!JSON.stringify(routingState(env)).includes('test-groq'));
 assert.ok(!routingState(env).entries.some(x=>x.provider==='openrouter'));
});
test('GUI ordering, enabling, disabling and persistence produce exact model-specific fallback routes',()=>{
 const defaults=defaultRouting(env),onlyQwen=defaults.map(x=>({...x,enabled:x.id===qwen}));
 const custom=moveEnabled(toggleModel(toggleModel(onlyQwen,gemma,true),primary,true),primary,-1);
 const saved={revision:2,entries:validateRouting(env,{},custom)};
 assert.deepEqual(ids(providerPlan(env,'cloud',{routing:saved})),[qwen,primary,gemma]);
 assert.deepEqual(ids(providerPlan(env,'cloud',{routing:{revision:1,entries:onlyQwen}})),[qwen]);
 assert.deepEqual(ids(providerPlan({...env,GROQ_API_KEY:null},'cloud',{routing:{revision:1,entries:onlyQwen}})),[]);
 assert.deepEqual(providerPlan(env,'cloud',{routingUnavailable:true}),[]);
 assert.deepEqual(providerPlan(env,'cloud',{routing:{revision:1,entries:null}}),[]);
});
test('arbitrary, duplicate and all-disabled models are rejected, including evaluation-only OpenRouter',()=>{
 const defaults=defaultRouting(env);
 assert.throws(()=>validateRouting(env,{},defaults.map(x=>({...x,enabled:false}))),/Enable at least one/);
 assert.throws(()=>validateRouting(env,{},[{id:'openrouter:paid/model',enabled:true},...defaults.slice(1)]),/Invalid/);
 assert.throws(()=>validateRouting(env,{},[defaults[1],...defaults.slice(1)]),/duplicate/);
 assert.throws(()=>validateRouting(env,{},defaults.slice(1)),/changed/);
});
test('same-provider model reordering respects the exact IDs and skips disabled models',async()=>{
 const entries=defaultRouting(env).map(x=>({...x,enabled:[gpt,qwen].includes(x.id)}));
 const order=moveEnabled(entries,gpt,-1);
 const routes=providerPlan(env,'cloud',{routing:{revision:1,entries:order}});
 const seen=[];
 const fetch=async(url,init)=>{const model=JSON.parse(init.body).model;seen.push(model);if(model===GROQ_MODEL)return new Response('quota',{status:429});return new Response('data: {"choices":[{"delta":{"content":"Qwen reply"}}]}\n\ndata: [DONE]\n\n')};
 const events=[];for await(const x of inferWithFallback(env,[{role:'user',content:'Hi'}],undefined,{route:routes.shift(),nextProvider:async()=>routes.shift()},{fetch}))events.push(x);
 assert.deepEqual(seen,[GROQ_MODEL,GROQ_QWEN_MODEL]);
 assert.deepEqual(events,[{provider:'groq',model:GROQ_QWEN_MODEL},{delta:'Qwen reply'}]);
});
test('first Gemini failure actually invokes Gemma before Qwen',async()=>{
 const routes=providerPlan(env,'cloud'),seen=[];
 const config={...env,AI:{run:async model=>{seen.push(model);return {response:'Gemma reply'}}}};
 const events=[];for await(const x of inferWithFallback(config,[{role:'user',content:'Hello'}],undefined,{route:routes.shift(),nextProvider:async()=>routes.shift()},{fetch:async(url,init)=>{seen.push(JSON.parse(init.body).model);return new Response('quota',{status:429})}}))events.push(x);
 assert.deepEqual(seen,['gemini-helium',MODEL]);assert.deepEqual(events,[{provider:'cloud',model:MODEL},{delta:'Gemma reply'}]);
});
class Storage {
 values=new Map();queue=Promise.resolve();
 async get(k){return structuredClone(this.values.get(k))}
 async put(k,v){this.values.set(k,structuredClone(v))}
 transaction(fn){const p=this.queue.then(()=>fn(this));this.queue=p.catch(()=>{});return p}
}
test('Durable Object settings persist, survive reload and reject stale concurrent updates',async()=>{
 const storage=new Storage(),ctx={storage,getWebSockets:()=>[]};
 const bridge=new LocalBridge(ctx,env);
 const entries=moveEnabled(defaultRouting(env),qwen,-1);
 const send=(revision=0,data=entries)=>bridge.fetch(new Request('http://local-bridge/model-routing',{method:'PUT',body:JSON.stringify({revision,entries:data})}));
 const first=await send();assert.equal(first.status,200);
 const saved=await first.json();assert.equal(saved.revision,1);assert.deepEqual(saved.entries.filter(x=>x.enabled).slice(0,3).map(x=>x.id),[primary,qwen,gemma]);
 assert.equal((await send()).status,409);
 assert.equal((await send(1,entries.map(x=>({...x,enabled:false})))).status,400);
 const reloaded=new LocalBridge(ctx,env),status=await (await reloaded.fetch(new Request('http://local-bridge/status'))).json();
 assert.deepEqual(ids(providerPlan(env,'cloud',status)),[primary,qwen,gemma,lite]);
 assert.equal((await localStatus({LOCAL_BRIDGE:{idFromName:x=>x,get:()=>({fetch:async()=>{throw Error('offline')}})}})).routingUnavailable,true);
});
test('GUI renders accessible ranks, model-specific controls and disabled list without leaked keys',()=>{
 const s=routingState(env),markup=renderPriorityRows(s.entries);
 assert.match(markup,/Move Gemini · Helium up/);
 assert.match(markup,/Enable GPT-OSS 120B/);
 assert.match(markup,/Disable Gemma 4 26B/);
 assert.match(prioritySummary(s),/Gemini · Helium → Gemma 4 26B → Qwen 3.8 27B/);
 assert.doesNotMatch(markup,/test-groq/);
});
