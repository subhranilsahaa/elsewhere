// Admin Studio model-order editor. Server still authorizes and validates all changes.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const providers={gemini:'Google Gemini',cloud:'Cloudflare Workers AI',groq:'Groq',local:'Private laptop'};
export function moveEnabled(entries,id,direction){
 const result=entries.map(x=>({...x})),enabled=result.map((x,i)=>x.enabled?i:-1).filter(i=>i>=0);
 const at=enabled.findIndex(i=>result[i].id===id),to=at+direction;
 if(at<0||to<0||to>=enabled.length)return result;
 [result[enabled[at]],result[enabled[to]]]=[result[enabled[to]],result[enabled[at]]];
 return result;
}
export function toggleModel(entries,id,enabled){
 const result=entries.map(x=>({...x})),i=result.findIndex(x=>x.id===id);
 if(i<0)return result;
 const [item]=result.splice(i,1);item.enabled=enabled;result.push(item);
 return result;
}
export function prioritySummary(state){
 if(state.mode==='local')return 'Local only · cloud priority will apply when you switch modes.';
 const enabled=state.entries.filter(x=>x.enabled&&(x.provider!=='local'||state.mode==='auto'));
 return enabled.length?enabled.map(x=>x.label).join(' → '):'No models enabled.';
}
function modelRow(x,i,n){
 const provider=providers[x.provider]||x.provider;
 const available=x.configured?'':x.provider==='local'?' · Offline':' · Not configured';
 return '<div class="priority-row"><span class="priority-rank">'+(i+1)+'</span><div class="priority-name"><strong>'+esc(x.label)+'</strong><small>'+esc(provider+available)+'</small><small class="priority-id">'+esc(x.model||'Paired model')+'</small></div><div class="priority-controls"><button type="button" class="btn ghost priority-arrow" data-priority-move="-1" data-model-id="'+esc(x.id)+'" aria-label="Move '+esc(x.label)+' up" '+(i===0?'disabled':'')+'>↑</button><button type="button" class="btn ghost priority-arrow" data-priority-move="1" data-model-id="'+esc(x.id)+'" aria-label="Move '+esc(x.label)+' down" '+(i===n-1?'disabled':'')+'>↓</button><button type="button" class="btn ghost small" data-priority-toggle="off" data-model-id="'+esc(x.id)+'" aria-label="Disable '+esc(x.label)+'">Disable</button></div></div>';
}
export function renderPriorityRows(entries){
 const enabled=entries.filter(x=>x.enabled),disabled=entries.filter(x=>!x.enabled);
 return '<div class="priority-list">'+enabled.map((x,i)=>modelRow(x,i,enabled.length)).join('')+'</div><h3 class="priority-subhead">Available models</h3><div class="priority-list">'+(disabled.length?disabled.map(x=>'<div class="priority-row priority-off"><div class="priority-name"><strong>'+esc(x.label)+'</strong><small>'+esc((providers[x.provider]||x.provider)+(x.configured?'':' · Not configured'))+'</small><small class="priority-id">'+esc(x.model||'Paired model')+'</small></div><button type="button" class="btn ghost small" aria-label="Enable '+esc(x.label)+'" data-priority-toggle="on" data-model-id="'+esc(x.id)+'">＋ Enable</button></div>').join(''):'<p class="priority-empty">All models enabled.</p>')+'</div>';
}
export function initModelPriority({api,modal,toast,panel}){
 const button=panel.querySelector('#manage-priority'),summary=panel.querySelector('#priority-summary');
 if(!button||!summary)return;
 const show=s=>{if(panel.isConnected){summary.textContent=prioritySummary(s);button.disabled=false}};
 const load=async()=>{try{const s=await api('/admin/model-routing');show(s);return s}catch(e){if(panel.isConnected){summary.textContent=e.message;button.disabled=false}throw e}};
 load().catch(()=>{});
 button.addEventListener('click',async()=>{
  button.disabled=true;
  try{
   const state=await load();if(!panel.isConnected)return;
   let draft=state.entries.map(x=>({...x}));
   modal('Model priority','<p>Choose which models can reply. The server tries enabled models from top to bottom and skips unavailable or rate-limited ones. Changes affect all chats. Local laptop is used only in Auto or Local only mode; Local only overrides this list.</p><div id="priority-editor"></div><p id="priority-feedback" role="status" aria-live="polite" class="priority-feedback"></p><div class="priority-footer"><button class="btn ghost" id="priority-defaults">Restore defaults</button><button class="btn primary" id="priority-save">Save priority</button></div>');
   const editor=document.querySelector('#priority-editor'),status=document.querySelector('#priority-feedback'),save=document.querySelector('#priority-save'),reset=document.querySelector('#priority-defaults');
   let saving=false;
   const render=()=>{editor.innerHTML=renderPriorityRows(draft);save.disabled=saving||!draft.some(x=>x.enabled&&x.configured&&x.provider!=='local');if(!saving)status.textContent=save.disabled?'Enable at least one configured cloud model.':'Unsaved changes are applied only when you save.';};
   render();
   editor.addEventListener('click',e=>{
    const b=e.target.closest('button[data-model-id]');if(!b||saving)return;
    const id=b.dataset.modelId;
    if(b.dataset.priorityMove)draft=moveEnabled(draft,id,Number(b.dataset.priorityMove));
    else if(b.dataset.priorityToggle)draft=toggleModel(draft,id,b.dataset.priorityToggle==='on');
    render();
    // Retain focus for repeated keyboard reordering.
    const ref=[...editor.querySelectorAll('button[data-model-id]')].find(x=>x.dataset.modelId===id&&x.dataset.priorityMove===b.dataset.priorityMove&&!x.disabled);ref?.focus();
   });
   reset.addEventListener('click',()=>{if(saving)return;draft=state.defaults.map(d=>({...state.entries.find(x=>x.id===d.id),...d}));render();status.textContent='Default order restored in this draft. Save to apply.'});
   save.addEventListener('click',async()=>{
    if(saving)return;saving=true;save.disabled=true;reset.disabled=true;status.textContent='Saving…';editor.querySelectorAll('button').forEach(x=>x.disabled=true);
    try{
     const result=await api('/admin/model-routing',{method:'PUT',body:JSON.stringify({revision:state.revision,entries:draft.map(({id,enabled})=>({id,enabled}))})});
     show(result);if(editor.isConnected){document.querySelector('#modal')?.remove();toast('Model priority saved for all chats.')}
    }catch(e){if(editor.isConnected){saving=false;reset.disabled=false;render();status.textContent=e.message}}
   });
  }catch(e){toast(e.message)}finally{if(button.isConnected)button.disabled=false}
 });
}
