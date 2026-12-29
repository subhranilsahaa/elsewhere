// A browser-authenticated, proof-bound, single-use handoff to the native app.
// No Google token or Elsewhere account cookie is sent through a deep link.
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
export const validAndroidChallenge=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key=async secret=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('elsewhere:android-google-handoff:v1:'+secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
export async function androidChallenge(verifier){
 if(!validAndroidChallenge(verifier))throw Error('Invalid app proof');
 return b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
}
export async function issueAndroidTicket(env,account,challenge){
 if(!validAndroidChallenge(challenge)||!UUID.test(account?.id)||!account.google_sub)throw Error('Invalid app sign-in');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const claims={id:account.id,version:account.auth_version,challenge,nonce:crypto.randomUUID(),expires:Date.now()+180000};
 return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env.SESSION_SECRET),enc.encode(JSON.stringify(claims))));
}
export async function readAndroidTicket(env,ticket,verifier){
 if(typeof ticket!=='string'||ticket.length>1200||!/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(ticket))throw Error('Invalid app sign-in');
 const [iv,encrypted]=ticket.split('.');
 const claims=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await key(env.SESSION_SECRET),unb64(encrypted))));
 if(!UUID.test(claims.id)||!UUID.test(claims.nonce)||!Number.isFinite(claims.version)||!Number.isFinite(claims.expires)||claims.expires<=Date.now()||claims.challenge!==await androidChallenge(verifier))throw Error('App sign-in expired or proof invalid');
 return claims;
}
export async function redeemAndroidTicket(sql,env,ticket,verifier){
 const claims=await readAndroidTicket(env,ticket,verifier);
 // The existing unique rate-limit bucket is also an atomic single-use nonce.
 // Expiry is longer than the ticket lifetime, so cleanup cannot allow replay.
 const [used]=await sql`INSERT INTO rate_limits(bucket,count,expires_at) VALUES (${'android-google-redeemed:'+claims.nonce},1,now()+interval '10 minutes') ON CONFLICT(bucket) DO NOTHING RETURNING bucket`;
 if(!used)throw Error('App sign-in already used');
 const [account]=await sql`SELECT id,username,auth_version,must_change_password,google_sub,google_email FROM app_users WHERE id=${claims.id} AND auth_version=${claims.version} AND google_sub IS NOT NULL AND NOT suspended`;
 if(!account)throw Error('Account unavailable');
 return account;
}
export function androidReturnPage(challenge,ticket){
 if(!validAndroidChallenge(challenge)||ticket!==undefined&&(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(ticket)))throw Error('Invalid return');
 const query='state='+challenge+(ticket?'&amp;ticket='+ticket:'&amp;error=1');
 const route='auth/google?'+query;
 // A user-initiated, package-targeted link avoids automatic external-app
 // redirects being blocked by mobile browsers. The custom scheme is a fallback.
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Return to Elsewhere</title><style>body{background:#0d0d0d;color:#eee;font:16px system-ui;margin:0;padding:24px;min-height:90vh;display:grid;place-items:center}main{max-width:420px;padding:28px;border:1px solid #333;border-radius:24px;background:#161616}a{display:block;margin-top:16px;padding:14px;border-radius:14px;background:#eee;color:#111;text-align:center;text-decoration:none;font-weight:600}a.secondary{background:#222;color:#eee}p{line-height:1.5;color:#aaa}</style><main><h1>'+(ticket?'Signed in with Google.':'Google sign-in did not complete.')+'</h1><p>'+(ticket?'Return to the Elsewhere app to finish signing in.':'Return to the app and try again.')+'</p><a href="intent://'+route+'#Intent;scheme=com.elsewhere.roleplay;package=com.elsewhere.roleplay;end">Return to Elsewhere app</a><a class="secondary" href="com.elsewhere.roleplay://'+route+'">Open app if the first button does not work</a></main></html>';
}
