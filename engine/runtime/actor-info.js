/* Hit-testing uses precomputed alpha scanlines, including on file:// where canvas reads are restricted. */
(() => {
  'use strict';
  const frames=new WeakMap(), masks=new Map(), pending=new Map();
  window.PGRHitParts=Object.create(null);
  // 默认不让立绘响应点击，读者在设置里打开后，Reader.tsx 把选择写在 body 上。
  const enabled=()=>document.body.dataset.actorInfo==='true';
  function tokenOf(image){return (image.currentSrc||image.src||'').split('/').pop().split('.')[0]}
  function loadShard(token){
    const key=token.slice(0,2);
    if(!/^[a-f0-9]{2}$/.test(key)||window.PGRHitParts[key])return Promise.resolve();
    if(pending.has(key))return pending.get(key);
    const p=new Promise(resolve=>{
      const s=document.createElement('script');s.src='art/actor-info/masks/'+key+'.js';
      s.onload=s.onerror=()=>{s.remove();pending.delete(key);resolve()};document.head.append(s);
    });pending.set(key,p);return p;
  }
  function decode(encoded){
    if(masks.has(encoded))return masks.get(encoded);
    const b=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),rows=[];let at=2;
    for(let y=0;y<b[1];y++){rows.push(at);at+=1+b[at]}
    const result={b,rows};masks.set(encoded,result);return result;
  }
  function solidAt(item,u,v,t){
    if(item?.frames)item=item.frames[Math.min(item.frames.length-1,Math.floor((t||0)*item.fps))];
    if(item===1)return true;
    if(!item)return false;
    const {b,rows}=decode(item),x=Math.floor(u*b[0]),y=Math.floor(v*b[1]),at=rows[y];
    for(let j=at+1;j<=at+b[at];j+=2)if(x>=b[j]&&x<b[j+1])return true;
    return false;
  }
  function sortedBoxes(frame){
    const boxes=new Set(frame.querySelectorAll('.pgr-scene-layers [data-pgr-actor]'));
    const avatar=window.PGRActors?.actorElement?.(frame,18);if(avatar)boxes.add(avatar);
    return [...boxes].reverse().sort((a,b)=>Number(getComputedStyle(b).zIndex)-Number(getComputedStyle(a).zIndex));
  }
  function live(box){
    const style=getComputedStyle(box);return !box.hidden&&style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>.05;
  }
  function hit(state,x,y,dialogue){
    if(!enabled())return null;
    // A full-frame illustration or video is drawn over the portraits and owns its own actions.
    if(state.frame.querySelector('.rs-stage-video:not([hidden]),.rs-stage-illustration:not([hidden])'))return null;
    for(const box of sortedBoxes(state.frame)){
      // Only the dialogue portrait (slot 18) is drawn over the speech panel.
      if(dialogue && box.dataset.slot!=='18')continue;
      if(!live(box))continue;
      const cast=castFor(state,box);if(!cast)continue;
      for(const img of [...box.querySelectorAll('img,video')].reverse()){
        if(!img.getClientRects().length||img.hidden)continue;
        const bounds=img.getBoundingClientRect();
        if(bounds.width<=0||bounds.height<=0||x<bounds.left||x>=bounds.right||y<bounds.top||y>=bounds.bottom)continue;
        const u=(x-bounds.left)/bounds.width,v=(y-bounds.top)/bounds.height,token=tokenOf(img);
        const map=window.PGRHitParts[token.slice(0,2)]?.[token];
        if(solidAt(map,cast.flip?Math.min(.999999,1-u):u,v,img.currentTime))return {box,cast};
      }
    }
    return null;
  }
  function castFor(state,box){
    const spine=Boolean(box.querySelector('video[data-spine-url]'));
    const matches=c=>String(c.roleId)===box.dataset.pgrActor&&String(c.slot)===box.dataset.slot&&Boolean(c.spine)===spine;
    return state.line.cast?.find(matches)||state.line.actorBefore?.find(matches);
  }
  function subject(cast){const k=(cast.spine?'s':'r')+cast.roleId;return window.PGRProfiles?.roles[k]||{name:'角色 '+cast.roleId,appear:[]}}
  function openCard(state,cast,box){
    if(!state.frame.isConnected||!state.ctx?.openDialog)return;
    const zoom=state.frame.closest('#dialog,dialog');if(zoom&&zoom.id!=='dialog')zoom.close();
    window.PGRPersonProfile.fromPortrait(state.ctx,state.line,cast,box);
  }
  function decorate(state){
    if(!enabled()){
      for(const box of sortedBoxes(state.frame))for(const name of ['role','tabindex','aria-label'])box.removeAttribute(name);
      state.frame.classList.remove('pgr-can-inspect');
      return;
    }
    for(const box of sortedBoxes(state.frame)){
      const cast=castFor(state,box);if(!cast||cast.active===false||Number(cast.alpha)===0)continue;
      box.setAttribute('role','button');box.tabIndex=0;box.setAttribute('aria-label','查看人物资料：'+subject(cast).name);
      for(const img of box.querySelectorAll('img,video')){const token=tokenOf(img);if(token)loadShard(token)}
    }
  }
  function attach(frame,line,ctx,copy=false){
    let state=frames.get(frame);
    const host=frame.closest('.rs-stage-theater')&&frame.parentElement?.classList.contains('rs-stage-body')?frame.parentElement:frame;
    const root=frame.querySelector('.pgr-scene-layers');if(!root)return;
    if(state){Object.assign(state,{line,ctx});if(state.host===host&&state.root===root){decorate(state);return}state.abort?.abort();state.observer?.disconnect();}
    state={frame,line,ctx,copy,down:null,host,root,abort:new AbortController()};frames.set(frame,state);
    const on=(name,fn,capture=false)=>host.addEventListener(name,fn,{capture,signal:state.abort.signal});
    const observer=new MutationObserver(()=>decorate(state));observer.observe(root,{childList:true,subtree:true});
    state.observer=observer;
    const avatarRoot=frame.parentElement?.querySelector(':scope > .pgr-dialogue-avatar-layer');
    if(avatarRoot)observer.observe(avatarRoot,{childList:true,subtree:true});
    on('pointerdown',ev=>{state.down=[ev.clientX,ev.clientY]},true);
    const controls='.rs-stage-track-panel,button,a,select,input,video:not([data-spine-url]),.rs-stage-video,.pgr-film,.pgr-voice-menu,[data-stage-drag]';
    on('pointermove',ev=>{if(ev.pointerType!=='mouse'||!frame.isConnected)return;frame.classList.toggle('pgr-can-inspect',!ev.target.closest(controls)&&Boolean(hit(state,ev.clientX,ev.clientY,ev.target.closest('.rs-stage-speech'))))});
    on('pointerleave',()=>frame.classList.remove('pgr-can-inspect'));
    on('click',async ev=>{
      if(!frame.isConnected||ev.defaultPrevented||ev.button!==0||ev.target.closest(controls))return;
      if(state.down&&Math.hypot(ev.clientX-state.down[0],ev.clientY-state.down[1])>6)return;
      const dialogue=ev.target.closest('.rs-stage-speech');
      if(dialogue && !window.PGRActors?.actorElement?.(frame,18))return;
      const initialLine=state.line;
      const load=[];if(enabled())for(const box of sortedBoxes(frame))for(const img of box.querySelectorAll('img,video')){const token=tokenOf(img);if(token&&!window.PGRHitParts[token.slice(0,2)])load.push(loadShard(token))}
      if(load.length)await Promise.all(load);
      if(!frame.isConnected||state.line!==initialLine)return;
      const p=hit(state,ev.clientX,ev.clientY,dialogue);
      if(p){ev.stopPropagation();p.box.focus({preventScroll:true});openCard(state,p.cast,p.box);}
      else if(frame.contains(ev.target)&&!state.copy&&!window.getSelection()?.toString())frame.dispatchEvent(new CustomEvent('pgr:stage-background',{bubbles:true}));
    },true);
    const onKey=ev=>{if(!enabled()||!['Enter',' '].includes(ev.key))return;const box=ev.target.closest('[data-pgr-actor]'),cast=box&&castFor(state,box);if(cast&&live(box)){ev.preventDefault();ev.stopPropagation();openCard(state,cast,box)}};
    on('keydown',onKey,true);
    decorate(state);
  }
  function attachCopy(original,copy){const s=frames.get(original);if(s)attach(copy,s.line,s.ctx,true)}
  // 设置改了，眼前这幅画面马上跟着变。
  new MutationObserver(()=>{
    for(const frame of document.querySelectorAll('.rs-stage-art')){const state=frames.get(frame);if(state)decorate(state)}
  }).observe(document.body,{attributes:true,attributeFilter:['data-actor-info']});
  window.PGRActorInfo={attach,attachCopy};
})();
