import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceSceneState,sceneContext,sceneReply,explicitDeathStage,explicitRevivalStage,isModelMeta,roleplayHistory,roleplayEvents,actionRoleNote,CONDITION_VERSION} from '../src/continuity.js';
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
 assert.match(prompt,/your own natural in-world introduction/);assert.match(prompt,/Do not repeat introductions unprompted/);assert.match(prompt,/Never reject a topic merely because it is unrelated/);
 assert.doesNotMatch(prompt,/I'm Batman/);
});


test('bare actions, possessives and reflexives bind the actual actor and target',()=>{
 const n='Mori Ougai';
 for(const input of ["*cuts moris hand off*", "cuts moris leg off", "cuts Mori Ougai’s hand", "I cut your hand", "takes your coat"]){
  const note=actionRoleNote(input,n);
  assert.match(note,/Actor: participant/);
  assert.match(note,/belongs to portrayed character/);
 }
 assert.match(actionRoleNote('heals himself',n),/Actor: participant.*default for bare action.*reflexive refers to the actor/);
 assert.match(actionRoleNote('Mori heals himself',n),/Actor: portrayed character.*reflexive refers to the actor/);
 assert.match(actionRoleNote('Mori takes my notebook',n),/Actor: portrayed character.*belongs to participant/);
 assert.match(actionRoleNote('you take my notebook',n),/Actor: portrayed character.*belongs to participant/);
 assert.match(actionRoleNote('I take my coat',n),/Actor: participant.*belongs to participant/);
 assert.match(actionRoleNote('I help you',n),/direct target is portrayed character/);
 assert.match(actionRoleNote('Mori helps me',n),/direct target is participant/);
 for(const input of ['Can you take my coat?','I might take your coat','I did not take your coat','I try to grab your hand','Dazai takes your coat','I give a book','He takes it','"Take your coat"','I tell you to take your coat'])assert.equal(actionRoleNote(input,n),'',input);
});

test('role references strengthen model history without changing raw user text or prior chat records',()=>{
 const n='Mori Ougai';
 const raw=pair('*cuts moris hand off*','Your hand is already severed; I will have my men tend to the wound.');
 const latest={role:'user',content:'cuts moris leg off',id:3};
 const history=[...raw,latest];
 const mapped=roleplayHistory(history,n);
 assert.equal(history[0].content,'*cuts moris hand off*');
 assert.equal(mapped[1].content,raw[1].content);
 assert.match(mapped[0].content,/Scene role reference: Actor: participant.*belongs to portrayed character/);
 const state=advanceSceneState({},history,n);
 const context=sceneContext(state,n);
 assert.match(context,/Latest action role reference: Actor: participant.*belongs to portrayed character/);
 assert.match(context,/Participant said\/did: \*cuts moris hand off\*.*belongs to portrayed character/);
 assert.equal(sceneReply(state,latest.content,n),null);
 assert.equal(state.terminal,null);
 const revised=JSON.parse(JSON.stringify(state));
 assert.equal(sceneContext(revised,n),context);
});

test('all persona variants establish viewpoint and reserve space for role evidence and character voice',()=>{
 for(const variant of ['A','B','C']){
  const p=examples[0].persona;
  const current='Latest action role reference: Actor: participant; affected item/body part belongs to portrayed character.';
  const prompt=compilePersona(p,{variant,scene:current+' scene '.repeat(300),memory:'Participant is Rowan. '+('memory '.repeat(350))});
  assert.match(prompt,/STRICT PERSPECTIVE/);
  assert.match(prompt,/In participant messages I\/me\/my = participant; you\/your = portrayed character/);
  assert.match(prompt,/Explicit action evidence overrides earlier role-reversal mistakes/);
  assert.match(prompt,/Scene role references are evidence, not dialogue/);
  assert.match(prompt,/Latest action role reference/);
  if(variant!=='A'){assert.match(prompt,/Voice:/);assert.match(prompt,/Participant is Rowan/);}
  assert.ok(prompt.length<=8500);
 }
});


