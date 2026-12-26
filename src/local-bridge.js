import {routingState,validateRouting} from './model-routing.js';
// One authenticated outbound agent and one inference job at a time.
import {issueCode,exchangeCode,revokeDevice,hash,equalDigest} from './pairing.js';
const enc=new TextEncoder();
const packet=obj=>enc.encode('data: '+JSON.stringify(obj)+'\n\n');
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
export class LocalBridge {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.job=null}
 socket(){return this.ctx.getWebSockets('agent').find(ws=>ws.readyState===1)}
 status(){const ws=this.socket(),meta=ws?.deserializeAttachment?.();return {online:!!ws&&!!meta?.model,busy:!!this.job,model:meta?.model||null}}
 async configuration(){
  const storage=this.ctx.storage,device=await storage.get('device'),pending=await storage.get('pairing'),mode=await storage.get('mode'),legacyDisabled=await storage.get('legacyDisabled'),routing=await storage.get('modelRouting');
  return {...this.status(),routing:routing??null,paired:!!device||(!legacyDisabled&&this.env.LOCAL_BRIDGE_KEY?.length>=32),pairedAt:device?.pairedAt||null,pendingUntil:pending?.expiresAt>Date.now()&&pending.attempts<8?pending.expiresAt:null,mode:mode||null};
 }
 async authorized(req){
  const authorization=req.headers.get('Authorization')||'';
  if(!authorization.startsWith('Bearer ')||authorization.length>520)return false;
  const digest=await hash(authorization.slice(7)),device=await this.ctx.storage.get('device');
  if(device&&equalDigest(device.digest,digest))return true;
  const legacyDisabled=await this.ctx.storage.get('legacyDisabled'),key=this.env.LOCAL_BRIDGE_KEY;
  return !legacyDisabled&&typeof key==='string'&&key.length>=32&&equalDigest(await hash(key),digest);
 }
 disconnectAll(){if(this.job)this.finish('Local laptop disconnected by admin.',true);for(const ws of this.ctx.getWebSockets('agent'))try{ws.close(1000,'Pairing changed')}catch{}}
 finish(error=null,notify=false){
  const job=this.job;if(!job)return;this.job=null;clearTimeout(job.timer);
  if(notify)try{job.socket.send(JSON.stringify({type:'cancel',id:job.id}))}catch{}
  try{if(error)job.controller.enqueue(packet({error}));else job.controller.enqueue(packet({done:true}));job.controller.close()}catch{}
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/status')return reply(await this.configuration());
  if(path==='/model-routing'&&req.method==='PUT'){
   let data,entries;try{data=await req.json();entries=validateRouting(this.env,this.status(),data?.entries);if(!Number.isInteger(data.revision)||data.revision<0)throw Error('Invalid revision.')}catch(e){return reply({error:e.message||'Invalid model priority'},400)}
   const saved=await this.ctx.storage.transaction(async tx=>{
    const before=await tx.get('modelRouting');
    if((before?.revision||0)!==data.revision)return null;
    const value={revision:data.revision+1,entries};
    await tx.put('modelRouting',value);
    return value;
   });
   if(!saved)return reply({error:'Model priority changed in another tab. Reload and try again.'},409);
   return reply(routingState(this.env,await this.configuration(),saved));
  }

  // These routes are private Durable Object RPCs; the Worker authenticates admin actions.
  if(path==='/pair/issue'&&req.method==='POST')return reply(await issueCode(this.ctx.storage));
  if(path==='/pair/exchange'&&req.method==='POST'){
   let data;try{data=await req.json()}catch{return reply({error:'Invalid request'},400)}
   const result=await exchangeCode(this.ctx.storage,data?.code);
   if(result.status!==200)return reply({error:result.error},result.status);
   this.disconnectAll();return reply({token:result.token});
  }
  if(path==='/pair/revoke'&&req.method==='POST'){await revokeDevice(this.ctx.storage);this.disconnectAll();return reply(await this.configuration())}
  if(path==='/mode'&&req.method==='POST'){let data;try{data=await req.json()}catch{return reply({error:'Invalid request'},400)}if(!['cloud','local','auto'].includes(data?.mode))return reply({error:'Invalid provider mode'},400);await this.ctx.storage.put('mode',data.mode);return reply(await this.configuration())}
  if(path==='/connect'){
   if(!await this.authorized(req))return reply({error:'Laptop authorization required. Pair again in Admin Studio.'},401);
   if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return reply({error:'WebSocket required'},426);
   if(this.job)return reply({error:'Local agent is busy'},409);
   for(const existing of this.ctx.getWebSockets('agent'))try{existing.close(1000,'Replaced by reconnect')}catch{}
   const pair=new WebSocketPair();const client=pair[0],server=pair[1];
   this.ctx.acceptWebSocket(server,['agent']);server.serializeAttachment({model:null});
   return new Response(null,{status:101,webSocket:client});
  }
  if(path==='/generate'&&req.method==='POST'){
   const ws=this.socket(),meta=ws?.deserializeAttachment?.();
   if(!ws||!meta?.model)return reply({error:'Local model is offline. Start the local bridge.'},503);
   if(this.job)return reply({error:'Local model is busy. Try again shortly.'},409);
   let input;try{input=await req.json()}catch{return reply({error:'Invalid request'},400)}
   if(!Array.isArray(input.messages)||input.messages.length>64||JSON.stringify(input.messages).length>50000)return reply({error:'Invalid messages'},400);
   // Request body parsing can yield; recheck the one-job lock after awaiting it.
   if(this.job)return reply({error:'Local model is busy. Try again shortly.'},409);
   if(this.socket()!==ws)return reply({error:'Local model disconnected'},503);
   const id=crypto.randomUUID();
   const readable=new ReadableStream({
    start:controller=>{
     const timer=setTimeout(()=>this.finish('Local model timed out.',true),180000);
     this.job={id,socket:ws,controller,timer,chars:0};
     try{ws.send(JSON.stringify({type:'generate',id,messages:input.messages,maxTokens:Math.min(900,Math.max(32,Number(input.maxTokens)||700))}))}
     catch{this.finish('Local model disconnected.')}
    },
    cancel:()=>{if(this.job?.id===id)this.finish('Cancelled',true)}
   });
   return new Response(readable,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'}});
  }
  return reply({error:'Not found'},404);
 }
 webSocketMessage(ws,raw){
  if(typeof raw!=='string'||raw.length>32000)return;
  let d;try{d=JSON.parse(raw)}catch{return}
  if(this.socket()!==ws)return;
  if(d.type==='hello'&&typeof d.model==='string'&&d.model.trim()){ws.serializeAttachment({model:d.model.trim().slice(0,120)});return}
  const job=this.job;if(!job||job.socket!==ws||job.id!==d.id)return;
  if(d.type==='delta'&&typeof d.text==='string'){
   job.chars+=d.text.length;if(job.chars>16000){this.finish('Local response exceeded the size limit.',true);return}
   try{job.controller.enqueue(packet({response:d.text}))}catch{this.finish('Local stream closed.',true)}
  }else if(d.type==='done')this.finish();
  else if(d.type==='error')this.finish('Local inference failed. Check the laptop model server.');
 }
 webSocketClose(ws){if(this.job?.socket===ws)this.finish('Local model disconnected.')}
 webSocketError(ws){if(this.job?.socket===ws)this.finish('Local model disconnected.')}
}
export function bridgeStub(env){return env.LOCAL_BRIDGE?.get(env.LOCAL_BRIDGE.idFromName('elsewhere-local-v1'))}
export async function localStatus(env){
 if(!env.LOCAL_BRIDGE)return {online:false,busy:false,model:null,paired:false,mode:null,routingUnavailable:true};
 try{const res=await bridgeStub(env).fetch('http://local-bridge/status');if(!res.ok)throw Error('Settings unavailable');return await res.json()}catch{return {online:false,busy:false,model:null,paired:false,mode:null,routingUnavailable:true}}
}
export function inferenceMode(env,local={}){return ['cloud','local','auto'].includes(local.mode)?local.mode:['cloud','local','auto'].includes(env.INFERENCE_MODE)?env.INFERENCE_MODE:(env.LOCAL_BRIDGE_KEY?.length>=32?'auto':'cloud')}
