// OpenRouter user-authorized API keys. Signed, short-lived HttpOnly cookies bind
// the PKCE exchange to the exact Elsewhere account and login session.
// The cross-site callback only stages the code. A same-origin authenticated
// POST completes it because Elsewhere's login cookie is SameSite=Strict.
const enc=new TextEncoder(),dec=new TextDecoder();
const START='elsewhere_or_start',PENDING='elsewhere_or_pending';
const startPath='/api/auth/openrouter',pendingPath='/api/me/ai/openrouter';
export const OPENROUTER_CALLBACK='https://elsewhere.subhranilsaha.workers.dev/api/auth/openrouter/callback';
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const fingerprint=async token=>b64(await crypto.subtle.digest('SHA-256',enc.encode(token)));
const key=env=>crypto.subtle.importKey('raw',enc.encode('elsewhere:openrouter-pkce:v1:'+env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const cookie=(name,path,sameSite,value,seconds)=>name+'='+value+'; Path='+path+'; Secure; HttpOnly; SameSite='+sameSite+'; Max-Age='+seconds;
const startCookie=(value,seconds=600)=>cookie(START,startPath,'Lax',value,seconds);
const pendingCookie=(value,seconds=600)=>cookie(PENDING,pendingPath,'Strict',value,seconds);
async function seal(env,type,value){
 const data=b64(enc.encode(JSON.stringify(value))),signed=type+'.'+data;
 return data+'.'+b64(await crypto.subtle.sign('HMAC',await key(env),enc.encode(signed)));
}
async function unseal(env,type,req,name){
 const raw=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
 if(raw.length>4000)throw Error('Invalid OpenRouter authorization.');
 const [data,sig,extra]=raw.split('.');
 if(!data||!sig||extra||!await crypto.subtle.verify('HMAC',await key(env),unb64(sig),enc.encode(type+'.'+data)))throw Error('Invalid OpenRouter authorization.');
 const value=JSON.parse(dec.decode(unb64(data)));
 if(!Number.isFinite(value.expires)||value.expires<=Date.now()||!value.user||!value.session||!value.verifier||!value.state)throw Error('OpenRouter authorization expired.');
 return value;
}
export const clearOpenRouterCookies=()=>[startCookie('',0),pendingCookie('',0)];
export async function startOpenRouter(env,user,sessionToken){
 if(!env.SESSION_SECRET||!user||!sessionToken)throw Error('Sign in before authorizing OpenRouter.');
 const data={user,session:await fingerprint(sessionToken),state:random(),verifier:random(),expires:Date.now()+600000};
 const challenge=b64(await crypto.subtle.digest('SHA-256',enc.encode(data.verifier)));
 const url=new URL('https://openrouter.ai/auth');
 url.search=new URLSearchParams({callback_url:OPENROUTER_CALLBACK,code_challenge:challenge,code_challenge_method:'S256',state:data.state,key_label:'Elsewhere',limit:'1'}).toString();
 return {url:url.href,cookies:[startCookie(await seal(env,'start',data)),pendingCookie('',0)]};
}
export async function stageOpenRouterCallback(env,req){
 const data=await unseal(env,'start',req,START),url=new URL(req.url);
 const code=url.searchParams.get('code');
 if(url.searchParams.get('state')!==data.state||url.searchParams.has('error')||typeof code!=='string'||!/^[A-Za-z0-9_.~-]{8,1024}$/.test(code))throw Error('OpenRouter authorization was cancelled or invalid.');
 return [startCookie('',0),pendingCookie(await seal(env,'pending',{...data,code}),Math.max(1,Math.floor((data.expires-Date.now())/1000)))];
}
export async function finishOpenRouter(env,req,user,sessionToken,fetcher=fetch){
 if(!user||!sessionToken)throw Error('Sign in again to connect OpenRouter.');
 const data=await unseal(env,'pending',req,PENDING);
 if(data.user!==user||data.session!==await fingerprint(sessionToken)||typeof data.code!=='string'||!data.code)throw Error('OpenRouter authorization belongs to a different login session.');
 let response;try{
  response=await fetcher('https://openrouter.ai/api/v1/auth/keys',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:data.code,code_verifier:data.verifier,code_challenge_method:'S256'}),signal:AbortSignal.timeout(15000)});
 }catch{throw Error('Could not connect to OpenRouter. Authorize again.')}
 if(!response.ok)throw Error('OpenRouter authorization failed or expired. Authorize again.');
 const result=await response.json();
 if(typeof result.key!=='string'||!/^sk-or-v1-[a-f0-9]{64}$/.test(result.key))throw Error('OpenRouter did not return a valid API key.');
 return result.key;
}
