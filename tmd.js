// Sony TMD object-table offsets are relative to the start of the object table.
export function decodeTmd(data,header=28){
 const v=new DataView(data.buffer,data.byteOffset,data.byteLength),u=p=>v.getUint32(p,true),s=p=>v.getInt16(p,true),h=p=>v.getUint16(p,true);
 if(u(header)!==0x41||u(header+4)!==0)throw Error('Unsupported TMD header');
 const base=header+12,count=u(header+8),objects=[];
 if(count>10000||base+count*28>data.length)throw Error('Invalid object table');
 for(let i=0;i<count;i++){
  const t=base+i*28,vp=base+u(t),nv=u(t+4),pp=base+u(t+16),np=u(t+20),vertices=[],triangles=[];
  if(vp+nv*8>data.length)throw Error('Vertex array outside file');
  for(let j=0;j<nv;j++)vertices.push([s(vp+j*8),s(vp+j*8+2),s(vp+j*8+4)]);
  let p=pp;
  for(let j=0;j<np;j++){
   const words=data[p+1],flag=data[p+2],mode=data[p+3],n=(mode&8)?4:3,end=p+4+words*4;
   if(end>data.length)throw Error('Primitive outside file');
   // Lit Gouraud textured packets end with normal/vertex pairs.
   if((mode&0xf4)===0x34&&!(flag&1)){
    const start=end-n*4,ids=Array.from({length:n},(_,k)=>h(start+k*4+2));
    if(ids.some(x=>x>=nv))throw Error('Primitive vertex index outside object');
    triangles.push([ids[0],ids[1],ids[2]]);if(n===4)triangles.push([ids[1],ids[3],ids[2]]);
   }
   p=end;
  }
  objects.push({vertices,triangles,primitiveCount:np});
 }
 return objects;
}
export function drawObject(gl,object,angle=0){
 const points=object.vertices,mins=[0,1,2].map(k=>Math.min(...points.map(p=>p[k]))),maxs=[0,1,2].map(k=>Math.max(...points.map(p=>p[k]))),center=mins.map((v,k)=>(v+maxs[k])/2),scale=Math.max(...maxs.map((v,k)=>v-mins[k]))||1;
 const coords=[];for(const tri of object.triangles)for(const id of tri){let [x,y,z]=points[id].map((v,k)=>(v-center[k])/scale*1.6);coords.push(x*Math.cos(angle)+z*Math.sin(angle),-y*.8+(z*Math.cos(angle)-x*Math.sin(angle))*.35,0)}
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s},p=gl.createProgram();
 gl.attachShader(p,compile(gl.VERTEX_SHADER,'attribute vec3 p;void main(){gl_Position=vec4(p,1.);}'));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,'precision mediump float;void main(){gl_FragColor=vec4(.55,.82,.95,1.);}'));gl.linkProgram(p);gl.useProgram(p);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords),gl.STATIC_DRAW);const a=gl.getAttribLocation(p,'p');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);gl.canvas.width=512;gl.canvas.height=512;gl.viewport(0,0,512,512);gl.clearColor(.03,.07,.10,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,coords.length/3);gl.deleteBuffer(buffer);gl.deleteProgram(p);
 return `${points.length} original vertices · ${object.triangles.length} decoded triangles`;
}
