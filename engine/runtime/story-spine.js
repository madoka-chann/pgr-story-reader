/* Type 105 loads (or clears) PanelSpine. Type 106 selects an animation on
   the specified child; without a path the game addresses every skeleton. */
(() => {
  'use strict';
  const dir=new URL('story-spine-art/',document.currentScript.src);
  const pending=new Map(),packets=new Map(),decoded=new Map();
  const budget=64*1024*1024;
  let bytes=0,generation=0,hits=0,loads=0,disposed=0,live=0;
  let library,index;
  // Both maps and story CG use the same, lazily loaded runtime. A failed
  // request may be retried without evaluating a second copy on success.
  function runtime(){
    if(window.spine?.SceneRenderer)return Promise.resolve(window.spine);
    return library??=script('spine-webgl').then(()=>{
      if(!window.spine?.SceneRenderer)throw Error('Spine runtime unavailable');
      return window.spine;
    }).catch(error=>{library=null;throw error});
  }
  function catalogue(){
    if(window.PGRStorySpineIndex)return Promise.resolve(window.PGRStorySpineIndex);
    return index??=script('index').then(()=>{
      if(!window.PGRStorySpineIndex)throw Error('Spine catalogue unavailable');
      return window.PGRStorySpineIndex;
    }).catch(error=>{index=null;throw error});
  }
  function script(name){
    return new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.onload=()=>{el.remove();resolve()};
      el.onerror=()=>{el.remove();reject(Error('Unable to load '+name))};
      el.src=new URL(name+'.js',dir);document.head.append(el);
    });
  }
  let released;
  function dispose(view){
    if(view.disposed)return;
    view.disposed=true;disposed++;live--;
    view.canvas.remove();
    view.renderer.dispose();
    for(const atlas of view.atlases)atlas.dispose();
    view.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function accept(key,packet){
    // Match concurrent script registrations by the exact exported key.
    if(pending.has(key))packets.set(key,packet);
  }
  async function decode(key,epoch){
    loads++;
    let packet;
    if(key.startsWith('official-role-')){
      const response=await fetch('/official-role/'+key.slice(14)+'.gz');
      if(!response.ok)throw Error('Missing '+key);
      packet=await response.json();
    }else{await script(key);packet=packets.get(key)}
    packets.delete(key);
    if(!packet)throw Error('Unregistered Spine '+key);
    const images=new Map();
    let size=0;
    await Promise.all(Object.entries(packet.pages).map(async ([name,src])=>{
      const img=new Image();img.src='data:image/png;base64,'+src;
      await img.decode();
      images.set(name,img);
      size+=img.naturalWidth*img.naturalHeight*4;
    }));
    const result={layers:packet.layers,images,size};
    if(epoch===generation&&size<=budget){
      while(decoded.size>=2||bytes+size>budget){
        const [old,entry]=decoded.entries().next().value;
        decoded.delete(old);bytes-=entry.size;
      }
      decoded.set(key,result);bytes+=size;
    }
    return result;
  }
  async function load(path){
    const epoch=generation;
    const [,entries]=await Promise.all([runtime(),catalogue()]);
    const key=/^official-role-[0-9]+$/.test(path)?path:entries[path.toLowerCase()];
    if(!key)throw Error('Missing movie Spine '+path);
    if(decoded.has(key)){
      const packet=decoded.get(key);
      hits++;decoded.delete(key);decoded.set(key,packet);
      return packet;
    }
    if(!pending.has(key))pending.set(key,decode(key,epoch).finally(()=>pending.delete(key)));
    else hits++;
    return pending.get(key);
  }
  function release(){
    generation++;
    decoded.clear();bytes=0;
  }
  function stats(){return {pending:pending.size,entries:decoded.size,bytes,budget,hits,loads,live,disposed};}
  function annotate(lines){
    let state=null;
    for(const line of lines){
      const before=state,changes=[];
      for(const event of [...line.events||[],...line.afterEvents||[]]){
        const p=event.params;
        if(event.type===105)state=p[1]?{path:p[1],commands:{}}:null;
        else if(event.type===106&&state){
          const key=p[3]||'';
          // A non-looping transition and its next loop can share a timestamp.
          const old=state.commands[key];
          const queue=old&&+p[4]!==1&&+old.at(-1)[2]!==1?[...old,p]:[p];
          state={path:state.path,commands:{...(key?state.commands:{}),[key]:queue}};
        }else continue;
        changes.push({state,event});
      }
      if(before||changes.length)line.storySpine={before,changes};
    }
  }
  function create(container,line,timeline,options){
    const info=line.storySpine;
    if(!info||options.background===false)return null;
    const times=new Map(timeline([...(line.events||[]),...(line.afterEvents||[])]).map(t=>[t.id,t.at]));
    const steps=info.changes.map(c=>({...c,at:times.get(c.event.id)||0}));
    let last=null,active=null,elapsed=0,started=0,closed=false;
    function release(){
      if(!active)return;
      dispose(active);
      active=null;
    }
    async function mount(path){
      // A line change replaces the stage synchronously. Reuse its WebGL
      // canvas for the same prefab instead of decoding every atlas again.
      if(!options.official&&released?.path===path&&!options.static){
        active=released.view;released.taken=true;released=null;
        for(const layer of active.layers)layer.time=started;
        (container.querySelector('.pgr-scene-layers')||container).append(active.canvas);
        draw(elapsed);
        return;
      }
      const packet=await load(path);
      const {images}=packet;
      if(closed||path!==last?.path||active)return;
      const canvas=document.createElement('canvas');
      canvas.dataset.storySpine=path;
      canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:10';
      const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
      if(!gl)throw Error('WebGL2 unavailable');
      const renderer=new spine.SceneRenderer(canvas,gl,true);
      renderer.camera.position.set(0,0,0);
      active={gl,renderer,canvas,atlases:[],layers:[]};live++;
      for(const spec of packet.layers){
        const atlas=new spine.TextureAtlas(spec.atlas);
        active.atlases.push(atlas);
        for(const page of atlas.pages){
          const image=images.get(page.name.toLowerCase());
          if(!image)throw Error('Missing atlas page '+page.name);
          page.setTexture(new spine.GLTexture(gl,image,!!page.pma));
        }
        const data=new spine.SkeletonJson(new spine.AtlasAttachmentLoader(atlas)).readSkeletonData(spec.raw);
        const skeleton=new spine.Skeleton(data);
        [skeleton.x,skeleton.y]=spec.xy;
        const role=options.official;
        if(role?.skin&&data.findSkin(role.skin)){skeleton.setSkinByName(role.skin);skeleton.setupPoseSlots()}
        // World-space SkeletonAnimation exports use Unity units, while
        // SkeletonGraphic already includes the canvas pixels-per-unit factor.
        const factor=Math.abs(spec.scale[0])<.05?100:1;
        skeleton.scaleX=spec.scale[0]*factor;skeleton.scaleY=spec.scale[1]*factor;
        active.layers.push({spec,skeleton,data,state:new spine.AnimationState(new spine.AnimationStateData(data))});
      }
      (container.querySelector('.pgr-scene-layers')||container).append(canvas);
      draw(elapsed);
    }
    function draw(ms){
      const {canvas,gl,renderer,layers}=active;
      const width=container.clientWidth||1920,height=container.clientHeight||1080;
      // SceneRenderer.resize applies DPR a second time and reallocates the buffer on every high-DPI frame.
      const density=Math.min(window.devicePixelRatio||1,3840/width,2160/height);
      const w=Math.max(1,Math.round(width*density)),h=Math.max(1,Math.round(height*density));
      if(canvas.width!==w||canvas.height!==h){
        canvas.width=w;canvas.height=h;renderer.camera.setViewport(1920,1080);
        gl.viewport(0,0,w,h);renderer.camera.update();
      }
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      renderer.begin();
      const names=[];
      for(const layer of layers){
        const {spec,skeleton,data,state}=layer;
        const queue=Object.values(last.commands).reverse().find(([p])=>!p[3]||spec.path.endsWith('/'+p[3])||spec.path===p[3]);
        const p=queue?.at(-1);
        const requested=p&&data.findAnimation(p[1]);
        // Some sublayers leave the animation unset, relying on a sibling
        // track or on an explicit 106 command after loading the prefab.
        const sibling=layers.find(l=>l.spec.start)?.spec.start;
        const motion=data.findAnimation(options.official?.tracks[0]||'__none')||requested||data.findAnimation(spec.start||sibling||'idle')||data.animations[0];
        if(motion){
          if(layer.motion!==motion||layer.command!==p||ms<layer.time){
            const loop=options.official?true:requested?+p[2]===1:spec.loop;
            if(requested&&queue.length>1&&!options.static){
              const sequence=queue.filter(q=>data.findAnimation(q[1]));
              state.setAnimation(0,sequence[0][1],+sequence[0][2]===1);
              for(const q of sequence.slice(1))state.addAnimation(0,q[1],+q[2]===1,0);
            }else if(requested&&+p[4]!==1&&layer.motion&&ms>=layer.time)state.addAnimation(0,motion,loop,0);
            else state.setAnimation(0,motion,loop);
            options.official?.tracks.forEach((name,i)=>{if(i&&name&&data.findAnimation(name))state.setAnimation(i,name,true)});
            layer.motion=motion;layer.command=p;
          }
          const dt=Math.max(0,ms-(layer.time<=ms?layer.time:started))/1000;
          layer.time=ms;
          state.update(dt);state.apply(skeleton);skeleton.update(dt);
          names.push(state.getTrack(0)?.animation?.name||motion.name);
        }
        skeleton.updateWorldTransform(spine.Physics.update);
        renderer.drawSkeleton(skeleton);
      }
      renderer.end();
      canvas.dataset.animations=names.join('|');
    }
    function paint(ms){
      elapsed=ms;
      let next=info.before,at=0;
      for(const step of steps){
        if(!options.static&&step.at>ms)break;
        next=step.state;
        if(step.event.type===105)at=step.at;
      }
      if(next?.path!==last?.path){
        release();last=next;started=at;
        if(next)mount(next.path).catch(error=>{if(!closed&&last?.path===next.path){release();console.warn(error)}});
      }else{
        last=next;
        if(active)draw(ms);
      }
    }
    function stop(){
      closed=true;
      if(!active)return;
      const entry={path:last?.path,view:active};
      active.canvas.remove();
      active=null;
      released=entry;
      queueMicrotask(()=>{
        if(released===entry)released=null;
        if(!entry.taken)dispose(entry.view);
      });
    }
    return {paint,stop,loop:!options.static,duration:steps.at(-1)?.at||0};
  }
  window.PGRStorySpine={annotate,create,accept,runtime,preload:path=>load(path).then(()=>true),stats,release};
})();
