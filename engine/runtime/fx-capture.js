/* Clean pixel sources for screen-space effects. The actual static scene DOM supplies geometry. */
(() => {
  'use strict';
  const base=new URL('fx-capture-media/',document.currentScript.src);
  const cache=new Map(), listeners=new Map(), cleanImages=new WeakMap(), prepared=new Map(), directLoads=new Map();
  let canvasFor=new WeakMap(),pendingFrames=new WeakMap(),videoLayers=new WeakMap(),signatures=new WeakMap();
  const limit=56, byteLimit=96*1024*1024, videoRefs=new Set();
  const counts={workerFrames:0,mainFrames:0,cacheHits:0,discarded:0};
  let revision=0,bytes=0;
  function dispose(item){
    bytes-=item.bytes||0;
    item.img?.close?.();
    item.sheet?.remove();
  }
  function touch(key,item) {
    bytes-=item.bytes||0;
    item.bytes=item.img?4*item.img.width*item.img.height:2*(item.data||item.videoData||'').length;
    bytes+=item.bytes;
    cache.delete(key);cache.set(key,item);
    for(const [old,entry] of cache){
      if(cache.size<=limit && bytes<=byteLimit)break;
      if(entry!==item && entry.phase!=='waiting'){cache.delete(old);dispose(entry);}
    }
  }
  function notify(key){
    const waiting=listeners.get(key);
    listeners.delete(key);
    for(const box of waiting||[]){
      if(!box.isConnected)continue;
      const fn=pendingFrames.get(box);
      if(fn){pendingFrames.delete(box);queueMicrotask(fn);}
    }
  }
  function watch(key,box,onReady){
    if(!onReady)return;
    pendingFrames.set(box,onReady);
    if(!listeners.has(key))listeners.set(key,new Set());
    listeners.get(key).add(box);
  }
  function request(key,box,onReady){
    if(!/^[0-9a-f]{20}$/.test(key))return;
    let item=cache.get(key);
    if(!item){
      item={phase:'waiting'};touch(key,item);
      const sheet=item.sheet=document.createElement('link');
      sheet.rel='stylesheet';
      sheet.href=new URL(key+'.css',base).href;
      sheet.onload=sheet.onerror=event=>{
        const probe=document.createElement('span');
        let data='';
        try{
          if(cache.get(key)!==item)return;
          if(event.type==='load'){
            probe.hidden=true;probe.id='pgr-capture-'+key;
            document.body.append(probe);
            data=getComputedStyle(probe).getPropertyValue('--pgr-image').trim();
          }
        }finally{
          probe.remove();sheet.remove();item.sheet=null;
        }
        if(/^"data:(?:image\/webp|video\/webm);base64,[A-Za-z0-9+/]+={0,2}"$/.test(data))receive(key,data.slice(1,-1));
        else{item.phase='failed';notify(key);}
      };
      document.head.append(sheet);
    } else {touch(key,item);}
    if(item.phase==='waiting')watch(key,box,onReady);
    return item.img;
  }
  function decoded(key,item,img){
    if(cache.get(key)!==item){img?.close?.();return;}
    item.img=img;item.data=null;item.phase=img?'ready':'failed';
    touch(key,item);notify(key);
  }
  function decodeLocal(key,item){
    const img=new Image();
    img.onload=()=>decoded(key,item,img);
    img.onerror=()=>decoded(key,item,null);
    img.src=item.data;
  }
  function receive(key,data){
    const item=cache.get(key);
    if(!item||item.phase!=='waiting'||item.data)return;
    if(data.startsWith('data:video/')){
      item.videoData=data;item.phase='ready';touch(key,item);notify(key);return;
    }
    item.data=data;
    if(!window.PGROffscreen?.compose){decodeLocal(key,item);return;}
    item.phase='encoded';touch(key,item);notify(key);
  }
  function usableDirect(el){
    const address=el.currentSrc||el.src||'';
    const old=cleanImages.get(el);
    if(old?.address===address)return old.clean;
    if(el.tagName==='VIDEO' ? el.readyState<2 : !el.complete||!el.naturalWidth)return false;
    if(location.protocol==='file:' && !/^(blob:|data:)/i.test(address))return false;
    const test=document.createElement('canvas');test.width=test.height=1;
    let clean=false;
    try{const g=test.getContext('2d',{willReadFrequently:true});g.drawImage(el,0,0,1,1);g.getImageData(0,0,1,1);clean=true;}catch{}
    cleanImages.set(el,{address,clean});return clean;
  }
  function videoFrame(el,consumer,key,box,onReady){
    let perConsumer=videoLayers.get(el);
    if(!perConsumer){perConsumer=new WeakMap();videoLayers.set(el,perConsumer);}
    let frame=perConsumer.get(consumer);
    if(!frame||frame.key!==key){
      frame={key,target:Math.max(0,el.currentTime||0),video:null,ready:false,consumed:false};
      perConsumer.set(consumer,frame);
    }
    frame.onReady=onReady;
    const entry=cache.get(key);
    if(!frame.video && !entry?.videoData){
      request(key,box,onReady);
      return cache.get(key)?.phase==='failed'?{unsupported:true}:{waiting:true};
    }
    if(!frame.video){
      const video=document.createElement('video');frame.video=video;
      if(typeof WeakRef==='function'){
        for(const ref of videoRefs)if(!ref.deref())videoRefs.delete(ref);
        videoRefs.add(new WeakRef(video));
      }
      video.muted=true;video.preload='auto';video.playsInline=true;
      const wake=()=>{if(box.isConnected&&frame.onReady)queueMicrotask(frame.onReady);};
      const seek=()=>{
        const max=Number.isFinite(video.duration)?Math.max(0,video.duration-.001):Infinity;
        const t=Math.min(max,frame.target);
        if(Math.abs(video.currentTime-t)>.008)video.currentTime=t;
        else if(video.readyState>=2 && !video.seeking){frame.ready=true;wake();}
      };
      video.onloadedmetadata=seek;video.onloadeddata=seek;
      video.onseeked=()=>{frame.ready=true;wake();};
      video.onerror=()=>{frame.failed=true;wake();};
      video.src=entry.videoData;
    }
    if(frame.failed)return {unsupported:true};
    if(!frame.ready || frame.video.seeking)return {waiting:true};
    const t=el.currentTime||0;
    if(frame.consumed && Math.abs(t-frame.target)>.045){
      frame.target=t;frame.ready=false;frame.consumed=false;
      const end=Number.isFinite(frame.video.duration)?Math.max(0,frame.video.duration-.001):Infinity;
      frame.video.currentTime=Math.min(end,t);return {waiting:true};
    }
    frame.consumed=true;return {img:frame.video};
  }
  function cleanImage(el,box,onReady,consumer){
    if(usableDirect(el))return {img:el};

    let url;
    try{url=new URL(el.currentSrc||el.src);}catch{return {unsupported:true};}
    // An undecoded same-origin image on the server is not an opaque file: image.
    // Wait for the original instead of also downloading its offline WebP copy.
    const video=el.tagName==='VIDEO';
    const loading=video?!el.error&&el.readyState<2&&(!el.paused||el.preload==='auto'):!el.complete;
    if(loading && /^https?:$/.test(url.protocol) && url.origin===location.origin){
      if(onReady){
        watch(el,box,onReady);
        if(!directLoads.has(el)){
          const event=video?'loadeddata':'load';
          const done=()=>{
            el.removeEventListener(event,done);el.removeEventListener('error',done);
            directLoads.delete(el);notify(el);
          };
          directLoads.set(el,done);
          el.addEventListener(event,done);el.addEventListener('error',done);
        }
      }
      return {waiting:true};
    }
    if(location.protocol!=='file:')return {unsupported:true};
    const stem=url.pathname.split('/').pop().replace(/\.[^.]*$/,'');
    if(el.tagName==='VIDEO'){
      const key=window.PGRFXCaptureIndex?.videos?.[stem];
      return key?videoFrame(el,consumer,key,box,onReady):{unsupported:true};
    }
    const key=window.PGRFXCaptureIndex?.files?.[stem];
    if(!key)return {unsupported:true};
    const img=request(key,box,onReady);
    const item=cache.get(key);
    if(item?.phase==='encoded')return {key,item};
    return img?{img}:{waiting:item?.phase==='waiting',unsupported:item?.phase==='failed'};
  }
  function topLayer(el){return el.closest('[data-pgr-actor]')||el;}
  // Self-contained so worker and synchronous captures use the same projection and blend.
  function paint(g,frame,images){
    function position(token,free) {
      if(token==='left'||token==='top')return 0;
      if(token==='right'||token==='bottom')return free;
      if(token==='center')return free/2;
      return token?.endsWith('%')?parseFloat(token)/100*free:parseFloat(token)||0;
    }
    const {w,h,width,height,color,layers}=frame;
    g.resetTransform();g.clearRect(0,0,w,h);g.fillStyle=color;g.fillRect(0,0,w,h);
    g.setTransform(w/width,0,0,h/height,0,0);
    layers.forEach(({geometry:[x,y,rw,rh],alpha,filter,flip,fit,at,path},i)=>{
      const img=images[i],iw=img.naturalWidth||img.videoWidth||img.width,ih=img.naturalHeight||img.videoHeight||img.height;
      if(!iw||!ih)return;
      let dw=rw,dh=rh;
      if(['contain','cover','scale-down','none'].includes(fit)){
        const ratio=fit==='cover'?Math.max(rw/iw,rh/ih):fit==='none'?1:Math.min(fit==='scale-down'?1:Infinity,rw/iw,rh/ih);
        dw=iw*ratio;dh=ih*ratio;
      }
      const [px,py]=at.split(' ');
      g.save();g.translate(x,y);if(flip){g.translate(rw,0);g.scale(-1,1);}
      g.beginPath();
      if(path.startsWith('polygon(')){
        const points=path.slice(8,-1).split(',').map(pair=>pair.trim().split(/\s+/));
        points.forEach(([u,v],j)=>g[j?'lineTo':'moveTo'](position(u,rw),position(v,rh)));
        g.closePath();
      }else g.rect(0,0,rw,rh);
      g.clip();g.globalAlpha=alpha;g.filter=filter;
      g.drawImage(img,position(px,rw-dw),position(py||'50%',rh-dh),dw,dh);
      g.restore();
    });
  }
  function discard(canvas){
    const ready=prepared.get(canvas);
    if(ready){prepared.delete(canvas);ready.output.close();counts.discarded++;}
  }
  function prepare(frame,cold,canvas,stamp,box,onReady){
    for(const [key,item] of cold){item.phase='waiting';watch(key,box,onReady);}
    const local=()=>{for(const [key,item] of cold)decodeLocal(key,item);};
    // Live videos, warm images and SVG filter references must be sampled in the page.
    if(!frame.layers.every(layer=>layer.key&&!layer.filter.includes('url('))){local();return;}
    const sources=Array.from(cold,([key,item])=>({key,data:item.data}));
    window.PGROffscreen.compose(frame,sources,paint,result=>{
      if(!result){local();return;}
      const {images,output}=result;
      if(box.isConnected){
        discard(canvas);
        if(prepared.size>=4)discard(prepared.keys().next().value);
        prepared.set(canvas,{stamp,output});
      }else output.close();
      for(const [key,item] of cold)decoded(key,item,images.get(key));
    });
  }
  function snapshot(box,{mode='scene',background=null,canvas=null,onReady}={}){
    if(!box?.isConnected)return null;
    const bounds=box.getBoundingClientRect();
    if(bounds.width<1||bounds.height<1)return null;
    const ordered=mode==='background'
      ? [background||box.querySelector('[data-pgr-layer="background"],.rs-stage-background')].filter(Boolean)
      : [...box.querySelectorAll('.pgr-scene-layers img,.pgr-scene-layers video,.rs-stage-illustration,.rs-stage-background')];
    const rank=el=>{const owner=topLayer(el);return Number.parseFloat(getComputedStyle(owner).zIndex)||0;};
    ordered.sort((a,b)=>rank(a)-rank(b));
    const layers=[],images=[],cold=new Map();let waiting=false;
    const signature=[mode,bounds.width,bounds.height];
    const color=getComputedStyle(box).backgroundColor;
    signature.push(color);
    for(const el of ordered){
      if(!['IMG','VIDEO'].includes(el.tagName))continue;
      const style=getComputedStyle(el), owner=topLayer(el),parent=owner!==el?getComputedStyle(owner):null;
      const r=el.getBoundingClientRect();
      const alpha=Number(style.opacity)*(parent?Number(parent.opacity):1);
      if(!alpha || !r.width || !r.height || r.right<=bounds.left || r.bottom<=bounds.top || r.left>=bounds.right || r.top>=bounds.bottom || style.visibility==='hidden' || style.display==='none')continue;
      const wrapped=cleanImage(el,box,onReady,canvas||box);
      if(wrapped.waiting){waiting=true;continue;}
      // A security-opaque video or image must not silently disappear from a scene capture.
      if(wrapped.item)cold.set(wrapped.key,wrapped.item);
      else if(!wrapped.img)return null;
      const flip=parent?.transform && parent.transform!=='none' && new DOMMatrixReadOnly(parent.transform).a<0;
      const filter=[parent?.filter,style.filter].filter(s=>s&&s!=='none').join(' ')||'none';
      const geometry=[r.left-bounds.left,r.top-bounds.top,r.width,r.height];
      layers.push({key:wrapped.key,geometry,alpha,filter,flip,fit:style.objectFit,at:style.objectPosition,path:style.clipPath});
      images.push(wrapped.img);
      signature.push(el.currentSrc||el.src,wrapped.img===el,el.tagName==='VIDEO'?el.currentTime:'',...geometry,alpha,filter,style.objectPosition,style.objectFit,style.clipPath,flip);
    }
    if(waiting || (!layers.length && (mode==='background' || color==='rgba(0, 0, 0, 0)' || color==='transparent')))return null;
    let result=canvas;
    if(!result){
      let perMode=canvasFor.get(box);if(!perMode){perMode={};canvasFor.set(box,perMode);}
      result=perMode[mode]||=(document.createElement('canvas'));
    }
    const scale=Math.min(1,960/Math.max(bounds.width,bounds.height));
    const w=Math.max(1,Math.round(bounds.width*scale)),h=Math.max(1,Math.round(bounds.height*scale));
    const stamp=signature.join('|');
    if(signatures.get(result)?.stamp===stamp && result.width===w && result.height===h){counts.cacheHits++;return result;}
    const frame={w,h,width:bounds.width,height:bounds.height,color,layers};
    if(cold.size){prepare(frame,cold,result,stamp,box,onReady);return null;}
    if(result.width!==w)result.width=w;if(result.height!==h)result.height=h;
    const g=result.getContext('2d');
    if(!g)return null;
    const ready=prepared.get(result);
    if(ready?.stamp===stamp){
      prepared.delete(result);
      g.resetTransform();g.clearRect(0,0,w,h);
      g.drawImage(ready.output,0,0);ready.output.close();counts.workerFrames++;
    }else{
      // Viewport, actor pose or filter changed in flight. Reproject the decoded originals now.
      discard(result);
      paint(g,frame,images);counts.mainFrames++;
    }
    signatures.set(result,{stamp,revision:++revision});return result;
  }
  function release(){
    for(const item of cache.values())dispose(item);
    for(const canvas of prepared.keys())discard(canvas);
    for(const ref of videoRefs){
      const video=ref.deref();if(!video)continue;
      video.onloadedmetadata=video.onloadeddata=video.onseeked=video.onerror=null;
      video.removeAttribute('src');video.load();
    }
    videoRefs.clear();cache.clear();listeners.clear();
    for(const done of directLoads.values())done();
    pendingFrames=new WeakMap();canvasFor=new WeakMap();videoLayers=new WeakMap();signatures=new WeakMap();
  }
  window.PGRFXCapture={snapshot,release,revision:canvas=>signatures.get(canvas)?.revision,
    stats:()=>({...counts,prepared:prepared.size,directLoads:directLoads.size,cacheEntries:cache.size,cacheBytes:bytes,cacheLimit:byteLimit})};
})();
