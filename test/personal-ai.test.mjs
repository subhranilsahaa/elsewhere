import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptKey,decryptKey,validateProviderKey,personalChoice,connectKey} from '../src/personal-ai.js';
import {inferWithFallback} from '../src/inference.js';
import {startGoogle,readOAuthState,verifyGoogleToken,GOOGLE_CALLBACK} from '../src/google-auth.js';
import {googleAccount,publicAccount} from '../src/accounts.js';
const env={SESSION_SECRET:'test-secret-unique-strong-secret',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-oauth-secret',GROQ_API_KEY:'owner-groq-must-not-be-used',GEMINI_API_KEY:'owner-gemini-must-not-be-used',AI:{},GROQ_GATEWAY_TOKEN:'owner-token'};
const key='gsk_personal_test_000000000000';
test('personal keys are encrypted with unique nonces and bound to user and provider',async()=>{
 const a=await encryptKey(env,'user-a','groq',key),b=await encryptKey(env,'user-a','groq',key);
 assert.notEqual(a,b);assert.ok(!a.includes(key));assert.equal(await decryptKey(env,'user-a','groq',a),key);
 await assert.rejects(decryptKey(env,'user-b','groq',a));await assert.rejects(decryptKey(env,'user-a','gemini',a));await assert.rejects(decryptKey({...env,SESSION_SECRET:'new-secret'},'user-a','groq',a));
});
test('key validation uses only fixed provider endpoints, authorization headers, no redirects and allowlisted chat models',async()=>{
 const fetcher=async(url,init)=>{assert.equal(url,'https://api.groq.com/openai/v1/models');assert.equal(init.headers.Authorization,'Bearer '+key);assert.equal(init.redirect,'manual');assert.ok(!url.includes(key));return Response.json({data:[{id:'openai/gpt-oss-120b'},{id:'unlisted'},{id:'qwen/qwen3.8-27b',active:false}]})};
 assert.deepEqual(await validateProviderKey('groq',key,fetcher),['openai/gpt-oss-120b']);
 await assert.rejects(validateProviderKey('groq',key,async()=>new Response(null,{status:302})),/Unable to verify/);
 await assert.rejects(validateProviderKey('cloud',key,()=>{throw Error('network should not run')}),/valid API key/);
 assert.deepEqual(await validateProviderKey('gemini','AIza-personal-test-key-000',async(url,init)=>{assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));assert.equal(init.headers['x-goog-api-key'],'AIza-personal-test-key-000');return Response.json({models:[{name:'models/gemini-helium',supportedGenerationMethods:['generateContent']}]})}),['gemini-helium']);
});
test('personal inference uses only own keys; fallback never accesses operator or gateway',async()=>{
 const stored=await encryptKey(env,'a','groq',key);
 const rows=[{provider:'groq',model:'openai/gpt-oss-120b',available_models:['openai/gpt-oss-120b'],encrypted_key:stored}];
 const choice=await personalChoice(async()=>rows,env,'a');
 assert.deepEqual(choice.inferenceEnv,{GROQ_API_KEY:key});assert.deepEqual(choice.route,{provider:'groq',model:'openai/gpt-oss-120b'});
 const attempted=[];await assert.rejects(async()=>{for await(const _ of inferWithFallback(choice.inferenceEnv,[{role:'user',content:'Hi'}],undefined,choice,{fetch:async(url,init)=>{attempted.push(url);assert.equal(init.headers.Authorization,'Bearer '+key);return new Response(null,{status:429})}})){}});assert.deepEqual(attempted,['https://api.groq.com/openai/v1/chat/completions']);
 assert.equal(await personalChoice(async()=>rows,env,'b'),null);assert.equal(await personalChoice(async()=>[],env,'a'),null);
});
test('OAuth state cookie is signed, expires, uses PKCE and fixed callback',async()=>{
 const res=await startGoogle(env),loc=new URL(res.headers.get('Location')),cookie=res.headers.get('Set-Cookie');assert.equal(loc.origin,'https://accounts.google.com');assert.equal(loc.searchParams.get('redirect_uri'),GOOGLE_CALLBACK);assert.equal(loc.searchParams.get('code_challenge_method'),'S256');assert.equal(loc.searchParams.get('scope'),'openid email');assert.match(cookie,/HttpOnly; SameSite=Lax/);
 const req=new Request(GOOGLE_CALLBACK+'?state='+loc.searchParams.get('state'),{headers:{Cookie:cookie.split(';')[0]}});
 const state=await readOAuthState(env,req);assert.equal(state.nonce,loc.searchParams.get('nonce'));
 await assert.rejects(readOAuthState(env,new Request(GOOGLE_CALLBACK+'?state=wrong',{headers:{Cookie:cookie.split(';')[0]}})));
 await assert.rejects(readOAuthState({...env,SESSION_SECRET:'different'},req));
});
test('Google identity token verifies provider signature, nonce, audience and subject',async()=>{
 const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'test',alg:'RS256',use:'sig'};
 const b64=x=>Buffer.from(x).toString('base64url'),nonce='expected',now=Math.floor(Date.now()/1000);
 const make=async changes=>{const data=b64(JSON.stringify({alg:'RS256',kid:'test'}))+'.'+b64(JSON.stringify({iss:'https://accounts.google.com',sub:'stable-subject',email:'example@example.test',email_verified:true,aud:env.GOOGLE_CLIENT_ID,nonce,iat:now,exp:now+3600,...changes}));return data+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(data)))};
 const fetcher=async(url,init)=>{assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');assert.equal(init.redirect,'manual');return Response.json({keys:[jwk]})};
 const token=await make({});assert.deepEqual(await verifyGoogleToken(token,nonce,env.GOOGLE_CLIENT_ID,fetcher),{sub:'stable-subject',email:'example@example.test'});
 for(const change of [{aud:'wrong'},{nonce:'wrong'},{exp:now-1},{email_verified:false},{iss:'https://example.com'}])await assert.rejects(verifyGoogleToken(await make(change),nonce,env.GOOGLE_CLIENT_ID,fetcher));
 await assert.rejects(verifyGoogleToken(token.slice(0,token.lastIndexOf('.')+1)+'AAAA',nonce,env.GOOGLE_CLIENT_ID,fetcher));
});
test('Google account uses verified stable subject, never links by email or returns credentials',async()=>{
 let query,values;const sql=async(s,...v)=>{query=s.join('?');values=v;return [{username:v[0],google_sub:'stable',google_email:'test@example.test',must_change_password:false}]};
 const result=await googleAccount(sql,{sub:'stable',email:'test@example.test'});assert.match(query,/ON CONFLICT\(google_sub\)/);assert.match(query,/WHERE NOT app_users.suspended/);assert.ok(values.includes('stable'));assert.equal(publicAccount(result).displayName,'test@example.test');assert.equal(publicAccount(result).personal,true);assert.ok(!('google_sub' in publicAccount(result)));
});
