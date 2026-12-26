import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptFilename,transcriptResponse,transcriptMessages} from '../src/transcripts.js';
import {readAdminHistory} from '../src/admin-history.js';
const U='11111111-1111-4111-8111-111111111111',C='33333333-3333-4333-8333-333333333333';
const date='2026-12-26T07:30:00Z';
const info={id:C,owner:U,botId:'bot',name:'Arden Vale',username:'sample_user',createdAt:date,updatedAt:date};
const fake=(responses)=>{const queries=[];const sql=async(strings,...args)=>{queries.push({text:strings.join('?'),args});return responses.shift()||[]};return {sql,queries}};
test('the TXT response includes every saved message in order and scopes all batches to the right owner and bot',async()=>{
 const rows=Array.from({length:205},(_,i)=>({id:String(i+1),role:i%2===0?'user':'assistant',content:'message '+(i+1),created_at:date}));
 const {sql,queries}=fake([[{last_id:'205'}],rows.slice(0,100),rows.slice(100,200),rows.slice(200)]);
 const response=await transcriptResponse(sql,info);assert.equal(response.status,200);
 assert.match(response.headers.get('content-disposition'),/attachment; filename="elsewhere-arden-vale-2026-12-26-33333333.txt"/);
 assert.equal(response.headers.get('cache-control'),'private, no-store');assert.match(response.headers.get('content-type'),/text\/plain/);
 const txt=await response.text();assert.match(txt,/Elsewhere — Arden Vale/);assert.match(txt,/Participant: sample_user/);
 for(let i=1;i<=205;i++)assert.ok(txt.includes('message '+i+'\n\n'),'missing message '+i);
 assert.ok(txt.indexOf('message 1\n\n')<txt.indexOf('message 205\n\n'));
 assert.equal(queries.length,4);
 for(const q of queries){assert.match(q.text,/cv.id=\? AND cv.owner_id=\? AND cv.character_id=\?/);assert.deepEqual(q.args.slice(0,4),[C,U,'bot',false])}
 assert.deepEqual(queries[1].args.slice(4),['0','205']);assert.deepEqual(queries[2].args.slice(4),['100','205']);assert.deepEqual(queries[3].args.slice(4),['200','205']);
});
test('TXT export respects admin and exact user/bot/chat authorization before reading messages',async()=>{
 const path='/admin/history/users/'+U+'/bots/bot/chats/'+C+'/export';
 let f=fake([]);
 assert.equal((await readAdminHistory(f.sql,{path,admin:false})).status,403);assert.equal(f.queries.length,0);
 f=fake([[{id:U,username:'sample_user'}],[{id:'bot',display_name:'Arden Vale'}],[]]);
 assert.equal((await readAdminHistory(f.sql,{path,admin:true})).status,404);assert.equal(f.queries.length,3);
 f=fake([[{id:U,username:'sample_user'}],[{id:'bot',display_name:'Arden Vale'}],[{id:C,created_at:date,updated_at:date,version:1}],[{last_id:'1'}],[{id:'1',role:'assistant',content:'Hello there.',created_at:date}]]);
 const result=await readAdminHistory(f.sql,{path,admin:true});
 assert.equal(result.status,200);assert.ok((await result.response.text()).includes('Hello there.'));
 assert.deepEqual(f.queries[2].args,[C,U,'bot']);assert.equal(f.queries[3].args[3],false);
});
test('filenames and labels are safe; raw message text is not truncated or interpreted as HTML',()=>{
 assert.equal(transcriptFilename('A / B\r\n"bad"',C,date),'elsewhere-a-b-bad-2026-12-26-33333333.txt');
 assert.match(transcriptMessages([{role:'user',content:'<script>hello</script>\nLine 2'}],info),/<script>hello<\/script>\nLine 2/);
});
