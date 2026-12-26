// Browser download helper: server exports all persisted messages, not just the
// preview / currently loaded message window.
export function downloadBlob(blob,filename){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;a.style.display='none';document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function downloadSavedTranscript(path,fallback='elsewhere-conversation.txt'){
 const res=await fetch('/api'+path,{credentials:'same-origin',cache:'no-store'});
 if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(error.error||'Could not download conversation.')}
 if(!(res.headers.get('Content-Type')||'').startsWith('text/plain'))throw Error('Invalid transcript response.');
 const filename=(res.headers.get('Content-Disposition')||'').match(/filename="([a-zA-Z0-9_.-]+\.txt)"/)?.[1]||fallback;
 downloadBlob(await res.blob(),filename);
}
export function downloadDemoTranscript(session){
 const label=session.name||'Character',slug=label.replace(/[^a-z0-9]+/gi,'-').toLowerCase()||'chat';
 const content='Elsewhere — '+label+'\n\n'+session.messages.map(m=>(m.role==='user'?'You':label)+':\n'+(m.content||'')+'\n\n').join('');
 downloadBlob(new Blob([content],{type:'text/plain;charset=utf-8'}),'elsewhere-'+slug+'.txt');
}
