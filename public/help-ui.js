import {createTypewriter} from './typewriter.js';
const quick=[
 ['Connect AI','How do I connect my own AI provider?'],
 ['Gemini','How do I connect my Gemini API key?'],
 ['Groq','How do I connect my Groq API key?'],
 ['Make a bot','How do I create my own character?'],
 ['Fix a chat','Why is my character not answering?'],
];
const welcome='Hi! I’m Elsewhere Help. I can guide you through signing in, connecting an AI provider, creating a character, or fixing a chat.';
export function openHelp({modal,api}){
 modal('Elsewhere Help','<div class="help-shell"><p class="help-note">AI setup assistant · Uses Elsewhere’s shared support quota, even before you connect your own AI. Messages are sent to a cloud AI provider. Never share passwords or API keys here.</p><div class="help-quick">'+quick.map(([label,q],i)=>'<button class="btn ghost small" data-help-topic="'+i+'">'+label+'</button>').join('')+'</div><div id="help-log" class="help-log" role="log" aria-live="polite" aria-label="Help conversation"></div><form id="help-form" class="help-form"><textarea id="help-question" aria-label="Ask Elsewhere Help" rows="2" maxlength="600" required placeholder="Ask about Elsewhere…"></textarea><button class="btn primary" type="submit">Send</button></form><div class="help-guide"><details><summary>Quick setup guide</summary><ol><li>Sign in with Google and open My AI.</li><li>Authorize OpenRouter, or create a key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> or <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">Groq Console</a>. Paste keys only in My AI.</li><li>Choose your model and save. Create a private bot in My characters or start a shared character from Discover.</li></ol></details><a href="/rights.html" target="_blank" rel="noopener noreferrer">Fan content &amp; copyright</a></div></div>');
 const root=document.querySelector('.help-shell'),log=root.querySelector('#help-log'),form=root.querySelector('#help-form'),input=root.querySelector('#help-question'),button=form.querySelector('button');
 let history=[],busy=false;
 const append=(role,content)=>{const div=document.createElement('div');div.className='help-message '+role;const who=document.createElement('span');who.className='help-label';who.textContent=role==='user'?'You':'Elsewhere Help';const bubble=document.createElement('p');bubble.className='help-bubble';bubble.textContent=content;div.append(who,bubble);log.append(div);log.scrollTop=log.scrollHeight;return bubble};
 append('assistant',welcome);
 async function send(text){
  const content=text.trim();if(!content||busy||!root.isConnected)return;
  busy=true;button.disabled=true;input.value='';input.disabled=true;root.querySelectorAll('[data-help-topic]').forEach(b=>b.disabled=true);
  append('user',content);const pending=append('assistant','Thinking…');
  const messages=[...history.slice(-6),{role:'user',content}];
  try{
   const result=await api('/help',{method:'POST',body:JSON.stringify({messages})});
   if(!root.isConnected)return;
   const reply=String(result.reply||'').trim();if(!reply)throw Error('Empty help reply. Try again.');
   history=[...messages,{role:'assistant',content:reply}];
   const writer=createTypewriter({onText:value=>{if(root.isConnected){pending.textContent=value;log.scrollTop=log.scrollHeight}},reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches});
   writer.append(reply);await writer.finish();
  }catch(e){if(root.isConnected){pending.textContent=e.message||'Help is unavailable. Open the quick setup guide below.';log.scrollTop=log.scrollHeight;}}
  finally{busy=false;if(root.isConnected){button.disabled=false;input.disabled=false;root.querySelectorAll('[data-help-topic]').forEach(b=>b.disabled=false);}}
 }
 form.addEventListener('submit',e=>{e.preventDefault();send(input.value)});
 root.addEventListener('click',e=>{const b=e.target.closest('[data-help-topic]');if(b)send(quick[Number(b.dataset.helpTopic)][1]);});
}
