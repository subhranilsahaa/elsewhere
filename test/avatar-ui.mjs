import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const proc=spawn(process.execPath,['dev.mjs'],{stdio:'inherit',env:{...process.env,PORT:'4176'}});
try{
 await new Promise(r=>setTimeout(r,400));
 const p=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:4176/admin');
 await p.getByLabel('Admin access key').fill('local-demo');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.locator('#avatar-choice').waitFor();
 assert.deepEqual(await p.locator('#avatar-choice option').evaluateAll(options=>options.map(o=>o.value)),['','custom']);
 assert.equal(await p.locator('#avatar').inputValue(),'');
 // Original synthetic 640x320 test bitmap; exercises full-image encode, preview and saved display.
 const png=await p.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=640;canvas.height=320;const ctx=canvas.getContext('2d');ctx.fillStyle='#345678';ctx.fillRect(0,0,640,320);ctx.fillStyle='#bd1f2d';ctx.fillRect(0,0,40,320);ctx.fillStyle='#22ad60';ctx.fillRect(600,0,40,320);ctx.fillStyle='#e3c18a';ctx.fillRect(230,60,180,220);return canvas.toDataURL('image/png').split(',')[1]});
 await p.locator('#avatar-upload').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await p.getByText('Image ready. Save to apply.',{exact:true}).waitFor();
 const src=await p.locator('#avatar').inputValue();
 assert.match(src,/^data:image\/jpeg;base64,/);
 assert.ok(src.length<43000);assert.equal(await p.locator('#avatar-choice').inputValue(),'custom');
 await p.locator('#avatar-preview img').waitFor();
 assert.deepEqual(await p.locator('#avatar-preview img').evaluate(x=>[x.naturalWidth,x.naturalHeight]),[384,192]);
 const edges=await p.locator('#avatar-preview img').evaluate(img=>{const can=document.createElement('canvas');can.width=img.naturalWidth;can.height=img.naturalHeight;const ctx=can.getContext('2d');ctx.drawImage(img,0,0);return [Array.from(ctx.getImageData(2,60,1,1).data),Array.from(ctx.getImageData(can.width-3,60,1,1).data)]});
 assert.ok(edges[0][0]>edges[0][1]*2,'left edge preserved');
 assert.ok(edges[1][1]>edges[1][0]*2,'right edge preserved');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 await p.getByRole('button',{name:'Save new version'}).click();
 await p.getByText('published · v2',{exact:true}).first().waitFor();
 await p.reload();await p.locator('#avatar-preview img').waitFor();
 assert.equal(await p.locator('#avatar').inputValue(),src);
 await p.getByRole('button',{name:'Open menu'}).click();
 await p.getByRole('button',{name:'Discover',exact:true}).click();
 await p.locator('.character .custom-portrait img').first().waitFor();
 for(const width of [390,1440,1920]){
  await p.setViewportSize({width,height:900});
  const geometry=await p.locator('.character .custom-portrait img').first().evaluate(img=>({fit:getComputedStyle(img).objectFit,ratio:img.naturalWidth/img.naturalHeight,box:img.getBoundingClientRect().width}));
  assert.equal(geometry.fit,'contain');assert.equal(geometry.ratio,2);assert.ok(geometry.box>0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 }
 await p.setViewportSize({width:390,height:844});
 await p.getByRole('button',{name:'Start chat ↗'}).first().click();
 await p.locator('.chat-heading .custom-avatar img').waitFor();
 await p.goto('http://127.0.0.1:4176/admin');
 await p.locator('#avatar-choice').selectOption('');
 assert.equal(await p.locator('#avatar').inputValue(),'');
 await p.getByRole('button',{name:'Save new version'}).click();
 await p.getByText('published · v3',{exact:true}).first().waitFor();
 await p.reload();await p.locator('#avatar-choice').waitFor();
 assert.equal(await p.locator('#avatar').inputValue(),'');
 assert.deepEqual(errors,[]);
 console.log('PASS full-frame rectangular upload, no stock choices, preview, save, reload, desktop/mobile containment, chat, removal');
}finally{await browser.close();proc.kill()}
