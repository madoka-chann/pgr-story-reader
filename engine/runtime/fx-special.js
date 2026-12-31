/* Story-prefab programs are keyed by original shader variant, bundle and object.
   Loading local script payloads keeps the reader usable when opened through file://. */
(() => {
  'use strict';
  const root = new URL('fx-special-art/', document.currentScript.src);
  const assets = window.PGRSpecialAssets = Object.create(null);
  const loads = new Map(), images = new Map(), ready = new Map();
  const owners=new Map(), stages=new Map();
  const limits={programs:24,geometry:64,textures:64,textureBytes:96*1024*1024,bufferBytes:32*1024*1024,
    ready:16,imageBytes:96*1024*1024};
  const counts={drawCalls:0,screenPasses:0,meshPasses:0,materialHits:0,blendChanges:0,
    uploads:0,textureHits:0,liveUploads:0,liveHits:0,evictions:0,releases:0,contextLosses:0};
  const screenPrograms=new Map();
  let imageBytes=0;
  const failures = new Map();
  function note(name,error) {
    failures.set(name, String(error?.message || error));
  }
  function load(key) {
    if (assets[key]) return Promise.resolve(assets[key]);
    if (loads.has(key)) return loads.get(key);
    const task = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = new URL(key+'.js',root).href;
      script.onload = () => {
        script.remove();
        if(!owners.has(key))delete assets[key];
        assets[key] ? resolve(assets[key]) : reject(Error('Missing '+key));
      };
      script.onerror = () => {script.remove(); reject(Error('Unable to load '+key));};
      document.head.append(script);
    }).finally(()=>loads.delete(key));
    loads.set(key,task); return task;
  }
  function image(key) {
    if(assets[key]?.image)return Promise.resolve(assets[key].image);
    if (images.has(key)) return images.get(key);
    const record = assets[key], img = new Image();
    const task = new Promise((resolve,reject) => {
      img.onload = () => { record.image=img;if(assets[key]===record)imageBytes+=img.width*img.height*4;resolve(img); };
      img.onerror = () => reject(Error('Texture decode failed '+key));
      img.src = record.url;
    }).finally(()=>{if(images.get(key)===task)images.delete(key);});
    images.set(key,task); return task;
  }
  function get(name,native=false,fallback=true) {
    const k=String(name||'').split('/').pop().replace(/\.prefab$/i,'').toLowerCase();
    const legacy=window.PGRSpecialPrograms?.[k],client=window.PGRNativeSpecialPrograms?.[k];
    return (native ? client||(fallback&&legacy) : legacy||(fallback&&client))||null;
  }
  function acceptsOrder(order,meta) {
    const range=meta?.orderRange;
    return !range || order>=range[0] && order<range[1];
  }
  function orders(p) {
    const source=assets[p.key], result=[];
    if(source?.screen || p.screen)result.push(source?.screen?.order||0);
    for(const n of source?.nodes||[])if(n.mats&&(n.mesh||n.gpu||n.shard||n.trail))result.push(n.order||0);
    const particles=p.particles&&window.PGRParticleFX?.get(p.name,p.native);
    if(particles)result.push(...(window.PGRParticleFX.orders?.(particles)||[]));
    return [...new Set(result)].sort((a,b)=>a-b);
  }
  function isAdditive(p) {
    const source = p?.loaded && assets[p.key];
    if (!source || source.screen || p.screen || p.capture) return false;
    let foundMaterial = false;
    for (const node of source.nodes) {
      if (!(node.mesh || node.gpu || node.shard || node.trail)) continue;
      for (const key of node.mats || []) {
        const values = assets[key]?.values;
        if ((values?._SrcBlend ?? values?._Src) !== 5 || (values?._DstBlend ?? values?._Dst) !== 1) return false;
        foundMaterial = true;
      }
    }
    if (p.particles) {
      const engine = window.PGRParticleFX;
      if (!engine?.isAdditive?.(engine.get(p.name,p.native))) return false;
      foundMaterial = true;
    }
    return foundMaterial;
  }
  function touch(map,key,value){
    map.delete(key);map.set(key,value);
    return value;
  }
  // Several prefabs refer to the same extracted shader, texture or mesh. Only the
  // last owner may retire it. A mounted line also pins its not-yet-visible effects.
  function forget(name,entry){
    ready.delete(name);
    for(const p of entry.programs)p.loaded=false;
    for(const key of entry.keys){
      const refs=owners.get(key)-1;
      if(refs){owners.set(key,refs);continue;}
      owners.delete(key);
      const img=assets[key]?.image;
      if(img)imageBytes-=img.width*img.height*4;
      images.delete(key);
      delete assets[key];
      device?.materials.delete(key);
    }
  }
  function trimAssets(current){
    if(ready.size<=limits.ready && imageBytes<=limits.imageBytes)return;
    const pinned=new Set([current]);
    for(const names of stages.values())for(const name of names)pinned.add(name);
    for(const [name,entry] of ready){
      if(ready.size<=limits.ready && imageBytes<=limits.imageBytes)break;
      if(entry.loaded && !pinned.has(name)){forget(name,entry);counts.evictions++;}
    }
  }
  function preload(p,onReady,container) {
    if(container){
      if(!stages.has(container))stages.set(container,new Set());
      stages.get(container).add(p.key);
    }
    let entry=ready.get(p.key);
    if (!entry) {
      const keys=[...new Set([p.key,...p.refs])];
      for(const key of keys)owners.set(key,(owners.get(key)||0)+1);
      entry={keys,programs:new Set(),loaded:false};
      entry.task=Promise.all(keys.map(load)).then(()=>{
        if(ready.get(p.key)===entry)return Promise.all(keys.filter(k=>k.startsWith('t-')).map(image));
      }).then(()=>{
        if(ready.get(p.key)!==entry)return;
        entry.loaded=true;
        for(const program of entry.programs)program.loaded=true;
        trimAssets(p.key);
      }).catch(error=>{
        if(ready.get(p.key)===entry){forget(p.key,entry);note(p.name,error);}
      });
    }
    entry.programs.add(p);
    p.loaded=entry.loaded;
    touch(ready,p.key,entry);
    const particles=p.particles && window.PGRParticleFX?.get(p.name,p.native);
    const result=particles?Promise.all([entry.task,window.PGRParticleFX.preload(particles,undefined,container)]):entry.task;
    if(onReady)result.then(()=>{if(ready.get(p.key)===entry)onReady();});
    return result;
  }

  const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  function matrix(pos,quat,scale) {
    const [x,y,z,w]=quat, [a,b,c]=scale;
    return [(1-2*(y*y+z*z))*a,2*(x*y+w*z)*a,2*(x*z-w*y)*a,0,
      2*(x*y-w*z)*b,(1-2*(x*x+z*z))*b,2*(y*z+w*x)*b,0,
      2*(x*z+w*y)*c,2*(y*z-w*x)*c,(1-2*(x*x+y*y))*c,0,...pos,1];
  }
  function mul(a,b) {
    const out=[];
    for(let col=0;col<4;col++)for(let row=0;row<4;row++)
      out[col*4+row]=a[row]*b[col*4]+a[4+row]*b[col*4+1]+a[8+row]*b[col*4+2]+a[12+row]*b[col*4+3];
    return out;
  }
  function inverseAffine(a) {
    const b=[a[5]*a[10]-a[6]*a[9],a[2]*a[9]-a[1]*a[10],a[1]*a[6]-a[2]*a[5],0,
      a[6]*a[8]-a[4]*a[10],a[0]*a[10]-a[2]*a[8],a[2]*a[4]-a[0]*a[6],0,
      a[4]*a[9]-a[5]*a[8],a[1]*a[8]-a[0]*a[9],a[0]*a[5]-a[1]*a[4],0,0,0,0,1];
    const det=a[0]*b[0]+a[4]*b[1]+a[8]*b[2];if(Math.abs(det)<1e-12)return identity;
    for(let i=0;i<12;i++)b[i]/=det;
    for(let i=0;i<3;i++)b[12+i]=-(b[i]*a[12]+b[4+i]*a[13]+b[8+i]*a[14]);
    return b;
  }
  function eulerQuat(degrees) {
    const [x,y,z]=degrees.map(d=>d*Math.PI/360), cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
    // Unity applies Euler rotations around z, x, then y.
    return [cy*sx*cz+sy*cx*sz, sy*cx*cz-cy*sx*sz,cy*cx*sz-sy*sx*cz,cy*cx*cz+sy*sx*sz];
  }
  function clipValue(keys,t) {
    if(!keys?.length)return undefined;
    let i=0;while(i+1<keys.length&&keys[i+1][0]<=t)i++;
    const k=keys[i],dt=Math.max(0,t-k[0]);
    return i+1===keys.length?k[4]:((k[1]*dt+k[2])*dt+k[3])*dt+k[4];
  }
  function sourceCurve(keys,t,fallback) {
    if(!keys?.length)return fallback;
    if(t<=keys[0][0])return keys[0][1];
    for(let i=1;i<keys.length;i++){
      const b=keys[i];if(t>b[0])continue;
      const a=keys[i-1],d=b[0]-a[0],v=d?(t-a[0])/d:1;
      if(a[3]===null||b[2]===null)return a[1];
      return (1+2*v)*(1-v)*(1-v)*a[1]+v*(1-v)*(1-v)*d*a[3]+v*v*(3-2*v)*b[1]+v*v*(v-1)*d*b[2];
    }
    return keys[keys.length-1][1];
  }
  function poses(nodes,t) {
    const result=[];
    for(const n of nodes) {
      let pos=n.pos.slice(), scale=n.scale.slice(), quat=n.quat.slice(), on=n.on, enabled=n.rendererEnabled!==false;
      const weights={}, uniforms=[];
      for(const clip of n.clips||[]) {
        const time=Math.max(0,t-(clip.offset||0));
        const at=clip.loop&&clip.duration?time%clip.duration:Math.min(time,clip.duration);
        const v=clip.points.map(c=>clipValue(c,at));if(v.some(x=>x===undefined))continue;
        const key=clip.key;
        if(key==='on')on=v[0]>=.5;
        else if(key==='rendererEnabled')enabled=v[0]>=.5;
        else if(key==='pos')pos=v;
        else if(key==='scale')scale=v;
        else if(key==='quat')quat=v;
        else if(key==='euler')quat=eulerQuat(v);
        else if(key.startsWith('m_LocalPosition.'))pos['xyz'.indexOf(key.slice(-1))]=v[0];
        else if(key==='m_AnchoredPosition.x')pos[0]=v[0];
        else if(key==='m_AnchoredPosition.y')pos[1]=v[0];
        else if(key.startsWith('blend:'))weights[key.slice(6)]=v[0];
        else if(key.startsWith('uniform:'))uniforms.push([key.split(':')[1],Number(key.split(':')[2]),v[0]]);
      }
      const parent=result[n.parent];
      result.push({matrix:mul(parent?.matrix||identity,matrix(pos,quat,scale)),on:on&&(parent?.on??true),enabled,weights,uniforms,animated:!!n.clips?.length||!!parent?.animated});
    }
    return result;
  }
  let device=null, unavailable=false;
  function decode(slot,Type) {
    if(slot[1] instanceof Type)return slot[1];
    const str=atob(slot[1]),bytes=Uint8Array.from(str,c=>c.charCodeAt(0));
    return slot[1]=new Type(bytes.buffer);
  }
  function localDevice() {
    if(device||unavailable)return device;
    const canvas=document.createElement('canvas');
    let gl;
    try{gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,depth:false,antialias:true,preserveDrawingBuffer:false});}
    catch(error){unavailable=true;note('WebGL2',error);return null;}
    if(!gl){unavailable=true;note('WebGL2','unavailable on this device');return null;}
    const owner=device={canvas,gl,programs:new Map(),materials:new Map(),textures:new Map(),geometry:new Map(),
      textureBytes:0,bufferBytes:0,frame:0,liveKeys:new WeakMap(),liveSerial:0};
    canvas.addEventListener('webglcontextlost',ev=>{
      if(device!==owner)return;
      ev.preventDefault();device=null;counts.contextLosses++;
    });
    return device;
  }
  function trimDevice(d,all=false){
    const gl=d.gl;
    for(const [key,tex] of d.textures){
      if(!all && d.textures.size<=limits.textures && d.textureBytes<=limits.textureBytes)break;
      gl.deleteTexture(tex.id);d.textureBytes-=tex.bytes;d.textures.delete(key);
      if(!all)counts.evictions++;
    }
    for(const [key,geom] of d.geometry){
      if(!all && d.geometry.size<=limits.geometry && d.bufferBytes<=limits.bufferBytes)break;
      for(const stream of Object.values(geom.streams))gl.deleteBuffer(stream.buffer);
      for(const section of geom.indices)gl.deleteBuffer(section.buffer);
      d.bufferBytes-=geom.bytes;d.geometry.delete(key);
      if(!all)counts.evictions++;
    }
    for(const [key,layout] of d.programs){
      if(!all && d.programs.size<=limits.programs)break;
      if(layout)gl.deleteProgram(layout.id);
      d.programs.delete(key);
      for(const [id,material] of d.materials)if(material.layout===layout)d.materials.delete(id);
      if(!all)counts.evictions++;
    }
  }
  function program(d,key) {
    if(d.programs.has(key))return touch(d.programs,key,d.programs.get(key));
    const gl=d.gl,source=assets[key],p=gl.createProgram(),stages=[];
    try {
      for(const [type,code] of [[gl.VERTEX_SHADER,source.v],[gl.FRAGMENT_SHADER,source.f]]) {
        const s=gl.createShader(type);stages.push(s);gl.shaderSource(s,code);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const uniforms=[],attrs={};
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const u=gl.getActiveUniform(p,i);
        uniforms.push({loc:gl.getUniformLocation(p,u.name),key:u.name.replace(/\[0\]$/,''),type:u.type,size:u.size});
      }
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);i++){
        const n=gl.getActiveAttrib(p,i).name;attrs[n]=gl.getAttribLocation(p,n);
      }
      const result={id:p,uniforms,attrs};d.programs.set(key,result);return result;
    }catch(e){gl.deleteProgram(p);d.programs.set(key,null);note(key,e);return null;}
    finally{for(const s of stages)gl.deleteShader(s);}
  }
  function bindTexture(d,key,source,unit,live=false) {
    const gl=d.gl;gl.activeTexture(gl.TEXTURE0+unit);
    // Only a snapshot with a revision can survive a frame boundary. A caller's
    // arbitrary canvas may mutate in-place even when its identity is unchanged.
    const revision=live?window.PGRFXCapture?.revision?.(source):null;
    if(revision!=null){
      if(!d.liveKeys.has(source))d.liveKeys.set(source,'__capture'+(++d.liveSerial));
      key=d.liveKeys.get(source);
    }
    const version=revision??d.frame;
    const obj=d.textures.get(key)||{id:gl.createTexture(),bytes:0};
    touch(d.textures,key,obj);
    gl.bindTexture(gl.TEXTURE_2D,obj.id);
    if(!obj.bytes || (live&&obj.version!==version)){
      const width=source?.naturalWidth||source?.videoWidth||source?.width||1;
      const height=source?.naturalHeight||source?.videoHeight||source?.height||1;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      if(source&&obj.width===width&&obj.height===height)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);
      else if(source)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
      if(!obj.bytes){
        const data=assets[key],wrap=v=>v===0?gl.REPEAT:v===2?gl.MIRRORED_REPEAT:gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap(data?.wrapU));
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap(data?.wrapV));
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,data?.filter===0?gl.NEAREST:gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,data?.filter===0?gl.NEAREST:gl.LINEAR);
      }
      counts.uploads++;if(live)counts.liveUploads++;
      d.textureBytes-=obj.bytes;
      obj.version=version;obj.width=width;obj.height=height;obj.bytes=4*width*height;
      d.textureBytes+=obj.bytes;
    }else{
      counts.textureHits++;if(live)counts.liveHits++;
    }
  }
  function makeGeometry(d,key) {
    if(d.geometry.has(key))return touch(d.geometry,key,d.geometry.get(key));
    const gl=d.gl,raw=assets[key],streams={},indices=[];
    function buffer(target,data) {
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);
      geom.bytes+=data.byteLength;return b;
    }
    const geom={streams,indices,shapes:[],bytes:0};
    if(raw){
      for(const [name,slot] of Object.entries(raw.a)){
        const data=decode(slot,Float32Array);
          // Unity Color32 streams were exported as float values in byte range.
          if(name==='in_COLOR0'&&key.startsWith('g-official-')&&data.some(v=>v>1)){
            for(let i=0;i<data.length;i++)data[i]/=255;
          }
        streams[name]={buffer:buffer(gl.ARRAY_BUFFER,data),count:slot[0],data};
      }
      for(const section of raw.indices){const data=decode(section,Uint32Array);indices.push({buffer:buffer(gl.ELEMENT_ARRAY_BUFFER,data),count:data.length});}
      geom.shapes=raw.shapes||[];
    }else{
      const points=key==='plane'?[-5,0,-5,5,0,-5,5,0,5,-5,0,5]:[-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0];
      for(const [n,data,count] of [['in_POSITION0',points,3],['in_TEXCOORD0',[0,0,1,0,1,1,0,1],2]])
        streams[n]={buffer:buffer(gl.ARRAY_BUFFER,new Float32Array(data)),count};
      indices.push({buffer:buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array([0,1,2,0,2,3])),count:6});
    }
    d.bufferBytes+=geom.bytes;d.geometry.set(key,geom);return geom;
  }
  function morph(d,geom,weights,defaults) {
    if(!geom.shapes.length)return;
    const gl=d.gl,position=geom.streams.in_POSITION0,out=new Float32Array(position.data);
    geom.shapes.forEach((shape,i)=>{
      let w=weights[shape.name]??defaults?.[i]??0;if(!w)return;
      let prev=null,next=shape.frames[0];
      for(const f of shape.frames){next=f;if(w<=f.weight)break;prev=f;}
      const a=prev?.weight||0,b=next.weight,t=b===a?1:(w-a)/(b-a);
      function add(frame,scale){
        if(!frame||!scale)return;
        const ids=decode(frame.id,Uint32Array),delta=decode(frame.delta,Float32Array);
        for(let j=0;j<ids.length;j++)for(let k=0;k<3;k++)out[3*ids[j]+k]+=delta[j*3+k]*scale;
      }
      add(prev,1-t);add(next,t);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER,position.buffer);gl.bufferData(gl.ARRAY_BUFFER,out,gl.DYNAMIC_DRAW);
  }
  function gradientValue(arr,a){
      let i=0;while(i+1<arr.length&&arr[i+1][0]<a)i++;
      const f=arr[i],g=arr[Math.min(i+1,arr.length-1)],mix=Math.min(1,Math.max(0,(a-f[0])/(g[0]-f[0]||1)));
      return f.slice(1).map((x,k)=>x+(g[k+1]-x)*mix);
  }

  function trailGeometry(d,source,n,t,key) {
    const life=n.trail.life,available=Math.min(life,t);
    if(!available)return false;
    const gl=d.gl,segments=Math.max(2,Math.ceil(available*60)),positions=[],uv=[],colors=[],indices=[];
    for(let j=0;j<=segments;j++){
      const age=j/segments*available/life,past=poses(source.nodes,t-age*life);
      const ends=n.trail.ends.map(i=>past[i].matrix.slice(12,15)),mid=ends[0].map((v,k)=>(v+ends[1][k])*.5);
      const size=sourceCurve(n.trail.size,age,1),color=[...gradientValue(n.trail.rgb,age),...gradientValue(n.trail.alpha,age)];
      for(let k=0;k<2;k++){
        positions.push(...mid.map((v,ax)=>v+(ends[k][ax]-v)*size));uv.push(k,age);colors.push(...color);
      }
      if(j){const v=j*2;indices.push(v-2,v-1,v,v,v-1,v+1);}
    }
    let geom=d.geometry.get(key);
    if(!geom){geom={streams:{},indices:[{buffer:gl.createBuffer()}],shapes:[],bytes:0};d.geometry.set(key,geom);}
    for(const [name,count,values] of [['in_POSITION0',3,positions],['in_COLOR0',4,colors],['in_TEXCOORD0',2,uv]]){
      const item=geom.streams[name]||{buffer:gl.createBuffer(),count};geom.streams[name]=item;
      gl.bindBuffer(gl.ARRAY_BUFFER,item.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.DYNAMIC_DRAW);
    }
    const section=geom.indices[0];section.count=indices.length;
    d.bufferBytes-=geom.bytes;
    geom.bytes=(positions.length+uv.length+colors.length+indices.length)*4;
    d.bufferBytes+=geom.bytes;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,section.buffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(indices),gl.DYNAMIC_DRAW);return true;
  }
  function animatedNodes(source,pose,renderedBillboards){
    const byPath=new Map();
    source.nodes.forEach((n,i)=>{
      const s=pose[i];
      if(renderedBillboards.has(n.path)){
        byPath.set(n.path.replace(/^\//,''),{effectiveOn:false});
        return;
      }
      if(!s.animated)return;
      const tint=n.tint?.slice()||[1,1,1,1];
      for(const [k,axis,v] of s.uniforms)if(k==='_TintColor'&&axis>=0)tint[axis]=v;
      byPath.set(n.path.replace(/^\//,''),{matrix:s.matrix.map((_,j)=>s.matrix[4*(j%4)+Math.floor(j/4)]),effectiveOn:s.on&&s.enabled,uniforms:{_TintColor:tint}});
    });
    return path=>byPath.get(String(path||'').replace(/^\//,''))||null;
  }
  function geometryDraw(d,layout,mesh,section,color) {
    const gl=d.gl,geom=makeGeometry(d,mesh);
    const index=geom.indices[Math.min(section,geom.indices.length-1)];
    if(!index?.count)return false;
    for(const [n,loc] of Object.entries(layout.attrs)){
      const attr=geom.streams[n];
      if(attr){gl.bindBuffer(gl.ARRAY_BUFFER,attr.buffer);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,attr.count,gl.FLOAT,false,0,0);}
      else{gl.disableVertexAttribArray(loc);if(n==='in_COLOR0')gl.vertexAttrib4fv(loc,color||[1,1,1,1]);else gl.vertexAttrib4f(loc,0,0,0,1);}
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index.buffer);gl.drawElements(gl.TRIANGLES,index.count,gl.UNSIGNED_INT,0);
    counts.drawCalls++;return true;
  }
  const alphaBlend=[0,1,0x0306,0x0300,0x0307,0x0302,0x0301,0x0304,0x0305,0x0308,0x0303];
  // Material samplers and shader locations are invariant across the original
  // prefab's tracks. All passes share these bindings, including screenshot shards.
  function material(d,key){
    const cached=d.materials.get(key);
    if(cached){
      touch(d.programs,cached.shader,cached.layout);counts.materialHits++;return cached;
    }
    const mat=assets[key],layout=program(d,mat.shader);
    if(!layout)return null;
    let unit=0;
    const uniforms=layout.uniforms.map(u=>u.type===d.gl.SAMPLER_2D
      ? {...u,unit:unit++,texture:mat.textures[u.key]||'__white'}:u);
    const binding={shader:mat.shader,layout,uniforms,values:mat.values};
    d.materials.set(key,binding);return binding;
  }
  function blend(d,vars){
    const gl=d.gl,src=alphaBlend[vars._SrcBlend??vars._Src??5]??gl.SRC_ALPHA;
    const dst=alphaBlend[vars._DstBlend??vars._Dst??10]??gl.ONE_MINUS_SRC_ALPHA;
    if(d.src===src&&d.dst===dst)return;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(src,dst,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    d.src=src;d.dst=dst;counts.blendChanges++;
  }
  function paintMat(d,matKey,world,mesh,section,extra,stage,liveImage) {
    const gl=d.gl,mat=material(d,matKey);if(!mat)return false;
    const vars={...mat.values,...stage,...extra,hlslcc_mtx4x4unity_ObjectToWorld:world,hlslcc_mtx4x4unity_WorldToObject:inverseAffine(world)};
    gl.useProgram(mat.layout.id);
    for(const {key,loc,type,size,unit,texture} of mat.uniforms){
      let value=vars[key];
      if(type===gl.SAMPLER_2D){
        const live=key==='_MainTex'?liveImage:null;
        bindTexture(d,live?'__live':texture,live||assets[texture]?.image,unit,!!live);
        gl.uniform1i(loc,unit);continue;
      }
      if(type===gl.FLOAT){gl.uniform1f(loc,Number(value)||0);continue;}
      if(type===gl.INT||type===gl.BOOL){gl.uniform1i(loc,Number(value)||0);continue;}
      const length=type===gl.FLOAT_VEC4?4:type===gl.FLOAT_VEC3?3:type===gl.FLOAT_VEC2?2:0;
      if(!length)continue;
      let data=value;
      if(!data||typeof data==='number')data=new Float32Array(length*size);
      if(length===4)gl.uniform4fv(loc,data);else if(length===3)gl.uniform3fv(loc,data);else gl.uniform2fv(loc,data);
    }
    blend(d,vars);
    return typeof mesh==='object'?drawStreams(d,mat.layout,mesh):geometryDraw(d,mat.layout,mesh,section,extra.vertexColor);
  }
  function shot(meta) {return meta?.capture?.() || null;}
  function valuesAt(screen,t,duration,loop) {
    const v={},u=duration?(loop?(t%duration):Math.min(t,duration))/duration:1;
    for(const [k,p] of Object.entries(screen.properties)){
      v[k]=p.vectors?.length?p.vectors.map((c,i)=>sourceCurve(c,u,p.value[i])):sourceCurve(p.curve,u,p.value);
    }
    return v;
  }
  // MovieMohu / MohuTest blur and Shixianraodong / Guzhang distortion select
  // their extracted GLES shader and curves here. No substitution of CSS presets.
  function screenPass(d,screen,p,t,w,h,stage,meta){
    if(!acceptsOrder(screen.order||0,meta))return false;
    const live=shot(meta);if(!live)return false;
    const extra=valuesAt(screen,t,p.duration,p.loop);
    extra._MainTex_TexelSize=[1/live.width,1/live.height,live.width,live.height];
    extra._Color=[1,1,1,1];
    const world=matrix([0,0,0],[0,0,0,1],[1920,1920*h/w,1]);
    const ok=paintMat(d,screen.mat,world,'quad',0,extra,stage,live);
    if(ok){
      counts.screenPasses++;
      screenPrograms.set(p.name,(screenPrograms.get(p.name)||0)+1);
    }
    return ok;
  }
  function draw(ctx,p,t,w,h,meta) {
    if(!p.loaded){preload(p,undefined,meta?.container);return false;}
    const source=assets[p.key],d=localDevice();
    let drawn=false;
    const particles=p.particles&&window.PGRParticleFX?.get(p.name,p.native);
    const pose=poses(source.nodes,t), renderedBillboards=new Set();
    if(d)try{
      const ww=Math.max(1,Math.round(w)),hh=Math.max(1,Math.round(h)),gl=d.gl;
      if(d.canvas.width!==ww||d.canvas.height!==hh){d.canvas.width=ww;d.canvas.height=hh;}
      d.frame++;
      gl.viewport(0,0,ww,hh);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      const scale=meta.cover?Math.max(ww/1920,hh/1080):ww/1920;
      const view=identity,baseProjection=matrix([0,0,0],[0,0,0,1],[2*scale/ww,2*scale/hh,1/50000]),projection=meta.instance?mul(baseProjection,meta.instance):baseProjection;
      const stage={hlslcc_mtx4x4unity_MatrixVP:projection,hlslcc_mtx4x4glstate_matrix_projection:projection,hlslcc_mtx4x4unity_MatrixV:view,
        hlslcc_mtx4x4unity_MatrixInvV:view,_ProjectionParams:[1,0.1,50000,1/50000],_WorldSpaceCameraPos:[0,0,-1000],_ScreenParams:[ww,hh,1+1/ww,1+1/hh],_Time:[t/20,t,t*2,t*3]};
      if(source.screen){
        drawn=screenPass(d,source.screen,p,t,ww,hh,stage,meta);
      }else{
        const live=p.capture?shot(meta):null;
        // Screenshot shards are authored in 1920×1080 screen coordinates,
        // but their texture is a capture of the actual viewport. Project
        // that screen independently of the ordinary world/particle scale.
        // If the viewport resized after a frozen capture, cover it uniformly.
        const captureProjection=live?.width&&live?.height?(()=>{
          const fit=Math.max(ww/live.width,hh/live.height);
          return matrix([0,0,0],[0,0,0,1],[
            2*live.width*fit/(1920*ww),2*live.height*fit/(1080*hh),1/50000
          ]);
        })():null;
        const indices=source.nodes.map((_,i)=>i).sort((a,b)=>(source.nodes[a].order||0)-(source.nodes[b].order||0));
        for(const i of indices){
          const n=source.nodes[i],state=pose[i];if(!state.on||(!state.enabled&&!n.gpu)||!n.mats||!acceptsOrder(n.order||0,meta))continue;
          let mesh=n.mesh,world=state.matrix;const extra={};
          if(n.gpu){
            const gp=n.gpu;let f=(t-gp.delay)*gp.fps;if(f<0)continue;
            if(gp.loop&&gp.end)f%=gp.end;else if(f>gp.end&&!gp.hold)continue;
            if(gp.reverse)f=gp.end-f;
            const part=gp.frames.find(x=>x[0]<=f&&f<=x[1]);if(!part)continue;
            const range=p.gpuIntervals?.[part[2]] || [-1,1];
            mesh=part[2];extra._Progress=range[0]+(f-part[0])/Math.max(1,part[1]-part[0])*(range[1]-range[0]);
            extra._AspectRatio=gp.aspect;extra._VelocityScale=gp.velocity;extra._ColorIntensity=gp.intensity;
          }
          if(n.gpu){
            // Prebuilt particle positions are in emitter units. Billboard offsets in the source
            // shader are added in view space, after the object-to-world matrix.
            const unit=Math.hypot(world[0],world[1],world[2]) ||
              (p.gpuIntervals && Math.max(Math.hypot(world[4],world[5],world[6]),Math.hypot(world[8],world[9],world[10]))) || 1;
            extra.hlslcc_mtx4x4unity_MatrixV=matrix([0,0,0],[0,0,0,1],[1/unit,1/unit,1/unit]);
            extra.hlslcc_mtx4x4glstate_matrix_projection=mul(projection,matrix([0,0,0],[0,0,0,1],[unit,unit,unit]));
          }
          if(n.trail){
            mesh='trail:'+p.key+':'+i;if(!trailGeometry(d,source,n,t,mesh))continue;
            world=identity;
          }
          if(n.shard){
            if(!live||t<n.shard.start||t>n.shard.start+n.shard.life)continue;
            if(captureProjection){
              extra.hlslcc_mtx4x4unity_MatrixVP=captureProjection;
              extra.hlslcc_mtx4x4glstate_matrix_projection=captureProjection;
            }
            const g=n.shard.gradient,u=(t-n.shard.start)/n.shard.life;
            extra.vertexColor=g?[...gradientValue(g.rgb,u),...gradientValue(g.alpha,u)]:n.shard.color;
            mesh='quad';world=mul(world,matrix([0,0,0],[0,0,0,1],[...n.shard.size,1]));
          }
          if(!mesh)continue;
          const geom=makeGeometry(d,mesh);morph(d,geom,state.weights,n.weights);
          for(const [index,matKey] of n.mats.entries()){
            const mat=assets[matKey];
            const props=materialOverrides(n,state,mat,t,extra);
            const painted=paintMat(d,matKey,world,mesh,index,props,stage,n.shard?live:null);
            if(painted)counts.meshPasses++;
            if (painted && n.stationaryBillboard) renderedBillboards.add(n.path);
            drawn=painted||drawn;
          }
        }
      }
      if(drawn)ctx.drawImage(d.canvas,0,0,w,h);
    }catch(error){note(p.name,error);}
    finally{trimDevice(d);}
    if(particles){window.PGRParticleFX.draw(ctx,particles,t,w,h,{...meta,specialNode:animatedNodes(source,pose,renderedBillboards)});drawn=true;}
    return drawn;
  }
  function stop(container){stages.delete(container);trimAssets();}
  function release(){
    const d=device;device=null;unavailable=false;
    if(d){
      d.gl.useProgram(null);
      trimDevice(d,true);
      d.canvas.width=d.canvas.height=1;
      d.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    stages.clear();
    for(const [name,entry] of ready)forget(name,entry);
    counts.releases++;
  }
  function stats(){
    const d=device;
    return {...counts,screenPrograms:Object.fromEntries(screenPrograms),limits:{...limits},
      webgl2:!!d,programs:d?.programs.size||0,materials:d?.materials.size||0,
      geometry:d?.geometry.size||0,bufferBytes:d?.bufferBytes||0,textures:d?.textures.size||0,textureBytes:d?.textureBytes||0,
      assets:Object.keys(assets).length,images:Object.values(assets).filter(a=>a.image).length,imageBytes,
      ready:ready.size,loading:loads.size+images.size,stages:stages.size};
  }
  function drawStreams(d,layout,mesh){
 const {gl}=d,{vertices,indices,nv,ni,stride,flags}=mesh
 const attrib={in_POSITION0:[3,0],in_COLOR0:[4,3],in_TEXCOORD0:[4,7]}
 let off=11
 for(const [mask,key,n] of [[1,'in_NORMAL0',3],[2,'in_TANGENT0',4],[4,'in_TEXCOORD1',4]])if(flags&mask){attrib[key]=[n,off];off+=n}
 gl.bindBuffer(gl.ARRAY_BUFFER,d.dynamicV??=gl.createBuffer())
 gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STREAM_DRAW,0,nv*stride)
 for(const [k,l] of Object.entries(layout.attrs)){
  let a=attrib[k]
  if(a){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,a[0],gl.FLOAT,false,4*stride,4*a[1])}
  else{gl.disableVertexAttribArray(l);gl.vertexAttrib4f(l,0,0,0,k==='in_TANGENT0'?1:0)}
 }
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,d.dynamicI??=gl.createBuffer())
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STREAM_DRAW,0,ni)
 gl.drawElements(gl.TRIANGLES,ni,gl.UNSIGNED_INT,0)
 return true
}
function blit(d,canvas,warp){
 const gl=d.gl
 if(!d.blit){
  assets.screenQuad={v:'#version 300 es\n out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}',f:'#version 300 es\n precision highp float;in vec2 uv;uniform sampler2D scene,field;uniform float strength;out vec4 col;void main(){vec2 delta=texture(field,uv).xy-vec2(128./255.);col=texture(scene,uv+strength*delta);}'}
  d.blit=program(d,'screenQuad');d.field=gl.createTexture()
 }
 gl.disable(gl.BLEND);d.src=d.dst=null
 gl.useProgram(d.blit.id)
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,d.field)
 gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGBA,0,0,d.canvas.width,d.canvas.height,0)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 bindTexture(d,'__scene',canvas,0,true)
 for(let u of d.blit.uniforms)if(u.key==='strength')gl.uniform1f(u.loc,warp?.12:0);else gl.uniform1i(u.loc,u.key==='field'?1:0)
 gl.drawArrays(gl.TRIANGLES,0,3)
}
function materialOverrides(node,state,material,t,extra={}){
 const props={...extra};
 for(const [key,axis,value] of state?.uniforms||[]){
  const base=props[key]??material.values[key];
  if(Array.isArray(base)&&axis>=0){const copy=base.slice();copy[axis]=value;props[key]=copy;}
  else props[key]=value;
 }
 for(const scroll of node?.scroll||[]){
  const key=scroll.TextureName+'_ST';
  const base=scroll.UseCustomScaleOffset?['x','y','z','w'].map(axis=>scroll.CustomScaleOffset[axis]):(props[key]??material.values[key]??[1,1,0,0]);
  props[key]=[base[0],base[1],base[2]+t*scroll.Speed.x,base[3]+t*scroll.Speed.y];
 }
 return props;
}
function nativeDraw(ctx,p,t,w,h,meta){
 const d=localDevice(),gl=d.gl
 if(d.canvas.width!==w||d.canvas.height!==h){d.canvas.width=w;d.canvas.height=h}
 gl.viewport(0,0,w,h);d.frame++
 let proj=matrix([0,0,0],[0,0,0,1],[2/1920,2/1080,1/50000])
 if(meta.beam)proj[11]=1/meta.beam

 proj=mul(proj,meta.instance);const stage={hlslcc_mtx4x4unity_MatrixVP:proj,hlslcc_mtx4x4glstate_matrix_projection:proj,hlslcc_mtx4x4unity_MatrixV:identity,hlslcc_mtx4x4unity_MatrixInvV:identity,_ProjectionParams:[1,.1,50000,.00002],_WorldSpaceCameraPos:[0,0,-2000],_ScreenParams:[w,h,1+1/w,1+1/h],_Time:[t/20,t,t*2,t*3]}
 gl.clearColor(128/255,128/255,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
 let warp=false
 // Particle meshes carry geometric animation but their material has its own curves.
 const materialSource=assets[meta.materialSource],animatedMaterials=new Map();
 if(meta.materialTracks?.length){
  for(const node of meta.materialTracks){
   const uniforms=[];
   for(const clip of node.clips){
    const time=Math.max(0,(clip.absolute?meta.materialTime??t:t)-(clip.offset||0)),at=clip.loop&&clip.duration?time%clip.duration:Math.min(time,clip.duration);
    const values=clip.points.map(c=>clipValue(c,at));if(values.some(v=>v===undefined))continue;
    const [,name,axis]=clip.key.split(':');uniforms.push([name,Number(axis),values[0]]);
   }
   animatedMaterials.set(node.path.toLowerCase(),{node,state:{uniforms}});
  }
 }else if(materialSource?.nodes?.some(n=>n.scroll?.length||n.clips?.some(c=>c.key.startsWith('uniform:')))){
  const states=poses(materialSource.nodes,t);
  materialSource.nodes.forEach((n,i)=>{
   if(n.scroll?.length||states[i].uniforms.length)animatedMaterials.set(n.path.toLowerCase(),{node:n,state:states[i]});
  });
 }
 const paint=m=>{
  const animated=animatedMaterials.get(m.path.toLowerCase());
  const props=animated?materialOverrides(animated.node,animated.state,assets[m.binding.mat],t):{};
  meta.traceMaterial?.(m.path,m.binding,props);
  return paintMat(d,m.binding.mat,identity,m,0,props,stage,meta.portrait||null);
 }
 for(const m of meta.streams)if(m.binding.passName==='DrawDistortionPass'&&meta.warp){warp=true;paint(m)}
 if(warp)blit(d,meta.capture?.()||ctx.canvas,warp);else {gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)}
 if(p){
 const source=assets[p.key],pose=poses(source.nodes,t)
 source.nodes.map((n,i)=>[n,i]).sort(([a],[b])=>(a.order||0)-(b.order||0)||((meta.frame.get(b.path)?.world[14]||0)-(meta.frame.get(a.path)?.world[14]||0))).forEach(([n,i])=>{
  const node=meta.frame.get(n.path),state=pose[i]
  if(!node?.visible||!n.mats||(!n.mesh&&!n.shard))return
  let world=node.world,mesh=n.mesh,extra={}
  if(n.shard){
   const pt=node.ps[0];if(!pt)return
   extra.vertexColor=pt.color;mesh='quad'
   world=mul(world,matrix(pt.pos,eulerQuat(pt.rot.map(x=>x*180/Math.PI)),[pt.size[0],pt.size[1],1]))
  }
  if(n.mesh)morph(d,makeGeometry(d,mesh),state.weights,n.weights)
  for(let [j,key] of n.mats.entries()){
   const mat=assets[key],props=materialOverrides(n,state,mat,t,extra);
   paintMat(d,key,world,mesh,j,props,stage,n.shard?meta.capture():null)
  }
 })
 }
 if(meta.roleBase){blit(d,meta.roleBase,false);gl.colorMask(true,true,true,false)}
 try{for(let m of meta.streams)if(m.binding.passName!=='DrawDistortionPass')paint(m)}
 finally{if(meta.roleBase)gl.colorMask(true,true,true,true)}
 ctx.save();if(meta.beam)ctx.globalCompositeOperation="lighter";ctx.drawImage(d.canvas,0,0,w,h);ctx.restore();trimDevice(d)
}


window.PGRSpecialFX={matrix,mul,nativeDraw,get,draw,preload,orders,isAdditive,stop,stats,release,diagnostics:()=>Object.fromEntries(failures)};
})();
