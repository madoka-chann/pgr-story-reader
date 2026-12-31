(() => {
  'use strict';
  // A film never plays without its sound. When the browser wants a touch first, the film waits,
  // and the first touch or key of the reader starts it, wherever it lands.
  function hold(player) {
    player.pause();
    if('awaitingSound' in player.dataset)return;
    player.dataset.awaitingSound='';
    const waiting=new AbortController();
    const begin=event=>{
      if(!player.isConnected || !('awaitingSound' in player.dataset)){waiting.abort();return}
      if(event.type==='keydown' && /^(Escape|Tab|Shift|Control|Alt|Meta)$/.test(event.key))return;
      const pressed=event.type==='click' || /^[ ]$|^Enter$/.test(event.key);
      // A key of the page does its own work; the film keeps its large play key.
      if(pressed && event.target.closest?.('button,a,input,select,pgr-select'))return;
      waiting.abort();play(player);
      if(event.target===player || event.type==='keydown' && pressed){event.preventDefault();event.stopPropagation()}
    };
    for(const type of ['click','keydown'])window.addEventListener(type,begin,{capture:true,signal:waiting.signal});
  }
  function play(player) {
    if (!player?.isConnected) return;
    delete player.dataset.awaitingSound;
    if (player.error) player.load();
    if (player.ended) player.currentTime=0;
    player.play().catch(error=>{
      if (!player.isConnected || !player.paused || error.name==='AbortError') return;
      if(error.name==='NotAllowedError' && !player.muted)return hold(player);
      const status=player.closest('.pgr-film')?.querySelector('.pgr-film-status');
      if (status) status.textContent=error.name==='NotAllowedError'?'请手动播放':'无法播放，请重试或跳过';
    });
  }

  // A modal spans the viewport even when the browser requires a new gesture for OS fullscreen.
  const screens=new WeakMap();
  // Films that follow each other keep the fullscreen session of the first. Only a session begun here is ended here.
  let session=false, ending=0;
  const outer=PGRScreen.page.document;
  outer.addEventListener('fullscreenchange',()=>{if(!outer.fullscreenElement)session=false});
  function endSession(wait) {
    clearTimeout(ending);
    if(session)ending=setTimeout(()=>{
      if(!session || document.querySelector('dialog.pgr-film-screen[open]'))return;
      session=false;
      if(PGRScreen.full)PGRScreen.exit().catch(()=>{});
    },wait);
  }
  function screen(player,film,step) {
    // Immersive cutscene steps already occupy the full stage; only inline/novel films expose an expand toggle.
    let expand=null;
    if(!step){
      expand=PGRUI.iconButton('maximize','影片全屏',()=>{if(close)close();else enter()});
      expand.classList.add('pgr-film-expand');
      film.querySelector('.pgr-film-tools').append(expand);
    }
    let close=null;
    // Without moveBefore, a browser pauses a film that changes its place.
    function move(node,parent,before=null){
      const playing=!player.paused;
      if(parent.moveBefore)parent.moveBefore(node,before);else parent.insertBefore(node,before);
      if(playing && player.paused)play(player);
    }
    function face(full){
      if(!expand)return;
      const label=full?'退出影片全屏':'影片全屏';
      expand.replaceChildren(PGRUI.icon(full?'minimize':'maximize'));
      expand.title=label;expand.setAttribute('aria-label',label);
      expand.classList.toggle('pgr-film-exit',full);
    }
    function enter() {
      if(close || !film.isConnected)return;
      const host=film.parentElement;
      const viewer=ReaderTheaterParity.mediaViewer('pgr-film-screen',player.getAttribute('aria-label')||'全屏影片');
      const dispose=new AbortController();
      const live=()=>viewer.open && viewer.isConnected;
      const check=new MutationObserver(()=>{if(!live())leave(0)});
      function leave(wait=0){
        if(close!==leave)return;
        close=null;check.disconnect();dispose.abort();
        if(viewer.isConnected && host.isConnected)move(film,host,viewer);
        face(false);
        if(viewer.open)viewer.close();
        viewer.remove();
        if(!step){PGRScreen.landscape(false);expand?.focus({preventScroll:true})}
        endSession(wait);
      }
      close=leave;face(true);
      viewer.addEventListener('cancel',event=>{event.preventDefault();leave()});
      viewer.addEventListener('close',()=>leave(),{once:true});
      film.after(viewer);viewer.showModal();move(film,viewer);
      film.focus({preventScroll:true});
      check.observe(document.body,{childList:true,subtree:true});
      clearTimeout(ending);
      const watch=()=>outer.addEventListener('fullscreenchange',()=>{if(!outer.fullscreenElement)leave()},{signal:dispose.signal});
      // Films are wide: a phone turns to them, also from a page that is read upright.
      if(!step)PGRScreen.landscape(true);
      if(session)watch();
      else if(!outer.fullscreenElement && PGRScreen.canFull && navigator.userActivation?.isActive){
        PGRScreen.enter().then(()=>{session=true;if(live())watch();else endSession(0)}).catch(()=>{});
      }
    }
    const exit=wait=>close?.(wait);
    player.addEventListener('ended',()=>exit(600));
    player.addEventListener('error',()=>exit());
    film.addEventListener('dblclick',event=>{if(!step && event.target===player && !touched(event)){if(close)close();else {enter();play(player)}}});
    screens.set(player,{enter,exit,step});
  }
  function start(player) {
    if(!player?.isConnected)return;
    if(!player.closest('dialog[open]'))screens.get(player)?.enter();
    play(player);
  }

  const touched=event=>event.pointerType==='touch' || event.sourceCapabilities?.firesTouchEvents===true;
  const clock=seconds=>{const n=Math.max(0,Math.floor(seconds||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
  const REST=2600;
  function mount(player,frame,clip,lang,next,step=false) {
    const film=document.createElement('div'), bar=document.createElement('div'), status=document.createElement('span');
    film.className='pgr-film';film.tabIndex=-1;
    bar.className='pgr-film-tools pgr-stage-surface';
    status.className='pgr-film-status';
    status.setAttribute('role','status');
    // Harden native <video> to suppress browser PiP / video-enhance hover overlays.
    player.controls=false;
    player.disablePictureInPicture=true;
    player.disableRemotePlayback=true;
    player.setAttribute('controlsList','nodownload noplaybackrate noremoteplayback');
    if(!player.hasAttribute('aria-label'))player.setAttribute('aria-label',clip?.title || '剧情过场');
    const change=()=>{
      if (player.paused) play(player);
      else player.pause();
    };
    function icon(button,name,label){
      if(button.dataset.face===name)return;
      button.dataset.face=name;button.replaceChildren(PGRUI.icon(name));
      button.title=label;button.setAttribute('aria-label',label);
    }
    const toggle=PGRUI.iconButton('play','播放',change);
    toggle.classList.add('pgr-film-toggle');
    // Before the first picture and after the last one, the whole frame has one thing to press.
    const big=PGRUI.iconButton('play','播放',change);
    big.classList.add('pgr-film-big');

    const time=document.createElement('span');
    time.className='pgr-film-time';
    let held=null;
    const seek=PGRUI.slider(0,1,.1,0,value=>{held=value;paint()},value=>{held=null;player.currentTime=value;paint()},{label:'播放进度'});
    seek.classList.add('pgr-film-seek');
    function paint(){
      const long=Number.isFinite(player.duration)?player.duration:0, now=held ?? (fresh?0:player.currentTime);
      if(long && Number(seek.max)!==long)seek.max=long;
      if(held===null)seek.valueAsNumber=now;
      const said=clock(now)+' / '+clock(long);
      if(time.textContent!==said){time.textContent=said;seek.setAttribute('aria-valuetext',said)}
    }

    // A dubbed film is silent itself and its voice track answers pgr:film-mute & volumechange.
    let quiet=player.muted, lastVol=player.volume>0?player.volume:1, draggingVol=false;
    function applyMute(nextQuiet){
      quiet=nextQuiet;
      if(player.dispatchEvent(new CustomEvent('pgr:film-mute',{cancelable:true,detail:quiet})))player.muted=quiet;
    }
    function setVolume(nextVol){
      const v=Math.max(0,Math.min(1,Math.round(nextVol*100)/100));
      if(v>0)lastVol=v;
      player.volume=v;
      applyMute(v===0);
      paintVol();
      update();
    }
    const volBox=document.createElement('div');
    volBox.className='pgr-film-vol';
    const sound=PGRUI.iconButton('volume-2','静音',()=>{
      if(quiet || player.volume===0){
        if(player.volume===0)player.volume=lastVol||1;
        applyMute(false);
      }else{
        applyMute(true);
      }
      paintVol();
      update();
    });
    sound.classList.add('pgr-film-sound');
    const volPop=document.createElement('div');
    volPop.className='pgr-film-vol-pop';
    const volPct=document.createElement('span');
    volPct.className='pgr-film-vol-pct';
    const volTrack=document.createElement('div');
    volTrack.className='pgr-film-vol-track';
    volTrack.setAttribute('role','slider');
    volTrack.setAttribute('aria-label','音量');
    volTrack.setAttribute('aria-valuemin','0');
    volTrack.setAttribute('aria-valuemax','100');
    const volRail=document.createElement('div');
    volRail.className='pgr-film-vol-rail';
    const volFill=document.createElement('div');
    volFill.className='pgr-film-vol-fill';
    const volThumb=document.createElement('div');
    volThumb.className='pgr-film-vol-thumb';
    volRail.append(volFill,volThumb);
    volTrack.append(volRail);
    volPop.append(volPct,volTrack);
    volBox.append(volPop,sound);
    function paintVol(){
      const eff=quiet?0:player.volume;
      const pct=Math.round(eff*100);
      volPct.textContent=String(pct);
      volFill.style.height=pct+'%';
      volThumb.style.bottom=pct+'%';
      volTrack.setAttribute('aria-valuenow',String(pct));
    }
    function volFromY(clientY){
      const rect=volTrack.getBoundingClientRect();
      if(!rect.height)return;
      setVolume((rect.bottom-clientY)/rect.height);
    }
    volTrack.addEventListener('pointerdown',event=>{
      event.preventDefault();event.stopPropagation();
      draggingVol=true;volBox.classList.add('is-dragging');
      volTrack.setPointerCapture?.(event.pointerId);
      volFromY(event.clientY);wake();
    });
    volTrack.addEventListener('pointermove',event=>{if(draggingVol)volFromY(event.clientY)});
    volTrack.addEventListener('pointerup',event=>{
      if(!draggingVol)return;
      draggingVol=false;volBox.classList.remove('is-dragging');
      try{volTrack.releasePointerCapture?.(event.pointerId)}catch(_){}
      wake();
    });
    volBox.addEventListener('wheel',event=>{
      event.preventDefault();
      const base=quiet?0:player.volume;
      setVolume(base+(event.deltaY<0?0.05:-0.05));
      wake();
    },{passive:false});
    paintVol();

    bar.append(seek,toggle,time,status);
    PGRIntegration.videoLanguages(player,bar,clip,lang);
    const tracks=[...player.textTracks], own=tracks.find(track=>track.mode==='showing') || tracks[0];
    let words=null;
    if(own){
      words=PGRUI.iconButton('captions','影片字幕',()=>{own.mode=own.mode==='showing'?'disabled':'showing'});
      words.classList.add('pgr-film-words');
      const said=()=>words.setAttribute('aria-pressed',String(own.mode==='showing'));
      player.textTracks.addEventListener('change',said);said();
      bar.append(words);
    }
    bar.append(volBox);
    film.append(player,big,bar);
    frame.append(film);
    screen(player,film,step);
    const advance=next && PGRUI.button('跳过',()=>{
      screens.get(player).exit(600);
      next();
    },{iconEnd:'skip-forward'});
    if(advance){
      advance.classList.add('pgr-film-next');
      bar.append(advance);
    }

    // Until it is played, a film shows a picture from shortly after its beginning, which is often dark.
    let fresh=true;
    function peek(){
      if(fresh && player.paused && !player.currentTime && !step && !player.dataset.resume)player.currentTime=Math.min(2.5,player.duration/4);
    }
    player.addEventListener('play',()=>{
      if(fresh && !step && !player.dataset.resume)player.currentTime=0;
      fresh=false;
    });
    player.addEventListener('loadedmetadata',()=>{peek();paint()});
    if(player.readyState)peek();

    function update() {
      const state=player.error?'error':player.ended?'ended':!player.paused?'playing':fresh?'ready':'paused';
      const [name,label]={error:['refresh-cw','重试'],ended:['rotate-ccw','重播'],playing:['pause','暂停']}[state] || ['play','播放'];
      film.dataset.state=state;
      icon(toggle,name,label);icon(big,name,label);
      const effVol=quiet?0:player.volume;
      icon(sound,effVol===0?'volume-x':'volume-2',effVol===0?'取消静音':'静音');
      paintVol();
      if (advance) advance.firstChild.textContent=player.ended?'继续剧情':'跳过';
      const row=player.closest('.rs-stage-body')?.querySelector('.rs-stage-track-row[aria-current] .pgr-track-film');
      if (row) row.textContent=label+'过场';
      if (player.error) status.textContent='无法播放';
      else if (!player.paused) status.textContent='';
      paint();wake();
    }
    for (const event of ['play','pause','ended','seeked','error']) player.addEventListener(event,update);
    player.addEventListener('timeupdate',paint);
    player.addEventListener('volumechange',()=>{
      if(!player.muted)quiet=false;
      paintVol();
    });
    for(const event of ['waiting','seeking'])player.addEventListener(event,()=>{film.dataset.waiting=''});
    for(const event of ['playing','canplay','seeked','pause','error'])player.addEventListener(event,()=>{delete film.dataset.waiting});

    // The keys leave the picture while it plays and nobody touches it.
    let rest=0;
    function wake(){
      delete film.dataset.idle;clearTimeout(rest);
      rest=setTimeout(function calm(){
        if(!film.isConnected || player.paused)return;
        if(held!==null || draggingVol || bar.matches(':hover') && matchMedia('(hover:hover)').matches || bar.querySelector('[aria-expanded=true]')){rest=setTimeout(calm,REST);return}
        film.dataset.idle='';
      },REST);
    }
    film.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')wake()});
    film.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse' && !player.paused && held===null && !draggingVol)film.dataset.idle=''});
    bar.addEventListener('pointerdown',wake);
    // A finger brings the keys and sends them away. A mouse has them already, and starts or stops the film.
    let finger=false;
    film.addEventListener('pointerdown',event=>{finger=event.pointerType==='touch'},true);
    player.addEventListener('click',event=>{
      if(!finger || player.paused)change();
      else if('idle' in film.dataset)wake();
      else {clearTimeout(rest);film.dataset.idle=''}
      event.preventDefault();
    });
    film.addEventListener('keydown',event=>{
      wake();
      if(event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !film.closest('dialog.pgr-film-screen'))return;
      const on=event.target;
      if(on!==film && on!==player && !on.closest('button') || on.closest('pgr-slider,pgr-select'))return;
      const k=event.key.toLowerCase();
      if(event.key==='ArrowLeft' || event.key==='ArrowRight'){
        if(!Number.isFinite(player.duration))return;
        player.currentTime=Math.min(player.duration,Math.max(0,player.currentTime+(event.key==='ArrowLeft'?-5:5)));
      }else if(event.key==='ArrowUp' || event.key==='ArrowDown'){
        const base=quiet?0:player.volume;
        setVolume(base+(event.key==='ArrowUp'?0.1:-0.1));
      }else if(k==='m'){
        sound.click();
      }else if(k==='c' && words){
        words.click();
      }else if((event.key===' ' || event.key==='Enter' || k==='k') && !on.closest('button')){if(!event.repeat)change()}
      else return;
      event.preventDefault();event.stopPropagation();
    });
    // The story goes on by itself after a film that took the place of the scene.
    if(step && advance)player.addEventListener('ended',()=>next());
    update();
  }

  let inlinePlayer=null;
  function pauseInline() {
    inlinePlayer?.pause();
    inlinePlayer=null;
  }
  function inline(row,src,clip,lang,pauseScene) {
    const player=document.createElement('video');
    player.playsInline=true;player.preload='metadata';
    player.className='rs-stage-video';player.src=src;
    if (clip?.id) player.dataset.inlineFilm=clip.id;
    mount(player,row,clip,lang);
    const film=player.closest('.pgr-film');
    film.classList.add('pgr-inline-film');
    player.addEventListener('play',()=>{
      if(!player.isConnected){player.pause();return;}
      if(inlinePlayer!==player)pauseInline();
      inlinePlayer=player;film.dataset.playing='';
      pauseScene();
    });
    player.addEventListener('pause',()=>{
      delete film.dataset.playing;
      if(inlinePlayer===player)inlinePlayer=null;
    });
  }
  // A change of theater layout rebuilds the DOM. Carry over this clip only.
  function switchLayout(stage,change) {
    const player=stage?.querySelector('.pgr-film video');
    if (!player) return change();
    const film=player.closest('.pgr-film');
    const time=player.currentTime, playing=!player.paused, rate=player.playbackRate;
    const voice=stage.querySelector('.pgr-film pgr-select')?.value;
    const subtitles=Array.from(player.textTracks).find(track=>track.mode==='showing')?.language;
    change();
    const next=stage.querySelector('.pgr-film video');
    if (!next || next===player || next.src!==player.src) return;
    next.dataset.resume='true';
    const select=stage.querySelector('.pgr-film pgr-select');
    if (voice && select && select.value!==voice) {
      select.value=voice;
      select.dispatchEvent(new Event('change'));
    }
    for(const track of next.textTracks)track.mode=track.language===subtitles?'showing':'disabled';
    const hushed=box=>box.querySelector('.pgr-film-sound')?.dataset.face==='volume-x';
    if(hushed(film)!==hushed(stage.querySelector('.pgr-film')))stage.querySelector('.pgr-film-sound').click();
    next.volume=player.volume;next.muted=player.muted;next.playbackRate=rate;
    if (time>0) next.currentTime=time;
    if (screens.get(next)?.step) start(next);
    else if (playing) play(next);
  }
  window.PGRReaderVideo={play,start,hold,mount,inline,switchLayout,pauseInline,inlinePlaying:()=>Boolean(inlinePlayer?.isConnected && !inlinePlayer.paused)};
})();
