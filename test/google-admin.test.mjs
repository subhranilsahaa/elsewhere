import test from 'node:test';
import assert from 'node:assert/strict';
import {googleAdmin,tokenDigest,publicAccount,sessionAccount,sessionToken} from '../src/accounts.js';
import {characterAccess} from '../src/character-access.js';
const owner={id:'owner',username:'g_owner',google_sub:'unique-google-subject',google_email:'owner@example.com',must_change_password:false};
const config=async()=>({GOOGLE_ADMIN_IDENTITY:JSON.stringify({email:owner.google_email,subjectSha256:await tokenDigest(owner.google_sub)})});
test('only a verified persisted Google subject and exact email can become admin',async()=>{
 const env=await config();
 assert.equal(await googleAdmin(owner,env),true);
 assert.equal(await googleAdmin({...owner,google_email:'OWNER@EXAMPLE.COM'},env),true);
 for(const other of [null,{...owner,google_sub:'another-subject'},{...owner,google_sub:null},{...owner,google_email:'other@example.com'},{...owner,google_email:'owner+alias@example.com'},{...owner,suspended:true},{...owner,must_change_password:true},{...owner,google_sub:undefined},{username:'owner',admin:true}]){
  assert.equal(await googleAdmin(other,env),false);
 }
});
test('unconfigured or invalid identity secrets fail closed',async()=>{
 for(const value of [undefined,'','bad','null','{}',JSON.stringify({email:owner.google_email}),JSON.stringify({email:owner.google_email,subjectSha256:'*'})]){
  assert.equal(await googleAdmin(owner,{GOOGLE_ADMIN_IDENTITY:value}),false);
 }
});
test('Google-admin uses operator access and quota while regular users remain private',async()=>{
 const env=await config(),admin=await googleAdmin(owner,env);
 const ordinary={...owner,id:'other',google_sub:'other-subject'};
 assert.deepEqual(characterAccess(owner,admin),{shared:true,privateOwner:'owner'});
 assert.deepEqual(characterAccess(ordinary,await googleAdmin(ordinary,env)),{shared:false,privateOwner:'other'});
 const publicOwner=publicAccount(owner,admin);
 assert.equal(publicOwner.personal,false);
 assert.equal(publicOwner.google,true);
 assert.equal(publicOwner.displayName,owner.google_email);
 assert.equal(publicAccount(ordinary).personal,true);
 assert.equal(publicOwner.google_sub,undefined);
});
test('admin role is derived only after resolving a valid active session',async()=>{
 const env=await config(),token=sessionToken();
 const active=await sessionAccount(async()=>[owner],token);
 assert.equal(await googleAdmin(active,env),true);
 for(const session of [await sessionAccount(async()=>[] ,token),await sessionAccount(()=>{throw Error('unexpected lookup')},'forged')]){
  assert.equal(await googleAdmin(session,env),false);
 }
});
