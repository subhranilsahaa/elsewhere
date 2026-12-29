// Closed, operator-provisioned accounts. PostgreSQL bcrypt (cost 12) and opaque,
// revocable session credentials. Passwords and session tokens are never stored raw.
const encoder=new TextEncoder();
const USERNAME=/^[a-z0-9_]{3,40}$/;
const SESSION=/^ewu1_[0-9a-f]{64}$/;
export const SESSION_SECONDS=30*86400;
export const normalizeUsername=v=>typeof v==='string'?v.trim().toLowerCase():'';
export function validUsername(v){return USERNAME.test(v)}
export function validPassword(v){return typeof v==='string'&&!v.includes('\0')&&v.length>0&&encoder.encode(v).length<=72}
export function validNewPassword(v){return validPassword(v)&&v.length>=12}
export function temporaryPassword(){return Array.from(crypto.getRandomValues(new Uint8Array(15)),n=>n.toString(16).padStart(2,'0')).join('')}
export function sessionToken(){return 'ewu1_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')}
export async function tokenDigest(token){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token))),n=>n.toString(16).padStart(2,'0')).join('')}
export function validSession(token){return typeof token==='string'&&SESSION.test(token)}
export const sessionCookie=(token,age=SESSION_SECONDS)=>'elsewhere_account='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
export async function sessionAccount(sql,token){
 if(!validSession(token))return null;
 const digest=await tokenDigest(token);
 const [row]=await sql`SELECT u.id,u.username,u.auth_version,u.must_change_password,u.google_sub,u.google_email FROM app_sessions s JOIN app_users u ON s.user_id=u.id AND s.auth_version=u.auth_version WHERE s.token_digest=${digest} AND s.expires_at>now() AND NOT u.suspended`;
 return row||null;
}
export async function verifyCredentials(sql,username,password){
 if(!validUsername(username)||!validPassword(password))return null;
 // Unknown users still incur a bcrypt operation to reduce timing differences.
 const [row]=await sql`WITH candidate AS (SELECT id,username,auth_version,must_change_password,password_hash FROM app_users WHERE username=${username} AND google_sub IS NULL AND NOT suspended)
 SELECT id,username,auth_version,must_change_password,
 crypt(${password},coalesce(password_hash,'$2a$12$abcdefghijklmnopqrstuu'))=coalesce(password_hash,'invalid') AS verified FROM (SELECT 1) AS singleton LEFT JOIN candidate ON true`;
 return row?.id&&row.verified?row:null;
}
export async function createSession(sql,account){
 const token=sessionToken(),digest=await tokenDigest(token);
 const rows=await sql`INSERT INTO app_sessions(token_digest,user_id,auth_version,expires_at) SELECT ${digest},id,auth_version,now()+interval '30 days' FROM app_users WHERE id=${account.id} AND auth_version=${account.auth_version} AND NOT suspended RETURNING user_id`;
 if(!rows.length)throw Error('Account changed; sign in again.');
 return token;
}
export async function endSession(sql,token){
 if(validSession(token))await sql`DELETE FROM app_sessions WHERE token_digest=${await tokenDigest(token)}`;
}
export async function changePassword(sql,account,current,password){
 if(account.google_sub||!validPassword(current)||!validNewPassword(password)||current===password)return null;
 const [row]=await sql`UPDATE app_users SET password_hash=crypt(${password},gen_salt('bf',12)),auth_version=auth_version+1,must_change_password=false,updated_at=now() WHERE id=${account.id} AND auth_version=${account.auth_version} AND NOT suspended AND password_hash=crypt(${current},password_hash) RETURNING id,username,auth_version,must_change_password`;
 return row||null;
}
export async function createAccount(sql,username,password){
 if(!validUsername(username)||!validNewPassword(password))return null;
 const [row]=await sql`INSERT INTO app_users(username,password_hash,must_change_password,suspended) VALUES(${username},crypt(${password},gen_salt('bf',12)),false,false) ON CONFLICT(username) DO NOTHING RETURNING username,suspended`;
 return row||null;
}
export async function resetPassword(sql,username,customPassword){
 if(!validUsername(username)||customPassword!==undefined&&!validNewPassword(customPassword))return null;
 const password=customPassword===undefined?temporaryPassword():customPassword;
 const [row]=await sql`WITH changed AS (UPDATE app_users SET password_hash=crypt(${password},gen_salt('bf',12)),auth_version=auth_version+1,must_change_password=false,updated_at=now() WHERE username=${username} AND google_sub IS NULL RETURNING id,username), revoked AS (DELETE FROM app_sessions s USING changed c WHERE s.user_id=c.id RETURNING s.user_id) SELECT username FROM changed`;
 return row?{username:row.username,...(customPassword===undefined?{temporaryPassword:password}:{})}:null;
}
export async function setSuspension(sql,username,suspended){
 if(!validUsername(username)||typeof suspended!=='boolean')return null;
 const [row]=await sql`WITH changed AS (UPDATE app_users SET suspended=${suspended},auth_version=auth_version+1,updated_at=now() WHERE username=${username} RETURNING id,username,suspended), revoked AS (DELETE FROM app_sessions s USING changed c WHERE s.user_id=c.id RETURNING s.user_id) SELECT username,suspended FROM changed`;
 return row||null;
}
export async function deleteAccount(sql,username,confirmation){
 if(!validUsername(username)||confirmation!==username)return null;
 // Lock the account, then remove private characters and their version dependencies.
 const result=await sql.transaction([
  sql`SELECT id FROM app_users WHERE username=${username} FOR UPDATE`,
  sql`DELETE FROM conversations WHERE owner_id=(SELECT id FROM app_users WHERE username=${username}) RETURNING id`,
  sql`UPDATE characters SET active_persona_version_id=NULL WHERE private_owner_id=(SELECT id FROM app_users WHERE username=${username})`,
  sql`DELETE FROM persona_versions WHERE character_id IN (SELECT id FROM characters WHERE private_owner_id=(SELECT id FROM app_users WHERE username=${username}))`,
  sql`DELETE FROM characters WHERE private_owner_id=(SELECT id FROM app_users WHERE username=${username})`,
  sql`DELETE FROM app_users WHERE username=${username} RETURNING username`
 ]);
 return result[5][0]?{username:result[5][0].username,deleted_conversations:result[1].length}:null;
}
export async function googleAccount(sql,identity){
 const username='g_'+(await tokenDigest(identity.sub)).slice(0,36);
 const [row]=await sql`INSERT INTO app_users(username,password_hash,must_change_password,google_sub,google_email) VALUES(${username},crypt(${temporaryPassword()},gen_salt('bf',12)),false,${identity.sub},${identity.email}) ON CONFLICT(google_sub) DO UPDATE SET google_email=EXCLUDED.google_email,updated_at=now() WHERE NOT app_users.suspended RETURNING id,username,auth_version,must_change_password,google_sub,google_email`;
 return row||null;
}
// The operator may pin one already verified Google identity in Worker secrets.
 // Both the immutable subject digest and its exact verified email must match.
 // Missing or malformed configuration fails closed; never derive roles from client data.
export async function googleAdmin(account,env){
 if(!account?.google_sub||typeof account.google_sub!=='string'||account.suspended||account.must_change_password||typeof account.google_email!=='string')return false;
 try{
  const config=JSON.parse(env.GOOGLE_ADMIN_IDENTITY||'null');
  if(typeof config?.email!=='string'||!config.email||typeof config.subjectSha256!=='string'||!/^[0-9a-f]{64}$/.test(config.subjectSha256))return false;
  return account.google_email.toLowerCase()===config.email.toLowerCase()&&await tokenDigest(account.google_sub)===config.subjectSha256;
 }catch{return false;}
}
export function publicAccount(a,admin=false){return a?{username:a.username,mustChange:!!a.must_change_password,...(a.google_sub?{google:true,personal:!admin,displayName:a.google_email||a.username}:{})}:null}
export const canChat=(a,admin)=>!!admin||!!a&&!a.must_change_password&&!a.suspended;
