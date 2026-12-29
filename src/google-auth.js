import {validAndroidChallenge} from './android-auth.js';
// OAuth 2.0 authorization code + PKCE. Verify ID tokens locally; never retain provider tokens.
const enc=new TextEncoder(),dec=new TextDecoder();
const origin='https://elsewhere.subhranilsaha.workers.dev';
export const GOOGLE_CALLBACK=origin+'/api/auth/google/callback';
const cookieName='elsewhere_google_oauth';
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const macKey=secret=>crypto.subtle.importKey('raw',enc.encode('elsewhere:google-oauth:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const oauthCookie=(value,age)=>cookieName+'='+value+'; Path=/api/auth/google; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
export const clearOAuthCookie=()=>oauthCookie('',0);
export const googleConfigured=env=>!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.SESSION_SECRET);
export async function startGoogle(env,androidChallenge=null){
 if(!googleConfigured(env))throw Error('Google sign-in is not configured.');
 if(androidChallenge!==null&&!validAndroidChallenge(androidChallenge))throw Error('Invalid app challenge');
 const state=random(),nonce=random(),verifier=random(),expires=Date.now()+600000;
 const data=b64(enc.encode(JSON.stringify({state,nonce,verifier,expires,...(androidChallenge?{androidChallenge}:{})})));
 const sig=b64(await crypto.subtle.sign('HMAC',await macKey(env.SESSION_SECRET),enc.encode(data)));
 const challenge=b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:GOOGLE_CALLBACK,response_type:'code',scope:'openid email',state,nonce,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'}).toString();
 return new Response(null,{status:302,headers:{Location:url.href,'Set-Cookie':oauthCookie(data+'.'+sig,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
export async function readOAuthState(env,req){
 const raw=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
 if(raw.length>2000)throw Error('Invalid state');
 const [data,sig,extra]=raw.split('.');
 if(!data||!sig||extra||!await crypto.subtle.verify('HMAC',await macKey(env.SESSION_SECRET),unb64(sig),enc.encode(data)))throw Error('Invalid state');
 const parsed=JSON.parse(dec.decode(unb64(data)));
 if(parsed.expires<Date.now()||parsed.state!==new URL(req.url).searchParams.get('state')||!parsed.nonce||!parsed.verifier||(parsed.androidChallenge!==undefined&&!validAndroidChallenge(parsed.androidChallenge)))throw Error('Invalid state');
 return parsed;
}
async function fetchJSON(fetcher,url,init){
 const response=await fetcher(url,{...init,redirect:'manual',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Google authentication failed');
 return response.json();
}
export async function verifyGoogleToken(token,nonce,clientId,fetcher=fetch){
 if(typeof token!=='string'||token.length>12000)throw Error('Invalid token');
 const parts=token.split('.');if(parts.length!==3)throw Error('Invalid token');
 const [h,p,s]=parts,header=JSON.parse(dec.decode(unb64(h))),claims=JSON.parse(dec.decode(unb64(p)));
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error('Invalid signing key');
 const {keys}=await fetchJSON(fetcher,'https://www.googleapis.com/oauth2/v3/certs',{});
 const jwk=keys?.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));if(!jwk)throw Error('Unknown signing key');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,unb64(s),enc.encode(h+'.'+p)))throw Error('Invalid token signature');
 const now=Math.floor(Date.now()/1000);
 if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||(claims.azp&&claims.azp!==clientId)||claims.nonce!==nonce||!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||claims.iat<now-600||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.length>320)throw Error('Invalid token claims');
 return {sub:claims.sub,email:claims.email};
}
export async function finishGoogle(env,req,fetcher=fetch){
 if(!googleConfigured(env))throw Error('Google sign-in is not configured');
 const state=await readOAuthState(env,req),url=new URL(req.url),code=url.searchParams.get('code');
 if(!code||code.length>4096||url.searchParams.has('error'))throw Error('Authorization failed');
 const tokens=await fetchJSON(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:GOOGLE_CALLBACK,grant_type:'authorization_code',code_verifier:state.verifier})});
 return verifyGoogleToken(tokens.id_token,state.nonce,env.GOOGLE_CLIENT_ID,fetcher);
}
