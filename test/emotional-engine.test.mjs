import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceSceneState,sceneContext,sceneReply} from '../src/continuity.js';
import {activeSceneHistory,isFreshScene,turnDirection,EMOTION_VERSION} from '../src/emotional-engine.js';
import {compilePersona} from '../src/persona.js';
import {examples} from '../fixtures/personas.js';
const pair=(u,a,id=1)=>[{id,role:'user',content:u},{id:id+1,role:'assistant',content:a}];
const name='Mori Ougai';

test('different social bids have flexible guidance and direct relevance, not blanket dismissal',()=>{
 for(const [text,part] of [
  ['hey, how are you?',/Social opening/],
  ['what is your favorite food?',/engage with its actual subject/],
  ["let's talk about music",/Invitation or pivot/],
  ['what if we were in space?',/Invitation or pivot/],
  ['three days later',/Invitation or pivot/],
  ["you're an idiot",/Direct provocation/],
  ['new scene: a quiet café',/Explicit fresh scene/]
 ])assert.match(turnDirection(text),part,text);
 for(const {persona} of examples)for(const variant of ['A','B','C']){
  const p=compilePersona(persona,{variant,input:'Could we play a game?'});
  for(const rule of [/Reserve is not disinterest/,/Never reject a topic merely because it is unrelated/,/Do not laugh off severe harm or forgive simply to keep chatting/,/profession-themed metaphor/,/own motives, values, knowledge, mood and goals/,/No sexual roleplay/])assert.match(p,rule);
  assert.doesNotMatch(p,/Treat ANY out-of-context/);
 }
});
test('affect derives from the character, not participant emotion, or hypothetical and negated statements',()=>{
 let state=advanceSceneState({},pair('I feel sad.','You are sad. I am not angry. If I were afraid, I would leave.'),name);
 assert.ok(state.emotion.relationship.disclosure);
 assert.equal(state.emotion.affect.length,0);
 state=advanceSceneState(state,pair('Thank you.','Mori smiles. I am delighted.',3),name);
 assert.ok(state.emotion.relationship.warmth);
 assert.ok(state.emotion.affect.some(x=>x.kind==='joy'));
 state=advanceSceneState(state,pair('I betrayed you.','He recoils. I am furious.',5),name);
 assert.ok(state.emotion.affect.some(x=>x.kind==='distress'));
 assert.ok(state.emotion.affect.some(x=>x.kind==='anger'));
 assert.ok(state.emotion.relationship.conflict);
 assert.match(sceneContext(state,name),/Recent character-expressed affect/);
});
test('apology is not forgiveness; old conflicting relationship evidence persists but short-lived affect expires',()=>{
 let state=advanceSceneState({},[...pair('I betrayed you.','I am angry.'),...pair('Sorry. Can we forget what happened?','I need time.',3)],name);
 assert.equal(state.emotion.version,EMOTION_VERSION);
 assert.match(sceneContext(state,name),/attempted repair \(not forgiveness\)/);
 assert.match(sceneContext(state,name),/tension\/mistreatment/);
 for(let id=5;id<225;id+=2)state=advanceSceneState(JSON.parse(JSON.stringify(state)),pair('What time is it?','Late.',id),name);
 assert.ok(state.emotion.relationship.conflict);
 assert.ok(state.emotion.relationship.repair);
 assert.doesNotMatch(sceneContext(state,name),/Recent character-expressed affect/);
 assert.ok(state.emotion.affect.length<=4);
 assert.equal(state.emotion.throughId,224);
});
test('an acute fictional action retains correct ownership and grounds reaction ahead of banter',()=>{
 const initial=advanceSceneState({},[{id:1,role:'user',content:'cuts his hands off'}],name);
 const context=sceneContext(initial,name);
 assert.match(context,/Immediate provocation or fictional harm/);
 assert.match(context,/hands: unavailable/);
 assert.match(context,/tension\/mistreatment/);
 assert.match(context,/affected item\/body part belongs to portrayed character/);
 assert.equal(sceneReply(initial,'what do you think about music?',name),null);
});
test('a clear fresh scene resets timeline state, including death, without modifying original messages',()=>{
 let state=advanceSceneState({},[...pair('cuts his hands off','I am furious.'),...pair('kills you',name+' falls still.',3)],name);
 assert.ok(state.terminal);
 assert.equal(sceneReply(state,'what is your name?',name),'There is no response.');
 assert.equal(sceneReply(state,'new scene: a quiet café',name),null);
 const reset={id:5,role:'user',content:'new scene: a quiet café'};
 const history=[...pair('kills you',name+' falls still.',3),reset];
 state=advanceSceneState(state,[reset],name);
 assert.equal(state.terminal,null);assert.deepEqual(state.injuries,[]);
 assert.equal(state.aggression,0);assert.equal(state.anchors.length,0);
 assert.deepEqual(state.emotion.relationship,{});assert.deepEqual(state.emotion.affect,[]);
 assert.equal(state.freshFromId,5);
 assert.deepEqual(activeSceneHistory(history),[reset]);
 assert.equal(history.length,3);
 assert.equal(isFreshScene("what if we start a new scene?"),false);
 assert.equal(isFreshScene("let's go to a quiet café"),false);
});
test('legacy conversation backfill is idempotent and preserves physical evidence',()=>{
 const history=pair('I betrayed you.','I am furious.');
 const previous={continuity_version:1,throughId:2,condition_version:1,conditionThroughId:2,injuries:[{region:'hands',kind:'unavailable'}],aggression:1};
 const state=advanceSceneState(previous,history,name);
 assert.equal(state.emotion.version,EMOTION_VERSION);
 assert.ok(state.emotion.relationship.conflict);
 assert.deepEqual(state.injuries,previous.injuries);
 assert.deepEqual(advanceSceneState(state,history,name).emotion,state.emotion);
});
test('all providers use a bounded core with character-specific voice and rich scene evidence',()=>{
 const scene=sceneContext(advanceSceneState({},pair('I betrayed you.','I am furious.'),name),name);
 const outputs=examples.map(({persona})=>compilePersona(persona,{input:"let's talk about music",scene,memory:'A remembered detail. '.repeat(100)}));
 assert.notEqual(outputs[0],outputs[1]);
 for(const s of outputs){assert.ok(s.length<=8500);assert.match(s,/Voice:/);assert.match(s,/tension\/mistreatment/);assert.match(s,/A remembered detail/)}
});
