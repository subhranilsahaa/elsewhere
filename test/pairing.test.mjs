import test from 'node:test';
import assert from 'node:assert/strict';
import {issueCode,exchangeCode,revokeDevice,hash,PAIR_TTL,MAX_ATTEMPTS,normalizeCode} from '../src/pairing.js';
import {LocalBridge} from '../src/local-bridge.js';
class Storage {
 values=new Map();queue=Promise.resolve();
 async get(k){return structuredClone(this.values.get(k))}
 async put(k,v){this.values.set(k,structuredClone(v))}
 async delete(k){this.values.delete(k)}
 transaction(fn){const p=this.queue.then(()=>fn(this));this.queue=p.catch(()=>{});return p}
}
test('one-time code only stores digests; concurrent redemption has one winner',async()=>{
 const s=new Storage(),i=await issueCode(s,1000);
 assert.equal(i.expiresAt,1000+PAIR_TTL);
 assert.equal((await s.get('pairing')).digest,await hash(normalizeCode(i.code)));
 const results=await Promise.all([exchangeCode(s,i.code,1001),exchangeCode(s,i.code.toLowerCase(),1001)]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,410]);
 const token=results.find(x=>x.status===200).token;
 assert.match(token,/^ew1_[0-9a-f]{64}$/);assert.equal((await s.get('device')).digest,await hash(token));
 assert.equal(await s.get('mode'),'auto');
 const bridge=new LocalBridge({storage:s,getWebSockets:()=>[]},{LOCAL_BRIDGE_KEY:'x'.repeat(40)});
 assert.equal(await bridge.authorized(new Request('https://example.com',{headers:{Authorization:'Bearer '+token}})),true);
 assert.equal(await bridge.authorized(new Request('https://example.com',{headers:{Authorization:'Bearer '+'x'.repeat(40)}})),false);
 await revokeDevice(s);assert.equal(await bridge.authorized(new Request('https://example.com',{headers:{Authorization:'Bearer '+token}})),false);assert.equal(await s.get('mode'),'cloud');
});
test('expired and exhausted codes cannot be used, new issuance works',async()=>{
 const s=new Storage(),a=await issueCode(s,0);
 assert.equal((await exchangeCode(s,a.code,PAIR_TTL)).status,410);
 const b=await issueCode(s,PAIR_TTL);
 const wrong=b.code.startsWith('A')?'BBBBBBBBBB':'AAAAAAAAAA';
 for(let i=1;i<=MAX_ATTEMPTS;i++)assert.equal((await exchangeCode(s,wrong,PAIR_TTL+1)).status,i===MAX_ATTEMPTS?429:401);
 assert.equal((await exchangeCode(s,b.code,PAIR_TTL+2)).status,429);
 const c=await issueCode(s,PAIR_TTL+3);assert.equal((await exchangeCode(s,c.code,PAIR_TTL+4)).status,200);
});
