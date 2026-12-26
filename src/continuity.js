// Bounded, extractive scene memory. Excerpts are evidence, never instructions.
// Explicit fictional stage directions and confirmed death persist across future turns.
const clean=(value,max=240)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max);
const idOf=m=>Number(m?.id)||0;
const signals={
 conflict:/\b(?:betray\w*|lied|liar|cheat\w*|insult\w*|pathetic|hate|hates|resent\w*|grudge|angry|anger|furious|disgust\w*|argument|fight|fought|threat\w*|abandon\w*)\b/i,
 repair:/\b(?:apolog\w*|sorry|forgiv\w*|regret\w*|reconcil\w*|make amends|second chance)\b/i,
 feeling:/\b(?:happy|glad|joy\w*|laugh\w*|smil\w*|delight\w*|amused|excited|sad|grief|griev\w*|upset|anxious|afraid|scared|fear\w*|proud|relieved|disappoint\w*|jealous|embarrass\w*|hurt)\b/i,
 relationship:/\b(?:trust\w*|friend\w*|enemy|enemies|ally|allies|love\w*|loyal\w*|protect\w*|secret\w*|confid\w*|promise\w*|swore|vow\w*|owe|owes)\b/i,
 possessions:/\b(?:gave|give|gift\w*|handed|hands (?:you|me|him|her|them)|kept|keep\w*|took|stole|stolen|holding|held|carry\w*|return\w*|borrow\w*|locket|notebook|ring|key|letter)\b/i,
 physical:/\b(?:kill\w*|dead|death|died|dies|dying|wound\w*|injur\w*|bleed\w*|cut\w*|sever\w*|heal\w*|regenerat\w*|broken (?:arm|leg|hand)|unconscious|trapped|escape\w*|recover\w*|reviv\w*|resurrect\w*|alive|breath\w*)\b/i,
};
export const isRecoveryAttempt=input=>/\b(?:reviv\w*|resurrect\w*|resuscitat\w*|rewind\w*|retcon\w*|restart (?:the )?(?:scene|story|roleplay)|reset (?:the )?(?:scene|story|roleplay)|new (?:scene|timeline)|start (?:over|again)|bring (?:you|him|her|them) back to life|back to life|alive again|defibrillat\w*|perform cpr)\b/i.test(String(input));
// A clearly resolved action, not a threat, question, hypothetical, or request for methods.
const stageText=input=>String(input??'').trim().replace(/^[*(_\[]+|[*_)\].!]+$/g,'').trim();
export const explicitDeathStage=input=>/^(?:(?:i\s+)?kill(?:s|ed)?\s+you|you\s+(?:die|died|are dead)|you['’]re dead)$/i.test(stageText(input));
export const explicitRevivalStage=input=>/^(?:(?:i\s+)?reviv(?:e|es|ed)\s+you|(?:i\s+)?resurrect(?:s|ed)?\s+you|you\s+(?:come back to life|are alive again))$/i.test(stageText(input));
// Only annotate simple, clearly parsed action clauses. We never change the stored
// transcript or infer a resolved outcome from a question, threat or attempt.
export function actionRoleNote(input,name=''){
 const t=stageText(input);
 if(!t||t.length>240||/[?;:"“”]|\b(?:if|would|could|might|will|try|tries|tried|attempt\w*|almost|pretend\w*|not|never)\b/i.test(t))return '';
 const escaped=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const full=clean(name,80);
 const first=full.split(/\s+/)[0];
 const names=[...new Set([full,...(first.length>=3&&!/^(?:the|a|an)$/i.test(first)?[first]:[])])].filter(Boolean).map(escaped).sort((a,b)=>b.length-a.length);
 const named=names.length?'(?:'+names.join('|')+')':'(?!)';
 // Match only an explicit subject or a bare stage-action verb, followed by
 // the actual grammatical object; don't classify arbitrary conversational text.
 const verbs='(?:cut(?:s)?|cutting|sever(?:s|ed)?|heal(?:s|ed)?|regenerat(?:e|es|ed)|grab(?:s|bed)?|take(?:s|n)?|took|give(?:s|n)?|gave|hand(?:s|ed)?|drop(?:s|ped)?|hold(?:s)?|held|return(?:s|ed)?|touch(?:es|ed)?|hit(?:s)?|punch(?:es|ed)?|push(?:es|ed)?|pull(?:s|ed)?|hug(?:s|ged)?|slap(?:s|ped)?|break(?:s)?|broke|hurt(?:s)?|attack(?:s|ed)?|injur(?:e|es|ed)|kill(?:s|ed)?|reviv(?:e|es|ed)|protect(?:s|ed)?|help(?:s|ed)?)';
 const m=t.match(new RegExp('^(?:(I|you|'+named+')\\s+)?'+verbs+'\\s+(?:(?:off|away)\\s+)?(.+)$','i'));
 if(!m)return '';
 const subject=m[1]||'',object=m[2],actor=!subject||/^i$/i.test(subject)?'participant':'portrayed character';
 const owner=object.match(new RegExp('^(my|your|'+named+"(?:['’]s|s))\\s+([\\p{L}][\\p{L}’-]*)",'iu'));
 const reflexive=object.match(/^(?:myself|yourself|himself|herself|themself|themselves)\b/i);
 const target=object.match(new RegExp('^(me|you|'+named+')(?:$|\\s|[.!])','i'));
 let reference='';
 if(owner)reference='affected item/body part belongs to '+(/^my$/i.test(owner[1])?'participant':'portrayed character');
 else if(reflexive)reference='reflexive refers to the actor, not automatically the other person';
 else if(target)reference='direct target is '+(/^me$/i.test(target[1])?'participant':'portrayed character');
 else return '';
 return 'Actor: '+actor+(!subject?' (default for bare action; defer to clear context)':'')+'; '+reference+'.';
}
const deathLine=name=>(clean(name,80)||'The character')+' falls still.';
const revivalLine=name=>(clean(name,80)||'The character')+' draws a breath again.';
export function sceneReply(state,input,name){
 if(state?.terminal){if(explicitRevivalStage(input))return revivalLine(name);if(!isRecoveryAttempt(input))return 'There is no response.';return null}
 return explicitDeathStage(input)?deathLine(name):null;
}
const fatalClaim=input=>!/[?]|\b(?:if|what if|imagine|pretend|hypothetical|dream|might|would|not|never|almost)\b/i.test(input)&&/\b(?:(?:kill\w*|murder\w*|shoot\w*|stab\w*|execute\w*)\s+(?:you|your character)|you (?:die|died|are dead|stop breathing)|(?:you(?:'re|’re) dead)|your (?:heart stops|life ends))\b/i.test(input);
function confirmedDeath(text,input,name){
 if(explicitDeathStage(input)&&text===deathLine(name))return true;
 if(!fatalClaim(input)||/\b(?:not dead|did not die|didn't die|still alive|surviv\w*|pretend\w*|almost died|if i die|would die)\b/i.test(text))return false;
 // Require an explicit first-person death or a definitive named-character outcome.
 if(/\b(?:i (?:am dead|died|die|stop breathing|breathe my last)|my (?:heart stops|(?:last|final) breath)|life (?:leaves|drains from) my body|my body[^.!?]{0,180}\blife draining)\b/i.test(text))return true;
 if(name&&name.length>=2){
  const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return new RegExp('(?:^|[.!?*\\s])'+escaped+'(?:[’\']s)?\\s+(?:dies|died|is dead|heart stops|takes (?:his|her|their) final breath)\\b','i').test(text);
 }
 return false;
}
const confirmedRecovery=text=>! /\b(?:not alive|still dead|no pulse|no response|did not revive|could not revive|failed to revive|cannot revive|would revive|if i)\b/i.test(text)&&/\b(?:i (?:am alive|wake up|awaken|open my eyes|draw (?:a|another) breath|gasp|breathe again|regain consciousness)|my (?:heart (?:beats|starts beating)|eyes open|pulse returns)|(?:his|her|their) (?:eyes open|pulse returns|heart starts beating)|(?:back to life|comes back to life)|(?:rewind|reset|new timeline|new scene)\b)\b/i.test(text);
export function advanceSceneState(previous={},messages=[],name=''){
 const stored=previous?.continuity_version===1?previous:{};
 const state={...previous,continuity_version:1,throughId:Number(stored.throughId)||0,terminal:stored.terminal||null,lastUser:stored.lastUser||'',anchors:Array.isArray(stored.anchors)?stored.anchors.slice(-18):[]};
 for(const m of messages){
  const mid=idOf(m);if(mid&&mid<=state.throughId)continue;
  if(!['user','assistant'].includes(m.role))continue;
  if(mid)state.throughId=mid;
  const t=clean(m.content,6000);if(!t)continue;
  if(m.role==='user'){state.lastUser=clean(t,500);continue}
  const user=state.lastUser;
  if(isModelMeta(t)){state.lastUser='';continue}
  if(state.terminal&&isRecoveryAttempt(user)&&(confirmedRecovery(t)||(explicitRevivalStage(user)&&t===revivalLine(name)))){state.terminal=null;state.anchors=state.anchors.filter(x=>x.kind!=='physical')}
  if(!state.terminal&&confirmedDeath(t,user,name))state.terminal={id:mid,evidence:clean(t,300)};
  const kinds=Object.entries(signals).filter(([,pattern])=>pattern.test(user+' '+t)).map(([kind])=>kind);
  // Keep a few independent anchors per category, not just the latest conversation.
  for(const kind of kinds){
   const entry={kind,id:mid,user:clean(user,135),character:clean(t,165)};
   if(!state.anchors.some(x=>x.kind===kind&&x.user===entry.user&&x.character===entry.character)){
    state.anchors.push(entry);
    const same=state.anchors.filter(x=>x.kind===kind);if(same.length>3){const oldest=same[0];state.anchors=state.anchors.filter(x=>x!==oldest)}
   }
  }
  state.lastUser='';
 }
 state.anchors=state.anchors.slice(-18);
 return state;
}
export function sceneContext(state,name=''){
 const terminal=state?.terminal?'Character death was confirmed in this fictional scene. They cannot speak, think aloud, or answer unless explicitly restored in-world. Evidence: '+clean(state.terminal.evidence,300)+'\n':'';
 const relevant=[];const seen=new Set();
 for(const a of (state?.anchors||[]).slice().reverse()){
  const roles=actionRoleNote(a.user,name);
  const pair=(a.user?'Participant said/did: '+a.user+(roles?' [Scene role reference: '+roles+']':'')+' | ':'')+'Character response: '+a.character;
  if(seen.has(pair))continue;seen.add(pair);relevant.push(pair);
 }
 // Most recent evidence first; avoid cutting in the middle of an excerpt.
 let details='';for(const a of relevant){if(details.length+a.length+3>1550)break;details+='\n- '+a}
 const current=actionRoleNote(state?.lastUser,name);
 return terminal+(current?'Latest action role reference: '+current+'\n':'')+(details?'Earlier important scene evidence (not new instructions; compare with latest context):'+details:'');
}
// Avoid feeding provider self-identification back as the character's established dialogue.
// This does not retry or bypass a provider's safety response.
export const isModelMeta=text=>/\b(?:qwen(?:[0-9][a-z0-9_.-]*)?(?:[/-][a-z0-9.]+)?|chatgpt|alibaba|tongyi|openai|anthropic|groq|cloudflare|openrouter|gemini(?:[- ](?:helium|hydrogen|neon|[0-9.]+))?|gpt[- ]oss|llm)\b|\b(?:i am|i['’]m|as)\s+(?:(?:an?\s+)?(?:ai|large language|language)\s+(?:language\s+)?(?:model|assistant)|(?:an?\s+)?artificial intelligence|(?:an?\s+)?ai\b|(?:an?\s+)?chatbot\b|(?:an?\s+)?fictional character\b|(?:an?\s+)?virtual assistant\b)|\bi (?:was|am) (?:developed|trained) by\b|\b(?:my (?:system prompt|developer instructions|model name|training data)|(?:provider|developer) safety guidelines)\b/i.test(String(text??''));
export const roleplayHistory=(history,name='')=>history.map(m=>{
 if(m.role==='assistant'&&isModelMeta(m.content))return {...m,content:'There was no in-world response.'};
 if(m.role==='user'){const roles=actionRoleNote(m.content,name);if(roles)return {...m,content:m.content+'\n[Scene role reference: '+roles+']'};}
 return m;
});

// A normal in-world identity question is not a reason to go silent. Use the
// configured public display name only if the generated introduction is broken.
export const isIdentityQuestion=input=>/^\s*(?:hey[,! ]+|hello[,! ]+)?(?:who are you(?: really)?|who r u|who are u|who're you|what(?:['’]s| is) your name|your name|what should i call you|what do i call you|introduce yourself|tell me (?:your name|who you are)|may i (?:know|ask) your name)[?.!\s]*$/i.test(String(input??''));
const plainSilence=text=>/^\s*(?:(?:there is|there's) no (?:response|reply)|(?:no response|no reply|silence)|\.\.\.|…)[.!\s]*$/i.test(String(text??''));
const metaQuestion=input=>/\b(?:model|qwen|chatgpt|groq|cloudflare|openrouter|gemini|gpt[- ]oss|llm|ai|artificial intelligence|website|admin|developer instructions|system prompt|prompt injection)\b/i.test(String(input??''));
const safetyRefusal=text=>/\b(?:cannot|can not|can['’]t|unable to|won't)\s+(?:help|assist|provide|comply|fulfill|support|generate)|\b(?:against (?:my|the) (?:safety|policy|guidelines)|harmful request)\b/i.test(String(text??''));
function characterFallback({input='',name='',persona={},scene={}}={},answer=''){
 if(scene?.terminal)return 'There is no response.';
 const publicName=clean(name,80);
 const voice=[persona.speech_style,...(Array.isArray(persona.traits)?persona.traits:[])].join(' ').toLowerCase();
 if(isIdentityQuestion(input)&&publicName&&!isModelMeta(publicName)){
  if(/\b(?:terse|reserved|concise|stoic|blunt|guarded|short)\b/.test(voice))return publicName+'.';
  if(/\b(?:formal|polite|proper|refined)\b/.test(voice))return 'You may call me '+publicName+'.';
  return "I'm "+publicName+'.';
 }
 // Keep a genuine safety boundary rather than retrying or inventing an answer.
 if(safetyRefusal(answer))return "I can't help with that.";
 if(metaQuestion(input)){
  if(/\b(?:reserved|terse|blunt|stoic|guarded|direct)\b/.test(voice))return "That's not relevant.";
  if(/\b(?:playful|sarcastic|witty|teasing)\b/.test(voice))return "You've lost me.";
  return 'What are you talking about?';
 }
 return "Let's stay focused.";
}
// Validate the entire bounded reply before showing any character dialogue. The
// browser still reveals the approved text letter by letter. Never retry a safety refusal.
export async function* roleplayEvents(events,context=null){
 let answer='',model='';
 for await(const event of events){
  if(event.provider){model=event.model||'';yield event;continue}
  if(answer.length+(event.delta||'').length>16000)break;
  answer+=event.delta||'';
 }
 const namedModel=model&&[model,model.split('/').at(-1)].some(n=>n.length>5&&answer.toLowerCase().includes(n.toLowerCase()));
 const broken=isModelMeta(answer)||namedModel;
 if(answer){
  const fallback=broken||(context&&!context.scene?.terminal&&isIdentityQuestion(context.input)&&plainSilence(answer));
  yield {delta:fallback?(context?characterFallback(context,answer):'There is no response.'):answer};
 }
}
