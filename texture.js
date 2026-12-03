export function makeAtlas(fbd,objects){
 const v=new DataView(fbd.buffer,fbd.byteOffset,fbd.byteLength),x=v.getUint16(12,true),y=v.getUint16(14,true),width=v.getUint16(16,true),height=v.getUint16(18,true);
 if(width*height*2+20!==fbd.length)throw Error('Unsupported FBD image layout');
 const words=new Uint16Array(width*height);for(let i=0;i<words.length;i++)words[i]=v.getUint16(20+i*2,true);
 const get=(a,b)=>a<x||b<y||a>=x+width||b>=y+height?0:words[(b-y)*width+a-x];
 const keys=[...new Set(objects.flatMap(o=>o.materials.map(m=>`${m.clut}:${m.page}`)))],side=Math.ceil(Math.sqrt(keys.length)),size=side*256,pixels=new Uint8Array(size*size*4),slots=new Map();
 if(size>4096)throw Error('Texture atlas exceeds supported size');
 keys.forEach((key,index)=>{const [clut,page]=key.split(':').map(Number),ox=index%side*256,oy=Math.floor(index/side)*256,px=(page&15)*64,py=((page>>4)&1)*256,depth=(page>>7)&3,cx=(clut&63)*16,cy=clut>>6;slots.set(key,[ox,oy]);
  for(let ty=0;ty<256;ty++)for(let tx=0;tx<256;tx++){let c;if(depth===0){const packed=get(px+(tx>>2),py+ty),i=(packed>>((tx&3)*4))&15;c=get(cx+i,cy)}else if(depth===1){const packed=get(px+(tx>>1),py+ty),i=(packed>>((tx&1)*8))&255;c=get(cx+i,cy)}else c=get(px+tx,py+ty);const p=((oy+ty)*size+ox+tx)*4;pixels[p]=(c&31)*255/31;pixels[p+1]=((c>>5)&31)*255/31;pixels[p+2]=((c>>10)&31)*255/31;pixels[p+3]=255;}
 });
 return{size,pixels,slots,count:keys.length};
}
