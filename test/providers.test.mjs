import test from 'node:test';
import assert from 'node:assert/strict';
import {infer,inferWithFallback,providerPlan,providerModel,cloudSettings,GROQ_MODEL,MODEL,groqFailure,groqTransport} from '../src/inference.js';
const env={GROQ_API_KEY:'mock-test-key',AI:{run:async()=>({response:'CF fallback'})}};
const msg=[{role:'user',content:'Hello'}];
const collect=async(iter)=>{const out=[];for await(const event of iter)out.push(event);return out};
const sse=(payload)=>new Response(payload,{headers:{'Content-Type':'text/event-stream'}});
test('provider selection respects modes and configuration',()=>{
 assert.deepEqual(providerPlan(env,'cloud',{online:true}),['groq','cloud']);
 assert.deepEqual(providerPlan(env,'auto',{online:true}),['groq','cloud','local']);
 assert.deepEqual(providerPlan(env,'local',{online:true}),['local']);
 assert.deepEqual(providerPlan(env,'local',{online:false}),[]);
 assert.deepEqual(providerPlan({AI:env.AI},'cloud'),['cloud']);
 assert.deepEqual(providerPlan(env,'auto',{online:true,busy:true}),['groq','cloud']);
 assert.equal(providerModel(env,'groq'),GROQ_MODEL);
 assert.equal(cloudSettings(env).groqConfigured,true);
 assert.ok(!JSON.stringify(cloudSettings(env)).includes(env.GROQ_API_KEY));
});
test('Groq uses server-side authorization, chat stream and dialogue-efficient setting',async()=>{
 const mock=async(url,init)=>{
  assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(init.headers.Authorization,'Bearer mock-test-key');
  assert.equal(init.redirect,'manual');
  const b=JSON.parse(init.body);
  assert.equal(b.model,GROQ_MODEL);assert.equal(b.reasoning_effort,'none');assert.equal(b.stream,true);assert.equal(b.max_completion_tokens,700);
  return sse('data: {"choices":[{"delta":{"reasoning":"hidden"}}]}\n\ndata: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n');
 };
 assert.deepEqual(await collect(infer(env,msg,undefined,{provider:'groq',fetch:mock})),['Hi']);
});
test('Groq rate limit falls back before emitting text with actual provider label',async()=>{
 let count=0;
 const choice={provider:'groq',local:{},nextProvider:async()=>{count++;return 'cloud'}};
 const events=await collect(inferWithFallback(env,msg,undefined,choice,{fetch:async()=>new Response('secret diagnostic',{status:429})}));
 assert.deepEqual(events,[{provider:'cloud',model:MODEL},{delta:'CF fallback'}]);assert.equal(count,1);
});
test('a partial Groq stream never restarts on fallback',async()=>{
 let count=0;
 const choice={provider:'groq',local:{},nextProvider:async()=>{count++;return 'cloud'}};
 const iter=inferWithFallback(env,msg,undefined,choice,{fetch:async()=>sse('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: {"error":"failed"}\n\n')});
 assert.deepEqual((await iter.next()).value,{provider:'groq',model:GROQ_MODEL});
 assert.deepEqual((await iter.next()).value,{delta:'Hello'});
 await assert.rejects(()=>iter.next());assert.equal(count,0);
});
test('an empty provider retries, and custom models omit model-specific settings',async()=>{
 let count=0;
 const choice={provider:'groq',local:{},nextProvider:async()=>{count++;return 'cloud'}};
 const events=await collect(inferWithFallback({...env,GROQ_MODEL:'custom'},msg,undefined,choice,{fetch:async(url,init)=>{const b=JSON.parse(init.body);assert.equal(b.model,'custom');assert.equal(b.reasoning_effort,undefined);return sse('data: [DONE]\n\n')}}));
 assert.equal(count,1);assert.equal(events[0].provider,'cloud');
});

test('diagnostics classify provider errors without revealing upstream message or credentials',()=>{
 assert.match(groqFailure(401,{error:{message:'private token secret'}}),/API key/);
 assert.match(groqFailure(404,{}),/model is unavailable/);
 assert.match(groqFailure(400,{error:{message:'invalid reasoning_effort'}}),/reasoning setting/);
 assert.match(groqFailure(429,{}),/quota/);
 assert.ok(!groqFailure(400,{error:{message:'private token secret'}}).includes('secret'));
});

test('optional gateway uses both credentials only on the validated Cloudflare provider endpoint, without logging or cache',()=>{
 const url='https://gateway.ai.cloudflare.com/v1/'+'a'.repeat(32)+'/elsewhere-groq/groq/chat/completions';
 const r=groqTransport({...env,GROQ_GATEWAY_URL:url,GROQ_GATEWAY_TOKEN:'mock-gateway-token'});
 assert.equal(r.url,url);
 assert.equal(r.headers.Authorization,'Bearer mock-test-key');
 assert.equal(r.headers['cf-aig-authorization'],'Bearer mock-gateway-token');
 assert.equal(r.headers['cf-aig-collect-log'],'false');
 assert.equal(r.headers['cf-aig-collect-log-payload'],'false');
 assert.equal(r.headers['cf-aig-skip-cache'],'true');
 assert.throws(()=>groqTransport({...env,GROQ_GATEWAY_URL:'https://evil.invalid/',GROQ_GATEWAY_TOKEN:'mock-gateway-token'}));
 assert.throws(()=>groqTransport({...env,GROQ_GATEWAY_URL:url}));
});

test('direct transport wins; gateway only retries on pre-response network error, not a Groq rate limit',async()=>{
 const url='https://gateway.ai.cloudflare.com/v1/'+'a'.repeat(32)+'/elsewhere-groq/groq/chat/completions';
 const config={...env,GROQ_GATEWAY_URL:url,GROQ_GATEWAY_TOKEN:'mock-gateway-token'};
 const calls=[],routes=[];
 const mock=async(u,init)=>{calls.push(u);assert.equal(init.redirect,'manual');if(u.includes('api.groq.com'))throw new TypeError('network');return sse('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n')};
 assert.deepEqual(await collect(infer(config,msg,undefined,{provider:'groq',fetch:mock,onTransport:t=>routes.push(t)})),['OK']);
 assert.equal(calls.length,2);assert.deepEqual(routes,['gateway']);
 let count=0;await assert.rejects(()=>collect(infer(config,msg,undefined,{provider:'groq',fetch:async()=>{count++;return new Response('limited',{status:429})}})),/rate limit/);assert.equal(count,1);
});
test('redirect responses fail closed without forwarding credentials',async()=>{
 let n=0;await assert.rejects(()=>collect(infer(env,msg,undefined,{provider:'groq',fetch:async()=>{n++;return new Response(null,{status:302,headers:{Location:'https://other.invalid'}})}})),/unexpected redirect/);assert.equal(n,1);
});
