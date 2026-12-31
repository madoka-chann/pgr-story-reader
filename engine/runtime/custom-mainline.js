(() => {
  'use strict';
  const art = new URL('game-directory-art/custom/',document.currentScript.src);
  const mounted = new WeakMap();

  function button(label, action) {
    const node=document.createElement('button');
    node.type='button';node.textContent=label;node.onclick=action;
    return node;
  }

  function garden({wrapper, ctx}, data) {
    const opener=button('前往空中花园',open);
    opener.className='cm-garden';opener.style.backgroundImage='url("'+new URL('garden.webp',art)+'")';
    wrapper.append(opener);
    let panel=null;
    function close() {
      panel?.close();
    }
    function open() {
      if(panel)return;
      const modal=document.createElement('dialog');panel=modal;modal.className='cm-garden-dialog';
      modal.setAttribute('aria-label',siteText(data.title));
      const top=document.createElement('header'),title=document.createElement('h3'),x=button('关闭',close);
      title.textContent=siteText(data.title);top.append(title,x);
      const body=document.createElement('div');body.className='cm-garden-body';
      const threads=data.messages[ctx.lang]||data.messages.zh||[];
      function invite() {
        const description=document.createElement('p');description.textContent=siteText(data.description);PGRText.original(description);
        body.replaceChildren(description);
        if(data.rewards?.length){
          const rewards=document.createElement('section'),heading=document.createElement('h4'),list=document.createElement('ul');
          rewards.className='cm-rewards';heading.textContent='奖励预览';
          for(const [name,count,icon] of data.rewards){
            const item=document.createElement('li'),img=document.createElement('img');
            img.src=new URL(icon,art);img.alt='';item.append(img,document.createTextNode(siteText(name)+' ×'+count));list.append(item);
          }
          rewards.append(heading,list);body.append(rewards);
        }
        for(const thread of threads)body.append(button('查看'+siteText(thread.name)+'的通讯',()=>conversation(thread)));
      }
      function conversation(thread) {
        body.replaceChildren(button('返回邀约',invite));
        const log=document.createElement('section');log.className='cm-messages';log.setAttribute('aria-live','polite');
        body.append(log);
        function show(start) {
          const visited=new Set();
          let id=start;
          while(id && thread.steps[id] && !visited.has(id)){
            visited.add(id);
            const [kind,labels,next]=thread.steps[id];
            if(kind===3){
              const group=document.createElement('div');group.className='cm-replies';
              labels.forEach((label,i)=>group.append(button(label,()=>{group.remove();show(next[i]);})));
              log.append(group);break;
            }
            const line=document.createElement('p'),speaker=document.createElement('strong');
            speaker.textContent=siteText(kind===2?'指挥官':thread.name);
            line.append(speaker,document.createTextNode(labels.join('\n').replaceAll('【kuroname】',siteText('指挥官'))));
            log.append(line);id=next[0];
          }
          log.lastElementChild?.scrollIntoView({block:'nearest'});
        }
        show(thread.start);
      }
      invite();
      modal.append(top,body);wrapper.append(modal);
      modal.addEventListener('close',()=>{
        modal.remove();panel=null;
        if(opener.isConnected)opener.focus({preventScroll:true});
      },{once:true});
      modal.showModal();
    }
    return ()=>{if(panel){panel.close();panel.remove();}opener.remove();};
  }

  function background({wrapper,layers,scroller,currentStage}, config, sounds) {
    // Some lighthouse frames contain translucent water even after decode.
    // Use the matching idle scene under it and when playback is unavailable.
    let still, pendingStill;
    function cancelStill(){
      pendingStill?.removeAttribute('src');
      pendingStill=null;
    }
    function showStill(name){
      const src=new URL(config.scene+'-'+name+'.webp',art).href;
      cancelStill();
      if(still?.src===src)return;
      const image=new Image();
      image.className='cm-still';image.alt='';image.draggable=false;
      image.src=src;
      if(!still){layers.prepend(image);still=image;return;}
      // A cold video decoder can leave the still as the only visible layer.
      // Keep its pixels until the replacement is decoded, even on a reversal.
      pendingStill=image;
      function swap(){
        if(pendingStill!==image)return;
        pendingStill=null;
        if(!image.naturalWidth)return;
        still.replaceWith(image);
        still=image;
      }
      image.decode().then(swap,swap);
    }
    let outgoing=null;
    function clearFade(){
      outgoing?.remove();
      outgoing=null;
    }
    function fadeFrom(source,redraw){
      const frame=document.createElement('canvas');
      frame.className='cm-still cm-outgoing';
      frame.setAttribute('aria-hidden','true');
      frame.width=source.videoWidth || source.width;
      frame.height=source.videoHeight || source.height;
      const ctx=frame.getContext('2d');
      if(!ctx || !frame.width || !frame.height){clearFade();return;}
      const paint=image=>ctx.drawImage(image,0,0,frame.width,frame.height);
      // Composite the translucent sea over its own poster. On a reversal,
      // carry forward the visible blend, never a stack of fading canvases.
      if(still?.naturalWidth)paint(still);
      redraw?.();
      paint(source);
      if(outgoing){
        ctx.globalAlpha=Number(getComputedStyle(outgoing).opacity);
        paint(outgoing);
        clearFade();
      }
      layers.append(frame);
      outgoing=frame;
      const fade=frame.animate([{opacity:1},{opacity:0}],{duration:480,easing:'ease-in-out',fill:'forwards'});
      fade.onfinish=fade.oncancel=()=>{if(outgoing===frame)clearFade();};
    }
    const movies=window.PGRChapterSpine.switcher(layers,config.scene,fadeFrom);
    let last=null,playing=null,idle=null;
    let ambient=null,ambientFile=null,effect=null;
    function playSound(key,loop) {
      let prefs;
      try{prefs=JSON.parse(localStorage.getItem('reader-stage-preferences')||'{}');}catch{return;}
      const enabled=prefs.soundByMode?.directory ?? prefs.sound ?? false;
      if(!enabled || prefs.soundMuted || prefs.effectsEnabled===false || !sounds[key])return;
      const file=sounds[key];
      if(loop && ambientFile===file)return;
      const source=new Audio(new URL(file,art).href);
      source.loop=loop;source.volume=Number.isFinite(prefs.volume)?Math.max(0,Math.min(1,prefs.volume)):.35;
      if(loop){ambient?.pause();ambientFile=file;ambient=source;}
      else{effect?.pause();effect=source;}
      source.play().catch(()=>{});
    }
    function play(name,loop) {
      if(!name)return;
      playing=name;
      const url=new URL(config.scene+'-'+name+'.webm',art).href;
      movies.play(url,{animation:name},loop,loop?null:()=>play(idle,true));
    }
    function sync(){
      const index=currentStage()+1;
      if(index===last)return;
      let segment=config.ends.findIndex(end=>index<=end);
      if(segment<0)segment=config.ends.length-1;
      const nextIdle=config.idle[segment]||idle;
      let transition=null,transitionSound=null;
      if(last!==null){
        for(let i=0;i<config.boundaries.length;i++){
          const boundary=config.boundaries[i];
          if(last<=boundary && index>boundary){transition=config.ahead[i];transitionSound=config.aheadSounds[i];break;}
          if(last>boundary && index<=boundary){transition=config.back[i];transitionSound=config.backSounds[i];break;}
        }
      }
      const previousIdle=idle;
      const crossedBackDuringTransition=last!==null && index<last && playing!==idle &&
        config.boundaries.some(boundary=>last>boundary && index<=boundary);
      last=index;idle=nextIdle;
      if(idle && idle!==previousIdle)showStill(idle);
      if(transition){clearFade();play(transition,false);}
      else if(!playing || previousIdle!==nextIdle || crossedBackDuringTransition)play(nextIdle,true);
      playSound(config.idleSounds[segment],true);
      if(transitionSound)playSound(transitionSound,false);
    }
    sync();scroller.addEventListener('scroll',sync,{passive:true});
    const observer=new ResizeObserver(sync);observer.observe(scroller);
    return ()=>{
      observer.disconnect();scroller.removeEventListener('scroll',sync);
      ambient?.pause();effect?.pause();movies.dispose();clearFade();cancelStill();still?.remove();
    };
  }
  function dispose(wrapper){mounted.get(wrapper)?.();mounted.delete(wrapper);}
  function mount(context){
    const {wrapper,variant}=context;dispose(wrapper);
    const gallery=window.PGRChapterGallery?.attach(context);
    if(gallery){mounted.set(wrapper,gallery);return;}
    const chapterSpine=window.PGRChapterSpine?.attach(context);
    if(chapterSpine){mounted.set(wrapper,chapterSpine);return;}
    const data=window.PGRCustomMainlineData;
    if(!data)return;
    if(variant.id===1041)mounted.set(wrapper,garden(context,data.garden));
    else if(data.variants[variant.id])mounted.set(wrapper,background(context,data.variants[variant.id],data.audio||{}));
  }
  window.PGRCustomMainline={mount,dispose};
})();
