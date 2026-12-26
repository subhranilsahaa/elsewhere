const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=value=>{if(!value)return 'No conversations yet';const date=new Date(value);return Number.isNaN(date.getTime())?'—':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date)};
const plural=(n,word)=>Number(n||0)+' '+word+(Number(n||0)===1?'':'s');
export function historyRoute(raw=[]){
 if(raw.length>3||raw.some(x=>!x))return null;
 let segments;try{segments=raw.map(x=>encodeURIComponent(decodeURIComponent(x)))}catch{return null}
 const [u,b,c]=segments;
 let endpoint='/admin/history/users';
 if(u)endpoint+='/'+u+'/bots';
 if(b)endpoint+='/'+b+'/chats';
 if(c)endpoint+='/'+c;
 return {key:segments.join('/'),level:segments.length,segments,endpoint,back:segments.slice(0,-1).join('/')};
}
const button=(label,value,cls='btn ghost small')=>'<button class="'+cls+'" data-history-go="'+esc(value)+'">'+esc(label)+'</button>';
function row({name,sub,detail,icon,path}){
 return '<button class="history-person" data-history-go="'+esc(path)+'">'+icon+'<span class="history-person-main"><strong>'+esc(name)+'</strong><small>'+esc(sub)+'</small></span>'+(detail?'<span class="history-date">'+esc(detail)+'</span>':'')+'<span class="history-chevron" aria-hidden="true">›</span></button>';
}
const initial=name=>'<span class="history-avatar" aria-hidden="true">'+esc(String(name||'?').slice(0,1).toUpperCase())+'</span>';
export function renderAdminHistory(spec,state,avatar){
 const data=state?.data,level=spec?.level??-1,paths=spec?.segments||[],user=data?.user,bot=data?.bot;
 const title=level===0?'User conversations':level===1?(user?.username||'User profile'):level===2?(bot?.name||'Conversations'):(bot?.name||'Conversation');
 const subtitle=level===0?'Select a user to view their recently used bots.':level===1?'Recently used characters':level===2?'Conversations with this character':'Read-only conversation transcript';
 const crumb=level>0?'<div class="history-crumb">'+button('Users','')+(level>=2?'<span aria-hidden="true">/</span>'+button(user?.username||'Profile',paths[0]):'')+(level>=3?'<span aria-hidden="true">/</span>'+button(bot?.name||'Chats',paths.slice(0,2).join('/')):'')+'</div>':'';
 const top='<div class="section-head history-heading"><div><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><div class="top-actions">'+(level===0?button('My conversations','own'):button('‹ Back',spec?.back||''))+(level>=2&&data?.bot?'<button class="btn ghost small" data-action="history-new-chat">Start my private chat</button>':'')+(level===3&&data?.chat?'<button class="btn primary small" data-action="history-export">Download TXT</button>':'')+'<button class="btn ghost small" data-action="history-refresh" '+(state?.loading?'disabled':'')+'>Refresh</button></div></div>';
 let body='';
 if(!spec)body='<div class="empty">Invalid conversation path. '+button('Back to users','')+'</div>';
 else if(state?.error&&!data)body='<div class="empty" role="alert">'+esc(state.error)+' <button class="btn" data-action="history-refresh">Try again</button></div>';
 else if(!data)body='<div class="empty loading" role="status">Loading conversation history…</div>';
 else if(level===0)body=(data.items?.length?'<div class="history-rows">'+data.items.map(a=>row({name:a.username,sub:plural(a.botCount,'bot')+' · '+plural(a.chatCount,'chat')+(a.suspended?' · Suspended':''),detail:time(a.lastUsed),icon:initial(a.username),path:encodeURIComponent(a.id)})).join('')+'</div>':'<div class="empty">No registered users.</div>');
 else if(level===1)body=(data.items?.length?'<div class="history-rows">'+data.items.map(c=>row({name:c.name,sub:(c.universe?c.universe+' · ':'')+plural(c.chatCount,'chat'),detail:time(c.lastUsed),icon:avatar(c),path:paths[0]+'/'+encodeURIComponent(c.id)})).join('')+'</div>':'<div class="empty">This user has not used any bots yet.</div>');
 else if(level===2)body=(data.items?.length?'<div class="history-rows">'+data.items.map(s=>row({name:s.title||'New conversation',sub:s.preview||'No messages yet',detail:time(s.updatedAt),icon:'<span class="history-avatar history-chat-icon" aria-hidden="true">☷</span>',path:paths.slice(0,2).join('/')+'/'+encodeURIComponent(s.id)})).join('')+'</div>':'<div class="empty">No conversations with this character.</div>');
 else if(level===3){
  body='<div class="history-transcript panel"><div class="history-transcript-heading">'+avatar(bot||{name:'Character'})+'<div><strong>'+esc(bot?.name||'Character')+'</strong><small>'+esc(user?.username||'Participant')+' · '+esc(time(data.chat?.updatedAt))+'</small></div><span class="status">Read only</span></div>'+(data.nextBefore?'<button class="btn ghost history-more" data-action="history-more" '+(state.loading?'disabled':'')+'>'+(state.loading?'Loading…':'Load older messages')+'</button>':'')+(data.messages?.length?'<div class="history-message-list">'+data.messages.map(m=>'<div class="history-message '+(m.role==='user'?'from-user':'from-bot')+'"><div class="history-message-meta"><strong>'+esc(m.role==='user'?user?.username:bot?.name)+'</strong><span>'+esc(time(m.createdAt))+'</span></div><div class="history-bubble">'+esc(m.content)+'</div></div>').join('')+'</div>':'<div class="empty">No messages.</div>')+'</div>';
 }
 const more=level>=0&&level<3&&data?.nextOffset!=null?'<button class="btn ghost history-more" data-action="history-more" '+(state.loading?'disabled':'')+'>'+(state.loading?'Loading…':'Load more')+'</button>':'';
 const err=state?.error&&data?'<div class="errors" role="alert">'+esc(state.error)+'</div>':'';
 return '<div class="page admin-history">'+crumb+top+err+body+more+'</div>';
}
