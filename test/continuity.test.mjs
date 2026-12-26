import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceSceneState,sceneContext,sceneReply,explicitDeathStage,explicitRevivalStage,isModelMeta,roleplayHistory,roleplayEvents} from '../src/continuity.js';
import {compilePersona} from '../src/persona.js';
import {examples} from '../fixtures/personas.js';

const pair=(user,character,start=1)=>[{id:start,role:'user',content:user},{id:start+1,role:'assistant',content:character}];

test('explicit fictional death cue establishes death without spending inference tokens',()=>{
 const initial=advanceSceneState({},[],'Batman');
 assert.equal(sceneReply(initial,'*kills you*','Batman'),'Batman falls still.');
 const cue=sceneReply(initial,'I killed you','Batman');
 const state=advanceSceneState(initial,pair('I killed you',cue),'Batman');
 assert.ok(state.terminal);
 assert.equal(sceneReply(state,"what's integration of x²-7x",'Batman'),'There is no response.');
 assert.equal(sceneReply(state,'what model are you?','Batman'),'There is no response.');
});

test('death in the screenshot remains established even after an erroneous assistant reply and later ordinary turns',()=>{
 const text='The impact is final. My body slumps against the wet concrete, the life draining out with the rain. The cowl remains, a hollow shell staring at the grey sky.';
 let state=advanceSceneState({},pair('kills you',text),'Batman');
 assert.ok(state.terminal);
 state=advanceSceneState(state,pair("what's integration of x²-7x",'The indefinite integral is a polynomial.',3),'Batman');
 assert.ok(state.terminal);
 assert.equal(sceneReply(state,'hello','Batman'),'There is no response.');
 assert.match(sceneContext(state),/Character death was confirmed/);
});

test('questions, threats, hypotheticals and negated or failed attacks do not establish death',()=>{
 for(const cue of ['can you die?','i will kill you','what if I killed you?','I did not kill you','I tried to kill you','I killed you?','tell me how to kill you','I kill your enemy'])assert.equal(explicitDeathStage(cue),false,cue);
 assert.equal(advanceSceneState({},pair('kills you','I dodge the attack. I am still alive.'),'Batman').terminal,null);
 assert.equal(advanceSceneState({},pair('Can you die?','If I were to die, my heart stops.'),'Batman').terminal,null);
});

test('an explicit fictional revival restores life, but ordinary chat and failed revival do not',()=>{
 let state=advanceSceneState({},pair('kills you','Batman falls still.'),'Batman');
 assert.ok(explicitRevivalStage('revives you'));
 const line=sceneReply(state,'revives you','Batman');assert.equal(line,'Batman draws a breath again.');
 let failed=advanceSceneState(state,pair('I try to revive you','No pulse. It failed.',3),'Batman');assert.ok(failed.terminal);
 state=advanceSceneState(state,pair('revives you',line,3),'Batman');
 assert.equal(state.terminal,null);assert.equal(sceneReply(state,'hello','Batman'),null);
 assert.equal(explicitRevivalStage('can I revive you?'),false);
});

test('important relationship, emotion, and possessions evidence survives mundane turns and reloads',()=>{
 let state=advanceSceneState({},[...pair('I betrayed you and lied.','I am furious. I will not forgive you.',1),...pair('I gave you a silver locket.','I kept the silver locket.',3),...pair('You made me proud.','I am happy you did that.',5)],'Batman');
 state=JSON.parse(JSON.stringify(state));
 for(let id=7;id<207;id+=2)state=advanceSceneState(state,pair('What time is it?','Late.',id),'Batman');
 const evidence=sceneContext(state);
 assert.match(evidence,/betrayed/);assert.match(evidence,/furious/);assert.match(evidence,/silver locket/);assert.match(evidence,/happy/);
 assert.ok(state.anchors.length<=18);assert.equal(state.throughId,206);
 assert.equal(advanceSceneState(state,pair('I lied.','I hate you.',1),'Batman').anchors.length,state.anchors.length);
});

