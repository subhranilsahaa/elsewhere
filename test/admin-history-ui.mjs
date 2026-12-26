import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {examples} from '../fixtures/personas.js';
import {mkdir} from 'node:fs/promises';
const U='11111111-1111-4111-8111-111111111111',V='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const user={id:U,username:'test_profile',suspended:false}, bot={id:'batman',name:'Batman',avatar:'batman',universe:'Gotham'};
const stamp='2026-12-26T07:30:00Z';
const root='/api/admin/history/users';
const proc=spawn(process.execPath,['dev.mjs'],{stdio:'inherit',env:{...process.env,PORT:'4175'}});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 await new Promise(r=>setTimeout(r,300));
 await mkdir('test-output',{recursive:true});
 const p=await browser.newPage({viewport:{width:1280,height:850}});
 let admin=true;const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  let data,status=200;
  if(path==='/api/status')data={database:true,inference:true,accountRequired:true,admin,account:admin?null:{username:'regular_user',mustChange:false}};
  else if(path==='/api/characters'||path==='/api/admin/characters')data={characters:examples};
  else if(path==='/api/conversations')data={conversations:[]};
  else if(path.startsWith(root)&&!admin){status=403;data={error:'Admin access required'}}
  else if(path===root)data={items:[{...user,chatCount:2,botCount:1,lastUsed:stamp},{id:V,username:'empty_profile',suspended:false,chatCount:0,botCount:0,lastUsed:null}],nextOffset:null};
  else if(path===root+'/'+U+'/bots')data={user,items:[{...bot,chatCount:2,lastUsed:stamp}],nextOffset:null};
  else if(path===root+'/'+V+'/bots')data={user:{id:V,username:'empty_profile'},items:[],nextOffset:null};
  else if(path===root+'/'+U+'/bots/batman/chats')data={user,bot,items:[{id:C,title:'A rooftop conversation',preview:'There is no response.',updatedAt:stamp,createdAt:stamp}],nextOffset:null};
  else if(path===root+'/'+U+'/bots/batman/chats/'+C)data={user,bot,chat:{id:C,updatedAt:stamp,createdAt:stamp},messages:url.searchParams.has('before')?[{id:'1',role:'assistant',content:'Older greeting.',createdAt:stamp}]:[{id:'2',role:'user',content:'I killed you.',createdAt:stamp},{id:'3',role:'assistant',content:'There is no response.',createdAt:stamp}],nextBefore:url.searchParams.has('before')?null:'2'};
  else if(path.startsWith('/api/admin/local/'))data={online:false,mode:'cloud',cloudModel:'test'};
  else{status=404;data={error:'Not found'}}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 await p.goto('http://127.0.0.1:4175/#history');
 await p.getByRole('button',{name:/test_profile/}).waitFor();
 await p.screenshot({path:'test-output/admin-history-users.png'});
 await p.getByRole('button',{name:/empty_profile/}).click();
 await p.getByText('This user has not used any bots yet.').waitFor();
 await p.getByRole('button',{name:'‹ Back'}).click();
 await p.getByRole('button',{name:/test_profile/}).click();
 await p.getByRole('button',{name:/Batman Gotham/}).click();
 await p.getByRole('button',{name:/A rooftop conversation/}).click();
 await p.getByText('There is no response.',{exact:true}).waitFor();
 assert.equal(await p.locator('#composer').count(),0);
 await p.getByRole('button',{name:'Load older messages'}).click();
 await p.getByText('Older greeting.',{exact:true}).waitFor();
 assert.equal(await p.locator('.history-message').count(),3);
 await p.setViewportSize({width:390,height:780});
 await p.screenshot({path:'test-output/admin-history-transcript-mobile.png',fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 await p.getByRole('button',{name:'Users',exact:true}).click();
 await p.getByRole('button',{name:/test_profile/}).waitFor();
 await p.screenshot({path:'test-output/admin-history-users-mobile.png',fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 // A normal user sees their own history even with a manually constructed admin-history fragment.
 admin=false;await p.reload();await p.getByText('No conversations yet.').waitFor();
 assert.equal(await p.getByRole('button',{name:/test_profile/}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS admin users → bots → chats → read-only transcripts, pagination, mobile and normal-user isolation');
}finally{await browser.close();proc.kill()}
