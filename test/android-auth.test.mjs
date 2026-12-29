import test from 'node:test';
import assert from 'node:assert/strict';
import {androidChallenge,issueAndroidTicket,readAndroidTicket,redeemAndroidTicket,androidReturnPage} from '../src/android-auth.js';
import {startGoogle,readOAuthState,GOOGLE_CALLBACK} from '../src/google-auth.js';

const env={SESSION_SECRET:'test-secret-only',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-google-secret'};
const user={id:'3ad0a5ed-9aec-4213-84cf-423801dc996e',auth_version:2,google_sub:'some-google-sub'};
const verifier='a'.repeat(43),wrong='b'.repeat(43);
test('Android Google start preserves the existing registered HTTPS callback and binds the proof into signed browser state',async()=>{
 const challenge=await androidChallenge(verifier);
 const response=await startGoogle(env,challenge),url=new URL(response.headers.get('Location'));
 assert.equal(url.searchParams.get('redirect_uri'),GOOGLE_CALLBACK);
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.notEqual(url.searchParams.get('code_challenge'),challenge);
 const cookie=response.headers.get('Set-Cookie').split(';')[0];
 const request=new Request(GOOGLE_CALLBACK+'?state='+url.searchParams.get('state'),{headers:{Cookie:cookie}});
 assert.equal((await readOAuthState(env,request)).androidChallenge,challenge);
 await assert.rejects(()=>readOAuthState(env,new Request(GOOGLE_CALLBACK+'?state=forged',{headers:{Cookie:cookie}})));
 await assert.rejects(()=>startGoogle(env,'arbitrary-redirect'));
});
test('handoff uses encrypted ticket and correct app verifier, with no Google/session tokens in the return page',async()=>{
 const challenge=await androidChallenge(verifier),ticket=await issueAndroidTicket(env,user,challenge);
 assert.equal((await readAndroidTicket(env,ticket,verifier)).id,user.id);
 assert.ok(!ticket.includes(user.id));assert.ok(!ticket.includes(user.google_sub));
 await assert.rejects(()=>readAndroidTicket(env,ticket,wrong));
 await assert.rejects(()=>readAndroidTicket({...env,SESSION_SECRET:'incorrect'},ticket,verifier));
 await assert.rejects(()=>readAndroidTicket(env,ticket.replace(/^./,ticket[0]==='A'?'B':'A'),verifier));
 const page=androidReturnPage(challenge,ticket);
 assert.match(page,/package=com\.elsewhere\.roleplay/);assert.match(page,/Return to Elsewhere app/);
 assert.ok(!page.includes(verifier));assert.ok(!page.includes(user.google_sub));assert.ok(!page.includes('elsewhere_account'));
 assert.match(androidReturnPage(challenge),/error=1/);
});
test('ticket is single-use, checked against live account version and suspension',async()=>{
 const challenge=await androidChallenge(verifier),ticket=await issueAndroidTicket(env,user,challenge);
 let count=0;let query;
 const sql=async(strings,...args)=>{query=strings.join('?');
  if(query.includes('INSERT INTO rate_limits')){assert.match(query,/ON CONFLICT\(bucket\) DO NOTHING/);return count++?[]:[{bucket:args[0]}]}
  assert.match(query,/auth_version=\? AND google_sub IS NOT NULL AND NOT suspended/);assert.deepEqual(args,[user.id,user.auth_version]);return [user];
 };
 assert.equal(await redeemAndroidTicket(sql,env,ticket,verifier),user);
 await assert.rejects(()=>redeemAndroidTicket(sql,env,ticket,verifier),/already used/);
 let hits=0;await assert.rejects(()=>redeemAndroidTicket(async()=>{hits++;return []},env,ticket,wrong));assert.equal(hits,0);
});
test('expired ticket is rejected even with its original proof',async()=>{
 const realNow=Date.now;
 try{Date.now=()=>realNow()-181000;const ticket=await issueAndroidTicket(env,user,await androidChallenge(verifier));Date.now=realNow;await assert.rejects(()=>readAndroidTicket(env,ticket,verifier),/expired/)}finally{Date.now=realNow}
});
