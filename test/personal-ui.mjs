import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const proc=spawn(process.execPath,['dev.mjs'],{stdio:'inherit',env:{...process.env,PORT:'4177'}});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 await new Promise(r=>setTimeout(r,400));
 const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
 let user=null,connections=[],characters=[],created=null,errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method(),b=route.request().postDataJSON?.()||{};
  let result;
  if(path==='/api/status')result={database:true,googleConfigured:true,accountRequired:true,account:user,inference:!!connections.length,admin:false};
  else if(path==='/api/help'&&method==='POST'){assert.ok(b.messages.every(m=>['user','assistant'].includes(m.role)));assert.ok(b.messages.at(-1).content.includes('AI provider'));result={reply:'Open My AI and authorize OpenRouter.'};}
  else if(path==='/api/characters')result={characters:[{id:'operator-exclusive-bot',name:'Operator exclusive bot',visibility:'published',owned:false},...characters.map(({persona,...c})=>c)]};
  else if(path==='/api/conversations'&&method==='GET')result={conversations:[]};
  else if(path==='/api/conversations'&&method==='POST'){created=b.characterId;result={conversation:{id:'new-chat',characterId:created,name:characters[0].name,updated:Date.now(),messages:[{role:'assistant',content:characters[0].persona.greeting}]}}}
  else if(path==='/api/conversations/new-chat')result={conversation:{id:'new-chat',characterId:created,name:characters[0].name,updated:Date.now(),messages:[{role:'assistant',content:characters[0].persona.greeting}]}};
  else if(path==='/api/me/ai/groq'&&method==='PUT'){assert.equal(b.key,'gsk_test_only_1234567890');connections=[{provider:'groq',model:'openai/gpt-oss-120b',models:['openai/gpt-oss-120b','openai/gpt-oss-20b']}];result={preferred:'groq',connections}}
  else if(path==='/api/me/ai/openrouter/start'&&method==='POST')result={url:'https://openrouter.ai/auth?callback_url=mock'};
  else if(path==='/api/me/ai/openrouter/finish'&&method==='POST'){connections.push({provider:'openrouter',model:'example/chat:free',models:['example/chat:free']});result={preferred:'groq',connections};}
  else if(path==='/api/me/ai')result={preferred:'groq',connections};
  else if(path==='/api/me/characters'&&method==='GET')result={characters};
  else if(path==='/api/me/characters'&&method==='POST'){assert.equal(b.persona.schema_version,1);assert.equal(b.persona.greeting,'Hello there.');characters=[{...b,id:'personal-1234',owned:true,visibility:'private',version:1}];result={character:characters[0]}}
  else{await route.fulfill({status:404,contentType:'application/json',body:'{"error":"Not found"}'});return}
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });
 await page.route('https://openrouter.ai/auth?**',route=>route.fulfill({status:303,headers:{location:'http://127.0.0.1:4177/?openrouter=finish#my-ai'}}));
 await page.goto('http://127.0.0.1:4177/');
 await page.getByRole('link',{name:'Continue with Google'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Continue with Google'}).getAttribute('href'),'/api/auth/google/start');
 await page.getByRole('button',{name:'Need help setting up?'}).click();
 await page.getByRole('dialog',{name:'Elsewhere Help'}).waitFor();
 await page.getByRole('button',{name:'Connect AI',exact:true}).click();
 await page.getByText('Open My AI and authorize OpenRouter.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Close',exact:true}).click();
 assert.equal(await page.getByRole('link',{name:'Copyright',exact:true}).getAttribute('href'),'/rights.html');
 user={username:'g_test',displayName:'example@example.test',personal:true,mustChange:false};
 await page.goto('http://127.0.0.1:4177/?personal-test=1#my-ai');
 await page.goto('http://127.0.0.1:4177/?access-test=1#discover');
 await page.getByText('Your private characters will appear here.').waitFor();
 assert.equal(await page.getByText('Operator exclusive bot',{exact:true}).count(),0);
 await page.goto('http://127.0.0.1:4177/?personal-test=2#my-ai');
 await page.getByRole('button',{name:'Setup help'}).click();
 await page.getByRole('dialog',{name:'Elsewhere Help'}).waitFor();
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.locator('form[data-personal-key="groq"] input').fill('gsk_test_only_1234567890');
 await page.locator('form[data-personal-key="groq"] button').click();
 await page.getByText('API key connected.').waitFor();
 assert.equal(await page.locator('form[data-personal-key="groq"] input').inputValue(),'');
 assert.equal(await page.locator('form[data-personal-model="groq"] select[name="model"]').inputValue(),'openai/gpt-oss-120b');
 await page.getByRole('button',{name:'Connect OpenRouter',exact:true}).click();
 await page.getByRole('button',{name:'Reconnect OpenRouter',exact:true}).waitFor();
 assert.equal(await page.locator('form[data-personal-model="openrouter"] select[name="model"]').inputValue(),'example/chat:free');
 assert.equal(await page.locator('form[data-personal-key="openrouter"]').count(),0);
 assert.ok(!page.url().includes('openrouter=finish'));
 await page.getByRole('button',{name:'Create a character'}).click();
 await page.getByRole('button',{name:'New character'}).click();
 const form=page.locator('form[data-personal-character]');
 await form.locator('[name=name]').fill('Original test bot');await form.locator('[name=universe]').fill('Test world');await form.locator('[name=personality]').fill('A kind, witty explorer.');await form.locator('[name=greeting]').fill('Hello there.');
 await form.getByRole('button',{name:'Save character'}).click();
 await page.getByRole('heading',{name:'Original test bot'}).waitFor();
 await page.getByRole('button',{name:'Start chat'}).click();
 await page.getByText('Hello there.',{exact:true}).waitFor();
 assert.equal(created,'personal-1234');assert.deepEqual(errors,[]);
 console.log('Mobile Google sign-in UI, key setup and create-private-character flow passed (mocked API).');
}finally{await browser.close();proc.kill()}
