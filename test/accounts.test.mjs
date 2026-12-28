import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeUsername,validUsername,validPassword,validNewPassword,validSession,sessionToken,sessionCookie,tokenDigest,sessionAccount,createSession,endSession,verifyCredentials,changePassword,resetPassword,createAccount,setSuspension,deleteAccount,publicAccount,canChat} from '../src/accounts.js';
test('username/password validation rejects unsafe bcrypt truncation and null byte',()=>{
 assert.equal(normalizeUsername('  Alice_1  '),'alice_1');assert.equal(validUsername('alice_1'),true);assert.equal(validUsername("a' OR 1=1"),false);
 assert.equal(validPassword('a'.repeat(72)),true);assert.equal(validPassword('a'.repeat(73)),false);assert.equal(validPassword('😀'.repeat(19)),false);assert.equal(validPassword('abcdefghij\0x'),false);assert.equal(validNewPassword('short'),false);assert.equal(validNewPassword('longer-password'),true)
});
test('session tokens are opaque, hashed before storage and secure cookie is non-readable',async()=>{
 const account={id:'account-a',auth_version:2};let persisted;
 const sql=async(strings,...values)=>{persisted=values;return [{user_id:account.id}]};
 const token=await createSession(sql,account);
 assert.ok(validSession(token));assert.ok(validSession(sessionToken()));assert.notEqual(token,sessionToken());
 assert.equal(persisted[0],await tokenDigest(token));assert.ok(!persisted.includes(token));assert.ok(sessionCookie(token).includes('HttpOnly; SameSite=Strict'));assert.ok(sessionCookie('',0).includes('Max-Age=0'));
 let lookup;const found=await sessionAccount(async(s,...v)=>{lookup=v;return [{id:'account-a'}]},token);
 assert.equal(found.id,'account-a');assert.equal(lookup[0],await tokenDigest(token));await endSession(sql,token);assert.equal(persisted[0],await tokenDigest(token));assert.equal(await sessionAccount(()=>{throw Error('must not query')},'not-token'),null)
});
test('sign-in policy only permits approved accounts after password change, admin independent',()=>{
 assert.equal(canChat(null,false),false);assert.equal(canChat({must_change_password:true},false),false);assert.equal(canChat({must_change_password:false},false),true);assert.equal(canChat(null,true),true);assert.deepEqual(publicAccount({username:'alice',must_change_password:true,password_hash:'secret'}),{username:'alice',mustChange:true});
});
test('credential check returns only verified user and password changes do not expose hashes',async()=>{
 assert.equal(await verifyCredentials(async()=>[{id:'a',verified:false}],'alice','incorrect'),null);
 const user=await verifyCredentials(async()=>[{id:'a',verified:true,username:'alice',auth_version:1}],'alice','valid-password');
 assert.equal(user.username,'alice');
 const changed=await changePassword(async()=>[{id:'a',username:'alice',auth_version:2,must_change_password:false}],user,'valid-password','another-password');assert.equal(changed.auth_version,2);assert.equal(changed.must_change_password,false);
 assert.equal(await changePassword(async()=>{throw Error('must not query')},user,'valid-password','valid-password'),null);
 let args;const reset=await resetPassword(async(s,...v)=>{args=v;return [{username:'alice'}]},'alice');assert.equal(reset.username,'alice');assert.equal(reset.temporaryPassword.length,30);assert.equal(reset.temporaryPassword,args[0]);
});

test('suspended accounts cannot sign in or use existing sessions',async()=>{
 let query;
 const sql=async(s,...v)=>{query=s.join('?');return []};
 await verifyCredentials(sql,'alice','valid-password');assert.match(query,/AND NOT suspended/);
 await sessionAccount(sql,sessionToken());assert.match(query,/AND NOT u.suspended/);
 await assert.rejects(()=>createSession(sql,{id:'a',auth_version:2}),/Account changed/);assert.match(query,/AND NOT suspended/);
 assert.equal(canChat({must_change_password:false,suspended:true},false),false);
 assert.equal(canChat({must_change_password:false,suspended:false},false),true);
});
test('admin creates password-hashed account, changes chosen password, and never returns the raw password',async()=>{
 let query,values;
 const sql=async(s,...v)=>{query=s.join('?');values=v;return [{username:'new_user',suspended:false}]};
 const password='an-admin-password';
 assert.deepEqual(await createAccount(sql,'new_user',password),{username:'new_user',suspended:false});
 assert.match(query,/crypt\(\?,gen_salt\('bf',12\)\)/);assert.match(query,/ON CONFLICT/);
 assert.equal(values[1],password);
 const result=await resetPassword(sql,'new_user','a-new-password');
 assert.deepEqual(result,{username:'new_user'});assert.match(query,/auth_version=auth_version\+1/);assert.match(query,/DELETE FROM app_sessions/);
 assert.equal(await createAccount(()=>{throw Error('must not query')},'bad name','a-new-password'),null);
 assert.equal(await resetPassword(()=>{throw Error('must not query')},'new_user','short'),null);
});
test('suspend/reactivate revokes prior sessions and permanent deletion requires exact confirmation',async()=>{
 let query,values;
 const sql=async(s,...v)=>{query=s.join('?');values=v;return [{username:'new_user',suspended:true,deleted_conversations:1}]};
 await setSuspension(sql,'new_user',true);assert.match(query,/auth_version=auth_version\+1/);assert.match(query,/DELETE FROM app_sessions/);assert.deepEqual(values,[true,'new_user']);
 await setSuspension(sql,'new_user',false);assert.deepEqual(values,[false,'new_user']);
 assert.equal(await setSuspension(()=>{throw Error('must not query')},'new_user','yes'),null);
 assert.equal(await deleteAccount(()=>{throw Error('must not query')},'new_user','wrong'),null);
 const queries=[];const tx=(s,...v)=>({text:s.join('?'),values:v});tx.transaction=async statements=>{queries.push(...statements);return [[{id:'user-id'}],[{id:'chat-id'}],[],[],[],[{username:'new_user'}]]};
 const deleted=await deleteAccount(tx,'new_user','new_user');assert.equal(deleted.deleted_conversations,1);assert.match(queries[5].text,/DELETE FROM app_users/);assert.match(queries[1].text,/DELETE FROM conversations WHERE owner_id=/);assert.match(queries[3].text,/DELETE FROM persona_versions/);assert.deepEqual(queries[5].values,['new_user']);
});
