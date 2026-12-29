import test from 'node:test';
import assert from 'node:assert/strict';
import {characterAccess,listAccessibleCharacters,startableCharacter,accessibleConversation,listAccessibleConversations} from '../src/character-access.js';

const google={id:'personal-a',google_sub:'google-a',must_change_password:false};
const legacy={id:'approved-a',google_sub:null,must_change_password:false};
test('operator published bots are restricted to admin and active administrator-created accounts',()=>{
 assert.deepEqual(characterAccess(null,false),{shared:false,privateOwner:null});
 assert.deepEqual(characterAccess(null,true),{shared:true,privateOwner:null});
 assert.deepEqual(characterAccess(legacy,false),{shared:true,privateOwner:null});
 assert.deepEqual(characterAccess({...legacy,must_change_password:true},false),{shared:false,privateOwner:null});
 assert.deepEqual(characterAccess({...legacy,suspended:true},false),{shared:false,privateOwner:null});
 assert.deepEqual(characterAccess(google,false),{shared:false,privateOwner:google.id});
 assert.deepEqual(characterAccess({...google,suspended:true},false),{shared:false,privateOwner:null});
});
test('all listing, chat creation and existing chat routes include the same SQL permission parameters',async()=>{
 let query,values;
 const sql=async(strings,...args)=>{query=strings.join('?');values=args;return []};
 for(const [account,admin] of [[google,false],[legacy,false],[null,true],[null,false]]){
  const access=characterAccess(account,admin),owner=account?.id||'guest';
  await listAccessibleCharacters(sql,access);
  assert.match(query,/\? AND c\.private_owner_id IS NULL AND c\.visibility='published'/);
  assert.deepEqual(values,[access.shared,access.privateOwner]);
  await startableCharacter(sql,'known-shared-id',false,access);
  assert.match(query,/\? AND c\.private_owner_id IS NULL/);
  assert.match(query,/c\.private_owner_id=\? AND NOT \? AND c\.archived_at IS NULL/);
  assert.deepEqual(values,['known-shared-id',access.shared,false,access.privateOwner,false]);
  await accessibleConversation(sql,'known-chat-id',owner,admin,access);
  assert.match(query,/cv\.id=\? AND cv\.owner_id=\?/);
  assert.match(query,/\(\? AND c\.private_owner_id IS NULL\) OR c\.private_owner_id=\?/);
  assert.deepEqual(values,['known-chat-id',owner,admin,access.shared,access.privateOwner]);
  await listAccessibleConversations(sql,owner,admin,access);
  assert.match(query,/\(\? AND c\.private_owner_id IS NULL\) OR c\.private_owner_id=\?/);
  assert.deepEqual(values,[owner,admin,access.shared,access.privateOwner]);
 }
});
