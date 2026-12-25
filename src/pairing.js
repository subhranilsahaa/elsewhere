// One-use pairing codes (50 bits), and a separate 256-bit device credential.
// Only credential digests are persisted. Storage transactions prevent code replay.
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const enc=new TextEncoder();
export const PAIR_TTL=10*60*1000, MAX_ATTEMPTS=8;
export function newCode(){return Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>ALPHABET[n&31]).join('')}
export function normalizeCode(value){return typeof value==='string'?value.toUpperCase().replace(/[\s-]/g,''):''}
export function validCode(value){return value.length===10&&[...value].every(c=>ALPHABET.includes(c))}
export function newToken(){return 'ew1_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')}
export async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),x=>x.toString(16).padStart(2,'0')).join('')}
export function equalDigest(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64)return false;let difference=0;for(let i=0;i<64;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);return difference===0}
export async function issueCode(storage,now=Date.now()){
 const code=newCode(),expiresAt=now+PAIR_TTL;
 await storage.put('pairing',{digest:await hash(code),expiresAt,attempts:0});
 return {code:code.slice(0,5)+'-'+code.slice(5),expiresAt};
}
export async function exchangeCode(storage,raw,now=Date.now()){
 const code=normalizeCode(raw);if(!validCode(code))return {status:400,error:'Enter the 10-character pairing code.'};
 const digest=await hash(code),token=newToken(),tokenDigest=await hash(token);
 return storage.transaction(async tx=>{
  const pending=await tx.get('pairing');
  if(!pending||pending.expiresAt<=now){if(pending)await tx.delete('pairing');return {status:410,error:'Pairing code expired or already used. Generate a new one in Admin Studio.'}}
  if(pending.attempts>=MAX_ATTEMPTS)return {status:429,error:'Too many attempts. Generate a new pairing code.'};
  if(!equalDigest(pending.digest,digest)){
   pending.attempts++;await tx.put('pairing',pending);return {status:pending.attempts>=MAX_ATTEMPTS?429:401,error:pending.attempts>=MAX_ATTEMPTS?'Too many attempts. Generate a new pairing code.':'Incorrect pairing code.'};
  }
  await tx.delete('pairing');
  await tx.put('device',{digest:tokenDigest,pairedAt:now});
  await tx.put('legacyDisabled',true);
  // Pairing activates cloud-to-local fallback unless the admin selected local/auto.
  const mode=await tx.get('mode');
  if(mode!=='local'&&mode!=='auto')await tx.put('mode','auto');
  return {status:200,token};
 });
}
export async function revokeDevice(storage){
 await storage.transaction(async tx=>{await tx.delete('pairing');await tx.delete('device');await tx.put('legacyDisabled',true);await tx.put('mode','cloud')});
}
