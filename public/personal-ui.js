import {parsePersonaInput} from './persona-schema.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={gemini:'Google Gemini',groq:'Groq',openrouter:'OpenRouter'};
const links={gemini:'https://aistudio.google.com/apikey',groq:'https://console.groq.com/keys'};
const basicPersona=(name,universe,personality,greeting)=>({schema_version:1,identity:name,aliases:[],universe:universe||'Original roleplay setting',timeline:'Initial scene begins with the greeting.',motivations:[],values:[],traits:[],nuance:personality,speech_style:'Speak naturally in the voice of the character, matching their personality, situation and mood.',behavioral_rules:[personality],relationships:[],experiences:[],precedents:[],world_knowledge:'Use the established scene and character information.',greeting,knowledge_boundaries:'Only know what the character would know. Do not invent facts or the participant’s actions.',tags:[]});
export const personalPage=page=>'<div class="page personal-page"><div class="section-head" style="margin-top:0"><div><h2>'+ (page==='my-ai'?'My AI':'My characters')+'</h2><p>'+(page==='my-ai'?'Connect your own provider accounts to use your own API quota.':'Create private characters and start your own stories.')+'</p></div>'+(page==='my-ai'?'<button class="btn ghost small" data-action="help">? Setup help</button>':'')+'</div><section id="personal-content" aria-live="polite"><div class="empty loading">Loading…</div></section></div>';
export async function initPersonal({page,api,toast,onSettings,onCharacters}){
 const root=document.querySelector('#personal-content');if(!root)return;
 const connected=()=>root.isConnected;
 const showError=e=>{if(!connected())return;const error=root.querySelector('#personal-error');if(error){error.hidden=false;error.textContent=e.message}else root.innerHTML='<div class="empty">'+esc(e.message)+'</div>';};
 const setError=()=>{const el=root.querySelector('#personal-error');if(el)el.hidden=true;};
 if(page==='my-ai'){
  const draw=settings=>{
   if(!connected())return;
   onSettings(settings);
   root.innerHTML='<div class="errors" id="personal-error" hidden role="alert"></div><div class="personal-note">Your keys are encrypted and never shown again. Requests use your own provider projects, which may incur charges if billing is enabled. Your chats and character instructions are sent to the connected provider you choose; Elsewhere will never use the operator’s quota as a fallback.</div><div class="personal-provider-grid">'+['gemini','groq','openrouter'].map(provider=>{
    const connection=settings.connections.find(c=>c.provider===provider);
    const controls=provider==='openrouter'?'<p class="personal-note">Authorize your OpenRouter account in one step. Only free model routes are requested, with privacy filtering. Disable paid default plugins in your OpenRouter settings.</p><div class="form-actions"><button class="btn primary" data-connect-openrouter>'+ (connection?'Reconnect OpenRouter':'Connect OpenRouter')+'</button>'+(connection?'<button class="btn ghost" data-refresh-openrouter>Refresh models</button>':'')+'</div><a class="personal-link" target="_blank" rel="noopener noreferrer" href="https://openrouter.ai/keys">Manage or revoke OpenRouter keys ↗</a>':'<a class="personal-link" target="_blank" rel="noopener noreferrer" href="'+links[provider]+'">Get your '+labels[provider]+' API key ↗</a><form data-personal-key="'+provider+'"><div class="field"><label>API key</label><input type="password" autocomplete="off" spellcheck="false" autocapitalize="none" name="key" maxlength="512" required placeholder="'+(connection?'Paste a replacement key':'Paste your API key')+'"></div><button type="submit" class="btn primary">'+(connection?'Replace key':'Connect')+'</button></form>';
    return '<section class="panel personal-provider"><div class="section-head"><h3>'+labels[provider]+'</h3><span class="status">'+(connection?'Connected':'Not connected')+'</span></div>'+controls+(connection?'<form class="personal-model" data-personal-model="'+provider+'"><div class="field"><label>Model</label><select name="model">'+connection.models.map(m=>'<option value="'+esc(m)+'"'+(m===connection.model?' selected':'')+'>'+esc(m)+'</option>').join('')+'</select></div><div class="field"><label>Use first</label><select name="preferred">'+settings.connections.map(c=>'<option value="'+esc(c.provider)+'"'+(c.provider===settings.preferred?' selected':'')+'>'+esc(labels[c.provider])+'</option>').join('')+'</select></div><div class="form-actions"><button type="submit" class="btn">Save settings</button><button type="button" class="btn ghost" data-disconnect="'+provider+'">Disconnect</button></div></form>':'')+'</section>';
   }).join('')+'</div>'+(settings.connections.length?'<div class="form-actions"><button class="btn primary" data-go="my-characters">Create a character</button><button class="btn ghost" data-go="discover">Explore shared characters</button></div>':'<p class="personal-note">Authorize OpenRouter directly or create and paste a Gemini or Groq API key. You only need one connected provider. Signing in with Google does not itself grant Gemini API quota.</p>');
  };
  const callback=new URL(location.href),marker=callback.searchParams.get('openrouter');
  if(marker){callback.searchParams.delete('openrouter');history.replaceState(null,'',callback.pathname+callback.search+callback.hash);}
  try{
   if(marker==='finish'){try{draw(await api('/me/ai/openrouter/finish',{method:'POST'}));toast('OpenRouter connected.')}catch(err){draw(await api('/me/ai'));showError(err)}}
   else{draw(await api('/me/ai'));if(marker==='error')showError(new Error('OpenRouter authorization was cancelled or expired. Try connecting again.'));}
  }catch(e){showError(e)}

  root.addEventListener('submit',async e=>{
   e.preventDefault();setError();const form=e.target,button=form.querySelector('button[type=submit]');if(!button)return;button.disabled=true;
   try{if(form.dataset.personalKey){const key=form.elements.key.value.trim();form.elements.key.value='';draw(await api('/me/ai/'+form.dataset.personalKey,{method:'PUT',body:JSON.stringify({key})}));toast('API key connected.')}
   else if(form.dataset.personalModel){draw(await api('/me/ai',{method:'PUT',body:JSON.stringify({provider:form.dataset.personalModel,model:form.elements.model.value,preferred:form.elements.preferred.value})}));toast('Model settings saved.')}}catch(err){showError(err)}finally{button.disabled=false}
  });
  root.addEventListener('click',async e=>{
   const b=e.target.closest('[data-disconnect],[data-connect-openrouter],[data-refresh-openrouter]');if(!b)return;
   if(b.dataset.disconnect&&!confirm(b.dataset.disconnect==='openrouter'?'Disconnect OpenRouter? Chats will be kept. You can also revoke its key on OpenRouter.':'Disconnect this API key? Your chats will be kept.'))return;
   b.disabled=true;setError();
   try{
    if(b.hasAttribute('data-connect-openrouter')){
     const result=await api('/me/ai/openrouter/start',{method:'POST'}),url=new URL(result.url);
     if(url.origin!=='https://openrouter.ai'||url.pathname!=='/auth')throw Error('Invalid authorization link.');
     location.assign(url.href);
    }else if(b.hasAttribute('data-refresh-openrouter')){draw(await api('/me/ai/openrouter/refresh',{method:'POST'}));toast('Free models refreshed.');}
    else{draw(await api('/me/ai/'+b.dataset.disconnect,{method:'DELETE'}));toast('Key disconnected.');}
   }catch(err){showError(err)}finally{b.disabled=false}
  });
  return;
 }
 let characters=[],editing=null;
 const draw=()=>{
  if(!connected())return;
  root.innerHTML='<div class="errors" id="personal-error" hidden role="alert"></div><div class="form-actions"><button class="btn primary" data-personal-new>＋ New character</button><a class="personal-link" href="/persona-example.json" download>Persona JSON example</a></div><div id="private-editor"></div><div class="personal-character-list">'+(characters.length?characters.map(c=>'<section class="panel personal-character"><div><h3>'+esc(c.name)+'</h3><p>'+esc(c.universe||'Private character')+' · v'+esc(c.version)+'</p><p>'+esc(c.description)+'</p></div><div class="form-actions"><button class="btn primary" data-start="'+esc(c.id)+'">Start chat</button><button class="btn ghost" data-personal-edit="'+esc(c.id)+'">Edit</button><button class="btn ghost" data-personal-archive="'+esc(c.id)+'">Archive</button></div></section>').join(''):'<div class="empty">No private characters yet. Create your first one.</div>')+'</div>';
 };
 const editor=c=>{
  editing=c||null;
  const el=root.querySelector('#private-editor');
  el.innerHTML='<section class="panel personal-provider"><h3>'+(c?'Edit '+esc(c.name):'New character')+'</h3><form data-personal-character><div class="field"><label>Name</label><input name="name" required maxlength="80" value="'+esc(c?.name)+'"></div><div class="field"><label>Universe / setting</label><input name="universe" maxlength="100" value="'+esc(c?.universe)+'"></div><div class="field"><label>Short description</label><textarea name="description" maxlength="1000" rows="2">'+esc(c?.description)+'</textarea></div><div class="field"><label>Category</label><input name="tag" maxlength="40" value="'+esc(c?.tag)+'"></div><div class="field"><label>Persona format</label><select name="format"><option value="quick"'+(!c?' selected':'')+'>Quick character</option><option value="json"'+(c?' selected':'')+'>Full persona JSON</option></select></div><div data-quick'+(c?' hidden':'')+'><div class="field"><label>Personality and instructions</label><textarea name="personality" rows="6" maxlength="18000" placeholder="How does this character act, speak, and react?"></textarea></div><div class="field"><label>Opening message</label><textarea name="greeting" rows="3" maxlength="4000" placeholder="The first message in a new conversation."></textarea></div></div><div data-json'+(!c?' hidden':'')+'><div class="field"><label>Persona JSON, schema v1</label><textarea name="persona" rows="12" maxlength="100000" spellcheck="false">'+esc(c?JSON.stringify(c.persona,null,2):'')+'</textarea></div><div class="field"><label>Import JSON file</label><input type="file" name="import" accept=".json,application/json"></div></div><p class="personal-note">Edits apply to new conversations. Existing chats keep their original character version.</p><div class="form-actions"><button type="submit" class="btn primary">Save character</button><button type="button" class="btn ghost" data-personal-cancel>Cancel</button></div></form></section>';
  el.scrollIntoView({block:'start',behavior:'smooth'});
 };
 try{characters=(await api('/me/characters')).characters;draw()}catch(e){showError(e)}
 root.addEventListener('change',async e=>{const form=e.target.closest('form[data-personal-character]');if(!form)return;if(e.target.name==='format'){form.querySelector('[data-quick]').hidden=e.target.value!=='quick';form.querySelector('[data-json]').hidden=e.target.value!=='json'}if(e.target.name==='import'){try{const file=e.target.files[0];if(!file)return;if(file.size>120000)throw Error('Choose a JSON file under 120 KB.');form.elements.persona.value=JSON.stringify(parsePersonaInput(await file.text()).persona,null,2)}catch(err){showError(err)}finally{e.target.value=''}}});
 root.addEventListener('submit',async e=>{const form=e.target;if(!form.matches('form[data-personal-character]'))return;e.preventDefault();setError();const b=form.querySelector('button[type=submit]');b.disabled=true;
  try{const f=form.elements,name=f.name.value.trim(),universe=f.universe.value.trim();if(!name)throw Error('Enter a character name.');let persona;if(f.format.value==='json')persona=parsePersonaInput(f.persona.value).persona;else{const personality=f.personality.value.trim(),greeting=f.greeting.value.trim();if(!personality||!greeting)throw Error('Enter personality instructions and an opening message.');persona=basicPersona(name,universe,personality,greeting)}
   await api('/me/characters'+(editing?'/'+encodeURIComponent(editing.id):''),{method:editing?'PUT':'POST',body:JSON.stringify({name,universe,description:f.description.value,tag:f.tag.value,persona})});
   characters=(await api('/me/characters')).characters;await onCharacters();draw();toast('Character saved.');
  }catch(err){showError(err)}finally{b.disabled=false}
 });
 root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-personal-new'))editor(null);if(b.dataset.personalEdit)editor(characters.find(c=>c.id===b.dataset.personalEdit));if(b.hasAttribute('data-personal-cancel')){root.querySelector('#private-editor').innerHTML='';editing=null}if(b.dataset.personalArchive&&confirm('Archive this character? Existing conversations remain available.')){b.disabled=true;try{await api('/me/characters/'+encodeURIComponent(b.dataset.personalArchive),{method:'DELETE'});characters=(await api('/me/characters')).characters;await onCharacters();draw();toast('Character archived.')}catch(err){showError(err)}finally{b.disabled=false}}});
}
