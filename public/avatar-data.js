// Only local, bounded raster portraits are stored; never render arbitrary URLs or SVG.
export const MAX_AVATAR_BYTES=32000;
export const MAX_AVATAR_SIDE=384;
export const MAX_AVATAR_SOURCE_BYTES=12*1024*1024;
const prefix='data:image/jpeg;base64,';
// Legacy client values are treated as no avatar. Only uploads are displayed.
const legacy=new Set(['','batman','gayman']);
const encodedLimit=4*Math.ceil(MAX_AVATAR_BYTES/3);
export function customAvatarSource(value){
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>prefix.length+encodedLimit)return '';
 return /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(prefix.length))&&((value.length-prefix.length)%4===0)?value:'';
}
function jpegDimensions(data){
 if(data.length<12||data.charCodeAt(0)!==255||data.charCodeAt(1)!==216||data.charCodeAt(data.length-2)!==255||data.charCodeAt(data.length-1)!==217)return null;
 const byte=i=>data.charCodeAt(i),word=i=>byte(i)*256+byte(i+1);
 for(let i=2;i+3<data.length;){
  if(byte(i++)!==255)return null;
  while(i<data.length&&byte(i)===255)i++;
  const marker=byte(i++);
  if(marker===0xda||marker===0xd9||marker===0)return null;
  const length=word(i);if(!Number.isFinite(length)||length<2||i+length>data.length)return null;
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   if(length<8)return null;return {width:word(i+5),height:word(i+3)};
  }
  i+=length;
 }
 return null;
}
export function validateAvatar(value){
 if(value==null)return '';
 if(legacy.has(value))return '';
 const src=customAvatarSource(value);
 if(!src)throw new Error('Use a compressed JPEG avatar or the default initial.');
 let data;try{data=atob(src.slice(prefix.length))}catch{throw new Error('Invalid avatar image.')}
 if(data.length>MAX_AVATAR_BYTES)throw new Error('Avatar must be 32 KB or smaller.');
 const size=jpegDimensions(data);
 if(!size||size.width<1||size.height<1||size.width>MAX_AVATAR_SIDE||size.height>MAX_AVATAR_SIDE)throw new Error('Avatar must be a JPEG up to 384 × 384 pixels.');
 return src;
}
export async function prepareAvatar(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPG, PNG, or WebP image.');
 if(file.size>MAX_AVATAR_SOURCE_BYTES)throw new Error('Choose an image under 12 MB.');
 let bitmap;
 try{if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{}
 if(!bitmap){
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read the image.'));reader.readAsDataURL(file)});
  bitmap=new Image();bitmap.src=data;try{await bitmap.decode()}catch{throw new Error('Could not open the image. Choose a different JPG, PNG, or WebP file.')}
 }
 try{
  const width=bitmap.naturalWidth||bitmap.width,height=bitmap.naturalHeight||bitmap.height;
  if(!width||!height||width*height>64000000)throw new Error('Choose a smaller image.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Image compression is unavailable in this browser.');
  for(const n of [MAX_AVATAR_SIDE,320,256,192]){
   const scale=Math.min(1,n/Math.max(width,height));
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   ctx.fillStyle='#181818';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const q of [.9,.78,.65,.5]){
    const encoded=canvas.toDataURL('image/jpeg',q);
    if(encoded.length<=prefix.length+encodedLimit){try{return validateAvatar(encoded)}catch{}}
   }
  }
  throw new Error('Could not compress this image. Choose a different image.');
 }finally{bitmap.close?.()}
}
