import {validAndroidChallenge,issueAndroidTicket,redeemAndroidTicket,androidReturnPage} from './android-auth.js';
import {characterAccess,listAccessibleCharacters,startableCharacter,accessibleConversation,listAccessibleConversations} from './character-access.js';
import {helpMessages,helpRoutes,helpReplyText} from './help.js';
import {startGoogle,finishGoogle,googleConfigured,clearOAuthCookie,readOAuthState} from './google-auth.js';
import {startOpenRouter,stageOpenRouterCallback,finishOpenRouter,clearOpenRouterCookies} from './openrouter-auth.js';
import {providers,personalSettings,connectKey,personalChoice,refreshPersonalModels} from './personal-ai.js';
import {routingState,MODEL,GROQ_QWEN_MODEL} from './model-routing.js';
import {EMOTION_VERSION,activeSceneHistory} from './emotional-engine.js';
import {validateAvatar,customAvatarSource} from '../public/avatar-data.js';
import {sessionAccount,sessionCookie,verifyCredentials,createSession,endSession,changePassword,resetPassword,createAccount,setSuspension,deleteAccount,normalizeUsername,validUsername,validPassword,validNewPassword,publicAccount,canChat,googleAccount,googleAdmin} from './accounts.js';
import {neon} from '@neondatabase/serverless';
import {validatePersona,compilePersona,boundedHistory,compactMemory} from './persona.js';
import {advanceSceneState,sceneContext,sceneReply,roleplayHistory,roleplayEvents,CONDITION_VERSION} from './continuity.js';
import {readAdminHistory} from './admin-history.js';
import {transcriptResponse} from './transcripts.js';
import {infer,inferWithFallback,providerPlan,providerModel,cloudSettings,modelChoices,evaluationSelection,geminiQuotaPlan,GroqError} from './inference.js';
import {DurableObject} from 'cloudflare:workers';
import {LocalBridge as BridgeCore,bridgeStub,localStatus,inferenceMode} from './local-bridge.js';
export class LocalBridge extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.relay=new BridgeCore(ctx,env)}
 fetch(req){return this.relay.fetch(req)}
 webSocketMessage(ws,msg){return this.relay.webSocketMessage(ws,msg)}
 webSocketClose(ws,code,reason){this.relay.webSocketClose(ws);try{ws.close(code,reason)}catch{}}
 webSocketError(ws){return this.relay.webSocketError(ws)}
}
const encoder=new TextEncoder();
// A safety ceiling, not a length target; the persona requests short, natural turns.
const ROLEPLAY_MAX_TOKENS=420;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(status,msg)=>{throw new HttpError(status,msg)};
const str=(x,n=100)=>String(x??'').trim().slice(0,n);
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
async function sign(secret,data){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64url(await crypto.subtle.sign('HMAC',key,encoder.encode(data)))}
async function same(a,b){const x=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(a))),y=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(b)));let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0}
function cookies(req){return Object.fromEntries((req.headers.get('Cookie')||'').split(';').map(x=>x.trim().split('=')).filter(x=>x.length===2))}
const cookie=(name,val,age)=>name+'='+val+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
async function identity(req,env){const raw=cookies(req).elsewhere_session||'',parts=raw.split('.');let owner=parts[0],header='';if(!UUID.test(owner||'')||!parts[1]||!(await same(parts[1],await sign(env.SESSION_SECRET,'session:'+owner)))){owner=crypto.randomUUID();header=cookie('elsewhere_session',owner+'.'+await sign(env.SESSION_SECRET,'session:'+owner),60*60*24*365)}return {owner,header}}
async function adminAuth(req,env,owner){let [exp,sig]=(cookies(req).elsewhere_admin||'').split('.');if(!exp||!sig||!Number.isFinite(+exp)||+exp<Date.now()||!env.ADMIN_KEY)return false;return same(sig,await sign(env.SESSION_SECRET,'admin:'+owner+':'+exp+':'+await sign(env.SESSION_SECRET,env.ADMIN_KEY)))}
async function adminCookie(env,owner){const exp=Date.now()+8*3600*1000;return cookie('elsewhere_admin',exp+'.'+await sign(env.SESSION_SECRET,'admin:'+owner+':'+exp+':'+await sign(env.SESSION_SECRET,env.ADMIN_KEY)),8*3600)}
function immutableResponse(response,headers){const h=new Headers(response.headers);for(const [k,v] of Object.entries(headers))if(v)h.append(k,v);return new Response(response.body,{status:response.status,headers:h})}
async function body(req,max=120000){if(Number(req.headers.get('Content-Length')||0)>max)fail(413,'Request too large');const raw=await req.text();if(raw.length>max)fail(413,'Request too large');try{return JSON.parse(raw)}catch{fail(400,'Invalid JSON')}}
const publicChar=r=>({id:r.id,slug:r.slug,name:r.display_name,universe:r.universe,description:r.description,tag:r.tag,avatar:customAvatarSource(r.avatar),visibility:r.private_owner_id?'private':r.visibility,owned:!!r.private_owner_id,version:Number(r.version||0)});
const adminChar=r=>({...publicChar(r),persona:r.persona});
const conversation=(r,msgs=[])=>({id:r.id,characterId:r.character_id,name:r.display_name,personaVersion:Number(r.version),test:r.private_test,updated:new Date(r.updated_at).getTime(),messages:msgs.map(m=>({role:m.role,content:m.content}))});
async function rate(sql,key,limit,seconds){const bucket=key+':'+Math.floor(Date.now()/(seconds*1000));let rows=await sql`INSERT INTO rate_limits(bucket,count,expires_at) VALUES (${bucket},1,now()+(${seconds}::int*interval '1 second')) ON CONFLICT(bucket) DO UPDATE SET count=rate_limits.count+1 RETURNING count`;if(rows[0].count>limit)fail(429,'Rate limit reached. Please try again later.')}
async function chooseProvider(env,sql,owner,req,{evaluation=false,groqOnly=false,selection}={}){
 const local=await localStatus(env),mode=inferenceMode(env,local);
 const selected=evaluation&&selection?evaluationSelection(env,local,selection.provider,selection.model):{provider:'auto'};
 if(!selected)fail(400,'Select a supported evaluation provider and model.');
 if(selected.provider!=='auto'&&!selected.configured)fail(503,'This provider is not configured or is offline.');
 const explicit=selected.provider!=='auto'?selected:null;
 const candidates=explicit?[explicit]:groqOnly?(env.GROQ_API_KEY?[{provider:'groq',model:providerModel(env,'groq')}]:[]):providerPlan(env,mode,local);
 if(!candidates.length)fail(503,local.routingUnavailable&&!explicit&&!groqOnly?'Model priority is temporarily unavailable. Please try again.':groqOnly?'Groq is not configured.':mode==='local'?(local.busy?'Local model is busy. Try again shortly.':'Local model is offline. Start the laptop bridge or switch to cloud.'):'No inference provider is available.');
 const ip=await sign(env.SESSION_SECRET,'ip:'+(req.headers.get('CF-Connecting-IP')||'unknown'));
 async function nextProvider(){
  while(candidates.length){
   const route=candidates.shift(),p=route.provider,model=route.model||providerModel(env,p,local);
   try{
    if(p==='groq'){const suffix=model===GROQ_QWEN_MODEL?':qwen':'';if(!evaluation){await rate(sql,'groq-ip'+suffix+':'+ip,90,86400);await rate(sql,'groq-session'+suffix+':'+owner,60,86400)}await rate(sql,'groq-global'+(suffix?'':':'+model),90,86400)}
    else if(p==='cloud'){const gemma=model===MODEL;if(!evaluation){await rate(sql,'ip:'+ip,gemma?180:45,86400);await rate(sql,'session:'+owner,gemma?120:40,86400)}await rate(sql,'global',gemma?180:60,86400)}
    else if(p==='gemini'){for(const guard of geminiQuotaPlan(model))await rate(sql,guard.key,guard.limit,guard.seconds)}
    else if(p==='openrouter'){if(!evaluation)fail(403,'Provider is restricted to private evaluation.');await rate(sql,'openrouter-eval-global',45,86400)}
    else{await rate(sql,'local-session:'+owner,100,86400);await rate(sql,'local-global',150,86400)}
    return route;
   }catch(e){if(e.status!==429)throw e}
  }
  return null;
 }
 const route=await nextProvider();if(!route)fail(429,'Daily inference quota reached. Try again after 00:00 UTC, or connect the local model in Auto mode.');
 return {route,provider:route.provider,local,mode,nextProvider,explicit:!!explicit||groqOnly,...(explicit?{model:explicit.model}: {})};
}
async function fetchConversation(sql,id,owner,admin,access){if(!UUID.test(id))fail(404,'Conversation not found');const row=await accessibleConversation(sql,id,owner,admin,access);if(!row)fail(404,'Conversation not found');return row}
async function createConversation(sql,owner,characterId,test,admin,access=characterAccess(null,admin)){if(test&&!admin)fail(403,'Admin access required');const c=await startableCharacter(sql,characterId,test,access);if(!c)fail(404,'Character not available');const id=crypto.randomUUID(),greeting=c.persona.greeting;await sql.transaction([sql`INSERT INTO conversations(id,owner_id,character_id,pinned_persona_version_id,private_test) VALUES(${id},${owner},${c.id},${c.persona_id},${test})`,sql`INSERT INTO messages(conversation_id,role,content) VALUES(${id},'assistant',${greeting})`,sql`INSERT INTO conversation_state(conversation_id) VALUES(${id})`]);return conversation({id,character_id:c.id,display_name:c.display_name,version:c.version,private_test:test,updated_at:new Date()},[{role:'assistant',content:greeting}])}
async function createPrivateTest(sql,owner,c){
 if(!c||!c.id)fail(400,'Character required');const id=str(c.id,80);if(id.startsWith('personal-'))fail(404,'Character not available');let p;try{p=validatePersona(c.persona)}catch(e){fail(400,e.message)}const [existing]=await sql`SELECT id,display_name FROM characters WHERE id=${id} AND private_owner_id IS NULL`;
 if(!existing){await saveCharacter(sql,id,{...c,visibility:'draft'});return createConversation(sql,owner,id,true,true)}
 const convId=crypto.randomUUID(),compiled=compilePersona(p,{variant:'B'});const [v]=await sql`INSERT INTO persona_versions(character_id,version,schema_version,persona,compiled_prompt,provenance,created_by) SELECT ${id},COALESCE(max(version),0)+1,1,${JSON.stringify(p)}::jsonb,${compiled},'{"private_test":true}'::jsonb,'operator' FROM persona_versions WHERE character_id=${id} RETURNING id,version`;
 await sql.transaction([sql`INSERT INTO conversations(id,owner_id,character_id,pinned_persona_version_id,private_test) VALUES(${convId},${owner},${id},${v.id},true)`,sql`INSERT INTO messages(conversation_id,role,content) VALUES(${convId},'assistant',${p.greeting})`,sql`INSERT INTO conversation_state(conversation_id) VALUES(${convId})`]);
 return conversation({id:convId,character_id:id,display_name:existing.display_name,version:v.version,private_test:true,updated_at:new Date()},[{role:'assistant',content:p.greeting}])
}
async function saveCharacter(sql,id,c){if(id.startsWith('personal-'))fail(404,'Character not available');if(!/^[a-z0-9-]{1,80}$/i.test(id))fail(400,'Invalid character ID');const name=str(c.name,80),universe=str(c.universe,100),tag=str(c.tag,40),desc=str(c.description,1000);if(!name)fail(400,'Display name required');let p;try{p=validatePersona(c.persona)}catch(e){fail(400,e.message)}let avatar;try{avatar=validateAvatar(c.avatar)}catch(e){fail(400,e.message)}const visibility=c.visibility==='published'?'published':'draft',slug=str(c.slug||id,80).replace(/[^a-z0-9-]/gi,'-').toLowerCase()||id;const compiled=compilePersona(p,{variant:'B'});
 const result=await sql.transaction([
  sql`INSERT INTO characters(id,slug,display_name,universe,description,avatar,tag,visibility) VALUES(${id},${slug},${name},${universe},${desc},${avatar},${tag},${visibility}) ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name,universe=excluded.universe,description=excluded.description,avatar=excluded.avatar,tag=excluded.tag,visibility=excluded.visibility,updated_at=now() WHERE characters.private_owner_id IS NULL`,
  sql`INSERT INTO persona_versions(character_id,version,schema_version,persona,compiled_prompt,created_by) SELECT ${id},COALESCE(max(version),0)+1,1,${JSON.stringify(p)}::jsonb,${compiled},'operator' FROM persona_versions WHERE character_id=${id}`,
  sql`UPDATE characters SET active_persona_version_id=(SELECT max(id) FROM persona_versions WHERE character_id=${id}) WHERE id=${id}`,
  sql`SELECT c.*,v.version,v.persona FROM characters c JOIN persona_versions v ON v.id=c.active_persona_version_id WHERE c.id=${id}`
 ]);return adminChar(result[3][0]);
}
function streamingResponse(task,ctx){const {readable,writable}=new TransformStream();const writer=writable.getWriter();const send=async obj=>{await writer.write(encoder.encode('data: '+JSON.stringify(obj)+'\n\n'))};ctx.waitUntil((async()=>{try{await task(send)}catch{try{await send({error:'Generation failed. Please try again.'})}catch{}}finally{try{await writer.close()}catch{}}})());return new Response(readable,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
function openRouterHeaders(list,extra={}){const h=new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...extra});for(const c of list)h.append('Set-Cookie',c);return h}
async function handle(req,env,ctx,sql,owner,admin,path,guest,account){let method=req.method;const access=characterAccess(account,admin),personal=!!account?.google_sub&&!admin;
 if(method!=='GET'&&method!=='HEAD'&&req.headers.get('Origin')!==new URL(req.url).origin)fail(403,'Invalid origin');
 if(path==='/help'&&method==='POST'){
  let messages;try{messages=helpMessages(await body(req,12000))}catch(e){fail(e.status||400,e.message)}
  const ip=await sign(env.SESSION_SECRET,'help-ip:'+(req.headers.get('CF-Connecting-IP')||'unknown'));
  // Independent, deliberately small support allowance, plus shared provider guards.
  await rate(sql,'help-ip:'+ip,12,86400);
  await rate(sql,'help-user:'+owner,account?10:3,86400);
  await rate(sql,'help-global-minute',5,60);
  await rate(sql,'help-global-day',40,86400);
  const routes=helpRoutes(env);
  for(const route of routes){
   try{
    if(route.provider==='groq')await rate(sql,'groq-global:'+route.model,90,86400);
    else for(const guard of geminiQuotaPlan(route.model))await rate(sql,guard.key,guard.limit,guard.seconds);
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);let answer='';
    try{for await(const chunk of infer(env,messages,abort.signal,{...route,maxTokens:300})){answer+=chunk;if(answer.length>=1800){abort.abort();break;}}}
    finally{clearTimeout(timer)}
    const reply=helpReplyText(answer);if(reply)return json({reply});
   }catch{/* Try only the operator's next configured support provider. */}
  }
  fail(503,'Live Help is temporarily unavailable. Use the quick setup guide below or try again later.');
 }
 if(path==='/auth/openrouter/callback'&&method==='GET'){
  try{
   await rate(sql,'openrouter-callback:'+await sign(env.SESSION_SECRET,req.headers.get('CF-Connecting-IP')||'unknown'),30,600);
   return new Response(null,{status:303,headers:openRouterHeaders(await stageOpenRouterCallback(env,req),{Location:'/?openrouter=finish#my-ai'})});
  }catch{return new Response(null,{status:303,headers:openRouterHeaders(clearOpenRouterCookies(),{Location:'/?openrouter=error#my-ai'})});}
 }
 if(path==='/auth/google/start'&&method==='GET'){
  if(!googleConfigured(env))fail(503,'Google sign-in is not yet configured.');
  const challenge=new URL(req.url).searchParams.get('android_challenge');
  if(challenge!==null&&!validAndroidChallenge(challenge))fail(400,'Invalid app sign-in.');
  if(account&&!challenge)fail(409,'Sign out before switching accounts.');
  await rate(sql,'google-start:'+await sign(env.SESSION_SECRET,req.headers.get('CF-Connecting-IP')||'unknown'),30,600);
  return startGoogle(env,challenge);
 }
 if(path==='/auth/google/callback'&&method==='GET'){
  const h=new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});h.append('Set-Cookie',clearOAuthCookie());
  let challenge;
  try{
   await rate(sql,'google-callback:'+await sign(env.SESSION_SECRET,req.headers.get('CF-Connecting-IP')||'unknown'),30,600);
   challenge=(await readOAuthState(env,req)).androidChallenge;
   if(account&&!challenge)throw Error('Already signed in');
   const identity=await finishGoogle(env,req),user=await googleAccount(sql,identity);
   if(!user)throw Error('Account suspended');
   if(challenge){
    const ticket=await issueAndroidTicket(env,user,challenge);
    h.set('Content-Type','text/html; charset=utf-8');h.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    h.set('X-Content-Type-Options','nosniff');
    return new Response(androidReturnPage(challenge,ticket),{headers:h});
   }
   const token=await createSession(sql,user);h.append('Set-Cookie',sessionCookie(token));h.append('Set-Cookie',cookie('elsewhere_admin','',0));h.set('Location',await googleAdmin(user,env)?'/admin':'/#my-ai');
  }catch{
   if(challenge){
    h.set('Content-Type','text/html; charset=utf-8');h.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    h.set('X-Content-Type-Options','nosniff');return new Response(androidReturnPage(challenge),{headers:h});
   }
   h.set('Location','/?google_error=1')
  }
  return new Response(null,{status:303,headers:h});
 }
 if(path==='/auth/google/android/exchange'&&method==='POST'){
  if(account||admin)fail(409,'Sign out before switching accounts.');
  const ip=await sign(env.SESSION_SECRET,'android-google:'+ (req.headers.get('CF-Connecting-IP')||'unknown'));
  await rate(sql,'android-google-exchange:'+ip,20,600);
  const b=await body(req,2500);
  try{
   const user=await redeemAndroidTicket(sql,env,b.ticket,b.verifier),token=await createSession(sql,user);
   const h=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'});h.append('Set-Cookie',sessionCookie(token));h.append('Set-Cookie',cookie('elsewhere_admin','',0));
   return new Response(JSON.stringify({account:publicAccount(user,await googleAdmin(user,env))}),{headers:h});
  }catch{fail(401,'App sign-in expired or invalid. Try Continue with Google again.');}
 }
 if(path==='/auth/login'&&method==='POST'){
  if(account)fail(409,'Sign out before switching accounts');
  const b=await body(req),username=normalizeUsername(b?.username),password=b?.password;
  const ip=await sign(env.SESSION_SECRET,'user-login-ip:'+(req.headers.get('CF-Connecting-IP')||'unknown'));
  await rate(sql,'user-login:'+ip,12,600);
  if(!validUsername(username)||!validPassword(password))fail(401,'Invalid username or password');
  await rate(sql,'account-login:'+await sign(env.SESSION_SECRET,username),15,600);
  const verified=await verifyCredentials(sql,username,password);if(!verified)fail(401,'Invalid username or password');
  if(b.importChats===true)await sql`UPDATE conversations SET owner_id=${verified.id} WHERE owner_id=${guest} AND NOT private_test`;
  const token=await createSession(sql,verified),h=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'});h.append('Set-Cookie',sessionCookie(token));h.append('Set-Cookie',cookie('elsewhere_admin','',0));
  return new Response(JSON.stringify({account:publicAccount(verified)}),{headers:h});
 }
 if(path==='/auth/logout'&&method==='POST'){
  await endSession(sql,cookies(req).elsewhere_account);const h=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'});h.append('Set-Cookie',sessionCookie('',0));h.append('Set-Cookie',cookie('elsewhere_admin','',0));for(const c of clearOpenRouterCookies())h.append('Set-Cookie',c);return new Response(JSON.stringify({ok:true}),{headers:h});
 }
 if(path==='/auth/password'&&method==='POST'){
  if(!account)fail(401,'Sign in required');if(account.google_sub)fail(403,'Google accounts use Google sign-in.');await rate(sql,'password-change:'+account.id,8,600);
  const b=await body(req);if(!validPassword(b?.current)||!validNewPassword(b?.password)||b.current===b.password)fail(400,'Choose a different password of at least 12 characters (at most 72 UTF-8 bytes).');
  const changed=await changePassword(sql,account,b.current,b.password);if(!changed)fail(401,'Current password is incorrect or the account changed.');
  const token=await createSession(sql,changed);return json({account:publicAccount(changed)},200,{'Set-Cookie':sessionCookie(token)});
 }
 if(path==='/status'&&method==='GET'&&personal){const settings=await personalSettings(sql,account.id),primary=settings.connections.find(c=>c.provider===settings.preferred)||settings.connections[0];return json({database:true,account:publicAccount(account),accountRequired:true,googleConfigured:googleConfigured(env),inference:!!primary,admin:false,model:primary?.model||'',providerMode:'personal',primaryProvider:primary?.provider||null});}
 if(path==='/status'&&method==='GET'){const local=await localStatus(env),mode=inferenceMode(env,local),providers=providerPlan(env,mode,{...local,busy:false});return json({database:true,googleConfigured:googleConfigured(env),account:publicAccount(account,admin),accountRequired:true,inference:!!providers.length,admin,model:providers[0]?.model||'',providerMode:mode,primaryProvider:providers[0]?.provider||null,...cloudSettings(env),localOnline:local.online,localModel:local.model,...(admin?{localPaired:!!local.paired}: {})});}
 if(path==='/characters'&&method==='GET'){const rows=await listAccessibleCharacters(sql,access);return json({characters:rows.map(publicChar)})}
 if(path.startsWith('/me/')){
  if(!account?.google_sub)fail(403,'Google sign-in required.');
  const user=account.id;
  if(path==='/me/ai'&&method==='GET')return json(await personalSettings(sql,user));
  if(path==='/me/ai/openrouter/start'&&method==='POST'){
   await rate(sql,'personal-openrouter:'+user,12,600);
   const result=await startOpenRouter(env,user,cookies(req).elsewhere_account);
   return new Response(JSON.stringify({url:result.url}),{headers:openRouterHeaders(result.cookies,{'Content-Type':'application/json'})});
  }
  if(path==='/me/ai/openrouter/finish'&&method==='POST'){
   const headers=openRouterHeaders(clearOpenRouterCookies(),{'Content-Type':'application/json'});
   try{
    await rate(sql,'personal-openrouter-finish:'+user,12,600);
    const key=await finishOpenRouter(env,req,user,cookies(req).elsewhere_account);
    return new Response(JSON.stringify(await connectKey(sql,env,user,'openrouter',key)),{headers});
   }catch{return new Response(JSON.stringify({error:'OpenRouter connection failed. Authorize again; if a key was created, revoke it in your OpenRouter settings.'}),{status:400,headers});}
  }
  if(path==='/me/ai/openrouter/refresh'&&method==='POST'){
   await rate(sql,'personal-openrouter-refresh:'+user,12,600);
   try{return json(await refreshPersonalModels(sql,env,user,'openrouter'))}catch{fail(400,'Could not refresh your free models. Reconnect OpenRouter or try again later.');}
  }
  const keyRoute=path.match(/^\/me\/ai\/(gemini|groq|openrouter)$/);
  if(keyRoute&&keyRoute[1]!=='openrouter'&&method==='PUT'){
   await rate(sql,'personal-keys:'+user,12,600);const b=await body(req,2048);
   try{return json(await connectKey(sql,env,user,keyRoute[1],b.key))}catch(e){fail(400,/^(Enter a valid|The provider rejected|Could not reach|Provider quota|Unable to verify|No supported)/.test(e.message)?e.message:'Could not securely connect this key. Try again.')}
  }
  if(keyRoute&&method==='DELETE'){await sql`DELETE FROM app_user_ai_keys WHERE user_id=${user} AND provider=${keyRoute[1]}`;return json(await personalSettings(sql,user));}
  if(path==='/me/ai'&&method==='PUT'){
   const b=await body(req,3000);if(!providers.includes(b.preferred)||!providers.includes(b.provider)||typeof b.model!=='string')fail(400,'Choose a connected provider and model.');
   const result=await sql.transaction([sql`UPDATE app_user_ai_keys SET model=${b.model},updated_at=now() WHERE user_id=${user} AND provider=${b.provider} AND available_models ? ${b.model} RETURNING provider`,sql`UPDATE app_users SET preferred_ai=${b.preferred} WHERE id=${user} AND EXISTS(SELECT 1 FROM app_user_ai_keys WHERE user_id=${user} AND provider=${b.preferred})`]);
   if(!result[0].length)fail(400,'This model is not available on your connected key.');
   return json(await personalSettings(sql,user));
  }
  if(path==='/me/characters'&&method==='GET'){
   const rows=await sql`SELECT c.*,v.version,v.persona FROM characters c JOIN persona_versions v ON c.active_persona_version_id=v.id WHERE c.private_owner_id=${user} AND c.archived_at IS NULL ORDER BY c.updated_at DESC LIMIT 50`;
   return json({characters:rows.map(adminChar)});
  }
  const charRoute=path.match(/^\/me\/characters\/(personal-[0-9a-f-]+)$/);
  if((path==='/me/characters'&&method==='POST')||(charRoute&&method==='PUT')){
   await rate(sql,'personal-character-edit:'+user,30,3600);
   const b=await body(req,120000),name=str(b.name,80);if(!name)fail(400,'Name required.');
   let p;try{p=validatePersona(b.persona)}catch(e){fail(400,e.message)}
   const id=charRoute?charRoute[1]:'personal-'+crypto.randomUUID(),compiled=compilePersona(p,{variant:'B'});
   const [existing]=await sql`SELECT id FROM characters WHERE id=${id} AND private_owner_id=${user} AND archived_at IS NULL`;
   if(charRoute&&!existing)fail(404,'Character not found.');
   const [count]=await sql`SELECT count(*)::int AS total FROM characters WHERE private_owner_id=${user} AND archived_at IS NULL`;
   if(!charRoute&&count.total>=50)fail(429,'Archive a character before creating another.');
   const result=await sql.transaction([
    sql`INSERT INTO characters(id,slug,display_name,universe,description,tag,visibility,private_owner_id) VALUES(${id},${id},${name},${str(b.universe,100)},${str(b.description,1000)},${str(b.tag,40)},'draft',${user}) ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,universe=EXCLUDED.universe,description=EXCLUDED.description,tag=EXCLUDED.tag,updated_at=now() WHERE characters.private_owner_id=${user} AND characters.archived_at IS NULL RETURNING id`,
    sql`INSERT INTO persona_versions(character_id,version,schema_version,persona,compiled_prompt,created_by) SELECT ${id},COALESCE(max(v.version),0)+1,1,${JSON.stringify(p)}::jsonb,${compiled},'personal' FROM characters c LEFT JOIN persona_versions v ON v.character_id=c.id WHERE c.id=${id} AND c.private_owner_id=${user} AND c.archived_at IS NULL GROUP BY c.id`,
    sql`UPDATE characters SET active_persona_version_id=(SELECT max(id) FROM persona_versions WHERE character_id=${id}) WHERE id=${id} AND private_owner_id=${user} AND archived_at IS NULL`,
    sql`SELECT c.*,v.version,v.persona FROM characters c JOIN persona_versions v ON c.active_persona_version_id=v.id WHERE c.id=${id} AND c.private_owner_id=${user} AND c.archived_at IS NULL`
   ]);
   if(!result[3][0])fail(404,'Character not found.');
   return json({character:adminChar(result[3][0])},charRoute?200:201);
  }
  if(charRoute&&method==='DELETE'){const rows=await sql`UPDATE characters SET archived_at=now() WHERE id=${charRoute[1]} AND private_owner_id=${user} AND archived_at IS NULL RETURNING id`;if(!rows.length)fail(404,'Character not found.');return json({ok:true});}
  fail(404,'Not found');
 }
 if(path==='/admin/login'&&method==='POST'){if(account?.google_sub)fail(403,'Sign out of your Google account before using the admin area.');const ip=await sign(env.SESSION_SECRET,'ip:'+(req.headers.get('CF-Connecting-IP')||'unknown'));await rate(sql,'login:'+ip,5,600);const b=await body(req);if(!env.ADMIN_KEY||typeof b.key!=='string'||b.key.length>500||!await same(b.key,env.ADMIN_KEY))fail(401,'Invalid admin key');return json({ok:true},200,{'Set-Cookie':await adminCookie(env,guest)})}
 if(path==='/admin/logout'&&method==='POST'){
  if(account?.google_sub&&admin){
   await endSession(sql,cookies(req).elsewhere_account);
   const h=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'});h.append('Set-Cookie',sessionCookie('',0));h.append('Set-Cookie',cookie('elsewhere_admin','',0));for(const c of clearOpenRouterCookies())h.append('Set-Cookie',c);
   return new Response(JSON.stringify({ok:true}),{headers:h});
  }
  return json({ok:true},200,{'Set-Cookie':cookie('elsewhere_admin','',0)});
 }
 if(path.startsWith('/admin/')&&!admin)fail(403,'Admin access required');
 if(path.startsWith('/admin/history/')){if(method==='GET'&&path.endsWith('/export'))await rate(sql,'admin-export:'+owner,60,600);const result=await readAdminHistory(sql,{path,method,admin,searchParams:new URL(req.url).searchParams});return result.response||json(result.data,result.status);}
 if(path==='/admin/accounts'&&method==='GET'){
  const rows=await sql`SELECT username,must_change_password,suspended,updated_at,google_sub FROM app_users ORDER BY username`;
  return json({accounts:rows.map(r=>({username:r.username,mustChange:r.must_change_password,suspended:r.suspended,updatedAt:r.updated_at,google:!!r.google_sub}))});
 }
 if(path==='/admin/accounts/create'&&method==='POST'){
  await rate(sql,'account-admin:'+guest,20,600);const b=await body(req),user=normalizeUsername(b?.username);
  if(!validUsername(user)||!validNewPassword(b?.password))fail(400,'Use a username of 3–40 letters, numbers or underscores and a password of at least 12 characters (at most 72 UTF-8 bytes).');
  const result=await createAccount(sql,user,b.password);if(!result)fail(409,'Username already exists');return json({account:result},201);
 }
 if(path==='/admin/accounts/reset'&&method==='POST'){
  await rate(sql,'account-admin:'+guest,20,600);const b=await body(req),user=normalizeUsername(b?.username);
  if(!validUsername(user)||(b.password!==undefined&&!validNewPassword(b.password)))fail(400,'Invalid username or password. Use at least 12 characters (at most 72 UTF-8 bytes).');
  const result=await resetPassword(sql,user,b.password);if(!result)fail(404,'Account not found');return json(result);
 }
 if(path==='/admin/accounts/suspend'&&method==='POST'){
  await rate(sql,'account-admin:'+guest,20,600);const b=await body(req),user=normalizeUsername(b?.username);
  if(!validUsername(user)||typeof b.suspended!=='boolean')fail(400,'Invalid account or suspension state');
  const result=await setSuspension(sql,user,b.suspended);if(!result)fail(404,'Account not found');return json({account:result});
 }
 if(path==='/admin/accounts/delete'&&method==='POST'){
  await rate(sql,'account-admin:'+guest,20,600);const b=await body(req),user=normalizeUsername(b?.username);
  if(!validUsername(user)||b.confirmation!==user)fail(400,'Type the exact username to confirm permanent deletion.');
  const result=await deleteAccount(sql,user,b.confirmation);if(!result)fail(404,'Account not found');return json({ok:true,deletedConversations:result.deleted_conversations});
 }
 if((path==='/conversations'||path.startsWith('/conversations/'))&&!canChat(account,admin))fail(account?403:401,account?'Change your temporary password to continue.':'Sign in to access conversations.');

 if(path.startsWith('/admin/local/')){
  const endpoint=path.slice('/admin/local/'.length);
  const routes={status:['GET','/status'],pair:['POST','/pair/issue'],revoke:['POST','/pair/revoke'],mode:['POST','/mode']};
  const target=routes[endpoint];if(!target||target[0]!==method)fail(404,'Not found');
  if(!env.LOCAL_BRIDGE)fail(503,'Local connector is not configured');
  if(method==='POST')await rate(sql,'local-admin:'+owner,30,600);
  const init={method,headers:{'Content-Type':'application/json'}};
  if(method==='POST')init.body=JSON.stringify(endpoint==='mode'?await body(req):{});
  const result=await bridgeStub(env).fetch('http://local-bridge'+target[1],init);
  const data=await result.json();return json(endpoint==='status'||endpoint==='mode'||endpoint==='revoke'?{...data,mode:inferenceMode(env,data),...cloudSettings(env)}:data,result.status);
 }
 if(path==='/admin/model-routing'&&(method==='GET'||method==='PUT')){
  const local=await localStatus(env);
  if(local.routingUnavailable)fail(503,'Model priority storage is temporarily unavailable.');
  if(method==='GET')return json(routingState(env,{...local,mode:inferenceMode(env,local)}));
  await rate(sql,'model-routing-admin:'+owner,30,600);
  const input=await body(req,10000);
  const result=await bridgeStub(env).fetch('http://local-bridge/model-routing',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const data=await result.json();return json(result.ok?{...data,mode:inferenceMode(env,local)}:data,result.status);
 }
 if(path==='/admin/providers'&&method==='GET'){const local=await localStatus(env);return json({choices:modelChoices(env,local),...cloudSettings(env)});}
 if(path==='/admin/groq/test'&&method==='POST'){
  await rate(sql,'groq-test:'+guest,5,600);const choice=await chooseProvider(env,sql,owner,req,{evaluation:true,groqOnly:true});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{let answer='',transport='direct';for await(const delta of infer(env,[{role:'user',content:'Reply with only OK.'}],controller.signal,{provider:'groq',maxTokens:128,onTransport:t=>transport=t}))answer+=delta;if(!answer.trim())throw new GroqError(0,'returned no text.');return json({ok:true,model:providerModel(env,choice.provider),transport})}catch(e){fail(503,e instanceof GroqError?e.message:controller.signal.aborted?'Groq test timed out.':'Groq returned an invalid stream.')}finally{clearTimeout(timer)}
 }
 if(path==='/admin/evaluate'&&method==='POST'){const b=await body(req);if(!['A','B','C'].includes(b.variant)||!Array.isArray(b.messages)||b.messages.length>64)fail(400,'Invalid evaluation request');await rate(sql,'eval:'+owner,60,86400);const [row]=await sql`SELECT v.persona,c.display_name FROM characters c JOIN persona_versions v ON v.id=c.active_persona_version_id WHERE c.id=${str(b.characterId,80)} AND c.private_owner_id IS NULL`;if(!row)fail(404,'Character unavailable');const scene=advanceSceneState({},b.messages,row.display_name),active=activeSceneHistory(b.messages),history=boundedHistory(roleplayHistory(active.slice(-16),row.display_name)),input=b.messages.at(-1)?.content||'',direct=sceneReply(scene,input,row.display_name);if(direct)return json({reply:direct,latencyMs:0,approximateInputTokens:0,approximateOutputTokens:0,model:'',provider:'scene'});const choice=await chooseProvider(env,sql,owner,req,{evaluation:true,selection:{provider:b.provider,model:b.model}});const memory=b.variant==='C'&&active.length>16?compactMemory('',roleplayHistory(active.slice(0,-16),row.display_name)):'',system=compilePersona(row.persona,{variant:b.variant,input,memory,scene:sceneContext(scene,row.display_name)})+'\nFor this evaluation, reply exactly as in a natural roleplay turn; do not pad.';const begin=Date.now();let answer='',actual=choice.provider,actualModel=choice.route.model||providerModel(env,choice.provider,choice.local);const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),45000);try{for await(const event of roleplayEvents(inferWithFallback(env,[{role:'system',content:system},...history],abort.signal,choice,{maxTokens:ROLEPLAY_MAX_TOKENS}),{input,name:row.display_name,persona:row.persona,scene})){if(event.provider){actual=event.provider;actualModel=event.model;}else answer+=event.delta}if(!answer)fail(503,'No evaluation reply was returned.');}catch(e){if(e instanceof HttpError)throw e;fail(503,abort.signal.aborted?'Evaluation timed out.':(/^(Gemini|OpenRouter) (request failed \(HTTP [0-9]{3}\)\.|network request failed\.|returned no visible dialogue\.)/.test(e.message)?e.message:actual+' did not return a valid reply. Check its API key, quota and model availability.'))}finally{clearTimeout(timer)}return json({reply:answer,latencyMs:Date.now()-begin,approximateInputTokens:Math.ceil((system.length+history.reduce((n,m)=>n+m.content.length,0))/4),approximateOutputTokens:Math.ceil(answer.length/4),model:actualModel,provider:actual})}
 if(path==='/admin/characters'&&method==='GET'){const rows=await sql`SELECT c.*,v.version,v.persona FROM characters c LEFT JOIN persona_versions v ON v.id=c.active_persona_version_id WHERE c.private_owner_id IS NULL ORDER BY c.created_at LIMIT 100`;return json({characters:rows.map(adminChar)})}
 let a=path.match(/^\/admin\/characters\/([^/]+)(\/versions)?$/);if(a&&a[2]&&method==='GET'){let rows=await sql`SELECT version,persona,created_at,provenance FROM persona_versions WHERE character_id=${a[1]} AND EXISTS(SELECT 1 FROM characters c WHERE c.id=${a[1]} AND c.private_owner_id IS NULL) ORDER BY version LIMIT 80`;return json({versions:rows})}if(a&&!a[2]&&method==='PUT'){const c=await body(req,400000);return json({character:await saveCharacter(sql,a[1],c)})}
 if((path==='/conversations'||path==='/admin/test-chat')&&method==='POST'){await rate(sql,'create:'+owner,50,86400);const b=await body(req,path==='/admin/test-chat'?400000:120000);return json({conversation:path==='/admin/test-chat'&&b.character?await createPrivateTest(sql,owner,b.character):await createConversation(sql,owner,str(b.characterId,80),path==='/admin/test-chat',admin,access)},201)}
 if(path==='/conversations'&&method==='GET'){const rows=await listAccessibleConversations(sql,owner,admin,access);return json({conversations:rows.map(r=>conversation(r,[{role:'assistant',content:r.last_message||''}]))})}
 let match=path.match(/^\/conversations\/([^/]+)(\/messages|\/new|\/export)?$/);
 if(match){const id=match[1];const row=await fetchConversation(sql,id,owner,admin,access);
  if(match[2]==='/export'&&method==='GET'){await rate(sql,'chat-export:'+owner,60,600);return transcriptResponse(sql,{id,owner,botId:row.character_id,name:row.display_name,username:account?.username||'You',createdAt:row.created_at,updatedAt:row.updated_at,allowPrivate:admin});}
  if(match[2]==='/new'&&method==='POST'){await rate(sql,'create:'+owner,50,86400);return json({conversation:await createConversation(sql,owner,row.character_id,!!row.private_test,admin,access)},201);}
  if(!match[2]&&method==='GET'){const msgs=await sql`SELECT role,content FROM (SELECT id,role,content FROM messages WHERE conversation_id=${id} ORDER BY id DESC LIMIT 300) m ORDER BY id`;return json({conversation:conversation(row,msgs)})}
  if(!match[2]&&method==='DELETE'){await sql`DELETE FROM conversations WHERE id=${id} AND owner_id=${owner}`;return json({ok:true})}
  if(match[2]==='/messages'&&method==='POST'){
   if(!personal&&!env.AI&&!env.GROQ_API_KEY&&!env.GEMINI_API_KEY&&!env.LOCAL_BRIDGE)fail(503,'Inference is not configured');const b=await body(req),content=typeof b.content==='string'?b.content.trim():'';if(!content||content.length>5000||!UUID.test(b.requestId||''))fail(400,'Invalid message or request ID');const requestId=b.requestId;
   const prior=await sql`SELECT role,content FROM messages WHERE conversation_id=${id} AND request_id=${requestId}`;const priorReply=prior.find(x=>x.role==='assistant');if(priorReply)return streamingResponse(async send=>{await send({delta:priorReply.content});await send({done:true})},ctx);
   const locked=await sql`UPDATE conversations SET generation_started_at=now() WHERE id=${id} AND (generation_started_at IS NULL OR generation_started_at<now()-interval '3 minutes') RETURNING id`;if(!locked.length)fail(409,'Another reply is already generating');
   const release=()=>sql`UPDATE conversations SET generation_started_at=NULL,updated_at=now() WHERE id=${id}`;
   try{
    const [state]=await sql`SELECT memory_summary,scene_state FROM conversation_state WHERE conversation_id=${id}`;
    const previous=state?.scene_state||{};
    const priorScenes=previous.continuity_version===1&&previous.condition_version===CONDITION_VERSION&&previous.emotion?.version===EMOTION_VERSION
      ?await sql`SELECT id,role,content FROM messages WHERE conversation_id=${id} AND id>${Number(previous.throughId)||0} ORDER BY id`
      :await sql`SELECT id,role,content FROM (SELECT id,role,content FROM messages WHERE conversation_id=${id} ORDER BY id DESC LIMIT 500) z ORDER BY id`;
    let scene=advanceSceneState(previous,priorScenes,row.display_name);
    const direct=sceneReply(scene,content,row.display_name);
    let choice=null;
    if(personal){
     await rate(sql,'personal-minute:'+owner,40,60);
     choice=await personalChoice(sql,env,owner);if(!choice)fail(403,'Connect your own AI provider in My AI before chatting.');if(direct)choice=null;
    }else if(!direct)choice=await chooseProvider(env,sql,owner,req);
    if(direct)await rate(sql,'scene:'+owner,120,600);
    await sql`INSERT INTO messages(conversation_id,role,content,request_id) VALUES(${id},'user',${content},${requestId}) ON CONFLICT (conversation_id,request_id,role) DO NOTHING`;
    const recent=await sql`SELECT id,role,content FROM (SELECT id,role,content FROM messages WHERE conversation_id=${id} ORDER BY id DESC LIMIT 28) z ORDER BY id`;
    scene=advanceSceneState(scene,recent,row.display_name);
    const active=activeSceneHistory(recent).filter(m=>!scene.freshFromId||Number(m.id)>=scene.freshFromId);
    const current=active.slice(-16),old=active.slice(0,-16);const fresh=Number(scene.freshFromId||0)>Number(previous.freshFromId||0);let memory=fresh?'':state?.memory_summary||'';
    const last=fresh?Number(scene.freshFromId||0)-1:Number(previous.last_compacted||0),newOld=old.filter(x=>Number(x.id)>last);
    if(newOld.length>=4){memory=compactMemory(memory,roleplayHistory(newOld,row.display_name));scene.last_compacted=Number(newOld.at(-1).id);}
    await sql`INSERT INTO conversation_state(conversation_id,memory_summary,scene_state) VALUES(${id},${memory},${JSON.stringify(scene)}::jsonb) ON CONFLICT(conversation_id) DO UPDATE SET memory_summary=EXCLUDED.memory_summary,scene_state=EXCLUDED.scene_state,updated_at=now()`;
    const system=compilePersona(row.persona,{input:content,memory,scene:sceneContext(scene,row.display_name)});const messages=[{role:'system',content:system},...boundedHistory(roleplayHistory(current,row.display_name))];
    return streamingResponse(async send=>{let answer='';const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),190000);try{
      if(direct){answer=direct;await send({provider:'scene',model:''});await send({delta:answer})}
      else for await(const event of roleplayEvents(inferWithFallback(choice.inferenceEnv||env,messages,abort.signal,choice,{maxTokens:ROLEPLAY_MAX_TOKENS}),{input:content,name:row.display_name,persona:row.persona,scene})){if(event.provider){await send(event);continue}answer+=event.delta;await send(event)}
      if(!answer)throw Error('Empty reply');await sql`INSERT INTO messages(conversation_id,role,content,request_id) VALUES(${id},'assistant',${answer},${requestId}) ON CONFLICT (conversation_id,request_id,role) DO NOTHING`;await send({done:true})}finally{clearTimeout(timer);await release()}},ctx);
   }catch(e){await release();throw e}
  }
 }
 fail(404,'Not found');
}
export default {async fetch(req,env,ctx){const url=new URL(req.url);if(url.pathname==='/personas.js')return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});if(!url.pathname.startsWith('/api/')){const assetRequest=/^\/admin(?:\/.*)?$/.test(url.pathname)?new Request(new URL('/',url),req):req;const res=await env.ASSETS.fetch(assetRequest);return immutableResponse(res,{'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"})}const path=url.pathname.slice(4);if(path==='/local/connect'||path==='/local/pair'){
 if(!env.LOCAL_BRIDGE)return json({error:'Local connector unavailable'},503);
 try{
  if(path==='/local/connect'){if(req.method!=='GET')return json({error:'Method not allowed'},405);return await bridgeStub(env).fetch(new Request('http://local-bridge/connect',req))}
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  if(Number(req.headers.get('Content-Length')||0)>2048)return json({error:'Request too large'},413);
  const raw=await req.text();if(raw.length>2048)return json({error:'Request too large'},413);
  return await bridgeStub(env).fetch('http://local-bridge/pair/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:raw});
 }catch{return json({error:'Local connector unavailable'},503)}
}if(!env.DATABASE_URL||!env.SESSION_SECRET){return json({error:'Service temporarily unavailable. Please try again later.'},503)}try{const sql=neon(env.DATABASE_URL);
 const {owner:guest,header}=await identity(req,env);const account=await sessionAccount(sql,cookies(req).elsewhere_account);const owner=account?.id||guest;const admin=account?.google_sub?await googleAdmin(account,env):await adminAuth(req,env,guest);let res=await handle(req,env,ctx,sql,owner,admin,path,guest,account);if(header)res=immutableResponse(res,{'Set-Cookie':header});return res}catch(e){return json({error:e instanceof HttpError?e.message:'Service temporarily unavailable'},e instanceof HttpError?e.status:503)}}};
