import {decodeTmd,drawObject} from './tmd.js';
const $=id=>document.getElementById(id);
let models=[],angle=0;
function showModel(){if(models.length){const i=Number($('object').value);$('geometry').textContent=`Object ${i+1}/${models.length}: ${drawObject(gl,models[i],angle)}. Local coordinates; course placement and materials remain unresolved.`}}
$('object').addEventListener('input',showModel);
$('rotate').addEventListener('click',()=>{angle+=Math.PI/8;showModel()});
let disc, entries=[];
async function read(lba,size){
 const count=Math.ceil(size/2048),raw=new Uint8Array(await disc.slice(lba*2352,(lba+count)*2352).arrayBuffer()),out=new Uint8Array(count*2048);
 for(let i=0;i<count;i++){const base=i*2352;if(raw[base]!==0||raw[base+1]!==255)throw Error('Not a supported raw data sector');const offset=raw[base+15]===2?24:16;out.set(raw.subarray(base+offset,base+offset+2048),i*2048)}return out.slice(0,size);
}
const u32=(data,pos)=>new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(pos,true);
async function directory(lba,size,prefix=''){
 const data=await read(lba,size);
 for(let p=0;p<data.length;){const len=data[p];if(!len){p=(Math.floor(p/2048)+1)*2048;continue}const r=data.subarray(p,p+len);p+=len;if(r[33]<2)continue;const name=new TextDecoder().decode(r.subarray(33,33+r[32])).split(';')[0],path=prefix+name;
 if(r[25]&2)await directory(u32(r,2),u32(r,10),path+'/');else entries.push({path,lba:u32(r,2),size:u32(r,10)});}
}
const gl=$('view').getContext('webgl');
function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
let program,textureBuffer;
if(gl){program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)/2.,(1.-p.y)/2.);gl_Position=vec4(p,0,1);}'));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform sampler2D image;void main(){gl_FragColor=texture2D(image,uv);}'));gl.linkProgram(program);gl.useProgram(program);const b=textureBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);}
function render(data){gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,textureBuffer);const a=gl.getAttribLocation(program,'p');gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(a);const width=512,height=(data.length-20)/(width*2);if(!Number.isInteger(height)||height<1)throw Error('Unsupported FBD dimensions');if(!gl)throw Error('WebGL unavailable');const pixels=new Uint8Array(width*height*4);for(let i=0;i<width*height;i++){const v=data[20+i*2]|data[21+i*2]<<8;pixels[i*4]=(v&31)*255/31;pixels[i*4+1]=((v>>5)&31)*255/31;pixels[i*4+2]=((v>>10)&31)*255/31;pixels[i*4+3]=255}gl.canvas.width=width;gl.canvas.height=height;gl.viewport(0,0,width,height);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
async function inspect(){try{models=[];const e=entries[Number($('files').value)],data=await read(e.lba,Math.min(e.size,600000));$('detail').textContent=`${e.path}\nLBA ${e.lba} · ${e.size.toLocaleString()} bytes\nHeader: ${Array.from(data.slice(0,32),x=>x.toString(16).padStart(2,'0')).join(' ')}\n`;if(e.path.startsWith('DATA/CRS/')){models=decodeTmd(data);$('object').max=models.length-1;$('object').value=0;showModel()}else if(data[0]===70&&data[1]===66){render(data);$('detail').textContent+='\nFBD: experimental direct-color view; palette and layout interpretation remains under investigation.'}else{gl?.clear(gl.COLOR_BUFFER_BIT);$('detail').textContent+='\nNo decoder yet for this asset format.'}}catch(e){$('detail').textContent=e.message}}
$('disc').addEventListener('change',async event=>{try{disc=event.target.files[0];if(!disc)return;entries=[];$('status').textContent='Reading ISO9660 directories…';const pvd=await read(16,2048);if(new TextDecoder().decode(pvd.slice(1,6))!=='CD001')throw Error('ISO9660 descriptor not found');await directory(u32(pvd,158),u32(pvd,166));$('files').replaceChildren(...entries.map((e,i)=>new Option(e.path,i)));$('files').disabled=false;$('status').textContent=`${entries.length} files indexed locally · WebGL ${gl?'ready':'unavailable'}`;const first=entries.findIndex(e=>e.path==='DATA/CRSFBD/AS1.FBD');$('files').value=String(Math.max(0,first));await inspect()}catch(e){$('status').textContent=e.message}});
$('files').addEventListener('change',inspect);
