import {random, curve, integral, births} from './particle-timeline.mjs';
/* Local, seekable playback for the particle systems exported from the game. */
(() => {
  'use strict';
  const base = new URL('fx-particles-art/', document.currentScript.src);
  const programs = new Map(), requests = new Map(), images = new Map();
  const tintCache = new Map();
  let tintPixels = 0;
  const limit=48*1024*1024,maxPrograms=20;
  let evicted=0;
  function imageBytes(){
    let sum=0;
    for(const {img} of images.values())sum+=img.naturalWidth*img.naturalHeight*4;
    return sum;
  }
  function retire(key){
    const entry=requests.get(key);
    if(!entry)return;
    requests.delete(key);programs.delete(key);
    for(const name of entry.names){
      const item=images.get(name);
      if(item&&!--item.refs)images.delete(name);
    }
    evicted++;
  }
  function trim(keep){
    if(requests.size<=maxPrograms&&imageBytes()<=limit)return;
    for(const [key,entry] of requests){
      // Mounted effects own a lease until the stage stops. The limit is for
      // speculative and idle textures, never a reason to drop a live emitter.
      if(entry.busy||entry.owners.size||keep===key)continue;
      retire(key);
      if(requests.size<=maxPrograms&&imageBytes()<=limit)break;
    }
  }
  function stop(container){
    for(const entry of requests.values())entry.owners.delete(container);
    trim();
  }
  function release(){
    for(const [key,entry] of requests){
      if(entry.owners.size)continue;
      if(entry.busy)entry.retire=true;else retire(key);
    }
    tintCache.clear();tintPixels=0;
  }
  function stats(){
    const entries=[...requests.values()];
    return {programs:requests.size,maxPrograms,images:images.size,bytes:imageBytes(),limit,tintBytes:4*tintPixels,evicted,
      loading:entries.filter(x=>x.busy).length,active:entries.filter(x=>x.owners.size).length};
  }
  const unit = Math.PI / 180;
  const clamp = x => Math.max(0, Math.min(1, x));
  function get(name, native = false, fallback = true) {
    const key = String(name || '').split('/').pop().replace(/\.prefab$/i, '').toLowerCase();
    const legacy = window.PGRParticleIndex?.[key], client = window.PGRNativeParticleIndex?.[key];
    return (native ? client || (fallback && legacy) : legacy || (fallback && client)) || null;
  }
  function register(key, layers) { programs.set(key, layers); }
  function orders(program) {
    const layers=program&&programs.get(program.key);
    return [...new Set((layers||[]).map(layer=>layer.order??0))].sort((a,b)=>a-b);
  }
  function isAdditive(program) {
    const layers=program && programs.get(program.key);
    return !!layers?.length && layers.every(layer=>layer.blend==='lighter');
  }
  // Adjacent blend runs can share a surface. Never reorder translucent layers or
  // renumber the emitters: their original indices are part of the random seed.
  function passes(program,excludePath) {
    const runs=[];
    (programs.get(program.key)||[]).forEach((layer,i)=>{
      if(excludePath && layer.path?.includes(excludePath))return;
      const additive=layer.blend==='lighter';
      if(runs.at(-1)?.additive!==additive)runs.push({additive,first:i,last:i});
      else runs.at(-1).last=i;
    });
    return runs;
  }
  // A director can place a sprite between any two emitters. Bind exact paths
  // once, then let it paint in hierarchy order with the original per-layer seeds.
  function bind(program) {
    const paths=new Map(),textures=new Map();
    // Director bindings can outlive the preload cache on a long map timeline.
    for(const name of requests.get(program.key)?.names||[])textures.set(name,images.get(name));
    (programs.get(program.key)||[]).forEach((layer,i)=>{
      if(!paths.has(layer.path))paths.set(layer.path,[]);
      const seed=layer.seed||hash(program.key+'|'+i);
      paths.get(layer.path).push((g,time,pose)=>{
        drawEmitter(g,layer,time,pose.seed||seed,{specialNode:()=>pose,textures});
      });
    });
    return paths;
  }
  function loadLayers(program) {
    if (programs.has(program.key)) return Promise.resolve(programs.get(program.key));
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = new URL(program.file, base).href;
      tag.onload = () => {
        tag.remove();
        if (programs.has(program.key)) resolve(programs.get(program.key));
        else reject(new Error('Particle preset failed to register: ' + program.key));
      };
      tag.onerror = () => { tag.remove(); reject(new Error('Particle preset missing: ' + program.key)); };
      document.head.append(tag);
    });
  }
  function texture(name) {
    if (!images.has(name)) {
      const img = new Image();
      const ready = new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => { if(images.get(name)?.img===img)images.delete(name); reject(new Error('Particle texture missing: ' + name)); };
      });
      images.set(name, {img, ready,refs:0});
      img.src = new URL(name, base).href;
    }
    return images.get(name);
  }
  function preload(program, onReady, container) {
    if(!program)return Promise.resolve(false);
    const key=program.key;
    let request=requests.get(key);
    if(!request){
      const entry={busy:true,owners:new Set(),names:new Set()};
      entry.ready=loadLayers(program).then(layers=>{
        entry.names=new Set(layers.flatMap(l=>[l.texture,...(l.variants||[]).map(v=>v.texture)]).filter(Boolean));
        return Promise.all([...entry.names].map(name=>{
          const item=texture(name);
          item.refs++;
          return item.ready;
        }));
      }).then(()=>{
        entry.busy=false;
        if(entry.retire&&!entry.owners.size){retire(key);return false}
        trim(key);
        return true;
      }).catch(error=>{
        retire(key);
        console.warn(error.message);
        return false;
      });
      request=entry;
    }
    request.retire=false;
    requests.delete(key);requests.set(key,request);
    if(container)request.owners.add(container);
    if(typeof onReady==='function')request.ready.then(ok=>{if(ok)onReady()});
    return request.ready;
  }
  function hash(value) {
    let out = 2166136261;
    for (const c of String(value)) out = Math.imul(out ^ c.charCodeAt(0), 16777619);
    return out;
  }
  function between(keys, t, discrete, dims) {
    if (!keys.length) return new Array(dims).fill(1);
    if (t <= keys[0][0]) return keys[0].slice(1);
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i-1], b = keys[i];
      if (t > b[0] || (discrete && t === b[0])) continue;
      const f = discrete ? 0 : (t-a[0]) / (b[0]-a[0] || 1);
      return a.slice(1).map((v,j) => v+(b[j+1]-v)*f);
    }
    return keys.at(-1).slice(1);
  }
  function gradient(g,t) { return between(g.rgb,t,g.mode===1,3).concat(between(g.a,t,g.mode===1,1)); }
  function color(g, t, r) {
    if (!g) return [1,1,1,1];
    if (g.fixed) return g.fixed;
    const high = g.high || gradient(g.gradient,g.sampleRandom?r:t);
    const low = g.low || (g.gradientMin && gradient(g.gradientMin,t));
    return low ? high.map((v,i) => low[i]+(v-low[i])*r) : high;
  }
  function tint(img, name, rgb) {
    const channels = rgb.map(v => Math.round(clamp(v)*15)*17);
    if (channels.every(c => c === 255)) return img;
    const key = name + '|' + channels.join(',');
    if (tintCache.has(key)) return tintCache.get(key);
    const out = document.createElement('canvas'); out.width=img.naturalWidth||img.width; out.height=img.naturalHeight||img.height;
    // Keep cached tint sources on the same raster path for first use and replay.
    const g = out.getContext('2d',{willReadFrequently:true}); g.drawImage(img,0,0);
    g.globalCompositeOperation='multiply'; g.fillStyle='rgb('+channels.join(',')+')'; g.fillRect(0,0,out.width,out.height);
    g.globalCompositeOperation='destination-in'; g.drawImage(img,0,0);
    while (tintPixels+out.width*out.height>8e6 && tintCache.size) {
      const [old,buffer]=tintCache.entries().next().value;
      tintPixels -= buffer.width*buffer.height; tintCache.delete(old);
    }
    tintPixels+=out.width*out.height; tintCache.set(key,out); return out;
  }
  const dissolveBuffers=new WeakMap(), dissolvePixels=new WeakMap();
  function rawPixels(tex) {
    let pixels=dissolvePixels.get(tex);
    if(!pixels){const bytes=atob(tex.pixels);pixels=Uint8Array.from(bytes,c=>c.charCodeAt(0));dissolvePixels.set(tex,pixels);}
    return pixels;
  }
  function sampleRaw(tex,pixels,u,v,rotation,scroll,out) {
    const a=u*tex.scale[0]+tex.offset[0]+scroll[0],b=v*tex.scale[1]+tex.offset[1]+scroll[1];
    const x=(a*rotation[0]+b*rotation[1])*tex.width-.5;
    const y=(1-a*rotation[2]-b*rotation[3])*tex.height-.5;
    const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
    const address=(i,n,mode)=>{
      if(mode===1)return Math.max(0,Math.min(n-1,i));
      if(mode===3)return Math.max(0,Math.min(n-1,i<0?-i-1:i));
      if(mode===2){const k=((i%(n*2))+n*2)%(n*2);return k<n?k:n*2-1-k;}
      return ((i%n)+n)%n;
    };
    const x0=address(ix,tex.width,tex.wrap[0]),x1=address(ix+1,tex.width,tex.wrap[0]);
    const y0=address(iy,tex.height,tex.wrap[1]),y1=address(iy+1,tex.height,tex.wrap[1]);
    const n=tex.channels;
    for(let c=0;c<n;c++)out[c]=((pixels[(y0*tex.width+x0)*n+c]*(1-fx)+pixels[(y0*tex.width+x1)*n+c]*fx)*(1-fy)+
      (pixels[(y1*tex.width+x0)*n+c]*(1-fx)+pixels[(y1*tex.width+x1)*n+c]*fx)*fy)/255;
    return out;
  }
  function vertexDissolveFrame(layer,t,vertex,tintTrack,rect) {
    const d=layer.vertexDissolve;
    let state=dissolveBuffers.get(layer);
    if(!state){state={canvas:document.createElement('canvas')};dissolveBuffers.set(layer,state);}
    const [sx,sy,sw,sh,fullWidth,fullHeight]=rect,w=Math.max(1,Math.round(sw)),h=Math.max(1,Math.round(sh));
    const canvas=state.canvas;
    if(canvas.width!==w||canvas.height!==h||!state.frame){canvas.width=w;canvas.height=h;state.g=canvas.getContext('2d');state.frame=state.g.createImageData(w,h);}
    const target=state.frame.data,noisePixels=rawPixels(d.noise),noise=[];
    const tint=tintTrack||d.tint,scroll=d.scroll.map(v=>v*t);
    state.samples??=new Map();
    const sampleKey=rect.join(',');let samples=state.samples.get(sampleKey);
    if(!samples){
      samples=[];const mainPixels=rawPixels(d.main),main=[],zero=[0,0];
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=(sx+(x+.5)*sw/w)/fullWidth,v=1-(sy+(y+.5)*sh/h)/fullHeight;
        sampleRaw(d.main,mainPixels,u,v,d.mainRotation,zero,main);
        const alpha=clamp(main.reduce((sum,c,i)=>sum+c*d.selector[i],0))*d.mainColor[3];
        if(alpha<=0)continue;
        const rgb=main.slice(0,3).map((texel,c)=>{
          if(d.remap[2]>0)texel+=d.remap[2]*(Math.min(1,Math.pow(texel*d.remap[1],d.remap[0]))-texel);
          return texel*d.mainColor[c]*d.brightness;
        });
        samples.push([(y*w+x)*4,u,v,alpha,...rgb]);
      }
      state.samples.set(sampleKey,samples);
    }
    target.fill(0);
    // Compiled source variant: vertex alpha moves the dissolve cutoff; it is
    // deliberately NOT multiplied into final opacity a second time.
    const softness=d.softness,low=(1+softness)*vertex[3]-softness;
    const black=vertex[0]===0&&vertex[1]===0&&vertex[2]===0&&d.endColor[3]===0;
    for(const [at,u,v,mainAlpha,r,g,b] of samples){
      sampleRaw(d.noise,noisePixels,u,v,d.noiseRotation,scroll,noise);
      let gate=clamp((noise[0]-low)/softness);gate=gate*gate*(3-2*gate);
      const alpha=clamp(clamp(mainAlpha*tint[3]*(1-gate)*d.alphaGain)*d.customAlpha);
      target[at+3]=Math.round(alpha*255);
      if(!alpha||black)continue;
      const main=[r,g,b];
      for(let c=0;c<3;c++){
        let rgb=main[c]*tint[c]*vertex[c];
        rgb+=gate*d.endColor[3]*(d.endColor[c]*d.brightness-rgb);
        target[at+c]=Math.round(clamp(rgb*d.brightnessRGB[c])*255);
      }
    }
    state.g.putImageData(state.frame,0,0);
    return canvas;
  }
  function rotate(v, ax, ay, az) {
    const cx=Math.cos(ax), sx=Math.sin(ax), cy=Math.cos(ay), sy=Math.sin(ay), cz=Math.cos(az), sz=Math.sin(az);
    // Unity Euler order is Z, X, Y.
    const x=cz*v[0]-sz*v[1], y=sz*v[0]+cz*v[1], z=sx*y+cx*v[2];
    return [cy*x+sy*z,cx*y-sx*v[2],-sy*x+cy*z];
  }
  function spawn(shape, r) {
    if (!shape) return [[0,0,0],[0,0,1]];
    const angle=r(3)*shape.arc*unit, cs=Math.cos(angle), sn=Math.sin(angle);
    let pos=[0,0,0], dir=[0,0,1];
    if ([5,15,16].includes(shape.kind)) {
      pos = [r(4)-.5,r(5)-.5,r(6)-.5];
    } else if ([4,7,8,9,10,11,12,13].includes(shape.kind)) {
      const radius=shape.radius*Math.sqrt(1-(1-(1-shape.thickness)**2)*r(5));
      pos=[radius*cs,radius*sn,0];
      const tilt=shape.kind===10||shape.kind===11?Math.PI/2:shape.angle*unit;
      dir=[cs*Math.sin(tilt),sn*Math.sin(tilt),Math.cos(tilt)];
    } else {
      const z=shape.kind===2||shape.kind===3?r(6):2*r(6)-1;
      const xy=Math.sqrt(Math.max(0,1-z*z));
      dir=[cs*xy,sn*xy,z];
      const radius=shape.radius*Math.cbrt(1-(1-(1-shape.thickness)**3)*r(5));
      pos=dir.map(v => v*radius);
    }
    const rot=shape.rotation.map(v => v*unit);
    pos=rotate(pos.map((v,i)=>v*shape.scale[i]),...rot).map((v,i)=>v+shape.position[i]);
    return [pos,rotate(dir,...rot)];
  }
  // UiDrama Wave has one live particle per emitter and a fixed continuous rate.
  // Its particle limit rejects new emissions until the previous particle dies.
  function voiceWaveBirth(l, time, seed) {
    const rate = l.rate, duration = l.duration;
    if (!(rate > 0 && duration > 0)) return [];
    let occupiedUntil = -1, living = null;
    const cycles = l.loop ? Math.floor(time / duration) : 0;
    const emissions = Math.floor(duration * rate + 1e-8);
    for (let cycle = 0; cycle <= cycles; cycle++) {
      const offset = cycle * duration;
      for (let n = 1; n <= emissions; n++) {
        const born = offset + n / rate;
        if (born > time) return living && time < occupiedUntil ? [living] : [];
        if (born < occupiedUntil) continue;
        const index = Math.imul(cycle, 250013) + n;
        const life = curve(l.life, (born % duration) / duration,
          random(seed + Math.imul(index, 3407), 1));
        occupiedUntil = born + Math.max(0, life);
        living = [born, index];
      }
    }
    return living && time < occupiedUntil ? [living] : [];
  }
  const captureFrames=new WeakMap();
  function capturedFrame(layer,source,mask,frame) {
    if (!source?.width || !source?.height) return null;
    const width=mask.naturalWidth/(layer.frames||1),height=mask.naturalHeight;
    let cached=captureFrames.get(layer);
    if(!cached){cached=document.createElement('canvas');captureFrames.set(layer,cached);}
    if(cached.width!==width||cached.height!==height){cached.width=width;cached.height=height;}
    const c=cached.getContext('2d');
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,width,height);
    const verts=layer.capture.vertices, sw=source.width,sh=source.height;
    // Map the original artist-authored UV0 triangles to the current screenshot.
    for(const tri of layer.capture.triangles){
      const [a,b,d]=tri.map(index=>verts[index]);
      const ux=(b[2]-a[2])*sw,uy=(b[3]-a[3])*sh,vx=(d[2]-a[2])*sw,vy=(d[3]-a[3])*sh;
      const det=ux*vy-uy*vx;
      if(Math.abs(det)<1e-8)continue;
      const bx=(b[0]-a[0])*width,by=(b[1]-a[1])*height,dx=(d[0]-a[0])*width,dy=(d[1]-a[1])*height;
      const A=(bx*vy-dx*uy)/det,B=(by*vy-dy*uy)/det,C=(dx*ux-bx*vx)/det,D=(dy*ux-by*vx)/det;
      c.save();c.beginPath();c.moveTo(a[0]*width,a[1]*height);c.lineTo(b[0]*width,b[1]*height);c.lineTo(d[0]*width,d[1]*height);c.closePath();c.clip();
      c.setTransform(A,B,C,D,a[0]*width-A*a[2]*sw-C*a[3]*sh,a[1]*height-B*a[2]*sw-D*a[3]*sh);
      c.drawImage(source,0,0);c.restore();
    }
    c.globalCompositeOperation='destination-in';
    c.drawImage(mask,width*frame,0,width,height,0,0,width,height);
    c.globalCompositeOperation='source-over';
    return cached;
  }
  function timelineValue(curve,t) {
    if(typeof curve==='number')return curve;
    if(curve.d){
      const i=Math.min(curve.d.length-1,Math.max(0,(t-curve.b)*curve.f)), left=Math.floor(i);
      return curve.d[left]+(curve.d[Math.min(left+1,curve.d.length-1)]-curve.d[left])*(i-left);
    }
    const keys=curve.s;
    let i=0;
    while(i+1<keys.length&&keys[i+1][0]<=t)i++;
    const [at,a,b,c,d]=keys[i], dt=i+1<keys.length?Math.max(0,t-at):0;
    return ((a*dt+b)*dt+c)*dt+d;
  }
  function stretchAxes(layer,matrix,direction,speed,size) {
    // Unity's non-freeform streak is aligned with its velocity. For negative
    // length the thick (high-U) end of the source points forwards in 42-10.
    const velocity=matrix.map(row=>direction.reduce((v,d,i)=>v+d*row[i]*speed,0));
    const [vx,vy]=velocity, planarSpeed=Math.hypot(vx,vy);
    const worldSpeed=Math.hypot(...velocity);
    if(!planarSpeed || !worldSpeed)return [[0,0],[0,0]];
    const signedLength=size[1]*layer.stretch[0]+worldSpeed*layer.stretch[1];
    return [[-vx/planarSpeed*signedLength,-vy/planarSpeed*signedLength],
      [vy/planarSpeed*size[0],-vx/planarSpeed*size[0]]];
  }
  function drawEmitter(g,l,t,seed,meta) {
    const node=meta.specialNode?.(l.path);
    if(node?.effectiveOn===false)return;
    const clock=l.materialClock, materialTime=node?.directorTime??t;
    let timelineAlpha=1;
    if(clock){
      const elapsed=materialTime-clock.start;
      timelineAlpha=elapsed<0||elapsed>clock.duration ? l.staticTint[3] : timelineValue(clock.alpha,clock.clipIn+elapsed*clock.speed);
      if(timelineAlpha<=0)return;
    }
    let matrix=l.transform, spriteScale=l.scale;
    if(node?.matrix?.length===16){
      const raw=node.matrix,k=l.matrixFactor||1;
      matrix=[0,1,2].map(row=>[raw[4*row]*k,raw[4*row+1]*k,raw[4*row+2]*k,raw[4*row+3]]);
      if(!l.localSize)spriteScale=[0,1,2].map(axis=>Math.hypot(raw[axis],raw[4+axis],raw[8+axis]));
    }
    const tintTrack=node?.uniforms?._TintColor;
    const capture=l.capture?meta.capture?.():null;
    if(l.capture&&!capture)return;
    const captured=new Map();

    let portrait=null;
    if (l.node==='lihui' && meta.item?.bodySlot>0){
      const actor=meta.actor?.(meta.item.bodySlot);
      const body=actor?.matches?.('img')?actor:actor?.querySelector?.('img:not([data-pgr-face])');
      if(!body?.naturalWidth)return;
      // Action 501 replaces this named renderer's main texture with the actor portrait.
      portrait=body;
    }
    const time=t*l.simulationSpeed-curve(l.delay,0,random(seed,100))+(l.prewarm&&l.loop?l.duration:0);
    if (time<0) return;
    const live=l.nativeVoiceWave && l.maxParticles===1 ? voiceWaveBirth(l,time,seed) : births(l,time,seed);
    for(const [born,index] of live){
      const r=slot=>random(seed+Math.imul(index,3407),slot), birth=(born%l.duration)/l.duration, age=time-born;
      let geometry=l;
      if(l.variants?.length){
        const choices=[l,...l.variants], total=choices.reduce((sum,v)=>sum+v.weight,0);
        let pick=r(31)*total;
        for(const v of choices){pick-=v.weight;if(pick<0){geometry=v;break;}}
      }
      const mask=(meta.textures||images).get(geometry.texture)?.img;
      if(!mask?.naturalWidth)continue;
      const img=portrait||mask,textureKey=portrait?(portrait.currentSrc||portrait.src):geometry.texture;
      const frameCount=portrait?1:geometry.frames||1;
      const life=curve(l.life,birth,r(1)); if(life<=0||age>=life)continue;
      const f=clamp(age/life), pcol=color(l.startColor,birth,r(2)), ccol=color(l.color,f,r(10));
      const col=pcol.map((v,i)=>v*ccol[i]*(tintTrack?(tintTrack[i]??1)/(l.staticTint?.[i]||1):1));
      if(clock)col[3]=(l.ignoreVertexAlpha?1:col[3])*timelineAlpha;
      if(col[3]<1/1024)continue;
      const [pos,dir]=spawn(l.shape,r), speed=curve(l.speed,birth,r(7));
      const shifted=pos.map((v,i)=>v+dir[i]*speed*age+(l.velocity?life*integral(l.velocity[i],f,r(i+11)):0));
      shifted[1]-=4.905*curve(l.gravity,birth,r(16))*age*age;
      const m=matrix, project=row=>m[row][3]+shifted.reduce((sum,v,i)=>sum+v*m[row][i],0);
      const size=l.size.map((c,i)=>curve(c,birth,r(17))*spriteScale[i]*(l.scaleCurve?curve(l.scaleCurve[Math.min(i,1)],f,r(18)):1));
      if (l.stretch && !l.velocityAlignedStretch) size[1] = Math.abs(size[1]*l.stretch[0]+l.stretch[1]*speed*spriteScale[1])||size[1];
      const angles=l.angle.map(c=>curve(c,birth,r(20)));angles[2]+=life*integral(l.angular,f,r(21));
      const direction=axis=>{
        const raw=[0,0,0]; raw[axis]=size[axis];
        const localBillboard=l.renderMode===0&&l.alignment===2;
        const v=l.renderMode===4||localBillboard?rotate(raw,...angles):rotate(raw,0,0,angles[2]);
        if(l.renderMode===4 && l.alignment===4){
          const forward=dir.map((unused,row)=>dir.reduce((sum,value,col)=>sum+m[row][col]*value,0));
          const len=Math.hypot(...forward)||1;
          const [x,y,z]=forward.map(c=>c/len);
          const horizontal=Math.hypot(x,z);
          const right=horizontal?[z/horizontal,0,-x/horizontal]:[1,0,0];
          const up=[y*right[2],z*right[0]-x*right[2],-y*right[0]];
          return [right[0]*v[0]+up[0]*v[1]+x*v[2],up[1]*v[1]+y*v[2]];
        }
        // Local-aligned billboards inherit the emitter basis too. Otherwise a
        // source Animator can rotate the emitter while its billboard stays still.
        if((l.renderMode===0||l.renderMode===4) && l.alignment===2){
          return [0,1].map(row=>v.reduce((sum,value,axis)=>sum+value*m[row][axis]/(Math.hypot(m[0][axis],m[1][axis],m[2][axis])||1),0));
        }
        return v.slice(0,2);
      };
      const [xa,ya]=geometry.axes;
      const [ux,uy]=l.velocityAlignedStretch ? stretchAxes(l,m,dir,speed,size) : [direction(xa),direction(ya)];
      if(Math.abs(ux[0]*uy[1]-ux[1]*uy[0])<.0001)continue;
      const [x,y,width,height]=geometry.bounds, frames=frameCount;
      let frameIndex=Math.floor(Math.max(0,time)*frames)%frames;
      if(l.thresholdFrames){
        let phase=col[3];
        if(l.dissolveCurve?.length){
          const keys=l.dissolveCurve;
          let i=0;
          while(i+1<keys.length && keys[i+1][0]<=time)i++;
          const k=keys[i],dt=i+1<keys.length?Math.max(0,time-k[0]):0;
          phase=1-(((k[1]*dt+k[2])*dt+k[3])*dt+k[4]);
        }
        frameIndex=Math.round(clamp(phase)*(frames-1));
      }
      let sw=(img.naturalWidth||img.width)/frames,sh=img.naturalHeight||img.height,sx=sw*frameIndex,sy=0;
      if(geometry.atlas&&clock){
        const atlas=geometry.atlas;
        frameIndex=Math.min(frames-1,Math.max(0,Math.round((materialTime-clock.start)*atlas.hz)-atlas.first));
        sw=(img.naturalWidth||img.width)/atlas.cols;
        sh=(img.naturalHeight||img.height)/atlas.rows;
        sx=sw*(frameIndex%atlas.cols);sy=sh*Math.floor(frameIndex/atlas.cols);
      }
      if(l.tiles){
        const [cols,rows,start,anim,cycles]=l.tiles,N=Math.max(1,cols*rows);
        const phase=curve(start,birth,r(22))+curve(anim,f,r(23))*cycles;
        const tile=((Math.min(N*cycles-1,Math.floor(phase*N))%N)+N)%N;
        sw/=Math.max(1,cols);sh/=Math.max(1,rows);sx+=sw*(tile%cols);sy+=sh*Math.floor(tile/cols);
      }
      let dynamicImage=null;
      if(geometry.vertexDissolve){
        dynamicImage=vertexDissolveFrame(geometry,t,pcol.map((v,i)=>v*ccol[i]),tintTrack,
          [sx,sy,sw,sh,img.naturalWidth||img.width,img.naturalHeight||img.height]);
        sx=sy=0;sw=dynamicImage.width;sh=dynamicImage.height;
      }
      g.save();g.globalAlpha*=dynamicImage?1:clamp(col[3]);g.globalCompositeOperation=l.blend;
      g.transform(ux[0],-ux[1],-uy[0],uy[1],project(0),-project(1));
      if(capture){
        let image=captured.get(geometry);
        if(!image||image.frame!==frameIndex){
          image={buffer:capturedFrame(geometry,capture,mask,frameIndex),frame:frameIndex};
          captured.set(geometry,image);
        }
        if(image.buffer)g.drawImage(image.buffer,sx-sw*frameIndex,sy,sw,sh,x,-(y+height),width,height);
      }else{
        g.drawImage(dynamicImage||tint(img,textureKey,col.slice(0,3)),sx,sy,sw,sh,x,-(y+height),width,height);
      }
      g.restore();
    }
  }
  function draw(g,program,t,w,h,meta={}) {
    if(!program)return;
    if(!requests.has(program.key))preload(program,undefined,meta.container);
    const layers=programs.get(program.key);
    if(!layers)return;
    g.save();g.translate(w/2,h/2);
    const s=meta.cover?Math.max(w/1920,h/1080):w/1920;
    g.scale(s,s);
    layers.forEach((layer,i)=>{
      if(meta.pass && (i<meta.pass.first || i>meta.pass.last))return;
      const order=layer.order??0, range=meta.orderRange;
      if(range&&(order<range[0]||order>=range[1]))return;
      if(meta.excludePath&&layer.path?.includes(meta.excludePath))return;
      // Keep the source array index: filtering must not reseed particles between canvases.
      drawEmitter(g,layer,t,layer.seed||hash(program.key+(meta.item?.id??'')+'|'+i),meta);
    });
    g.restore();
  }
  window.PGRParticleFX={get,register,stats,release,stop,preload,draw,orders,isAdditive,passes,bind};
})();
