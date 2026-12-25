// A single authenticated outbound agent, one job at a time. No prompts or tokens are stored in the object.
const enc=new TextEncoder();
const packet=obj=>enc.encode('data: '+JSON.stringify(obj)+'\n\n');
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
export class LocalBridge {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.job=null}
 socket(){return this.ctx.getWebSockets('agent').find(ws=>ws.readyState===1)}
 status(){const ws=this.socket(),meta=ws?.deserializeAttachment?.();return {online:!!ws&&!!meta?.model,busy:!!this.job,model:meta?.model||null}}
 finish(error=null,notify=false){
  const job=this.job;if(!job)return;this.job=null;clearTimeout(job.timer);
  if(notify)try{job.socket.send(JSON.stringify({type:'cancel',id:job.id}))}catch{}
  try{if(error)job.controller.enqueue(packet({error}));else job.controller.enqueue(packet({done:true}));job.controller.close()}catch{}
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/status')return reply(this.status());
  if(path==='/connect'){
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
 if(!env.LOCAL_BRIDGE_KEY||env.LOCAL_BRIDGE_KEY.length<32||!env.LOCAL_BRIDGE)return {online:false,busy:false,model:null};
 try{const res=await bridgeStub(env).fetch('http://local-bridge/status');return await res.json()}catch{return {online:false,busy:false,model:null}}
}
export function inferenceMode(env){return ['cloud','local','auto'].includes(env.INFERENCE_MODE)?env.INFERENCE_MODE:(env.LOCAL_BRIDGE_KEY?.length>=32?'auto':'cloud')}
