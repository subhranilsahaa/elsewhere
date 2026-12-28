import {GEMINI_MODELS,GROQ_MODELS} from './model-routing.js';
const enc=new TextEncoder(),dec=new TextDecoder(),b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const providers=['gemini','groq'];
const allow={gemini:GEMINI_MODELS,groq:GROQ_MODELS};
async function encryptionKey(env,user,provider){
 const secret=env.BYO_AI_ENCRYPTION_KEY||env.SESSION_SECRET;
 if(!secret||!providers.includes(provider)||!user)throw Error('Credential encryption unavailable');
 const base=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('elsewhere:personal-ai:v1'),info:enc.encode(user+':'+provider)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptKey(env,user,provider,key){
 const iv=crypto.getRandomValues(new Uint8Array(12)),aad=enc.encode('v1:'+user+':'+provider);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await encryptionKey(env,user,provider),enc.encode(key));
 return 'v1.'+b64(iv)+'.'+b64(encrypted);
}
export async function decryptKey(env,user,provider,stored){
 const [v,i,c,extra]=stored.split('.');if(v!=='v1'||!i||!c||extra)throw Error('Invalid credential');
 return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(i),additionalData:enc.encode('v1:'+user+':'+provider)},await encryptionKey(env,user,provider),bytes(c)));
}
export function validKey(provider,key){return providers.includes(provider)&&typeof key==='string'&&key.length>=16&&key.length<=512&&/^[A-Za-z0-9_.-]+$/.test(key)}
export async function validateProviderKey(provider,key,fetcher=fetch){
 if(!validKey(provider,key))throw Error('Enter a valid API key.');
 const gemini=provider==='gemini',url=gemini?'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000':'https://api.groq.com/openai/v1/models';
 let response;try{response=await fetcher(url,{headers:gemini?{'x-goog-api-key':key}:{Authorization:'Bearer '+key},redirect:'manual',signal:AbortSignal.timeout(15000)})}catch{throw Error('Could not reach the provider. Try again.')}
 if(!response.ok)throw Error(response.status===401||response.status===403?'The provider rejected this key.':response.status===429?'Provider quota exceeded. Try again later.':'Unable to verify this provider key.');
 const data=await response.json();
 const ids=gemini?(data.models||[]).filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name?.replace(/^models\//,'')):(data.data||[]).filter(m=>m.active!==false).map(m=>m.id);
 const models=allow[provider].filter(m=>ids.includes(m));if(!models.length)throw Error('No supported chat models are available on this key.');
 return models;
}
export async function personalSettings(sql,user){
 const rows=await sql`SELECT provider,model,available_models,updated_at FROM app_user_ai_keys WHERE user_id=${user}`;
 const [account]=await sql`SELECT preferred_ai FROM app_users WHERE id=${user}`;
 return {preferred:account?.preferred_ai||'gemini',connections:rows.map(r=>({provider:r.provider,model:r.model,models:r.available_models,updatedAt:r.updated_at}))};
}
export async function connectKey(sql,env,user,provider,key,fetcher=fetch){
 const models=await validateProviderKey(provider,key,fetcher),encrypted=await encryptKey(env,user,provider,key);
 await sql`INSERT INTO app_user_ai_keys(user_id,provider,encrypted_key,model,available_models) VALUES(${user},${provider},${encrypted},${models[0]},${JSON.stringify(models)}::jsonb) ON CONFLICT(user_id,provider) DO UPDATE SET encrypted_key=EXCLUDED.encrypted_key,model=CASE WHEN EXCLUDED.available_models ? app_user_ai_keys.model THEN app_user_ai_keys.model ELSE EXCLUDED.model END,available_models=EXCLUDED.available_models,updated_at=now()`;
 return personalSettings(sql,user);
}
export async function personalChoice(sql,env,user){
 const rows=await sql`SELECT k.provider,k.encrypted_key,k.model,k.available_models,u.preferred_ai FROM app_user_ai_keys k JOIN app_users u ON u.id=k.user_id WHERE k.user_id=${user} AND u.google_sub IS NOT NULL AND NOT u.suspended ORDER BY (k.provider=u.preferred_ai) DESC,k.provider`;
 const inferenceEnv={},routes=[];
 for(const row of rows){
  if(!providers.includes(row.provider)||!allow[row.provider].includes(row.model)||!row.available_models?.includes(row.model))continue;
  try{inferenceEnv[row.provider==='gemini'?'GEMINI_API_KEY':'GROQ_API_KEY']=await decryptKey(env,user,row.provider,row.encrypted_key);routes.push({provider:row.provider,model:row.model})}catch{/* Invalidated credential; no shared fallback. */}
 }
 if(!routes.length)return null;
 const route=routes.shift();return {inferenceEnv,route,provider:route.provider,mode:'personal',nextProvider:async()=>routes.shift()||null,explicit:false};
}