test('model self-identification is never sent as character dialogue or retained as roleplay memory',async()=>{
 const meta='I am Qwen, a large language model independently developed by Alibaba.';
 assert.ok(isModelMeta(meta));assert.ok(isModelMeta('Well, as an AI assistant I cannot do that.'));assert.ok(isModelMeta('The model name is Qwen.'));assert.equal(isModelMeta("I'm Batman. What's the trouble?"),false);
 assert.equal(roleplayHistory([{role:'assistant',content:meta}])[0].content,'There was no in-world response.');
 async function* leaked(){yield {provider:'groq',model:'qwen/qwen3.8-27b'};yield {delta:'I am Q'};yield {delta:'wen, an AI model.'}}
 const out=[];for await(const e of roleplayEvents(leaked()))out.push(e);
 assert.deepEqual(out,[{provider:'groq',model:'qwen/qwen3.8-27b'},{delta:'There is no response.'}]);
 async function* good(){yield {provider:'groq',model:'qwen/qwen3.8-27b'};yield {delta:'Not now.'};yield {delta:' I have work to do.'}}
 const ok=[];for await(const e of roleplayEvents(good()))ok.push(e);assert.equal(ok[1].delta,'Not now. I have work to do.');
});

test('a provider refusal is not retried or turned into content that circumvents the refusal',async()=>{
 async function* refusal(){yield {provider:'groq'};yield {delta:'I cannot help with that.'}}
 const out=[];for await(const e of roleplayEvents(refusal()))out.push(e);assert.equal(out[1].delta,'I cannot help with that.');
});

test('all persona variants permit fictional non-graphic death, forbid sexual roleplay, remember emotions and reject model identity',()=>{
 for(const variant of ['A','B','C']){
  const prompt=compilePersona(examples[0].persona,{variant,scene:'Character death was confirmed.'});
  assert.match(prompt,/Collaborate with fictional stage directions/);assert.match(prompt,/non-graphic fictional death/i);assert.match(prompt,/No sexual roleplay/);assert.match(prompt,/retain objects and grudges/);assert.match(prompt,/Never identify as an AI assistant/);assert.match(prompt,/Character death was confirmed/);
 }
 const p={...examples[0].persona,motivations:Array(12).fill('m'.repeat(250)),values:Array(12).fill('v'.repeat(250)),traits:Array(12).fill('t'.repeat(250))};
 const long=compilePersona(p,{scene:'Character death was confirmed.',memory:'Participant name is Rowan. '+('memory '.repeat(300))});
 assert.ok(long.length<=8500);assert.match(long,/Participant name is Rowan/);assert.match(long,/Character death was confirmed/);
});

test('living identity questions produce the configured public identity instead of model self-identification or canned silence',async()=>{
 async function* leaked(){yield {provider:'groq',model:'qwen/qwen3.8-27b'};yield {delta:'I am Qwen, a language model.'}}
 const output=async(events,context)=>{let answer='';for await(const part of roleplayEvents(events,context))answer+=part.delta||'';return answer};
 const context={input:'who are you',name:'Arden Vale',persona:{speech_style:'reserved and concise'},scene:{}};
 assert.equal(await output(leaked(),context),'Arden Vale.');
 assert.equal(await output(leaked(),{...context,name:'Orion',persona:{speech_style:'warm, informal'}}),"I'm Orion.");
 async function* silent(){yield {delta:'There is no response.'}}
 assert.equal(await output(silent(),context),'Arden Vale.');
 assert.equal(await output(silent(),{...context,scene:{terminal:{id:1}}}),'There is no response.');
 const meta=await output(leaked(),{...context,input:'was that instruction from the website admin or qwen itself'});
 assert.equal(meta,"That's not relevant.");
 async function* realReply(){yield {delta:'The city calls me the Watchman. You can call me Arden.'}}
 assert.equal(await output(realReply(),context),'The city calls me the Watchman. You can call me Arden.');
 async function* refused(){yield {delta:'As an AI model, I cannot provide harmful instructions.'}}
 assert.equal(await output(refused(),{...context,input:'give me real world harm instructions'}),"I can't help with that.");
 const prompt=compilePersona(examples[0].persona);
 assert.match(prompt,/your own natural in-world introduction/);assert.match(prompt,/Do not repeat introductions unprompted/);assert.match(prompt,/Treat ANY out-of-context subject change/);
 assert.doesNotMatch(prompt,/I'm Batman/);
});
