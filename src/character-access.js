// Only the operator or administrator-provisioned username accounts can use
// operator-published characters. Google accounts only get their own characters.
import {canChat} from './accounts.js';
export function characterAccess(account,admin){
 return {shared:!!admin||(!account?.google_sub&&canChat(account,false)),
  privateOwner:account?.google_sub&&canChat(account,false)?account.id:null};
}
export function listAccessibleCharacters(sql,access){
 return sql`SELECT c.*,v.version FROM characters c JOIN persona_versions v ON v.id=c.active_persona_version_id WHERE (${access.shared} AND c.private_owner_id IS NULL AND c.visibility='published') OR (c.private_owner_id=${access.privateOwner} AND c.archived_at IS NULL) ORDER BY (c.private_owner_id IS NOT NULL) DESC,c.created_at LIMIT 150`;
}
export async function startableCharacter(sql,characterId,test,access){
 const [row]=await sql`SELECT c.*,v.id AS persona_id,v.version,v.persona FROM characters c JOIN persona_versions v ON v.id=c.active_persona_version_id WHERE c.id=${characterId} AND ((${access.shared} AND c.private_owner_id IS NULL AND (c.visibility='published' OR ${test})) OR (c.private_owner_id=${access.privateOwner} AND NOT ${test} AND c.archived_at IS NULL))`;
 return row;
}
export async function accessibleConversation(sql,id,owner,admin,access){
 const [row]=await sql`SELECT cv.*,c.display_name,v.version,v.persona FROM conversations cv JOIN characters c ON c.id=cv.character_id JOIN persona_versions v ON v.id=cv.pinned_persona_version_id WHERE cv.id=${id} AND cv.owner_id=${owner} AND (NOT cv.private_test OR ${admin}) AND ((${access.shared} AND c.private_owner_id IS NULL) OR c.private_owner_id=${access.privateOwner})`;
 return row;
}
export function listAccessibleConversations(sql,owner,admin,access){
 return sql`SELECT cv.*,c.display_name,v.version,(SELECT content FROM messages WHERE conversation_id=cv.id ORDER BY id DESC LIMIT 1) AS last_message FROM conversations cv JOIN characters c ON c.id=cv.character_id JOIN persona_versions v ON v.id=cv.pinned_persona_version_id WHERE cv.owner_id=${owner} AND (NOT cv.private_test OR ${admin}) AND ((${access.shared} AND c.private_owner_id IS NULL) OR c.private_owner_id=${access.privateOwner}) ORDER BY cv.updated_at DESC LIMIT 100`;
}
