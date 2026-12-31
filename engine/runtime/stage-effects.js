(() => {
  'use strict';
  const art = new URL('game-directory-art/', document.currentScript.src);
  // scripts/assemble.cjs fills in the address.
  const timelineScript = STAGE_TIMELINE;
  let timelineLoader;
  const data = () => window.PGRStageEffectsData;
  const observers = new WeakMap();
  const running = new WeakMap();
  const timelineRuns=new WeakMap();

  function startTimelines(wrapper,host,programs,variant,particles) {
    if (!timelineLoader) {
      timelineLoader=window.PGRStageTimeline?Promise.resolve(window.PGRStageTimeline):new Promise(resolve=>{
        const script=document.createElement('script');script.src=timelineScript;
        script.onload=()=>{script.remove();resolve(window.PGRStageTimeline);};
        script.onerror=()=>{script.remove();timelineLoader=undefined;resolve(null);};
        document.head.append(script);
      });
    }
    let live=true,stop;
    timelineRuns.set(wrapper,()=>{live=false;stop?.();});
    timelineLoader.then(runtime=>{
      if(live&&host.isConnected&&runtime)stop=runtime.mount(host,programs,art,wrapper,data().timelineProgress?.[variant.id],particles);
    });
  }

  function run(node, frames, options) {
    if (!node || !node.animate) return;
    return node.animate(frames, options);
  }

  function ramp(node, clip, key) {
    const curve = clip?.curves[key];
    if (!curve || !node) return;
    run(node, curve.map(opacity => ({opacity})), {duration:clip.duration, easing:'linear'});
  }

  function generator(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  const range = (limits, fraction) => limits[0] + (limits[1] - limits[0]) * fraction;

  function playStageActions(wrapper, variant, scenes, reading) {
    if (!scenes) return;
    const nodes = [...wrapper.querySelectorAll('.sd-node')];
    const targets = new Map([...wrapper.querySelectorAll('[data-sd-decor-path]')].map(n=>[n.dataset.sdDecorPath,n]));
    for (const node of nodes) if (node.dataset.sdSlot) targets.set('Stage'+node.dataset.sdSlot,node);
    const pending = new Map();
    const recorded = key => {try{return localStorage.getItem(key)==='1';}catch{return false;}};
    const record = key => {try{localStorage.setItem(key,'1');}catch{}};
    function enqueue(node,event) {
      const existing=pending.get(node)||[];
      existing.push(event);pending.set(node,existing);
    }
    for (const [name,clip] of Object.entries(scenes)) {
      const rule=clip.replaces;
      if (!rule || !reading?.book) continue;
      const {book,positions={}}=reading;
      const played=rule.movies.every(movie=>book.chapters.some(s=>s.movie===movie &&
        positions[JSON.stringify([book.id,s.id])]?.readToEnd===true));
      if (!played) continue;
      const node=nodes.find(n=>(n.dataset.sdStages||'').split(',').includes(String(rule.after)));
      const before=variant.stages.find(s=>s.id===rule.before);
      const after=variant.stages.find(s=>s.id===rule.after);
      const own=window.PGRStageOriginal?.map(variant);
      const tile=node?.querySelector(own?'img.so-picture':'img.sd-tile');
      if (!tile || !after?.icon || !before) continue;
      if (own && node.dataset.sdStage!==String(rule.after)) continue;
      const src=s=>own?window.PGRStageOriginal.picture(own,s.id):new URL(s.icon,art).href;
      const key='pgr-map-animation:'+variant.id+':'+rule.before+'-'+rule.after;
      const fresh=!recorded(key);
      const old=fresh?tile.cloneNode(false):null;
      tile.src=src(after);
      if (!fresh) continue;
      if(before.icon) old.src=src(before);
      old.setAttribute('aria-hidden','true');old.classList.add('sd-native-before');tile.after(old);
      const slot=s=>s.slot??(variant.stages.indexOf(s)+1);
      const replacements=new Map([['Stage'+slot(before),old],['Stage'+slot(after),tile]]);
      enqueue(node,{clip,key,replacements,old});
    }
    for (const node of nodes) {
      const slot=Number(node.dataset.sdSlot);
      if (!slot || node.dataset.sdAvailable!=='true') continue;
      const passed=node.dataset.sdFinished==='true';
      const name=passed?'Stage'+slot+'ImageEnable':'Line'+(slot-1)+'Enable';
      const clip=scenes[name],key='pgr-map-animation:'+variant.id+':'+node.dataset.sdStage+':'+name;
      if (!clip?.actions?.length || recorded(key)) continue;
      enqueue(node,{clip,key});
    }
    if (!pending.size) return;
    const observer=new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        if (!isIntersecting) continue;
        for (const {clip,key,replacements,old} of pending.get(target)) {
          let played=false, last;
          for (const track of clip.actions) {
            const element=replacements?.get(track.target)||targets.get(track.target);
            if (!element) continue;
            const frames=track.values.map(value=>{
              if (track.field==='m_Alpha') return {opacity:value};
              const cut=(100*(1-value))+'%';
              const inset=track.axis===0?(track.origin===0?'0 '+cut+' 0 0':'0 0 0 '+cut):
                (track.origin===0?cut+' 0 0 0':'0 0 '+cut+' 0');
              return {clipPath:'inset('+inset+')'};
            });
            last=run(element,frames,{duration:clip.duration,easing:'linear'});
            played=!!last||played;
          }
          if (old) {
            if(last) last.finished.then(()=>old.remove(),()=>old.remove());
            else old.remove();
          }
          if (played) record(key);
        }
        observer.unobserve(target);
      }
    },{root:wrapper.querySelector('.sd-rail'),threshold:.12});
    for (const node of pending.keys()) observer.observe(node);
    observers.set(wrapper,observer);
  }

  function addEmitter(host, emitter, random) {
    const meanLife = (emitter.life[0] + emitter.life[1]) / 2;
    const count = Math.min(emitter.limit, Math.ceil(emitter.rate * meanLife), 90);
    const fieldWidth = Math.max(1, emitter.shape[0]);
    const mask = 'url("' + data().masks[emitter.mask] + '")';
    for (let i = 0; i < count; i++) {
      const p = document.createElement('i');
      const lifetime = range(emitter.life, random());
      const size = range(emitter.size, random()) / fieldWidth * 100;
      const first = emitter.colors[0], last = emitter.colors.at(-1);
      const tint = random();
      const rgba = first.map((component, i) => component + tint * (last[i] - component));
      const dx = range(emitter.velocity[0], random()) * lifetime / fieldWidth * 100;
      const dy = -range(emitter.velocity[1], random()) * lifetime / fieldWidth * 100;
      // Relative units keep the same stage-space projection on compact or wide screens.
      p.style.width = Math.max(.08, size) + '%';
      p.style.left = (random()*100) + '%';
      p.style.top = (emitter.shape[1] > .01 ? random()*100 : 90) + '%';
      p.style.backgroundColor = 'rgb(' + rgba.slice(0,3).map(c => Math.round(c*255)).join(' ') + ')';
      p.style.maskImage = mask;
      host.append(p);
      const alpha = emitter.alpha.length ? emitter.alpha : [[0,1],[1,1]];
      const keys = alpha.map(([offset, opacity]) => ({
        offset, opacity:opacity * rgba[3],
        transform:'translate(calc(-50% + '+ (dx*offset) +'cqw),calc(-50% + '+ (dy*offset) +'cqw))'
      }));
      if (keys[0].offset > 0) keys.unshift({...keys[0],offset:0});
      if (keys.at(-1).offset < 1) keys.push({...keys.at(-1),offset:1});
      if (p.animate) {
        p.animate(keys,{duration:lifetime*1000,delay:-random()*lifetime*1000,iterations:Infinity});
      }
    }
  }

  function mount(wrapper, variant, reading) {
    const source = data();
    if (!source) return;
    dispose(wrapper);
    const scenes = source.scenes[variant.prefab];
    if (!source.mounts && (scenes || variant.prefab==='FuBenNor01DP') && source.first) {
      const arrow = wrapper.querySelector('.sd-node .sd-first');
      if (arrow) {
        const img = document.createElement('img');
        img.src = new URL(source.first, art).href;
        img.alt = '';
        img.className = 'sd-native-arrow';
        if (arrow.lastChild?.nodeType === Node.TEXT_NODE) arrow.lastChild.replaceWith(img);
      }
    }
    if (source.mounts) {
      playStageActions(wrapper,variant,scenes,reading);
    } else if (scenes) {
      const nodes = wrapper.querySelectorAll('.sd-node');
      const options = {root:wrapper.querySelector('.sd-rail'),threshold:.12};
      const seen = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const clip = scenes['Stage'+entry.target.dataset.effectOrdinal+'ImageEnable'];
          ramp(entry.target, clip, 'in');
          seen.unobserve(entry.target);
        }
      }, options);
      for (const [i,node] of nodes.entries()) {
        if (scenes['Stage'+(i+1)+'ImageEnable']) {
          node.dataset.effectOrdinal = i + 1;
          seen.observe(node);
        }
      }
      observers.set(wrapper,seen);
    }
    const layers = wrapper.querySelector('.sd-layers');
    const mapParticles = source.mapParticleMounts?.[variant.prefab] || [];
    const embedded = source.embedded?.[variant.prefab] || [];
    const mounts = [...(source.mounts?.[variant.prefab] ?? variant.effects.map(effect => ({effect}))),...mapParticles];
    const gpuLayers = [];
    const backgrounds = Object.keys(variant.backgrounds).sort((a,b)=>a-b);
    if (layers) {
      const timelines=source.backgroundTimelines?.[variant.prefab];
      // Single scroll directors own the embedded map hierarchy. External effects
      // and the separate gallery/clock layers stay on their original mounts.
      const timed=timelines?.length===1 && timelines[0].driver!=='clock' && window.PGRParticleFX
        ? mapParticles.find(m=>m.background==null && source.particles?.[m.effect]) : null;
      if (timelines?.length)startTimelines(wrapper,layers,timelines,variant,timed && source.particles[timed.effect]);
      const random = generator(Number(variant.id) || 1);
      function layer(parent, name, front) {
        const host = document.createElement('div');
        host.className = 'sd-native-fx'+(front?' sd-fx-front':'');
        host.dataset.effectName = name;
        host.setAttribute('aria-hidden','true');
        parent.append(host);
        return host;
      }
      function particles(host, emitters) {
        for (const emitter of emitters) {
          let group = host;
          if (emitter.background != null) {
            group = document.createElement('span');
            group.dataset.effectBg = emitter.background;
            host.append(group);
          }
          addEmitter(group,emitter,random);
        }
      }
      for (const m of mounts) {
        if(m===timed)continue;
        const gallery=window.PGRChapterGalleryData?.variants[variant.id];
        const emitters = m.mapParticles ? embedded.filter(e=>e.background===m.background && !(gallery && e.node==='BgEnable2')) : source.effects[m.effect] || [];
        const program = window.PGRSpecialFX && source.programs?.[m.effect];
        const native = window.PGRParticleFX && source.particles?.[m.effect];
        if (!emitters.length && !program && !native) continue;
        // An effect that belongs to a banner on the map is drawn there, on a canvas of the banner's own size.
        const spot=/\/Skip(\d+)\/Effect$/.exec(m.path||'');
        const banner=spot && wrapper.querySelectorAll('.so-again')[spot[1]-1];
        const host = layer(banner || (m.front ? wrapper : layers),m.effect,m.front);
        if (banner) host.classList.add('so-spark');
        if (m.background!=null) host.dataset.effectBg=m.background;
        if (!native) particles(host,emitters);
        if (program || native) {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (native) particles(host,emitters);
            continue;
          }
          host.append(canvas);
          const excludePath=gallery && m.mapParticles ? '/GridBg/' : null;
          const meta={cover:true,excludePath};
          const surfaces=[{canvas,ctx,meta}];
          const entry={host,program,native,surfaces,delay:m.delay||0,banner};
          const wake=()=>{if(host.isConnected)running.get(wrapper)?.schedule();};
          if(program)window.PGRSpecialFX.preload(program,wake);
          if(native)window.PGRParticleFX.preload(native).then(loaded=>{
            if(!host.isConnected)return;
            if(!loaded){particles(host,emitters);return;}
            const runs=window.PGRParticleFX.passes(native,excludePath);
            if(!runs.length)return;
            // Blend each run with the backdrop in the original order. A single
            // transparent canvas would flatten light into an ordinary alpha layer.
            let last=host;
            for(const pass of runs.slice(1)){
              const next=host.cloneNode(false),c=document.createElement('canvas');
              const g=c.getContext('2d');
              if(!g){
                for(const surface of surfaces.splice(1))surface.canvas.parentElement.remove();
                break;
              }
              next.append(c);last.after(next);last=next;
              surfaces.push({canvas:c,ctx:g,meta:{...meta,pass}});
            }
            if(surfaces.length===runs.length){
              meta.pass=runs[0];
              for(const surface of surfaces)
                surface.canvas.parentElement.classList.toggle('sd-fx-light',surface.meta.pass.additive);
            }
            entry.nativeReady=true;
            wake();
          });
          gpuLayers.push(entry);
        }
      }
      if (embedded.length && !mapParticles.length) particles(layer(layers,variant.prefab,false),embedded);
      const pictures = [...layers.querySelectorAll('.sd-bg')];
      const visible = pictures.findIndex(i => i.classList.contains('sd-active'));
      setBackgroundEmitters(wrapper,backgrounds[visible]);
      for (const [i,picture] of pictures.entries()) {
        const loop = scenes?.['loop'+backgrounds[i]];
        if (!loop?.positions?.length || !picture.animate) continue;
        const distance = n=>'calc('+n+' * max(1cqw, 1.77777778cqh))';
        const frames = loop.positions.map(([x,y])=>({transform:'translate('+distance(x/19.2)+','+distance(-y/19.2)+')'}));
        const margin = [0,0];
        for (const [x,y] of loop.positions) {
          margin[0] = Math.max(margin[0],Math.abs(x)/19.2);
          margin[1] = Math.max(margin[1],Math.abs(y)/19.2);
        }
        picture.style.inset = distance(-margin[1])+' auto auto '+distance(-margin[0]);
        picture.style.width = 'calc(100% + '+distance(margin[0]*2)+')';
        picture.style.height = 'calc(100% + '+distance(margin[1]*2)+')';
        const a=picture.animate(frames,{duration:loop.duration,iterations:Infinity,easing:'linear'});
        a.id='sd-native-background';
      }
      if (gpuLayers.length) animateMeshes(wrapper,gpuLayers);
    }
    if (wrapper.dataset.stageSystem === 'modern') {
      const clip = source.animations.chapter;
      ramp(wrapper.querySelector('.sd-board'), clip, 'PanelChapter');
      ramp(wrapper.querySelector('.sd-heading h2'), clip, 'PanelInfo');
      ramp(wrapper.querySelector('.sd-achievements'), clip, 'BtnAchievement');
      ramp(wrapper.querySelector('[data-sd-variant]'), clip, 'PanelTopDifficult');
    }
  }

  function animateMeshes(wrapper,layers) {
    let frame=0,origin,time=0,live=true;
    function schedule(){
      if(live && !frame && !document.hidden)frame=requestAnimationFrame(tick);
    }
    function tick(now) {
      frame=0;
      if(!live || !wrapper.isConnected || document.hidden)return;
      if(origin==null)origin=now-time*1000;
      time=(now-origin)/1000;
      const width=wrapper.clientWidth,height=wrapper.clientHeight;
      if(!width || !height)return;
      // Limit the backing buffers on high-DPI devices without changing map coordinates.
      const ratio=Math.min(devicePixelRatio,Math.sqrt(2560*1440/(width*height)));
      const w=Math.round(width*ratio),h=Math.round(height*ratio);
      let active=false;
      const shown=wrapper.getBoundingClientRect();
      for(const entry of layers){
        const {host,native,program,delay,surfaces,banner}=entry;
        if(host.hidden || (!entry.nativeReady && !program?.loaded))continue;
        active=true;
        entry.start??=time;
        const elapsed=time-entry.start-delay;
        if(elapsed<0)continue;
        if(banner){
          const box=host.getBoundingClientRect();
          if(box.right<shown.left || box.left>shown.right)continue;
          const bw=Math.round(box.width*ratio),bh=Math.round(box.height*ratio);
          // The canvas holds the middle 720 units of the screen the effect was made for.
          const fw=bw*1920/720,fh=fw*1080/1920;
          for(const {canvas,ctx,meta} of surfaces){
            if(canvas.width!==bw || canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
            else ctx.clearRect(0,0,bw,bh);
            ctx.save();ctx.translate((bw-fw)/2,(bh-fh)/2);
            if(entry.nativeReady)window.PGRParticleFX.draw(ctx,native,elapsed,fw,fh,meta);
            ctx.restore();
          }
          continue;
        }
        for(const {canvas,ctx,meta} of surfaces){
          if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
          else ctx.clearRect(0,0,w,h);
          if(entry.nativeReady)window.PGRParticleFX.draw(ctx,native,elapsed,w,h,meta);
          if(program?.loaded)window.PGRSpecialFX.draw(ctx,program,elapsed,w,h,meta);
        }
      }
      if(active)schedule();
    }
    function visibility(){
      cancelAnimationFrame(frame);frame=0;origin=undefined;schedule();
    }
    const resize=new ResizeObserver(schedule);
    resize.observe(wrapper);
    document.addEventListener('visibilitychange',visibility);
    running.set(wrapper,{schedule,background(){
      for(const entry of layers){
        if(!entry.host.hidden || entry.start==null)continue;
        entry.start=undefined;
        // Avoid retaining full-screen buffers (or flashing stale frames) after a cut.
        for(const {canvas} of entry.surfaces)canvas.width=canvas.height=1;
      }
      schedule();
    },stop(){
      live=false;cancelAnimationFrame(frame);resize.disconnect();
      document.removeEventListener('visibilitychange',visibility);
    }});
    schedule();
  }

  function markNext(node,stage){
    const source=data()?.selection;
    if(!source?.styles.includes(stage.style) || !stage.rect)return;
    const layer=document.createElement('span');
    layer.className='sd-stage-guidance';layer.setAttribute('aria-hidden','true');
    const [, ,width,height]=stage.rect;
    for(const emitter of source.emitters){
      const image=document.createElement('img');image.src=new URL(source.image,art).href;
      image.alt='';image.draggable=false;
      image.style.width=(100*emitter.width/width)+'%';
      image.style.height=(100*emitter.height/height)+'%';
      image.style.transform='translate(-50%,-50%) rotate('+emitter.rotation+'deg)';
      layer.append(image);
      const keys=emitter.frames.map(f=>({offset:f.offset,opacity:f.opacity,top:(50+100*f.y/height)+'%'}));
      image.animate(keys,{duration:emitter.duration,iterations:Infinity,easing:'linear'});
    }
    node.append(layer);
  }

  function select(wrapper, stage, panel) {
    const source = data();
    if (!source) return;
    const drawer = panel.classList.contains('sd-drawer');
    const clip = source.animations[drawer ? 'drawer' : 'dialog'];
    if (!clip || !Object.keys(clip.curves).length || !panel.animate) return;
    panel.style.animation = 'none';
    if (drawer) {
      ramp(panel.querySelector('.sd-detail-art'), clip, 'Bg1');
      ramp(panel.querySelector('.sd-detail-copy'), clip, 'PaneStoryDes');
      ramp(panel.querySelector('.sd-play-actions'), clip, 'PaneBottom');
    } else {
      ramp(panel, clip, 'PanelStory');
    }
  }

  function backdrop(wrapper, variant, previous, current, pictures) {
    const bgIds = Object.keys(variant.backgrounds).sort((a,b) => a-b);
    setBackgroundEmitters(wrapper, bgIds[current]);
    if (previous < 0) return;
    const clip = data()?.scenes[variant.prefab]?.['bg'+bgIds[previous]+'-'+bgIds[current]];
    if (!clip) return;
    for (const [i, key] of [[previous,'out'],[current,'in']]) {
      const img = pictures[i];
      if (!img || !clip.curves[key]) continue;
      img.style.transition = 'none';
      for (const anim of img.getAnimations()) if (anim.id!=='sd-native-background') anim.cancel();
      ramp(img, clip, key);
    }
  }

  function setBackgroundEmitters(root, id) {
    for (const group of root.querySelectorAll('[data-effect-bg]')) {
      const hidden = group.dataset.effectBg !== String(id);
      group.hidden = hidden;
      for (const anim of group.getAnimations({subtree:true})) {
        if (hidden) anim.pause();
        else anim.play();
      }
    }
    running.get(root)?.background();
  }

  function dispose(wrapper) {
    observers.get(wrapper)?.disconnect();
    observers.delete(wrapper);
    running.get(wrapper)?.stop();
    running.delete(wrapper);
    timelineRuns.get(wrapper)?.();
    timelineRuns.delete(wrapper);
    wrapper.querySelectorAll('.sd-native-fx,.sd-native-before').forEach(layer=>layer.remove());
  }

  window.PGRStageEffects = {mount, markNext, select, backdrop, dispose};
})();
