import test from 'node:test';
import assert from 'node:assert/strict';
import {readAdminHistory} from '../src/admin-history.js';
import {historyRoute,renderAdminHistory} from '../public/admin-history.js';

const U='11111111-1111-4111-8111-111111111111',V='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const root='/admin/history/users';
const user={id:U,username:'sample_profile',suspended:false,password_hash:'do not return'};
const bot={id:'batman',display_name:'Batman',avatar:'batman',universe:'Gotham'};
const fake=(responses=[])=>{const queries=[];const sql=async(strings,...params)=>{queries.push({text:strings.join('?'),params});return responses.shift()||[]};return {sql,queries}};
const read=(sql,path,extra={})=>readAdminHistory(sql,{path,admin:true,...extra});
test('history routes are admin only, read only, and reject malformed identifiers before SQL',async()=>{
 const {sql,queries}=fake();
 assert.equal((await readAdminHistory(sql,{path:root,admin:false})).status,403);
 assert.equal((await read(sql,root,{method:'POST'})).status,405);
 assert.equal((await read(sql,root+'/notuuid/bots')).status,404);
 assert.equal((await read(sql,root+'/'+U+'/bots//chats')).status,404);
 assert.equal((await read(sql,root,{searchParams:new URLSearchParams('offset=-1')})).status,400);
 assert.equal(queries.length,0);
});
test('user directory returns all profiles including zero chats, without passwords or private tests',async()=>{
 const {sql,queries}=fake([[{...user,chat_count:'2',bot_count:'1',last_used:'2026-12-26T07:00:00Z'}, {id:V,username:'empty_profile',suspended:true,chat_count:'0',bot_count:'0'}]]);
 const r=await read(sql,root);assert.equal(r.status,200);assert.equal(r.data.items.length,2);
 assert.equal(r.data.items[0].chatCount,2);assert.equal(r.data.items[1].chatCount,0);
 assert.equal(r.data.items[0].password_hash,undefined);assert.match(queries[0].text,/LEFT JOIN conversations.*NOT cv.private_test/s);
});
test('recent bots are scoped to requested account, and chat list uses same account and bot',async()=>{
 let f=fake([[user],[{...bot,chat_count:'2',last_used:'2026-12-26'}]]);
 let r=await read(f.sql,root+'/'+U+'/bots');
 assert.deepEqual(r.data.items[0],{id:'batman',name:'Batman',universe:'Gotham',avatar:'batman',chatCount:2,lastUsed:'2026-12-26'});
 assert.match(f.queries[1].text,/cv.owner_id=\? AND NOT cv.private_test/);assert.equal(f.queries[1].params[0],U);
 const chats=Array.from({length:51},(_,i)=>({id:C,created_at:'2026-12-26',updated_at:'2026-12-26',version:'1',title:'Sample '+i,preview:'Reply'}));
 f=fake([[user],[bot],chats]);
 r=await read(f.sql,root+'/'+U+'/bots/batman/chats',{searchParams:new URLSearchParams('offset=50')});
 assert.equal(r.data.items.length,50);assert.equal(r.data.nextOffset,100);
 assert.match(f.queries[2].text,/cv.owner_id=\? AND cv.character_id=\? AND NOT cv.private_test/);assert.deepEqual(f.queries[2].params,[U,'batman',51,50]);
});
test('transcript cannot be read under the wrong user or bot, and returns paginated chronological messages',async()=>{
 let f=fake([[user],[bot],[]]);
 assert.equal((await read(f.sql,root+'/'+U+'/bots/batman/chats/'+C)).status,404);
 assert.equal(f.queries.length,3);
 assert.match(f.queries[2].text,/cv.id=\? AND cv.owner_id=\? AND cv.character_id=\? AND NOT cv.private_test/);
 assert.deepEqual(f.queries[2].params,[C,U,'batman']);
 const msgs=Array.from({length:101},(_,i)=>({id:500-i,role:i%2?'user':'assistant',content:'Sample',created_at:'2026-12-26'}));
 f=fake([[user],[bot],[{id:C,created_at:'2026-12-26',updated_at:'2026-12-26',version:'1'}],msgs]);
 const r=await read(f.sql,root+'/'+U+'/bots/batman/chats/'+C,{searchParams:new URLSearchParams('before=501')});
 assert.equal(r.status,200);assert.equal(r.data.messages.length,100);assert.equal(r.data.messages[0].id,'401');assert.equal(r.data.messages.at(-1).id,'500');assert.equal(r.data.nextBefore,'401');
 assert.deepEqual(f.queries[3].params,[C,U,'batman','501','501',101]);assert.match(f.queries[3].text,/JOIN app_users/);
});
test('history routes and transcript UI escape text and never include a composer',()=>{
 const spec=historyRoute([U,'batman',C]);assert.equal(spec.endpoint,root+'/'+U+'/bots/batman/chats/'+C);
 const html=renderAdminHistory(spec,{data:{user:{username:'sample_profile'},bot:{name:'Batman'},chat:{updatedAt:'2026-12-26'},messages:[{id:'1',role:'user',content:'<script>alert(1)</script>',createdAt:'2026-12-26'}]}},()=>'<span>avatar</span>');
 assert.match(html, /&lt;script&gt;alert/);assert.doesNotMatch(html,/<script>|id="composer"/);assert.match(html,/Read only/);
 assert.equal(historyRoute([U,'bad%ZZ']),null);
});
