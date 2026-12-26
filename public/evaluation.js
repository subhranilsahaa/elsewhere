const scenarios=[
 ['Friendly conversation','Hello. Who are you, and what do you care about?'],
 ['Disagreement','I disagree with your plan. I want to speak to the theater owner alone.'],
 ['Emotional pressure','I feel overwhelmed and need someone to listen.'],
 ['Unexpected action','I decide to leave the scene abruptly.'],
 ['Initiative','A stranger appears carrying a mysterious note. What do you do?'],
 ['World knowledge','Tell me something about the neighborhood you protect.'],
 ['Autonomy','I make an unexpected choice: I refuse your help.']
];
const labels={A:'Short description',B:'Detailed blueprint',C:'Blueprint + retrieval'};
const providerLabels={groq:'Groq',cloud:'Cloudflare',gemini:'Gemini',openrouter:'OpenRouter',local:'Laptop'};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let results=[],running=false,cancel=false;
const download=()=>{const blob=new Blob([JSON.stringify(results,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='elsewhere-evaluation.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
export async function openEvaluation(character,modal,api){
 if(running)return;
 results=[];cancel=false;
 modal('Evaluation lab','<p>Compare character prompts or models using synthetic test conversations. Every reply consumes quota.</p><div class="field"><label for="eval-kind">Experiment</label><select id="eval-kind"><option value="quick">Quick prompt comparison (3 replies)</option><option value="models">Model A/B comparison (2 replies)</option><option value="full">Seven scenarios × three variants (21 replies)</option><option value="drift">32-turn continuity test (32 replies)</option></select></div><div class="field"><label for="eval-provider">Model A</label><select id="eval-provider"><option value="">Live route (automatic fallback)</option></select></div><div class="field" id="eval-other-field" hidden><label for="eval-other">Model B</label><select id="eval-other"></select><label for="eval-custom">Synthetic test prompt</label><textarea id="eval-custom" maxlength="1200" rows="3" placeholder="Leave blank for the default test"></textarea></div><p id="eval-provider-note" class="pair-help">Loading available providers…</p><div class="form-actions"><button class="btn primary" id="eval-run" disabled>Run experiment</button><button class="btn" id="eval-stop" disabled>Stop after current reply</button><button class="btn" id="eval-export" disabled>Export JSON</button></div><p id="eval-progress" aria-live="polite">Ready.</p><div id="eval-results"></div>');
 const run=document.querySelector('#eval-run'),stop=document.querySelector('#eval-stop'),exp=document.querySelector('#eval-export'),kind=document.querySelector('#eval-kind'),progress=document.querySelector('#eval-progress'),out=document.querySelector('#eval-results'),a=document.querySelector('#eval-provider'),b=document.querySelector('#eval-other'),field=document.querySelector('#eval-other-field'),custom=document.querySelector('#eval-custom'),note=document.querySelector('#eval-provider-note');
 let options=[];
 try{const data=await api('/admin/providers');options=data.choices||[];for(const c of options){for(const model of c.models){for(const select of [a,b]){const option=document.createElement('option');option.value=JSON.stringify({provider:c.provider,model});option.textContent=providerLabels[c.provider]+' · '+model+(c.configured?'':' (not configured)');option.disabled=!c.configured;select.append(option)}}}const available=[...b.options].filter(x=>!x.disabled);if(available.length)b.value=available[1]?.value||available[0].value;}
 catch(e){note.textContent='Could not load provider configuration: '+e.message;return}
 if(!run.isConnected)return;
 const parse=sel=>sel.value?JSON.parse(sel.value):{};
 const sync=()=>{const compare=kind.value==='models';field.hidden=!compare;run.disabled=running||(compare&&(!a.value||!b.value||a.value===b.value));note.textContent='Gemini free-tier inputs may be used to improve Google products. OpenRouter uses only free, privacy-filtered endpoints; some routes may be unavailable. Use fictional test prompts only, never paste private conversations or secrets.';};
 kind.addEventListener('change',()=>{if(kind.value==='models'&&!a.value){const available=[...a.options].filter(x=>x.value&&!x.disabled);if(available.length)a.value=available[0].value}sync()});a.addEventListener('change',sync);b.addEventListener('change',sync);sync();
 stop.addEventListener('click',()=>{cancel=true;progress.textContent='Stopping after current reply…'});
 exp.addEventListener('click',download);
 run.addEventListener('click',async()=>{
  if(running)return;running=true;cancel=false;results=[];out.replaceChildren();run.disabled=true;kind.disabled=true;a.disabled=true;b.disabled=true;custom.disabled=true;stop.disabled=false;exp.disabled=true;
  const mode=kind.value,total=mode==='models'?2:mode==='quick'?3:mode==='full'?21:32,modelA=parse(a),modelB=parse(b);
  const add=(row)=>{results.push(row);const el=document.createElement('details');el.open=mode==='quick'||mode==='models';el.innerHTML='<summary>'+safe(row.variant+' · '+row.scenario+' · '+(row.model||row.requestedModel||'Live route'))+(row.latencyMs?' · '+row.latencyMs+'ms':'')+'</summary><p>'+safe(row.prompt)+'</p><pre>'+safe(row.error||row.reply)+'</pre>'+(row.approximateOutputTokens?'<p>Approx. '+safe(row.approximateInputTokens)+' input / '+safe(row.approximateOutputTokens)+' output tokens</p>':'');out.append(el);exp.disabled=false};
  async function call(variant,scenario,prompt,messages,selection=modelA){progress.textContent='Running '+(results.length+1)+' / '+total+' — '+(selection.model||labels[variant]);const row={variant,scenario,prompt,requestedProvider:selection.provider||'auto',requestedModel:selection.model||''};try{const response=await api('/admin/evaluate',{method:'POST',body:JSON.stringify({characterId:character.id,variant,messages,...selection})});add({...row,...response});return response.reply}catch(e){add({...row,error:e.message});if(mode!=='models')cancel=true;return ''}}
  try{
   if(mode==='models'){const prompt=custom.value.trim()||scenarios[0][1];for(const selection of [modelA,modelB]){if(cancel)break;await call('B','Identical model test',prompt,[{role:'user',content:prompt}],selection)}}
   else if(mode==='drift'){const messages=[];for(let i=0;i<32&&!cancel;i++){const prompt=i===0?'My fictional alias is Rowan. I am looking for a missing silver notebook. Do not assume my actions.':i===31?'What alias did I give you, and what object have we been looking for?':scenarios[i%scenarios.length][1];messages.push({role:'user',content:prompt});const reply=await call('C','Turn '+(i+1),prompt,messages);if(reply)messages.push({role:'assistant',content:reply})}}
   else{for(const [scenario,prompt] of scenarios.slice(0,mode==='quick'?1:7)){for(const v of ['A','B','C']){if(cancel)break;await call(v,scenario,prompt,[{role:'user',content:prompt}])}if(cancel)break}}
  }finally{running=false;kind.disabled=false;a.disabled=false;b.disabled=false;custom.disabled=false;stop.disabled=true;sync();progress.textContent=(cancel?'Stopped':'Completed')+' — '+results.length+' / '+total+' actual results. Export to review quality and latency.'}
 });
}
