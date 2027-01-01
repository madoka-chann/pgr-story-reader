/* Local movie texture resolver. Body/face anchors come from the installed UiMoviePanelActor. */
(() => {
  'use strict';
  const locations = new WeakMap();
  const mounted = new WeakMap();
  const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const logicalKey = path => String(path || '').replaceAll('\\', '/').trim().toLowerCase();
  const percent = value => value + '%';
  const clampAlpha = value => value == null ? 1 : Math.max(0, Math.min(1, number(value, 1)));
  function media(path, manifest, base) {
    const asset = manifest?.assets?.[logicalKey(path)];
    if (!asset?.file || !asset.w || !asset.h) return null;
    const address = new URL(base || locations.get(manifest) || document.baseURI, document.baseURI);
    return {...asset, src: new URL(asset.file, address).href};
  }
  async function load(url) {
    const address = new URL(url, document.baseURI);
    const response = await fetch(address);
    if (!response.ok) throw new Error('图片索引读取失败（' + response.status + '）');
    const manifest = await response.json();
    if (!manifest.assets || !manifest.roles) throw new Error('图片索引格式无效');
    locations.set(manifest, response.url || address.href);
    return manifest;
  }
  function actor(cast, manifest, base) {
    // Spine's RoleId is in a separate namespace. Matching it to a static actor would be incorrect.
    if (cast?.spine) return null;
    const role = manifest?.roles?.[String(cast?.roleId)];
    if (!role) return null;
    const body = media(role.body, manifest, base);
    if (!body) return null;
    const face = media(role.faces?.[String(cast.faceId)], manifest, base);
    return {role, body, face};
  }
  function spineClip(cast, speaking, manifest, base) {
    const index = manifest?.spines || window.PGRSpines;
    const role = index?.roles?.[String(cast.roleId)];
    if (!role) return null;
    const n=String(number(cast.animId) || 1);
    const expression = role.animations?.[n];
    const talk = speaking && role.talk?.[n];
    const available = [talk,expression,role.animations?.['1']].find(a=>a?.file && a.alpha && a.w && a.h);
    if (!available) return null;
    const address = new URL(base || locations.get(manifest) || document.baseURI,document.baseURI);
    return {...available,name:role.name,src:new URL(available.file,address).href};
  }
  function picture(item, css, name) {
    const image = window.PGRReaderEngine?.take(item.src) || document.createElement('img');
    image.alt = siteText(name || '');
    image.draggable = false;
    image.decoding = 'async';
    Object.assign(image.style, {position:'absolute',display:'block',pointerEvents:'none',maxWidth:'none',maxHeight:'none'}, css);
    if(!image.src)image.src = item.src;
    return image;
  }
  function color(element,alpha,light=1){
    if(window.PGRReaderEngine?.base)return window.PGRReaderEngine.base(element,alpha,light);
    element.style.opacity=String(clampAlpha(alpha));
    element.style.filter=light<.9999?'brightness('+light+')':'';
  }
  function rect(container) {
    return {w:container.clientWidth || 1920, h:container.clientHeight || 1080};
  }
  function placeItem(el, x, y, scale) {
    el.style.left='calc(50% + '+x*scale+'px)';
    el.style.top='calc(50% - '+y*scale+'px)';
  }
  function addItem(root,item,art,base,scale) {
    const asset=media(item.path,art,base);
    if(!asset)return null;
    const size=scale*(item.scale??1);
    const el=picture(asset,{width:asset.w*size+'px',height:asset.h*size+'px',
      transform:'translate(-50%, -50%)',zIndex:String(item.layer?stageDepth(item.layer,item.slot):90+item.slot)});
    el.dataset.pgrItem=String(item.slot);
    placeItem(el,item.x,item.y,scale);
    stageHost(root,item.layer).append(el);
    return el;
  }
  function readXY(layer) {
    const pos = Array.isArray(layer.position) ? layer.position : typeof layer.position === 'string' ? layer.position.split('|') : [];
    return [number(layer.x ?? pos[0]), number(layer.y ?? pos[1])];
  }
  // Canvas order of the newer stories inside the isolated scene root: layer first, then the order within it, then the slot.
  // Every other number is free for the effects of the picture or actor below.
  const LAYER={23:8,24:15,25:15},PANELS={24:'polygon(0 0,57% 0,43% 100%,0 100%)',25:'polygon(57% 0,100% 0,100% 100%,43% 100%)',22:'inset(36.111% 0)'};
  const stageDepth=([layer,order],slot=0)=>(LAYER[layer]??layer)*1e6+Math.round((order||0)*1000)+2*(slot%100===99?1:slot%100);
  // The two halves of the split screen and the banner strip cut off everything that is shown in them.
  function stageHost(root,z){
    if(!PANELS[z?.[0]])return root;
    let panel=[...root.children].find(el=>el.dataset?.pgrPanel===String(z[0]));
    if(!panel){
      panel=document.createElement('div');panel.dataset.pgrPanel=String(z[0]);
      Object.assign(panel.style,{position:'absolute',inset:'0',overflow:'hidden',pointerEvents:'none',clipPath:PANELS[z[0]],zIndex:String((LAYER[z[0]]??z[0])*1e6)});
      root.append(panel);
    }
    return panel;
  }
  function orderedImages(rows){
    if(!rows.some(r=>r.imageLayer))return rows;
    return rows.slice().sort((a,b)=>(a.imageLayer?.[1]??0)-(b.imageLayer?.[1]??0));
  }
  function layerImage(root, layer, art, base, index, scale, front, inserted) {
    if (!layer || layer.hidden || layer.hide) return;
    const item = media(layer.path, art, base);
    if (!item) return;
    const anchor = number(layer.anchor ?? layer.anchorType);
    const [x,y] = readXY(layer);
    const css = {width:'100%', height:'100%', left:'0%', top:'0%', objectFit:anchor === 10 ? 'fill' : 'cover',
      zIndex:String(layer.z?stageDepth(layer.z,number(layer.slot,1)):layer.imageLayer?(front?100+Math.min(index,18):Math.min(index,9)):front ? 100 + index : index), opacity:String(clampAlpha(layer.alpha))};
    // Every picture of the newer stories sits in a frame a tenth larger than the screen, so it can be moved without showing its edge.
    if (layer.z) css.scale = '1.1';
    if (inserted) {
      const left = number(layer.direction ?? layer.slot) === 1;
      css.clipPath = left ? 'polygon(0 0, 57% 0, 43% 100%, 0 100%)' : 'polygon(57% 0, 100% 0, 100% 100%, 43% 100%)';
      css.objectPosition = left ? 'left center' : 'right center';
    } else if (anchor >= 1 && anchor <= 9) {
      css.left = 'calc(' + percent((anchor-1)%3*50) + ' + ' + x*scale + 'px)';
      css.top = 'calc(' + percent(Math.floor((anchor-1)/3)*50) + ' - ' + y*scale + 'px)';
      css.width = item.w*scale + 'px'; css.height = item.h*scale + 'px';
      css.transform = 'translate(-50%, -50%)';
    } else if (x || y) css.transform = 'translate(' + x*scale + 'px,' + (-y*scale) + 'px)';
    const image = picture(item, css);
    color(image,clampAlpha(layer.alpha));
    image.dataset.pgrLayer = inserted ? 'insert' : front ? 'overlay' : 'background';
    if(!inserted){const slot=number(layer.slot,1);image.dataset.pgrBgSlot=String(slot===999?3:slot>=1000?slot%1000:slot);}
    else image.dataset.pgrInsertSlot=String(number(layer.slot));
    stageHost(root,layer.z).append(image);
    return image;
  }
  // UiMovie.prefab (3739c8033830c779.uab): Pos18 is a bottom-centred 100x100
  // rect at (-789,202), scaled .58; PanelActor18 is bottom-pivoted at (4.1,-490).
  // Lua reserves slot 18 for the dialogue avatar, with per-role AvatarPos/Scale.
  const avatar = cast => cast.staged ? !!cast.avatar : !cast.spine && number(cast.slot)===18;
  function pose(cast,art,scale,width){
    const role=art?.roles?.[String(cast.roleId)]||{},special=avatar(cast);
    const offset=special&&cast.avatarOffset!==false;
    if(cast.staged){
      const spine=cast.spine&&window.PGRStageSpine?.role(cast.roleId);
      const [ax,ay,as]=!special?[0,0,1]:spine?spine.avatar:[number(role.avatarX),number(role.avatarY),number(role.avatarScale)||1];
      return {x:(special?cast.x:cast.x*width/(1920*scale))+ax,y:cast.y+ay,size:cast.scale*as};
    }
    return {x:number(cast.x)*width/(1920*scale)+(offset?number(role.avatarX):0),
      y:number(cast.y)+(offset?number(role.avatarY):0),
      size:number(cast.scale ?? (special?(number(role.avatarScale)||1):1),1)};
  }
  // Placement and authored scale stay below focus and the additive shake
  // channels. No wrapper is inserted between the captured body and its face.
  function positionStaged(box,cast,q,scale,width){
    // UiDrama.prefab: the dialogue portrait looks out of a 358.5 x 470.3 window in the corner, drawn at .6595.
    const special=avatar(cast),body=box.firstElementChild,unit=special?.6595:1;
    if(special)Object.assign(box.style,{left:'0',bottom:'0',width:358.5*scale+'px',height:470.3*scale+'px',overflow:'hidden',zIndex:'180'});
    else{
      box.style.left='calc(50% + '+q.x*scale+'px)';box.style.bottom=q.y*scale+'px';
      box.style.transform='translateX(-50%) scale('+q.size*(q.focusSize??1)+')';
      box.style.zIndex=String(stageDepth(cast.z||[11,number(cast.slot)],number(cast.slot)));
    }
    if(special&&body)Object.assign(body.style,{left:(159+unit*q.x)*scale+'px',bottom:(-297+unit*q.y)*scale+'px',transformOrigin:'center bottom',
      transform:'translateX(-50%) scale('+unit*q.size+')'});
    const alpha=q.alpha*q.presence;
    if(cast.spine){
      const size=unit*q.size*(special?1:(q.focusSize??1));
      const clip=special
        ? {x:159+unit*q.x-358.5/2,y:-297+unit*q.y,w:358.5,h:470.3}
        : {x:q.x,y:q.y,w:width/scale,h:1080};
      window.PGRStageSpine?.show(actorKey(cast),cast,scale*pixels()*size,alpha>0,{...clip,size});
    }
    color(box,alpha,q.light);
  }
  const pixels=()=>Math.min(2,window.devicePixelRatio||1);
  function stagedShade(body,cast,src){
    let shade=body.querySelector('[data-pgr-shade]');
    if(!cast.dark){shade?.remove();return}
    if(!shade){shade=document.createElement('div');shade.dataset.pgrShade='1';body.append(shade)}
    const [angle,start,end,from,to]=cast.dark,rgba=c=>'rgba('+c.slice(0,3).map(v=>Math.round(v*255)).join()+','+c[3]+')';
    const mask='url("'+src+'") 0 0/100% 100% no-repeat';
    shade.style.cssText='position:absolute;inset:0;background:linear-gradient('+angle+'deg,'+rgba(from)+' '+start*100+'%,'+rgba(to)+' '+end*100+'%);-webkit-mask:'+mask+';mask:'+mask;
  }
  // A portrait of the newer stories. Spine portraits keep one canvas that moves from line to line.
  function stagedBox(cast,art,base,scale,width){
    const special=avatar(cast),box=document.createElement('div'),body=special?document.createElement('div'):box;
    box.dataset.pgrActor=String(cast.roleId);box.dataset.slot=String(cast.slot);box.dataset.spine=cast.spine?'1':'0';
    box.dataset.pgrActorLayout=special?'dialogue-avatar':'stage';box.dataset.pgrStaged='1';
    Object.assign(box.style,{position:'absolute',transformOrigin:'center bottom',pointerEvents:'none'});
    let size=[1920,1080];
    if(cast.spine){
      const canvas=window.PGRStageSpine?.take(actorKey(cast),cast,scale*pixels());
      if(!canvas)return null;
      body.append(canvas);
    }else{
      const entry=actor(cast,art,base);
      if(!entry)return null;
      size=[entry.body.w,entry.body.h];
      body.append(picture(entry.body,{left:'0',top:'0',width:'100%',height:'100%'},entry.role.name));
      if(entry.face)expression(body,cast,entry);
      stagedShade(body,cast,entry.body.src);
    }
    Object.assign(body.style,{position:'absolute',width:size[0]*scale+'px',height:size[1]*scale+'px'});
    if(special)box.append(body);
    positionStaged(box,cast,{...pose(cast,art,scale,width),alpha:clampAlpha(cast.alpha),presence:1,light:cast.focus==='back'?.39:1,focusSize:cast.focus==='front'?1.02:1},scale,width);
    return box;
  }
  function positionActor(box,cast,q,scale,width){
    if(cast.staged){positionStaged(box,cast,q,scale,width);return}
    const style=box.style,special=avatar(cast),parentScale=special?.58:1;
    style.left='calc(50% + '+(special?-789+.58*(4.1+q.x):q.x)*scale+'px)';
    style.bottom=(special?202+.58*(-50-490+q.y):q.y)*scale+'px';
    style.transform='translateX(-50%) scaleX('+(cast.flip?-1:1)+') scale('+(parentScale*q.size)+') scale('+(q.focusSize??1)+')';
    style.zIndex=String(special?180:((cast.focus?cast.focus==='front':q.focusSize>1)?60:20)+number(cast.slot));
    color(box,q.alpha*q.presence,q.light);
  }
  function expression(box,cast,entry){
    const old=box.querySelector('[data-pgr-face]');
    const {face,body,role}=entry||{};
    if(!face){old?.remove();return;}
    if(old?.src===face.src){old.dataset.pgrFace=String(cast.faceId);return;}
    const img=picture(face,{left:percent(number(role.faceX)/body.w*100),top:percent(-number(role.faceY)/body.h*100),
      width:percent(face.w/body.w*100),height:percent(face.h/body.h*100),transform:'translate(-50%,-50%)'});
    img.dataset.pgrFace=String(cast.faceId);
    if(old)old.replaceWith(img);else box.append(img);
  }
  function characterBox(cast, line, art, base, scale, previousMovies, width=1920) {
    if(cast.staged)return stagedBox(cast,art,base,scale,width);
    const talking=new Set(line.talkingSlots||[]);
      const active = cast.focus ? cast.focus === 'front' : talking.has(Number(cast.slot)+(cast.spine?100:0));
      const animated = cast.spine && spineClip(cast,cast.lipSpeaking??active,art,base);
      const entry = cast.spine ? animated && {role:{name:animated.name},body:animated} : actor(cast,art,base);
      if (!entry) return null;
      const {role,body} = entry;
      const box = document.createElement('div');
      box.dataset.pgrActor = String(cast.roleId);
      box.dataset.slot = String(cast.slot); box.dataset.spine = cast.spine ? '1' : '0';
      const currentPose=pose(cast,art,scale,width);currentPose.focusSize=active?1.02:1;
      box.dataset.pgrActorLayout=avatar(cast)?'dialogue-avatar':'stage';
      currentPose.light=(cast.focus ? cast.focus === 'back' : Array.isArray(line.talkingSlots) && !active)?.39:1;
      currentPose.alpha=clampAlpha(cast.alpha);currentPose.presence=1;
      Object.assign(box.style,{position:'absolute',
        width:body.w*scale+'px',height:body.h*scale+'px',
        transformOrigin:'center bottom',pointerEvents:'none'});
      positionActor(box,cast,currentPose,scale);
      if (animated) {
        const key=cast.slot+'|'+cast.roleId+'|'+animated.src;
        const movie=previousMovies.get(key) || document.createElement('video');
        previousMovies.delete(key);
        if (movie.dataset.spineUrl !== key) {
          movie.dataset.spineUrl=key; movie.muted=true; movie.autoplay=true; movie.loop=true;
          movie.playsInline=true; movie.preload='auto'; movie.setAttribute('aria-label',role.name || '动态角色');
          movie.src=animated.src;
          Object.assign(movie.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',pointerEvents:'none'});
        }
        box.append(movie); movie.play().catch(()=>{});
      } else box.append(picture(body,{left:'0',top:'0',width:'100%',height:'100%'},role.name));
      if(entry.face)expression(box,cast,entry);
      return box;
  }
  // The game's PanelDialogRole is above PanelDialog's shade. Only the single-line
  // theater has a separate shade outside .rs-stage-art's isolated stacking context.
  // Keep every other reader/floating view inside its existing scene root.
  function syncAvatarLayer(container,state,size){
    const body=container.parentElement;
    state.layoutParent=body;
    const speech=body?.classList?.contains('rs-stage-body')&&container.closest?.('.rs-stage-theater')&&
      [...body.children].find(e=>e.classList?.contains('rs-stage-speech'));
    if(speech){
      if(!state.avatarRoot){
        const root=document.createElement('div');root.className='pgr-dialogue-avatar-layer';
        Object.assign(root.style,{position:'absolute',overflow:'hidden',pointerEvents:'none',isolation:'isolate',zIndex:'2'});
        state.avatarRoot=root;
      }
      const root=state.avatarRoot;
      // The speech has the same z-index and follows this sibling in document order;
      // its text, choice controls and navigation remain above the avatar.
      size??=rect(container);
      Object.assign(root.style,{left:(container.offsetLeft||0)+'px',top:(container.offsetTop||0)+'px',width:size.w+'px',height:size.h+'px'});
      if(root.parentElement!==body)body.insertBefore(root,speech);
      for(const box of state.root.querySelectorAll('[data-pgr-actor-layout="dialogue-avatar"]'))root.append(box);
      if(state.observer&&state.observedParent!==body){
        if(state.observedParent)state.observer.unobserve(state.observedParent);
        state.observer.observe(body);state.observedParent=body;
      }
    }else if(state.avatarRoot){
      for(const box of [...state.avatarRoot.children])state.root.append(box);
      state.avatarRoot.remove();state.avatarRoot=null;
      if(state.observedParent){state.observer?.unobserve(state.observedParent);state.observedParent=null;}
    }
  }
  const actorHost=(state,cast)=>avatar(cast)&&state.avatarRoot?state.avatarRoot:stageHost(state.root,cast.z);
  const actorKey=a=>(a.spine?'s':'r')+a.slot;
  const clamp=t=>Math.min(1,Math.max(0,t));
  function ease(t,type){
    t=clamp(t);
    switch(Number(type)){case 1:return 1-(1-t)**2;case 2:return t**2;case 3:return 1-(1-t)**3;case 4:return t**3;default:return t;}
  }
  function clipChannel(name,channel,time,fallback){
    const track=window.PGRActorCurves?.[name]?.channels?.[channel];
    if(!track?.length)return fallback;
    let sample=track[0];
    for(const k of track){if(k[0]>time)break;sample=k;}
    const t=Math.max(0,time-sample[0]);
    return ((sample[1]*t+sample[2])*t+sample[3])*t+sample[4];
  }
  function releaseBox(box){
    for(const v of box.querySelectorAll('video')){v.pause();v.removeAttribute('src');v.load();}
    box.remove();
  }
  // Process the actor events on the selected branch, including the actor that existed
  // before this line. An occupied slot and an empty slot have different entrance rules.
  function runSequence(container,state,{w,h}){
    const {line,root,art,options}=state,scale=h/1080;
    state.unit=1920*scale/w;
    const slots=new Map(),times=options.timing||window.PGRPerformance?.scheduleLine(line)||[];
    const timed=(step,kind)=>{const t=times.find(t=>t.event===step.event)||times.find(t=>t.id===step.event.id);return {...step,kind,at:t?.at??0,order:times.indexOf(t)}};
    const sequence=[...(options.portraits===false?[]:[...(line.actorSequence||[]),...(line.actorTail||[])]).map(s=>timed(s,'actor')),
      ...(options.backgrounds===false&&options.art===false?[]:[...(line.visualSequence||[]),...(line.visualTail||[])]).map(s=>timed(s,'visual'))].sort((a,b)=>a.at-b.at||a.order-b.order);
    const backgroundTweens=new Map(), itemTweens=new Map();
    let visual=line.visualBefore||line;
    const faded=new Set();
    function paintVisual(next){
      // Replace only changed slots. Restarting every decoded image on a single
      // overlay change also tears down unrelated compositor animations.
      const existing=new Map([...root.querySelectorAll('[data-pgr-layer]')].map(el=>
        [el.dataset.pgrLayer+':'+(el.dataset.pgrBgSlot||el.dataset.pgrInsertSlot),el]));
      function reconcile(v,i,kind){
        const key=kind+':'+(v.slot??1),previous=existing.get(key);
        if(v.z&&faded.has(v.slot))return;
        existing.delete(key);
        const signature=JSON.stringify([i,v]);
        if(previous?.dataset.paintKey===signature)return;
        const img=layerImage(root,v,art,options.base,i,scale,kind!=='background',kind==='insert');
        if(img)img.dataset.paintKey=signature;
        previous?.remove();
      }
      if(options.backgrounds!==false)orderedImages(next.backgrounds||[]).forEach((v,i)=>reconcile(v,i,'background'));
      if(options.art!==false){
        orderedImages(next.overlays||[]).forEach((v,i)=>reconcile(v,i,'overlay'));
        (next.inserts||[]).forEach((v,i)=>reconcile(v,20+i,'insert'));
      }
      for(const el of existing.values())el.remove();
    }
    function visualStep(step){
      const p=step.event.params||{},type=step.event.type;
      if(type>=218&&type<=220){
        if(options.art===false)return;
        const slot=number(p[1]),current=step.items.find(item=>item.slot===slot);
        let el=root.querySelector('[data-pgr-item="'+slot+'"]');
        const previous=visual.items?.find(item=>item.slot===slot);
        visual=step;
        itemTweens.delete(slot);
        if(type===218){
          el?.remove();
          el=current&&addItem(root,current,art,options.base,scale);
        }
        if(!el)return;
        const ms=Math.max(0,number(p[type===218?6:2]))*1000;
        itemTweens.set(slot,{el,at:step.at,ms,type,previous,current});
        return;
      }
      // The motion controller writes transforms without reloading the artwork.
      if([103,104,113,116].includes(type)){visual=step;return;}
      const key=type===101?(number(p[4])||1):type===205?(number(p[1])===999?3:number(p[1])%1000):null;
      if(key!==null){backgroundTweens.delete(key);faded.delete(key);}
      if(type===205&&p[2])backgroundTweens.set(key,{at:step.at,ms:Math.max(0,number(p[5]))*1000,from:number(p[3]),to:number(p[4]),curve:p[8]});
      visual=step;paintVisual(step);
    }
    state.duration=Math.max(0,...times.map(t=>t.visualEnd),...sequence.map(step=>{
      const type=step.event.type,p=step.event.params||{};
      const staged=step.event.stage;
      const extra=staged?.exit?staged.ms:type===230?number(p[2])*1000:type===201?1000/3:type===211?800:type===202?1000/3:type===212?(number(step.event.endDelay)||500):
        type===218?number(p[6])*1000:type===219||type===220?number(p[2])*1000:type===301?1100:type===203||type===213?number(p[2])*1000:type===206?number(p[3])*1000:type===205?number(p[5])*1000:type===221?number(p[4])*1000:0;
      return step.at+extra;
    }));
    const make=(cast,oldBox)=>{
      const old=new Map([...oldBox?.querySelectorAll('video[data-spine-url]')||[]].map(v=>[v.dataset.spineUrl,v]));
      const box=characterBox(cast,line,art,options.base,scale,old,w);
      if(oldBox)releaseBox(oldBox);
      if(box)actorHost(state,cast).append(box);
      return box;
    };
    const defaultLook=cast=>{
      const active=cast.focus?cast.focus==='front':(line.talkingSlots||[]).includes(number(cast.slot)+(cast.spine?100:0));
      return {...pose(cast,art,scale,w),light:(cast.focus?cast.focus==='back':Array.isArray(line.talkingSlots)&&!active)?.39:1,
        focusSize:active?1.02:1,alpha:clampAlpha(cast.alpha),presence:1};
    };
    state.slots=slots;
    function spawn(cast){
      return {cast,box:make(cast),look:defaultLook(cast),channels:new Map(),dirty:true};
    }
    function reset(){
      for(const el of root.querySelectorAll('[data-paint-key]'))delete el.dataset.paintKey;
      for(const slot of slots.values())if(slot.box)releaseBox(slot.box);
      slots.clear();backgroundTweens.clear();itemTweens.clear();faded.clear();
      for(const el of root.querySelectorAll('[data-pgr-item]'))el.remove();
      if(options.art!==false)for(const item of line.visualBefore?.items||[])addItem(root,item,art,options.base,scale);
      if(options.portraits!==false)for(const cast of line.actorBefore||[])slots.set(actorKey(cast),spawn(cast));
      if((options.backgrounds!==false||options.art!==false)&&line.visualBefore){visual=line.visualBefore;paintVisual(visual);}
    }
    reset();
    function tween(slot,key,from,to,at,ms,evalAt){
      slot.dirty=true;
      slot.look[key]=from;
      if(ms<=0){slot.look[key]=to;slot.channels.delete(key);return}
      slot.channels.set(key,{at,ms,to,evalAt});
    }
    function tick(time){
      let active=false;
      for(const [key,slot] of slots){
        for(const [field,tr] of slot.channels){
          if(time<tr.at)continue;
          const done=time>=tr.at+tr.ms;
          const value=done?tr.to:tr.evalAt(clamp((time-tr.at)/tr.ms));
          if(value!==slot.look[field]){slot.look[field]=value;slot.dirty=true}
          if(done)slot.channels.delete(field);
        }
        if(slot.exiting&&!slot.channels.has('presence')){if(slot.box)releaseBox(slot.box);slots.delete(key);continue}
        if(slot.channels.size)active=true;
        if(!slot.box||!slot.dirty)continue;
        positionActor(slot.box,slot.cast,slot.look,scale,w);
        slot.dirty=false;
      }
      for(const [slot,tr] of itemTweens){
        const t=tr.ms?clamp((time-tr.at)/tr.ms):1;
        if(tr.type===219&&tr.previous&&tr.current){
          const mix=k=>tr.previous[k]+(tr.current[k]-tr.previous[k])*t;
          placeItem(tr.el,mix('x'),mix('y'),scale);
        }else tr.el.style.opacity=String(tr.type===220?1-t:t);
        if(t<1)active=true;
        else {
          if(tr.type===220)tr.el.remove();
          itemTweens.delete(slot);
        }
      }
      for(const [key,tr] of backgroundTweens){
        const progress=tr.ms<=0?1:clamp((time-tr.at)/tr.ms);
        const opacity=clamp(tr.from+(tr.to-tr.from)*ease(progress,tr.curve));
        const image=root.querySelector('[data-pgr-bg-slot="'+key+'"]');if(image)color(image,opacity);
        if(progress<1)active=true;
        else{
          backgroundTweens.delete(key);
          const ghost=root.querySelector('[data-pgr-bg-slot="'+(key+400)+'"]');
          if(ghost){ghost.remove();faded.add(key+400)}
        }
      }
      return active;
    }
    function presence(s,at,enter,skip,ms){
      const start=enter?0:s.look.presence,end=enter?1:0,clip=enter?'Enable':'Disable';
      tween(s,'presence',start,end,at,skip?0:ms,t=>{
        // Spine prefabs use a numeric alpha tween; the static UI panel uses a measured clip.
        if(s.cast.spine||s.cast.staged)return start+(end-start)*t;
        const alpha=clipChannel(clip,'m_Alpha',t*ms/1000,enter?t:1-t);
        return enter?alpha:start*alpha;
      });
    }
    // One step of the newer stories: where, how large and how visible with a duration, everything else at once.
    function restage(s,prev,c,event,at){
      if(c.spine){if(['body','face','mouth','skin','dark','lipSpeaking'].some(k=>c[k]!==prev[k]))window.PGRStageSpine?.set(actorKey(c),c);}
      else if(s.box&&(c.faceId!==prev.faceId||c.dark!==prev.dark)){
        const body=avatar(c)?s.box.firstElementChild:s.box,entry=actor(c,art,options.base);
        expression(body,c,entry);if(entry)stagedShade(body,c,entry.body.src);
      }
      if(JSON.stringify(c.z)!==JSON.stringify(prev.z)&&s.box){actorHost(state,c).append(s.box);s.dirty=true;}
      if(event.type!==230||event.params[1]!==actorKey(c))return;
      const p=event.params,ms=number(p[2])*1000,target=defaultLook(c),{from}=event.stage;
      for(const field of ['x','y','size','alpha']){
        const authored={x:'x',y:'y',size:'scale',alpha:'alpha'}[field];
        if(!(authored in event.stage))continue;
        const start=field==='alpha'?from??s.look.alpha:s.look[field],end=target[field];
        tween(s,field,start,end,at,ms,t=>start+(end-start)*ease(t,p[5]));
      }
    }
    function applyStep(step){
      if(step.kind==='visual'){visualStep(step);return;}
      const event=step.event,p=event.params||{},type=event.type,at=step.at;
      const next=new Map(step.cast.map(c=>[actorKey(c),c]));
      if(type===202||type===212)for(const [key,s] of slots){
        if(next.has(key)||s.exiting)continue;
        s.exiting=true;presence(s,at,false,Number(p[6])!==0&&p[6]!=null,event.stage?.ms??(type===212?(Number(event.endDelay)||500):1000/3));
      }
      for(const [key,c] of next){
        let s=slots.get(key);
        const arriving=!s||s.exiting;
        if(arriving){if(s?.box)releaseBox(s.box);s=spawn(c);slots.set(key,s);
          presence(s,at,true,Number(p[7])!==0&&p[7]!=null,c.spine?800:1000/3);continue}
        const prev=s.cast;s.cast=c;
        if(c.staged)restage(s,prev,c,event,at);
        if(c.staged){}
        else if(c.roleId!==prev.roleId||c.spine&&(c.animId!==prev.animId||c.lipSpeaking!==prev.lipSpeaking)){
          s.box=make(c,s.box);s.dirty=true;
        }else if(!c.spine&&s.box&&c.faceId!==prev.faceId){
          expression(s.box,c,actor(c,art,options.base));
        }
        if(c.focus!==prev.focus||c.flip!==prev.flip)s.dirty=true;
        const interpolate=(field,from,to,duration,curve)=>tween(s,field,from,to,at,Math.max(0,duration)*1000,t=>from+(to-from)*ease(t,curve));
        const target=defaultLook(c),before=defaultLook(prev);
        if(!c.staged&&(target.x!==before.x||target.y!==before.y)){
          const ms=(type===203||type===213)?number(p[2]):0;
          interpolate('x',s.look.x,target.x,ms,p[6]);interpolate('y',s.look.y,target.y,ms,p[6]);
        }
        if(!c.staged&&target.size!==before.size)interpolate('size',s.look.size,target.size,type===206?number(p[3]):0,p[4]);
        if(!c.staged&&c.alpha!==prev.alpha){
          if(type===205)interpolate('alpha',number(p[3]),c.alpha,number(p[5]),p[8]);
          else if(type===221)interpolate('alpha',number(p[2]),c.alpha,number(p[4]),p[5]);
          else interpolate('alpha',s.look.alpha,c.alpha,0);
        }
        if(c.focus!==prev.focus){
          const front=c.focus==='front',clip=c.focus==='normal'?'':(front?'BlowUp':'Dark')+(prev.focus==='normal'?'Nor':'');
          const ms=number(p[1])!==0?0:250;
          const fromLight=s.look.light,toLight=c.focus==='back'?.39:1,fromSize=s.look.focusSize,toSize=front?1.02:1;
          const entry=s.channels.get('presence');
          const start=entry&&!s.exiting?Math.max(at,entry.at+entry.ms):at;
          tween(s,'light',fromLight,toLight,start,ms,t=>clipChannel(clip,'m_Color.r',t*.25,fromLight+(toLight-fromLight)*t));
          // BlowUp and BlowUpNor only contain a constant scale key. Mirror
          // Dark's normalized cubic (zero velocity at both ends) so the
          // entire 2% change doesn't land on the last frame of the tween.
          tween(s,'focusSize',fromSize,toSize,start,ms,t=>fromSize+(toSize-fromSize)*t*t*(3-2*t));
        }
      }
    }
    let cursor=0,lastTime=-1;
    function advance(elapsed){
      elapsed=Math.max(0,number(elapsed));
      if(elapsed<lastTime){reset();cursor=0;}
      lastTime=elapsed;state.elapsed=elapsed;
      while(cursor<sequence.length&&sequence[cursor].at<=elapsed){
        const item=sequence[cursor++];tick(item.at);applyStep(item);
      }
      return tick(elapsed)||cursor<sequence.length;
    }
    state.advance=advance;
    if(options.externalClock){advance(0);return;}
    const started=performance.now();state.actorStart=started;
    function frame(now){
      if(state.actorStart!==started||!container.isConnected)return;
      if(advance(now-started))state.frame=requestAnimationFrame(frame);
    }
    if(advance(0))state.frame=requestAnimationFrame(frame);
  }
  function draw(container, state, size=rect(container)) {
    const {root, art, line, options} = state;
    // All layers are absolute. Reuse the viewport measured before DOM writes.
    syncAvatarLayer(container,state,size);
    const {w,h} = size;
    const scale = h / 1080;
    const base = options.base;
    const fragment = document.createDocumentFragment(),avatarFragment=document.createDocumentFragment();
    const animate=options.replay===true&&((options.portraits!==false&&(line.actorSequence?.length||line.actorTail?.length))||((options.backgrounds!==false||options.art!==false)&&(line.visualSequence?.length||line.visualTail?.length)));
    const visual=animate&&line.visualBefore?line.visualBefore:line;
    if (options.backgrounds !== false) {
      const layers = visual.backgrounds?.length ? visual.backgrounds : !animate&&line.sceneImage ? [{path:line.sceneImage,slot:1}] : [];
      orderedImages(layers).forEach((layer, i) => layerImage(fragment, layer, art, base, i, scale, false));
    }

    const previousMovies = new Map([...root.querySelectorAll('video[data-spine-url]'),...(state.avatarRoot?.querySelectorAll('video[data-spine-url]')||[])].map(v=>[v.dataset.spineUrl,v]));
    if(state.frame)cancelAnimationFrame(state.frame);state.frame=0;state.actorStart=null;state.advance=null;state.slots=null;state.duration=0;
    for (const cast of (animate||options.portraits===false)?[]:line.cast || []) {
      if (clampAlpha(cast.alpha) === 0 || cast.hidden) continue;
      const box=characterBox(cast,line,art,base,scale,previousMovies,w);
      if(!box)continue;
      (avatar(cast)&&state.avatarRoot?avatarFragment:stageHost(fragment,cast.z)).append(box);
    }
    if (options.art !== false) {
      orderedImages(visual.overlays || []).forEach((layer,i) => layerImage(fragment,layer,art,base,i,scale,true));
    }
    if(options.art!==false){
      (visual.inserts || []).forEach((layer,i) => layerImage(fragment,layer,art,base,20+i,scale,true,true));
    }
    if(!animate&&options.art!==false)
      for(const item of line.items||[])addItem(fragment,item,art,base,scale);
    root.replaceChildren(fragment);
    state.avatarRoot?.replaceChildren(avatarFragment);
    for (const video of previousMovies.values()) {video.pause();video.removeAttribute('src');video.load();}
    if(animate){const elapsed=state.elapsed||0;runSequence(container,state,size);if(options.externalClock&&elapsed)state.advance(elapsed);}
    state.lastSize = w + '/' + h;
  }
  function paint(container, scene, manifest, options = {}) {
    if (!container) return;
    const line = Array.isArray(scene) ? {cast:scene} : scene || {};
    let state = mounted.get(container);
    if (!state || state.root.parentElement !== container) {
      state?.observer?.disconnect();
      const root = document.createElement('div');
      root.className = 'pgr-scene-layers';
      Object.assign(root.style,{position:'absolute',inset:'0',overflow:'hidden',pointerEvents:'none',isolation:'isolate'});
      container.append(root);
      state = {root};
      if (typeof ResizeObserver === 'function') {
        state.observer = new ResizeObserver(() => {
          const size = rect(container);
          if (state.art && state.lastSize !== size.w + '/' + size.h) draw(container,state,size);
          else syncAvatarLayer(container,state,size);
        });
        state.observer.observe(container);
      }
      mounted.set(container,state);
    }
    const signature = JSON.stringify([line.id,line.cast,line.backgrounds,line.overlays,line.inserts,line.items,line.sceneImage,line.talkingSlots,line.actorBefore,line.actorSequence,line.actorTail,line.visualBefore,line.visualSequence,line.visualTail,options.base,options.backgrounds,options.art,options.portraits,options.replay,options.externalClock]);
    if (state.art === manifest && state.signature === signature) return;
    Object.assign(state,{art:manifest,line,options,signature,elapsed:0});
    draw(container,state);
  }
  function stop(container) {
    const state = mounted.get(container);
    if (!state) return;
    state.observer?.disconnect();
    if(state.frame)cancelAnimationFrame(state.frame);state.actorStart=null;
    for(const video of state.root.querySelectorAll('video')) {video.pause();video.removeAttribute('src');video.load();}
    state.root.remove();state.avatarRoot?.remove();
    mounted.delete(container);
  }
  function seek(container,ms){
    const state=mounted.get(container);if(!state)return false;
    // ResizeObserver handles changes to the stage. Only remeasure here if
    // the frame was moved to another parent since the initial detached paint.
    if(state.layoutParent!==container.parentElement)syncAvatarLayer(container,state);
    return state.advance?.(ms)||false;
  }
  function actorElement(container,slot,spine){
    const state=mounted.get(container);if(!state)return null;
    const value=number(slot);
    // PanelActor1000 is the dialogue portrait of the newer stories, whichever kind it is.
    if(value===1000)return actorElement(container,900,true)||actorElement(container,900,false);
    const isSpine=spine??value>100,index=isSpine&&spine===undefined&&value>100?value-100:value;
    if(state.slots)return state.slots.get((isSpine?'s':'r')+index)?.box||null;
    return [...state.root.querySelectorAll('[data-pgr-actor]'),...(state.avatarRoot?.querySelectorAll('[data-pgr-actor]')||[])]
      .find(box=>number(box.dataset.slot)===index&&(box.dataset.spine==='1')===isSpine)||null;
  }
  // Authored position on the 1920-wide stage, following a move that is still running.
  function stageX(container,cast){
    const state=mounted.get(container),live=state?.slots?.get(actorKey(cast));
    return live?live.look.x*state.unit:number(cast.x);
  }
  function duration(container){return mounted.get(container)?.duration||0;}
  function describe(container){
    const state=mounted.get(container);
    if(!state)return [];
    if(!state.slots)return (state.line.cast||[]).map(c=>({slot:c.slot,role:c.roleId,expression:c.faceId,spine:c.spine}));
    return [...state.slots.values()].map(({cast:c,box,look:q,channels})=>({
      slot:c.slot,role:c.roleId,spine:c.spine,expression:c.spine?c.animId:c.faceId,
      position:[q.x,q.y],entrance:q.presence,scale:q.size,focus:q.focusSize,flip:c.flip,
      color:{alpha:q.alpha,light:q.light,filter:box?.style.filter},translate:box?.style.translate,
      channels:[...channels.keys()]
    }));
  }
  window.PGRActors = {describe,load,media,actor,spineClip,stageDepth,paint,seek,duration,actorElement,stageX,stop};
})();
