import {limits} from './vault-crypto.mjs';
// Edge can add a standard color profile to its new sRGB canvas. Keep only still-image chunks.
export async function canvasPicture(canvas) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.86));
  if(!blob || blob.type!=='image/webp')throw Error('Choose a browser with WebP support.');
  const buf=new Uint8Array(await blob.arrayBuffer()), view=new DataView(buf.buffer);
  const parts=[buf.slice(0,12)];
  for(let i=12;i+8<=buf.length;){
    const tag=String.fromCharCode(...buf.subarray(i,i+4)),size=view.getUint32(i+4,true),end=i+8+size+(size%2);
    if(end>buf.length)throw Error('Invalid picture frame.');
    if(['VP8X','VP8 ','VP8L','ALPH'].includes(tag)){
      const chunk=buf.slice(i,end);
      if(tag==='VP8X')chunk[8]&=0x10;
      parts.push(chunk);
    }
    i=end;
  }
  const length=parts.reduce((n,p)=>n+p.length,0);
  if(length>limits.photo)throw Error('Each picture must fit in 2 MiB.');
  new DataView(parts[0].buffer).setUint32(4,length-8,true);
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Invalid picture.'));
    reader.readAsDataURL(new Blob(parts,{type:'image/webp'}));
  });
}
export async function toPicture(file) {
  if (!file || file.size>limits.photo) throw Error('Choose a JPEG or PNG up to 2 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer()), view=new DataView(bytes.buffer);
  let w=0,h=0;
  if (bytes.length>=24 && view.getUint32(0)===0x89504e47 && view.getUint32(4)===0x0d0a1a0a && view.getUint32(12)===0x49484452) {
    w=view.getUint32(16);h=view.getUint32(20);
  } else if(bytes[0]===255 && bytes[1]===216) {
    for(let i=2;i+9<bytes.length;) {
      if(bytes[i++]!==255)break;
      while(bytes[i]===255)i++;
      const marker=bytes[i++];
      if(marker===218 || marker===217 || i+7>bytes.length)break;
      const size=view.getUint16(i);
      if(size<2 || i+size>bytes.length)break;
      if([192,193,194].includes(marker)) {h=view.getUint16(i+3);w=view.getUint16(i+5);break;}
      i+=size;
    }
  }
  if(!w || !h || w>16384 || h>16384 || w*h>24000000) throw Error('Choose a JPEG or PNG of up to 24 megapixels.');
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return await canvasPicture(canvas);
  } finally {bitmap.close();}
}
