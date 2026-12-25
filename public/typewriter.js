// Each scheduled tick reveals one Unicode code point, independently of SSE chunk boundaries.
export function createTypewriter({onText, setTimer=setTimeout, clearTimer=clearTimeout, reducedMotion=false}){
 let queue=[],text='',timer=null,closed=false,resolveDrain=null;
 const drained=()=>{if(!queue.length&&resolveDrain){const resolve=resolveDrain;resolveDrain=null;resolve(text)}};
 function tick(){
  timer=null;
  if(closed)return;
  if(queue.length){text+=queue.shift();onText(text)}
  if(queue.length)schedule();else drained();
 }
 function schedule(){if(timer===null&&queue.length&&!closed)timer=setTimer(tick,queue.length>240?4:queue.length>80?7:13)}
 return {
  append(delta){if(closed||!delta)return;queue.push(...Array.from(String(delta)));if(reducedMotion){text+=queue.join('');queue=[];onText(text);drained()}else schedule()},
  finish(){if(!queue.length||closed)return Promise.resolve(text);return new Promise(resolve=>{resolveDrain=resolve;schedule()})},
  stop(){closed=true;if(timer!==null)clearTimer(timer);timer=null;queue=[];drained();return text},
  get text(){return text}
 };
}