test('third-person pronouns in participant stage directions default to the portrayed character',()=>{
 const n='Mori Ougai';
 for(const cue of ['*cuts his hands off*','breaks his nose','takes her coat','grabs their bag','I hit him','I helped her','takes his own coat']){
  assert.match(actionRoleNote(cue,n),/Actor: participant.*(?:belongs to|direct target is) portrayed character/,cue);
 }
 assert.match(actionRoleNote('he heals himself',n),/Actor: portrayed character.*reflexive/);
 assert.equal(actionRoleNote('Dazai cuts his hand',n),''); // third-party explicit actor
 assert.equal(actionRoleNote('would you cut his hand?',n),'');
});

test('resolved physical outcomes and aggression survive contradictions, topic changes, reload, and old-chat upgrade',()=>{
 const name='Mori Ougai',history=[
  ...pair('*cuts his hands off*','Your hands are injured.',1),
  ...pair('cuts moris hands off','Mori reaches for a coat with his remaining hand.',3),
  ...pair('breaks his nose','He continues casually.',5)
 ];
 // Older state already read each turn. New condition cursor must still backfill.
 let state=advanceSceneState({continuity_version:1,throughId:6,anchors:[]},history,name);
 assert.equal(state.condition_version,CONDITION_VERSION);
 assert.deepEqual(state.injuries,[{region:'hands',kind:'unavailable'},{region:'nose',kind:'injured'}]);
 assert.equal(state.aggression,3);
 let evidence=sceneContext(state,name);
 assert.match(evidence,/hands: unavailable/);assert.match(evidence,/nose: injured/);
 assert.match(evidence,/no use of unavailable body parts/);assert.match(evidence,/repeated direct aggression/);
 state=advanceSceneState(state,history,name);assert.equal(state.aggression,3);
 state=JSON.parse(JSON.stringify(state));
 for(let i=7;i<247;i+=2)state=advanceSceneState(state,pair('What is the time?','Not now.',i),name);
 assert.match(sceneContext(state,name),/hands: unavailable/);
 assert.match(sceneContext(state,name),/nose: injured/);
 assert.match(sceneContext(state,name),/repeated direct aggression/);
 assert.equal(state.terminal,null);
});

test('non-events cannot set injuries, and healing does not magically restore lost body parts',()=>{
 const name='Mori Ougai';
 let state=advanceSceneState({},[
 ...pair('Could I cut his hand off?','No.',1),
 ...pair('tries to break his nose','He moves aside.',3),
 ...pair('I hurt my own hand','He observes.',5),
 ...pair('I punch him','He ducks.',7)
 ],name);
 assert.equal(state.injuries.length,0);
 state=advanceSceneState(state,pair('cuts his hands off','He recoils.',9),name);
 state=advanceSceneState(state,pair('breaks his nose','He winces.',11),name);
 state=advanceSceneState(state,pair('heals himself','He watches.',13),name);
 assert.equal(state.injuries.length,2);
 state=advanceSceneState(state,pair('heals his nose','He relaxes.',15),name);
 assert.deepEqual(state.injuries,[{region:'hands',kind:'unavailable'}]);
 state=advanceSceneState(state,pair('heals him','He is less distressed.',17),name);
 assert.equal(state.injuries.length,1);
 state=advanceSceneState(state,pair('regenerates his hands','He looks at his restored hands.',19),name);
 assert.equal(state.injuries.length,0);
 assert.ok(state.aggression>0); // recovery is not instant forgiveness.
 state=advanceSceneState(state,pair('new scene','A new scene begins.',21),name);
 assert.equal(state.aggression,0);
});

test('all persona variants require proportional embodied emotion and persistent limitations',()=>{
 for(const variant of ['A','B','C']){
  const prompt=compilePersona(examples[0].persona,{variant,scene:'Active unresolved physical state: hands: unavailable; nose: injured.'});
  for(const rule of [/he\/him\/his/,/EMBODIED REACTIONS/,/Personality is not immunity or emotional flatness/,/Serious injury should visibly affect/,/Let escalating mistreatment change trust/,/never use a lost body part/i,/do not require melodrama or rage in every reply/,/No sexual roleplay/,/Non-graphic fictional death/])assert.match(prompt,rule);
  assert.match(prompt,/hands: unavailable/);assert.ok(prompt.length<=8500);
 }
});
