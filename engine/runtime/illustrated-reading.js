(() => {
  'use strict';
  const storage='pgr-illustrated-reading-v1';
  const defaults={inlineCG:true,mini:false};
  const preferences={...defaults};
  try {
    const saved=JSON.parse(localStorage.getItem(storage)||'{}');
    for(const key of Object.keys(defaults)) if(typeof saved[key]==='boolean')preferences[key]=saved[key];
  } catch {}
  function get(){return {...preferences};}
  function set(key,value){
    if(!(key in defaults)||typeof value!=='boolean'||preferences[key]===value)return;
    preferences[key]=value;
    try{localStorage.setItem(storage,JSON.stringify(preferences));}catch{}
    window.dispatchEvent(new CustomEvent('pgr-illustrated-change',{detail:get()}));
  }
  // A browser can synthesize the compatibility click after the button has
  // already opened a modal or removed the floating toolbar. Capture it before
  // the new element beneath the finger can act on that same gesture.
  let handledTouch=null;
  document.addEventListener('pointerdown',()=>{handledTouch=null},true);
  document.addEventListener('click',event=>{
    if(!handledTouch || !event.isTrusted || !event.detail)return;
    const last=handledTouch;handledTouch=null;
    if(event.pointerType && event.pointerType!=='touch')return;
    if(event.timeStamp-last.time>650 || Math.hypot(event.clientX-last.x,event.clientY-last.y)>24)return;
    event.preventDefault();event.stopImmediatePropagation();
  },true);
  function touchTools(row){
    // The floating window's tool row is part of the always-dark stage surface; its buttons are shadcn ghost
    // buttons (stage.js builds them; any not yet converted there are restyled in place).
    row.classList.add('pgr-stage-surface');
    for(const button of row.querySelectorAll(':scope > button:not([data-slot])'))PGRUI.asButton(button,'ghost','xs');
    let contact=null;
    row.addEventListener('pointerdown',event=>{
      contact=null;
      if(event.pointerType!=='touch'||!event.isPrimary)return;
      const button=event.target.closest('button');
      // The movement and size handles own their pointer capture.
      if(!button||button===row.children[0]||button===row.children[1])return;
      contact={button,id:event.pointerId,x:event.clientX,y:event.clientY};
    });
    row.addEventListener('pointermove',event=>{
      if(contact?.id===event.pointerId && Math.hypot(event.clientX-contact.x,event.clientY-contact.y)>9)contact=null;
    });
    row.addEventListener('pointercancel',()=>{contact=null});
    row.addEventListener('pointerup',event=>{
      if(contact?.id!==event.pointerId)return;
      const {button}=contact;contact=null;
      if(!button.contains(document.elementFromPoint(event.clientX,event.clientY)))return;
      // Chromium sometimes omits click immediately after a touch resize.
      handledTouch={time:event.timeStamp,x:event.clientX,y:event.clientY};
      button.click();
    });
  }
  const bars='.rail,.rail nav,.pager,.ss-bar,.rs-stage-nav,[data-reading-bottom-bar]';
  let disposePosition=null;
  const clamp=(value,low,high)=>Math.max(low,Math.min(value,high));
  function place(box,prior){
    if(!box.isConnected||box.querySelector('pgr-dialog[open],dialog[open]'))return prior;
    const viewport=window.visualViewport;
    const x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0;
    const w=viewport?.width||document.documentElement.clientWidth,h=viewport?.height||innerHeight;
    const compact=matchMedia('(max-width:700px),(pointer:coarse)').matches;
    const gap=compact?8:12, safe=getComputedStyle(box);
    const inset=edge=>parseFloat(safe.getPropertyValue('--pgr-safe-'+edge))||0;
    let left=x+gap+inset('left'),top=y+gap+inset('top'),bottom=y+h-gap-inset('bottom');
    const right=x+w-gap-inset('right');
    const rail=document.querySelector('.shell > .rail');
    if(rail){
      const r=rail.getBoundingClientRect();
      if(r.width&&r.height>h*.5&&r.width<w*.45&&r.bottom>y+h*.5&&r.left<=x+gap)
        left=Math.max(left,r.right+gap);
    }
    const fixedBars=[];
    for(const bar of document.querySelectorAll(bars)){
      const style=getComputedStyle(bar);
      if(style.position!=='fixed'&&style.position!=='sticky')continue;
      const r=bar.getBoundingClientRect();
      if(!r.height||r.height>=h*.6||r.right<=left||r.left>=right)continue;
      if(style.bottom!=='auto')fixedBars.push(r);
      if(style.top!=='auto'&&r.top<=y+gap&&r.bottom>top)top=r.bottom+gap;
    }
    const availableWidth=Math.max(1,right-left);
    const roomy=box.classList.contains('pgr-roomy-float');
    const normal=compact?Math.min(240,availableWidth*.58):340;
    const target=roomy?Math.min(600,availableWidth*.91):prior?.sized?prior.width:normal;
    const width=clamp(target,Math.min(compact?140:240,availableWidth),availableWidth);
    const desiredLeft=prior?.manual?prior.left:left;
    const posLeft=clamp(desiredLeft,left,right-width);
    for(const r of fixedBars){
      if(r.bottom>=y+h-gap-inset('bottom')&&r.top>y&&r.left<posLeft+width&&r.right>posLeft)
        bottom=Math.min(bottom,r.top-gap);
    }
    const availableHeight=Math.max(1,bottom-top);
    box.style.width=width+'px';
    const chrome=box.querySelector('.rs-stage-float-tools').offsetHeight+2;
    const finalWidth=Math.min(width,Math.max(1,(availableHeight-chrome)*16/9));
    if(finalWidth!==width)box.style.width=finalWidth+'px';
    const posTop=prior?.manual?clamp(prior.top,top,bottom-box.offsetHeight):Math.max(top,bottom-box.offsetHeight);
    const actualLeft=clamp(desiredLeft,left,right-finalWidth);
    box.style.left=actualLeft+'px';box.style.top=posTop+'px';
    box.dataset.positioned='';
    return {left:actualLeft,top:posTop,width:roomy&&prior?.sized?prior.width:finalWidth,manual:!!prior?.manual,sized:!!prior?.sized};
  }
  function untrack(){disposePosition?.();disposePosition=null;}
  function track(box,layout){
    untrack();
    let frame=0;
    const schedule=()=>{
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;layout()});
    };
    const controller=new AbortController(),opts={signal:controller.signal,passive:true};
    window.addEventListener('scroll',schedule,opts);
    window.addEventListener('resize',schedule,opts);
    window.visualViewport?.addEventListener('resize',schedule,opts);
    window.visualViewport?.addEventListener('scroll',schedule,opts);
    const observer=new ResizeObserver(schedule);
    observer.observe(box);
    for(const bar of document.querySelectorAll(bars))observer.observe(bar);
    const changed=new MutationObserver(schedule);
    changed.observe(document.body,{attributes:true,attributeFilter:['class']});
    changed.observe(box,{attributes:true,attributeFilter:['class']});
    disposePosition=()=>{cancelAnimationFrame(frame);controller.abort();observer.disconnect();changed.disconnect()};
    schedule();
  }
  function enlarge(box,trigger){
    const frame=box.querySelector('.rs-stage-art');
    if(!frame||box.querySelector('pgr-dialog[open],dialog[open]'))return;
    const viewer=document.createElement('dialog');
    viewer.className='rs-theater-viewer pgr-floating-viewer pgr-stage-surface';
    viewer.setAttribute('aria-label','放大场景');
    const close=PGRUI.button('关闭',null,{variant:'secondary',size:'sm',iconEnd:'x',label:'关闭预览'});
    const area=document.createElement('div');area.className='rs-theater-preview';
    viewer.append(close,area);box.append(viewer);
    // Keeping the same connected frame preserves particles, actors' hit targets and native media.
    const move=(node,parent,before)=>parent.moveBefore?parent.moveBefore(node,before):parent.insertBefore(node,before);
    const slot=document.createComment('scene position');
    frame.before(slot);
    viewer.showModal();move(frame,area,null);
    close.onclick=()=>viewer.close();
    viewer.addEventListener('click',event=>{if(event.target===viewer)viewer.close()});
    viewer.addEventListener('close',()=>{
      // A change of line while enlarged swaps the frame inside the viewer; whichever one is there goes back.
      const shown=area.querySelector(':scope > .rs-stage-art');
      if(box.classList.contains('rs-stage-floating'))shown?.querySelector('video.rs-stage-video')?.pause();
      if(slot.isConnected&&shown)move(shown,box,slot);
      slot.remove();viewer.remove();
      if(trigger.isConnected&&!document.querySelector('pgr-dialog[open],dialog[open]'))trigger.focus({preventScroll:true});
    },{once:true});
    close.focus();
  }
  window.PGRIllustratedReading={get,set,toggle:key=>set(key,!preferences[key]),touchTools,enlarge,place,track,untrack};
})();
