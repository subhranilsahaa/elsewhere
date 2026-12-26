// Accessible operator-only laptop panel. All authorization and pairing state is server-side.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function pairingPanel(){
 return '<section class="pair-panel" id="pair-panel"><div class="pair-heading"><div><h3>Inference providers</h3><p id="pair-description">Checking connection…</p></div><span class="pair-status" id="pair-status" role="status">Checking</span></div><div class="pair-options"><label for="pair-mode">Inference mode<select id="pair-mode" disabled><option value="cloud">Cloud only — Groq, then Cloudflare</option><option value="auto">Auto — Groq, Cloudflare, then laptop</option><option value="local">Local only</option></select></label><div><strong>Cloudflare fallback</strong><span id="pair-cloud">—</span></div><div><strong>Groq primary</strong><span id="pair-groq">—</span><button class="btn ghost small" id="groq-test" disabled>Test Groq</button></div><div><strong>Local model</strong><span id="pair-model">—</span></div></div><div class="pair-actions"><a class="btn ghost" href="/downloads/elsewhere-windows.zip" download>Download Windows connector ↓</a><button class="btn primary" id="pair-start" disabled>Pair laptop</button><button class="btn ghost" id="pair-refresh">Refresh</button><button class="btn ghost" id="pair-revoke" hidden>Disconnect laptop</button></div><p class="pair-help">To enable Groq, add the GROQ_API_KEY secret in Cloudflare Worker settings. GROQ_MODEL optionally changes the model. First time using laptop inference? Download and extract the connector, open the Windows launcher, then pair with a one-time code. Keep an OpenAI-compatible model server running locally.</p></section>'
}
let activePoll=null;
export function initPairingPanel({api,modal,toast,onStatus}){
 const panel=document.querySelector('#pair-panel');if(!panel)return;
 const description=panel.querySelector('#pair-description'),badge=panel.querySelector('#pair-status'),mode=panel.querySelector('#pair-mode'),cloud=panel.querySelector('#pair-cloud'),model=panel.querySelector('#pair-model'),start=panel.querySelector('#pair-start'),revoke=panel.querySelector('#pair-revoke'),refresh=panel.querySelector('#pair-refresh');
 let state=null,inFlight=false,testing=false;const groq=panel.querySelector('#pair-groq'),testGroq=panel.querySelector('#groq-test');
 function show(s){state=s;if(!panel.isConnected)return;badge.textContent=s.online?'Connected':s.paired?'Paired · offline':'Not paired';badge.classList.toggle('connected',!!s.online);description.textContent=s.online?'Your laptop is ready to generate replies.':s.paired?'Start the connector and local model server to go online.':'Pair once, then your laptop can reconnect automatically.';mode.disabled=false;mode.value=s.mode;cloud.textContent=s.cloudConfigured?s.cloudModel:'Not configured';groq.textContent=s.groqConfigured?s.groqModel+' · configured':'Not configured';testGroq.disabled=!s.groqConfigured||testing;model.textContent=s.online?(s.model||'Connected'):'Offline';start.disabled=false;start.textContent=s.paired?'Pair another laptop':'Pair laptop';revoke.hidden=!s.paired;onStatus?.(s)}
 async function update(){if(inFlight)return state;inFlight=true;try{const s=await api('/admin/local/status');show(s);return s}catch(e){if(panel.isConnected){badge.textContent='Unavailable';description.textContent=e.message;start.disabled=true;mode.disabled=true}return null}finally{inFlight=false}}
 testGroq.addEventListener('click',async()=>{testing=true;testGroq.disabled=true;testGroq.textContent='Testing…';try{const result=await api('/admin/groq/test',{method:'POST',body:'{}'});toast('Groq connected: '+result.model+' ('+(result.transport==='gateway'?'AI Gateway':'direct')+')');testGroq.textContent='Connected ✓'}catch(e){toast(e.message);testGroq.textContent='Test Groq'}finally{testing=false;testGroq.disabled=!state?.groqConfigured}});
 refresh.addEventListener('click',async()=>{refresh.disabled=true;await update();refresh.disabled=false});
 mode.addEventListener('change',async()=>{mode.disabled=true;try{show(await api('/admin/local/mode',{method:'POST',body:JSON.stringify({mode:mode.value})}));toast('Inference mode updated.')}catch(e){toast(e.message);await update()}finally{mode.disabled=false}});
 revoke.addEventListener('click',()=>{modal('Disconnect laptop?','<p>This revokes its saved pairing credential and switches inference back to cloud. You can pair it again anytime.</p><div class="form-actions"><button class="btn ghost" data-action="close">Cancel</button><button class="btn primary" id="pair-confirm-revoke">Disconnect</button></div>');document.querySelector('#pair-confirm-revoke')?.addEventListener('click',async e=>{const btn=e.currentTarget;btn.disabled=true;try{show(await api('/admin/local/revoke',{method:'POST',body:'{}'}));document.querySelector('#modal')?.remove();toast('Laptop disconnected.')}catch(err){toast(err.message);btn.disabled=false}})});
 start.addEventListener('click',async()=>{
  start.disabled=true;
  try{
   const previousAt=state?.pairedAt||0;
   const issued=await api('/admin/local/pair',{method:'POST',body:'{}'});const expires=Number(issued.expiresAt),code=String(issued.code);
   modal('Pair your laptop','<p>On your laptop, run <strong>Start Elsewhere.cmd</strong> from the downloaded connector. When prompted, enter this one-time code.</p><div class="pair-code" id="pair-code" aria-label="Pairing code">'+esc(code)+'</div><div class="pair-code-actions"><button class="btn" id="pair-copy">Copy code</button><span id="pair-countdown" role="status">Expires in 10:00</span></div><p id="pair-wait" aria-live="polite">Waiting for your laptop…</p><p class="pair-help">The code expires in ten minutes. Pairing a different laptop replaces the previous pairing. Never share the code with anyone else.</p>');
   const dialog=document.querySelector('#pair-code'),copy=document.querySelector('#pair-copy'),count=document.querySelector('#pair-countdown'),wait=document.querySelector('#pair-wait');
   copy?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code);copy.textContent='Copied'}catch{toast('Select and copy the code manually.')}});
   if(activePoll)clearInterval(activePoll);let polling=false,ownTimer;const stop=()=>{clearInterval(ownTimer);if(activePoll===ownTimer)activePoll=null};
   const tick=async()=>{
    if(!dialog?.isConnected||!panel.isConnected){stop();return}
    let seconds=Math.max(0,Math.ceil((expires-Date.now())/1000));count.textContent='Expires in '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    if(polling)return;polling=true;
    try{const latest=await update();if(!dialog?.isConnected){stop();return}if(latest?.pairedAt>previousAt){
      dialog.textContent='Paired ✓';copy.hidden=true;count.textContent='Code used';wait.textContent=latest.online?'Connected! Your laptop can now generate replies.':'Laptop paired. Start or load your local model server; then refresh the connection status.';stop();return}
     if(!seconds){count.textContent='Expired';dialog.textContent='Expired';copy.hidden=true;wait.textContent='Close this window and click Pair laptop to generate a new code.';stop()}
    }finally{polling=false}
   };
   ownTimer=setInterval(tick,2500);activePoll=ownTimer;await tick();
  }catch(e){toast(e.message)}finally{if(start.isConnected)start.disabled=false}
 });
 update();
 const monitor=setInterval(()=>{if(!panel.isConnected){clearInterval(monitor);return}if(!document.hidden&&!activePoll)update()},5000);
}
