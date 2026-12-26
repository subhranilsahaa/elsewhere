import test from 'node:test';
import assert from 'node:assert/strict';
import {infer,inferWithFallback,providerPlan,providerModel,cloudSettings,GROQ_MODEL,GROQ_QWEN_MODEL,MODEL,GEMINI_MODELS,GEMINI_FLASH_LITE_MODEL,geminiQuotaPlan,OPENROUTER_MODELS,modelChoices,evaluationSelection,groqFailure,groqTransport} from '../src/inference.js';
const env={GROQ_API_KEY:'mock-test-key',AI:{run:async()=>({response:'CF fallback'})}};
const msg=[{role:'user',content:'Hello'}];
const collect=async(iter)=>{const out=[];for await(const event of iter)out.push(event);return out};
const models=routes=>routes.map(x=>x.model||x.provider);
const sse=(payload)=>new Response(payload,{headers:{'Content-Type':'text/event-stream'}});
test('provider selection respects modes and configuration',()=>{
 assert.deepEqual(models(providerPlan(env,'cloud',{online:true})),[MODEL,GROQ_QWEN_MODEL]);
 assert.deepEqual(models(providerPlan(env,'auto',{online:true})),[MODEL,GROQ_QWEN_MODEL,'local']);
 assert.deepEqual(models(providerPlan(env,'local',{online:true})),['local']);
 assert.deepEqual(providerPlan(env,'local',{online:false}),[]);
 assert.deepEqual(models(providerPlan({AI:env.AI},'cloud')),[MODEL]);
 assert.deepEqual(models(providerPlan(env,'auto',{online:true,busy:true})),[MODEL,GROQ_QWEN_MODEL]);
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
  assert.equal(b.model,GROQ_MODEL);assert.equal(b.reasoning_effort,'low');assert.equal(b.include_reasoning,false);assert.equal(b.stream,true);assert.equal(b.max_completion_tokens,768);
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

test('legacy Qwen remains selectable with reasoning disabled',async()=>{
 const answer=await collect(infer(env,msg,undefined,{provider:'groq',model:GROQ_QWEN_MODEL,maxTokens:420,fetch:async(url,init)=>{
  const b=JSON.parse(init.body);assert.equal(b.model,GROQ_QWEN_MODEL);assert.equal(b.reasoning_effort,'none');assert.equal(b.reasoning_format,'hidden');assert.equal(b.max_completion_tokens,420);return sse('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n')
 }}));assert.deepEqual(answer,['Hello']);
});
test('Gemma fallback has provider-compatible parameters and preserves existing override',async()=>{
 const calls=[],config={AI:{run:async(model,b)=>{calls.push({model,b});return {response:'Hi'}}}};
 assert.deepEqual(await collect(infer(config,msg,undefined,{provider:'cloud',maxTokens:420})),['Hi']);
 assert.equal(calls[0].model,MODEL);assert.equal(calls[0].b.max_completion_tokens,420);assert.equal(calls[0].b.reasoning_effort,undefined);
 assert.equal(calls[0].b.chat_template_kwargs.enable_thinking,false);assert.equal(calls[0].b.store,false);
 assert.equal(providerModel({...config,QWEN_MODEL:'legacy'},'cloud'),'legacy');
 assert.equal(providerModel({...config,QWEN_MODEL:'legacy',CLOUDFLARE_MODEL:MODEL},'cloud'),MODEL);
});
test('Gemini, Gemma, Qwen order is default and OpenRouter remains evaluation-only',()=>{
 const config={...env,GEMINI_API_KEY:'gemini-secret-test',OPENROUTER_API_KEY:'router-secret-test'};
 assert.deepEqual(models(providerPlan(config,'cloud')),[GEMINI_MODELS[0],MODEL,GROQ_QWEN_MODEL,GEMINI_FLASH_LITE_MODEL]);
 assert.deepEqual(models(providerPlan(config,'auto',{online:true})),[GEMINI_MODELS[0],MODEL,GROQ_QWEN_MODEL,GEMINI_FLASH_LITE_MODEL,'local']);
 assert.deepEqual(models(providerPlan({GEMINI_API_KEY:'x',OPENROUTER_API_KEY:'y'},'cloud')),[GEMINI_MODELS[0],GEMINI_FLASH_LITE_MODEL]);
 assert.equal(evaluationSelection(config,{},'gemini',GEMINI_MODELS[0]).configured,true);
 assert.equal(evaluationSelection(env,{},'gemini',GEMINI_MODELS[0]).configured,false);
 assert.equal(evaluationSelection(config,{},'openrouter','z-ai/glm-5.3'),null);
 assert.equal(evaluationSelection(config,{},'groq','untrusted-model'),null);
 assert.equal(evaluationSelection(config,{},'auto','bogus'),null);
 assert.ok(!JSON.stringify(modelChoices(config)).includes('secret-test'));
});
test('Gemini uses the official server-side API, exact selected model and visible text only',async()=>{
 const model='gemini-helium',config={GEMINI_API_KEY:'mock-gemini-key'};
 const mock=async(url,init)=>{assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');assert.equal(init.headers.Authorization,'Bearer mock-gemini-key');assert.equal(init.redirect,'manual');const b=JSON.parse(init.body);assert.equal(b.model,model);assert.equal(b.reasoning_effort,'minimal');assert.equal(b.stream,true);assert.ok(b.max_tokens<=768);return sse('data: {"choices":[{"delta":{"reasoning_content":"private"}}]}\n\ndata: {"choices":[{"delta":{"content":"In-world reply"}}]}\n\ndata: [DONE]\n\n')};
 const choice={provider:'gemini',model,nextProvider:async()=>null};
 assert.deepEqual(await collect(inferWithFallback(config,msg,undefined,choice,{fetch:mock,maxTokens:420})),[{provider:'gemini',model},{delta:'In-world reply'}]);
});
test('OpenRouter limits routing to free non-training endpoints and never follows redirects',async()=>{
 const model=OPENROUTER_MODELS[0],config={OPENROUTER_API_KEY:'mock-openrouter-key'};
 const mock=async(url,init)=>{assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');assert.equal(init.headers.Authorization,'Bearer mock-openrouter-key');assert.equal(init.redirect,'manual');const b=JSON.parse(init.body);assert.equal(b.model,model);assert.deepEqual(b.provider,{data_collection:'deny',zdr:true,max_price:{prompt:0,completion:0}});return sse('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n')};
 assert.deepEqual(await collect(infer(config,msg,undefined,{provider:'openrouter',model,fetch:mock})),['Hi']);
 await assert.rejects(()=>collect(infer(config,msg,undefined,{provider:'openrouter',model:'paid/model',fetch:()=>{throw Error('unexpected request')}})),/not configured/);
 await assert.rejects(()=>collect(infer(config,msg,undefined,{provider:'openrouter',model,fetch:async()=>new Response(null,{status:302,headers:{Location:'https://other.invalid'}})})),/HTTP 302/);
});
test('explicit model evaluation never silently substitutes another model',async()=>{
 const choice={provider:'openrouter',model:OPENROUTER_MODELS[0],nextProvider:async()=>null};
 await assert.rejects(()=>collect(inferWithFallback({OPENROUTER_API_KEY:'mock-key'},msg,undefined,choice,{fetch:async()=>new Response('private upstream error',{status:429})})),/HTTP 429/);
});

test('Gemini and Gemma quota fall through to Qwen with actual Groq label',async()=>{
 const used=[],config={...env,GEMINI_API_KEY:'mock-gemini',AI:{run:async(model)=>{used.push(model);throw Error('quota')}}};
 const routes=providerPlan(config,'cloud');
 const choice={route:routes.shift(),nextProvider:async()=>routes.shift()};
 const fetch=async(url,init)=>{const b=JSON.parse(init.body),model=b.model||(url.includes('gemini-3.8-flash:')?'gemini-3.8-flash':'unknown');used.push(model);if(model!==GROQ_QWEN_MODEL)return new Response('quota',{status:429});return sse('data: {"choices":[{"delta":{"content":"In character."}}]}\n\ndata: [DONE]\n\n')};
 assert.deepEqual(await collect(inferWithFallback(config,msg,undefined,choice,{fetch})),[{provider:'groq',model:GROQ_QWEN_MODEL},{delta:'In character.'}]);
 assert.deepEqual(used,[GEMINI_MODELS[0],MODEL,GROQ_QWEN_MODEL]);
 assert.deepEqual(models(providerPlan({...env,GROQ_MODEL:GROQ_QWEN_MODEL},'cloud')),[MODEL,GROQ_QWEN_MODEL]);
});

test('Gemini 3.8 uses native streaming with low thinking, preserved roles and no thought output',async()=>{
 const model='gemini-3.8-flash',messages=[{role:'system',content:'Stay in character.'},{role:'assistant',content:'Hello.'},{role:'user',content:'Who are you?'}];
 const fetch=async(url,init)=>{
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse');
  assert.equal(init.headers['x-goog-api-key'],'test-key');assert.equal(init.redirect,'manual');
  const b=JSON.parse(init.body);assert.equal(b.systemInstruction.parts[0].text,'Stay in character.');
  assert.deepEqual(b.contents.map(x=>x.role),['model','user']);
  assert.deepEqual(b.generationConfig.thinkingConfig,{thinkingLevel:'LOW',includeThoughts:false});
  return sse('data: {"candidates":[{"content":{"parts":[{"text":"hidden", "thought":true},{"text":"Hello"}]}}]}\n\n');
 };
 assert.deepEqual(await collect(infer({GEMINI_API_KEY:'test-key'},messages,undefined,{provider:'gemini',model,fetch})),['Hello']);
});

test('slow Gemini and unavailable Gemma fall back to Qwen without aborting the entire turn',async()=>{
 const config={...env,GEMINI_API_KEY:'mock-gemini',AI:{run:async()=>{throw Error('quota')}}};
 const routes=providerPlan(config,'cloud');
 const choice={route:routes.shift(),nextProvider:async()=>routes.shift()};
 let timeoutObserved=0;
 const fetch=async(url,init)=>{
  if(JSON.parse(init.body).model===GROQ_MODEL)return new Response('quota',{status:429});
  if(url.includes('generativelanguage'))return await new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>{timeoutObserved++;reject(new Error('aborted'))},{once:true}));
  return sse('data: {"choices":[{"delta":{"content":"Qwen reply."}}]}\n\ndata: [DONE]\n\n');
 };
 const caller=new AbortController();
 const result=await collect(inferWithFallback(config,msg,caller.signal,choice,{fetch,firstTextTimeoutMs:5}));
 assert.equal(timeoutObserved,1);assert.equal(caller.signal.aborted,false);
 assert.deepEqual(result,[{provider:'groq',model:GROQ_QWEN_MODEL},{delta:'Qwen reply.'}]);
});

test('Helium, Gemma and Qwen limits switch to Flash-Lite; report exact model and hide thought text',async()=>{
 const calls=[],config={...env,GEMINI_API_KEY:'mock-gemini',AI:{run:async(model)=>{calls.push(model);throw Error('quota')}}};
 const routes=providerPlan(config,'cloud');
 const choice={route:routes.shift(),nextProvider:async()=>routes.shift()};
 const fetch=async(url,init)=>{
  const b=JSON.parse(init.body);calls.push(b.model);
  if(b.model===GROQ_QWEN_MODEL)return new Response('quota',{status:429});
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  if(b.model==='gemini-helium')return new Response('quota',{status:429});
  assert.equal(b.model,GEMINI_FLASH_LITE_MODEL);
  assert.equal(init.headers.Authorization,'Bearer mock-gemini');
  assert.equal(b.reasoning_effort,'minimal');
  return sse('data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\ndata: {"choices":[{"delta":{"content":"Still here."}}]}\n\ndata: [DONE]\n\n');
 };
 assert.deepEqual(await collect(inferWithFallback(config,msg,undefined,choice,{fetch})),[{provider:'gemini',model:GEMINI_FLASH_LITE_MODEL},{delta:'Still here.'}]);
 assert.deepEqual(calls,['gemini-helium',MODEL,GROQ_QWEN_MODEL,GEMINI_FLASH_LITE_MODEL]);
 assert.equal(cloudSettings(config).geminiFallbackModel,GEMINI_FLASH_LITE_MODEL);
 assert.deepEqual(models(providerPlan({...config,GEMINI_MODEL:GEMINI_FLASH_LITE_MODEL},'cloud')),[GEMINI_FLASH_LITE_MODEL,MODEL,GROQ_QWEN_MODEL]);
 assert.equal(cloudSettings({...config,GEMINI_MODEL:GEMINI_FLASH_LITE_MODEL}).geminiFallbackModel,null);
});
test('Flash-Lite uses an independent 500/day and 15/minute budget, shared by chat and evaluation',()=>{
 const primary=geminiQuotaPlan('gemini-helium'),fallback=geminiQuotaPlan(GEMINI_FLASH_LITE_MODEL);
 assert.deepEqual(primary.map(x=>[x.limit,x.seconds]),[[5,60],[20,86400]]);
 assert.deepEqual(fallback.map(x=>[x.limit,x.seconds]),[[15,60],[500,86400]]);
 assert.equal(primary[1].key,'gemini-eval-global');
 assert.equal(fallback[1].key,'gemini-daily:gemini-3.5-flash-lite');
 assert.ok(!primary.some(a=>fallback.some(b=>a.key===b.key)));
});

test('successful first Gemini response does not contact fallback providers',async()=>{
 const cfg={...env,GEMINI_API_KEY:'test'}, routes=providerPlan(cfg,'cloud'),calls=[];
 const choice={route:routes.shift(),nextProvider:async()=>routes.shift()};
 const result=await collect(inferWithFallback(cfg,msg,undefined,choice,{fetch:async(url,init)=>{calls.push(JSON.parse(init.body).model);return sse('data: {"choices":[{"delta":{"content":"In character."}}]}\n\n')}}));
 assert.deepEqual(calls,[GEMINI_MODELS[0]]);assert.deepEqual(result,[{provider:'gemini',model:GEMINI_MODELS[0]},{delta:'In character.'}]);
});
