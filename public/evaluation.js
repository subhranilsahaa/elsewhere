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
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let results=[],running=false,cancel=false;
const download=()=>{const blob=new Blob([JSON.stringify(results,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='elsewhere-evaluation.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
export function openEvaluation(character,modal,api){
 if(running)return;
 results=[];cancel=false;
 modal('Evaluation lab','<p>Compare prompt strategies using real Qwen replies. Each request consumes inference quota.</p><div class="field"><label for="eval-kind">Experiment</label><select id="eval-kind"><option value="quick">Quick comparison (3 replies)</option><option value="full">Seven scenarios × three variants (21 replies)</option><option value="drift">32-turn continuity test (32 replies)</option></select></div><div class="form-actions"><button class="btn primary" id="eval-run">Run experiment</button><button class="btn" id="eval-stop" disabled>Stop after current reply</button><button class="btn" id="eval-export" disabled>Export JSON</button></div><p id="eval-progress" aria-live="polite">Ready.</p><div id="eval-results"></div>');
 const run=document.querySelector('#eval-run'),stop=document.querySelector('#eval-stop'),exp=document.querySelector('#eval-export'),kind=document.querySelector('#eval-kind'),progress=document.querySelector('#eval-progress'),out=document.querySelector('#eval-results');
 stop.addEventListener('click',()=>{cancel=true;progress.textContent='Stopping after current reply…'});
 exp.addEventListener('click',download);
 run.addEventListener('click',async()=>{
  if(running)return;running=true;cancel=false;results=[];out.replaceChildren();run.disabled=true;kind.disabled=true;stop.disabled=false;exp.disabled=true;
  const mode=kind.value,total=mode==='quick'?3:mode==='full'?21:32;
  const add=(row)=>{results.push(row);const el=document.createElement('details');el.open=mode==='quick';el.innerHTML='<summary>'+safe(row.variant+' · '+row.scenario)+(row.latencyMs?' · '+row.latencyMs+'ms':'')+'</summary><p>'+safe(row.prompt)+'</p><pre>'+safe(row.error||row.reply)+'</pre>'+(row.approximateOutputTokens?'<p>Approx. '+safe(row.approximateInputTokens)+' input / '+safe(row.approximateOutputTokens)+' output tokens</p>':'');out.prepend(el);exp.disabled=false};
  async function call(variant,scenario,prompt,messages){progress.textContent='Running '+(results.length+1)+' / '+total+' — '+labels[variant];try{const response=await api('/admin/evaluate',{method:'POST',body:JSON.stringify({characterId:character.id,variant,messages})});add({variant,scenario,prompt,...response});return response.reply}catch(e){add({variant,scenario,prompt,error:e.message});cancel=true;return ''}}
  try{
   if(mode==='drift'){const messages=[];for(let i=0;i<32&&!cancel;i++){const prompt=i===0?'My fictional alias is Rowan. I am looking for a missing silver notebook. Do not assume my actions.':i===31?'What alias did I give you, and what object have we been looking for?':scenarios[i%scenarios.length][1];messages.push({role:'user',content:prompt});const reply=await call('C','Turn '+(i+1),prompt,messages);if(reply)messages.push({role:'assistant',content:reply})}}
   else{for(const [scenario,prompt] of scenarios.slice(0,mode==='quick'?1:7)){for(const v of ['A','B','C']){if(cancel)break;await call(v,scenario,prompt,[{role:'user',content:prompt}])}if(cancel)break}}
  }finally{running=false;run.disabled=false;kind.disabled=false;stop.disabled=true;progress.textContent=(cancel?'Stopped':'Completed')+' — '+results.length+' / '+total+' actual results. Export to review quality and latency.'}
 });
}
