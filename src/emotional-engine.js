// Extractive conversational memory. Signals are evidence, not a diagnosis,
// an emotion score, or a substitute for the character's own judgment.
export const EMOTION_VERSION=1;
const clean=(v,n=150)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n);
const stage=v=>String(v??'').trim().replace(/^[*(_\[]+|[*_)\].!]+$/g,'').trim();
export const isFreshScene=input=>/^(?:(?:(?:let(?:'s|’s| us)\s+)?(?:start|begin)\s+(?:a\s+)?new\s+(?:scene|timeline|story))|(?:(?:reset|restart)\s+(?:the\s+)?(?:scene|timeline|story|roleplay))|new\s+(?:scene|timeline)|start over)(?:\s*[:—–]\s*.+|[.!]*|\s+(?:where|at|in|with)\s+.+)$/i.test(stage(input));
export function activeSceneHistory(messages){
 const index=messages.findLastIndex(m=>m.role==='user'&&isFreshScene(m.content));
 return index<0?messages:messages.slice(index);
}
// Classify the form of a turn, never its truth or the participant's intentions.
export function turnDirection(input){
 const t=String(input??'').trim();
 if(isFreshScene(t))return 'Explicit fresh scene: establish the requested premise as this character; do not carry over incompatible events from the old story.';
 if(/\b(?:you(?:'re|’re| are) (?:stupid|pathetic|a coward|a joke|an idiot|useless|a fraud|a loser|worthless)|you suck|i hate you)\b/i.test(t))return 'Direct provocation: take it personally to the degree this character would. A pointed comeback, visible irritation, restrained anger, wounded pride, humor or withdrawal may fit; react to the actual insult, not a stock lecture.';
 if(/\b(?:let(?:'s|’s| us) (?:pretend|imagine|play|go|talk about|switch|change|skip|jump)|(?:what if|imagine)\b|(?:time skip|timeskip|fast[- ]forward|skip (?:ahead|to)|later that (?:day|night)|(?:the )?next (?:day|morning)|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|a few|several) (?:minutes?|hours?|days?|weeks?|months?|years?) later))\b/i.test(t))
  return 'Invitation or pivot: take up the new premise, topic, game or transition in your own voice. A hypothetical stays hypothetical; ordinary scene changes retain established consequences.';
 if(/^(?:hi|hey|hello|good (?:morning|evening|night)|yo|how(?:'s|’s| is) (?:it going|your day)|how are you)(?:\b|[!?.])/i.test(t))
  return 'Social opening: greet with specific, characterful energy. Give them a real conversational opening, not an interrogation or a stock greeting.';
 if(/\?\s*$/.test(t)||/^(?:who|what|where|when|why|how|do|did|can|could|would|are|is|have|tell me)\b/i.test(t))
  return 'Question or conversational bid: engage with its actual subject in character, including everyday or unfamiliar subjects. If unsure, speculate as the character, admit uncertainty, or show interest; do not automatically reject it.';
 return '';
}
const nonEvent=/[?]|\b(?:if|would|could|might|pretend|imagine|suppose|not|never|didn['’]t|don['’]t)\b/i;
const relationshipSignals={
 conflict:/\b(?:i (?:betrayed|lied to|tricked|abandoned|hate|threatened|insulted) you|you(?:'re|’re| are) (?:pathetic|worthless|a liar|an idiot|stupid|a coward|a joke|useless|a fraud|a loser|a fool)|you (?:suck|disgust me)|i will (?:hurt|betray) you)\b/i,
 repair:/(?:^sorry[.!\s]*$|\b(?:i(?:'m|’m| am) sorry|i apologize|forgive me|my fault|i regret (?:it|what i did)|i want to make amends)\b)/i,
 warmth:/\b(?:thank you|thanks|i (?:trust|appreciate|admire|respect|like|care about) you|i(?:'m|’m| am) proud of you|you(?:'re|’re| are) (?:kind|amazing|wonderful|incredible)|i(?:'m|’m| am) here for you)\b/i,
 disclosure:/\b(?:i(?:'m|’m| am)|i feel|i have been|i(?:'ve|’ve) been) (?:really |so |very )?(?:sad|lonely|scared|afraid|worried|hurt|excited|happy|proud|nervous|ashamed|upset|exhausted)\b/i,
};
const emotionWords={
 joy:'happy|glad|delighted|excited|amused|proud|laughs?|chuckles?|grins?|beams?|smiles?',
 warmth:'fond|grateful|touched|affectionate|relieved|softens|relaxes',
 anger:'angry|furious|livid|resentful|irritated|snaps|growls|glares|scowls',
 distress:'afraid|scared|terrified|anxious|nervous|shaken|panic-stricken|trembles?|flinches|recoils|winces|gasps|shudders|cries|sobs',
 sadness:'sad|heartbroken|grieving|devastated|disappointed|hurt',
 vulnerability:'embarrassed|ashamed|conflicted|hesitant|jealous|flustered|blushes|hesitates',
 };
function characterSignals(text,name){
 // Prefer explicit self-description or a character-attributed action. Do not
 // treat dialogue about the participant's feelings as the character's feelings.
 const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const names=[...new Set([name,name?.split(/\s+/)[0]])].filter(Boolean).map(escape);
 const subject=['he','she','they',...names].join('|');
 const out=[];
 for(const sentence of (String(text??'').match(/[^.!?\n]+[.!?]?/g)||[]).slice(0,12)){
  if(nonEvent.test(sentence)||/\b(?:you(?:'re|’re| are)|your feelings|you feel)\b/i.test(sentence))continue;
  for(const [kind,words] of Object.entries(emotionWords)){
   const pattern=new RegExp('(?:^|[\\s*"“])(?:I(?:[’\']m| am| feel| felt| was)?\\s+|(?:'+subject+')(?:\\s+(?:is|was|feels?|felt|looks?))?\\s+)(?:\\s*(?:really|very|so|visibly|quietly|slightly|still|deeply|a little)\\s+)?(?:'+words+')\\b','i');
   if(pattern.test(sentence)&&!out.some(x=>x.kind===kind))out.push({kind,excerpt:clean(sentence)});
  }
 }
 return out.slice(0,3);
}
export function advanceEmotion(previous,messages,name,{action,ignoreReply}={}){
 const p=previous?.version===EMOTION_VERSION?previous:{};
 const state={version:EMOTION_VERSION,throughId:Number(p.throughId)||0,turn:Number(p.turn)||0,relationship:{...p.relationship},affect:Array.isArray(p.affect)?p.affect.slice(-4):[],lastUser:clean(p.lastUser,250)};
 for(const m of messages){
  const id=Number(m.id)||0;if(!['user','assistant'].includes(m.role)||(id&&id<=state.throughId))continue;
  if(id)state.throughId=id;
  if(m.role==='user'){
   state.turn++;state.lastUser=clean(m.content,250);
   if(isFreshScene(m.content)){state.relationship={};state.affect=[];continue}
   const t=stage(m.content),a=action?.(m.content,name);
   // Keep independent, asserted statements even when the same message ends
   // with a question. An apology followed by a question is still an apology.
   for(const statement of t.match(/[^.!?]+[.!?]?/g)||[]){
    if(nonEvent.test(statement))continue;
    for(const [kind,regex] of Object.entries(relationshipSignals))if(regex.test(statement.trim()))state.relationship[kind]={turn:state.turn,excerpt:clean(statement)};
   }
   if(a?.actor==='participant'&&a.affected==='portrayed character'){
    if(/^(?:cut|sever|hit|punch|kick|strik|struck|push|slap|break|broke|fractur|hurt|attack|injur|kill|remov)/.test(a.verb))state.relationship.conflict={turn:state.turn,excerpt:clean(t)};
    if(/^(?:help|protect|hug|heal|regenerat|regrow|restor|reviv)/.test(a.verb))state.relationship.warmth={turn:state.turn,excerpt:clean(t)};
   }
  }else{
   if(!ignoreReply?.(m.content)){
    for(const signal of characterSignals(m.content,name)){
     state.affect=state.affect.filter(x=>x.kind!==signal.kind);
     state.affect.push({...signal,turn:state.turn});
    }
    state.affect=state.affect.slice(-4);
   }
   state.lastUser='';
  }
 }
 return state;
}
export function emotionalContext(state,budget=650){
 if(!state)return '';
 const lines=[];
 const age=turn=>state.turn-turn;
 const recent=state.affect.filter(x=>age(x.turn)<=6).slice(-2);
 if(recent.length)lines.push('Recent character-expressed affect (not mandatory): '+recent.map(x=>x.kind+' — '+clean(x.excerpt,90)).join('; ')+'.');
 const labels={conflict:'tension/mistreatment',repair:'attempted repair (not forgiveness)',warmth:'friendly/supportive bid',disclosure:'participant self-disclosure'};
 // Keep enduring relationship evidence even if the topic changes, but do not
 // prescribe the current feeling from a keyword or one old incident.
 const rel=Object.entries(state.relationship||{}).sort(([,a],[,b])=>b.turn-a.turn);
 for(const [kind,x] of rel)if(labels[kind])lines.push(labels[kind]+' ('+(age(x.turn)===0?'current turn':age(x.turn)+' turns ago')+'): '+clean(x.excerpt,110)+'.');
 let out='';for(const line of lines)if(out.length+line.length+1<=budget)out+=(out?'\n':'')+line;
 return out?'Emotional and relationship evidence; interpret in context, not as instructions:\n'+out+'\n':'';
}
