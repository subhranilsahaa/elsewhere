// A download contains saved dialogue only, in chronological order. The
// caller must already have verified ownership / admin access to this exact chat.
const cleanLabel=(value,fallback)=>String(value||fallback).replace(/[\r\n\t]/g,' ').slice(0,120);
const stamp=value=>{if(!value)return '';const date=new Date(value);return Number.isNaN(date.getTime())?'':date.toISOString()};
export function transcriptFilename(name,id,updatedAt){
 const slug=String(name||'chat').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-+|-+$/g,'').toLowerCase().slice(0,55)||'chat';
 const date=stamp(updatedAt).slice(0,10)||'conversation';
 return 'elsewhere-'+slug+'-'+date+'-'+String(id||'').replace(/[^a-z0-9]/gi,'').slice(0,8)+'.txt';
}
export const transcriptHeader=({name,username,createdAt,updatedAt})=>'Elsewhere — '+cleanLabel(name,'Character')+'\nParticipant: '+cleanLabel(username,'You')+'\n'+(createdAt?'Started: '+stamp(createdAt)+'\n':'')+(updatedAt?'Last updated: '+stamp(updatedAt)+'\n':'')+'\n'+('-'.repeat(48))+'\n\n';
export function transcriptMessages(messages,{name,username}){
 return messages.map(m=>cleanLabel(m.role==='user'?username:name,m.role==='user'?'You':'Character')+(m.created_at?' ['+stamp(m.created_at)+']':'')+':\n'+String(m.content??'')+'\n\n').join('');
}
export async function transcriptResponse(sql,{id,owner,botId,name,username,createdAt,updatedAt,allowPrivate=false}){
 const [snapshot]=await sql`SELECT MAX(m.id)::text AS last_id FROM messages m JOIN conversations cv ON cv.id=m.conversation_id
  WHERE cv.id=${id} AND cv.owner_id=${owner} AND cv.character_id=${botId} AND (NOT cv.private_test OR ${allowPrivate})`;
 const last=String(snapshot?.last_id||'0'),enc=new TextEncoder(),info={name,username,createdAt,updatedAt};
 let cursor='0',headerSent=false;
 const stream=new ReadableStream({
  async pull(controller){
   try{
    if(!headerSent){headerSent=true;controller.enqueue(enc.encode(transcriptHeader(info)));return}
    if(BigInt(cursor)>=BigInt(last)){controller.close();return}
    // Limit database memory and snapshot the latest saved message at download start.
    const rows=await sql`SELECT m.id::text AS id,m.role,m.content,m.created_at FROM messages m JOIN conversations cv ON cv.id=m.conversation_id
     WHERE cv.id=${id} AND cv.owner_id=${owner} AND cv.character_id=${botId} AND (NOT cv.private_test OR ${allowPrivate})
     AND m.id>${cursor}::bigint AND m.id<=${last}::bigint ORDER BY m.id LIMIT 100`;
    if(!rows.length){controller.close();return}
    cursor=String(rows.at(-1).id);controller.enqueue(enc.encode(transcriptMessages(rows,info)));
    if(BigInt(cursor)>=BigInt(last))controller.close();
   }catch(error){controller.error(error)}
  }
 });
 return new Response(stream,{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="'+transcriptFilename(name,id,updatedAt)+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
