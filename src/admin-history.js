// Read-only admin history. Every query is scoped to registered account ownership.
// Never return password hashes, session tokens, guest conversations, or private admin test chats.
import {customAvatarSource} from '../public/avatar-data.js';
import {transcriptResponse} from './transcripts.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE=50, MESSAGE_PAGE=100;
const notFound=()=>({status:404,data:{error:'Conversation history not found'}});
const ok=data=>({status:200,data});
const count=x=>Number(x)||0;
const account=row=>({id:row.id,username:row.username,suspended:!!row.suspended});
const bot=row=>({id:row.id,name:row.display_name,avatar:customAvatarSource(row.avatar),universe:row.universe||''});
const listPage=(rows,offset,mapper)=>({items:rows.slice(0,PAGE).map(mapper),nextOffset:rows.length>PAGE?offset+PAGE:null});
function parts(path){
 if(path==='/admin/history/users')return [];
 if(!path.startsWith('/admin/history/users/'))return null;
 const values=path.slice('/admin/history/users/'.length).split('/');
 try{
  if(values.length===2&&values[1]==='bots')return [decodeURIComponent(values[0])];
  if(values.length===4&&values[1]==='bots'&&values[3]==='chats')return [decodeURIComponent(values[0]),decodeURIComponent(values[2])];
  if(values.length===5&&values[1]==='bots'&&values[3]==='chats')return [decodeURIComponent(values[0]),decodeURIComponent(values[2]),decodeURIComponent(values[4])];
 }catch{}
 return null;
}
export async function readAdminHistory(sql,{path,method='GET',admin=false,searchParams=new URLSearchParams()}){
 if(!admin)return {status:403,data:{error:'Admin access required'}};
 if(method!=='GET')return {status:405,data:{error:'Conversation history is read-only'}};
 const exportFile=path.endsWith('/export');
 const p=parts(exportFile?path.slice(0,-7):path);if(!p||exportFile&&p.length!==3)return notFound();
 const [uid,bid,cid]=p;
 if(uid&&!UUID.test(uid)||bid&&(!bid.trim()||bid.length>80)||cid&&!UUID.test(cid))return notFound();
 if((p.length>=1&&!uid)||(p.length>=2&&!bid)||(p.length>=3&&!cid))return notFound();
 const rawOffset=searchParams.get('offset')||'0';
 if(!/^\d{1,7}$/.test(rawOffset))return {status:400,data:{error:'Invalid history offset'}};
 const offset=Number(rawOffset),limit=PAGE+1;
 if(!uid){
  const rows=await sql`SELECT u.id,u.username,u.suspended,COUNT(cv.id) AS chat_count,COUNT(DISTINCT cv.character_id) AS bot_count,MAX(cv.updated_at) AS last_used
   FROM app_users u LEFT JOIN conversations cv ON cv.owner_id=u.id AND NOT cv.private_test
   WHERE u.google_sub IS NULL GROUP BY u.id,u.username,u.suspended ORDER BY MAX(cv.updated_at) DESC NULLS LAST,u.username,u.id LIMIT ${limit} OFFSET ${offset}`;
  return ok(listPage(rows,offset,row=>({...account(row),chatCount:count(row.chat_count),botCount:count(row.bot_count),lastUsed:row.last_used||null})));
 }
 const [user]=await sql`SELECT id,username,suspended FROM app_users WHERE id=${uid} AND google_sub IS NULL`;if(!user)return notFound();
 if(!bid){
  const rows=await sql`SELECT c.id,c.display_name,c.avatar,c.universe,COUNT(cv.id) AS chat_count,MAX(cv.updated_at) AS last_used
   FROM conversations cv JOIN characters c ON c.id=cv.character_id
   WHERE cv.owner_id=${uid} AND NOT cv.private_test GROUP BY c.id,c.display_name,c.avatar,c.universe
   ORDER BY MAX(cv.updated_at) DESC,c.display_name,c.id LIMIT ${limit} OFFSET ${offset}`;
  return ok({user:account(user),...listPage(rows,offset,row=>({...bot(row),chatCount:count(row.chat_count),lastUsed:row.last_used||null}))});
 }
 const [character]=await sql`SELECT c.id,c.display_name,c.avatar,c.universe FROM characters c WHERE c.id=${bid} AND EXISTS(SELECT 1 FROM conversations cv WHERE cv.character_id=c.id AND cv.owner_id=${uid} AND NOT cv.private_test)`;
 if(!character)return notFound();
 if(!cid){
  const rows=await sql`SELECT cv.id,cv.created_at,cv.updated_at,v.version,
   (SELECT LEFT(content,150) FROM messages WHERE conversation_id=cv.id AND role='user' ORDER BY id LIMIT 1) AS title,
   (SELECT LEFT(content,180) FROM messages WHERE conversation_id=cv.id ORDER BY id DESC LIMIT 1) AS preview
   FROM conversations cv JOIN persona_versions v ON v.id=cv.pinned_persona_version_id AND v.character_id=cv.character_id
   WHERE cv.owner_id=${uid} AND cv.character_id=${bid} AND NOT cv.private_test
   ORDER BY cv.updated_at DESC,cv.id LIMIT ${limit} OFFSET ${offset}`;
  return ok({user:account(user),bot:bot(character),...listPage(rows,offset,row=>({id:row.id,createdAt:row.created_at,updatedAt:row.updated_at,personaVersion:count(row.version),title:row.title||'New conversation',preview:row.preview||''}))});
 }
 const [chat]=await sql`SELECT cv.id,cv.created_at,cv.updated_at,v.version FROM conversations cv JOIN persona_versions v ON v.id=cv.pinned_persona_version_id AND v.character_id=cv.character_id
  WHERE cv.id=${cid} AND cv.owner_id=${uid} AND cv.character_id=${bid} AND NOT cv.private_test`;
 if(!chat)return notFound();
 if(exportFile)return {status:200,response:await transcriptResponse(sql,{id:cid,owner:uid,botId:bid,name:character.display_name,username:user.username,createdAt:chat.created_at,updatedAt:chat.updated_at,allowPrivate:false})};
 const before=searchParams.get('before');
 if(before!==null&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))return {status:400,data:{error:'Invalid message cursor'}};
 // Also scope message retrieval itself, with owner and bot checked in SQL again.
 const rows=await sql`SELECT m.id,m.role,m.content,m.created_at FROM messages m JOIN conversations cv ON cv.id=m.conversation_id JOIN app_users u ON u.id=cv.owner_id
  WHERE cv.id=${cid} AND cv.owner_id=${uid} AND cv.character_id=${bid} AND NOT cv.private_test
  AND (${before}::bigint IS NULL OR m.id<${before}::bigint) ORDER BY m.id DESC LIMIT ${MESSAGE_PAGE+1}`;
 const messages=rows.slice(0,MESSAGE_PAGE).reverse().map(row=>({id:String(row.id),role:row.role,content:row.content,createdAt:row.created_at}));
 return ok({user:account(user),bot:bot(character),chat:{id:chat.id,createdAt:chat.created_at,updatedAt:chat.updated_at,personaVersion:count(chat.version)},messages,nextBefore:rows.length>MESSAGE_PAGE?messages[0].id:null});
}
