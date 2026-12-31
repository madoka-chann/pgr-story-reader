/* 浏览器要等读者点过页面才放声音。被拦下的先记着，不弹提示；读者一点页面或按键，还属于这一处的就接着放。
   小说里声音关着时，另有一条“开启声音”。 */
(() => {
  'use strict';
  let stage, mode, scene, prefs, enable, save;
  const blocked=new Map();
  let versions=new WeakMap();

  // iPhone 和 iPad 不理会 audio.volume，一直按最响放，所以改从 Web Audio 过一道来调。别的浏览器照旧直接调。
  const FIXED=/iPhone|iPad|iPod/.test(navigator.userAgent)||/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1;
  let sound=null;
  const nodes=new WeakMap(),levels=new WeakMap(),used=new Set(); // used：调过音量、还没接上的
  const running=()=>sound?.state==='running';
  /** 只在读者点的那一下、回到页面时和要放之前叫。没在运行的 Web Audio 会让接进去的声音全没了，所以运行起来才接。 */
  function resume(){
    if(!FIXED||typeof AudioContext!=='function')return;
    if(!sound){
      if(navigator.userActivation?.isActive===false)return;
      try{sound=new AudioContext();}catch{return;}
      // 点之前就在放的，这时补接上。
      sound.onstatechange=()=>{if(running())for(const audio of used)setVolume(audio,levels.get(audio));};
    }
    // iPhone 的静音键会关掉 Web Audio，但不影响原来的播放方式。声明为播放类，两者保持一致。
    if(navigator.audioSession)navigator.audioSession.type='playback';
    if(!running())void sound.resume().catch(()=>{});
  }
  function audioNode(audio){
    if(!FIXED)return null;
    if(nodes.has(audio))return nodes.get(audio);
    if(!running()||!audio.src)return null;
    // 跨域音频接入后会被浏览器静音。
    if(!audio.src.startsWith('blob:')&&new URL(audio.src).origin!==location.origin)return null;
    try{
      const gain=sound.createGain();
      sound.createMediaElementSource(audio).connect(gain).connect(sound.destination);
      const node={context:sound,gain};nodes.set(audio,node);return node;
    }catch{return null;}
  }
  function setVolume(audio,value){
    const level=Number.isFinite(value)?Math.min(1,Math.max(0,value)):0;
    if(!FIXED){audio.volume=level;return;}
    levels.set(audio,level);used.add(audio);
    // 接不上时至少静音要有用。
    audio.muted=!level;
    const node=audioNode(audio);if(node){node.gain.gain.value=level;used.delete(audio);}
  }
  const getVolume=audio=>FIXED?levels.get(audio)??1:audio.volume;
  /** 换了 src 之后、要放之前叫一次。 */
  function ready(audio){
    if(!FIXED)return;
    if(!running())resume();
    if(levels.has(audio))setVolume(audio,levels.get(audio));
  }

  function isBlocked(){
    if(!prefs?.sound || prefs.soundMuted)return false;
    for(const [audio,valid] of blocked){
      if(!valid())blocked.delete(audio);
      else if(getVolume(audio)>0)return true;
    }
    return false;
  }
  function refresh(){
    if(!stage?.isConnected)return;
    const offer=mode==='illustrated' && !prefs.sound && !prefs.illustratedSoundHintDismissed;
    const parent=stage.querySelector('.rs-stage-floating') || stage.querySelector('.rs-stage-transcript');
    let tip=stage.querySelector('.pgr-sound-prompt');
    if(!offer || !parent){tip?.remove();return;}
    if(tip?.parentElement===parent)return;
    tip?.remove();
    // A dark chip over the scene: its shadcn controls take the stage palette (pgr-stage-surface).
    tip=document.createElement('div');tip.className='pgr-sound-prompt pgr-stage-surface';
    tip.setAttribute('role','group');tip.setAttribute('aria-label','声音提示');
    const start=PGRUI.button('开启声音',()=>enable(true),{variant:'ghost',size:'sm',icon:'volume-2'});
    const close=PGRUI.iconButton('x','关闭声音提示',null,{size:'icon-sm'});
    close.onclick=()=>{
      prefs.illustratedSoundHintDismissed=true;save();refresh();
    };
    tip.append(start,close);parent.prepend(tip);
  }
  function clear(){
    blocked.clear();versions=new WeakMap();
  }
  function mount(root,ctx,preferences,onEnable,onSave){
    const next=ctx.book.id+'/'+ctx.chapter.id;
    if(stage!==root || mode!==ctx.mode || scene!==next)clear();
    stage=root;mode=ctx.mode;scene=next;prefs=preferences;enable=onEnable;save=onSave;
    refresh();
  }
  function stop(){
    clear();stage=null;prefs=null;enable=null;save=null;
  }
  function attempt(audio,current,onFailure){
    // A later request on this element, or a mode/scene change, invalidates the pending result.
    const ticket={};versions.set(audio,ticket);
    ready(audio);
    const result=audio.play();
    if(!result)return;
    result.then(()=>{
      if(versions.get(audio)===ticket && blocked.delete(audio)){
        refresh();window.ReaderMediaParity?.audioState({});
      }
    },error=>{
      if(versions.get(audio)!==ticket || !current() || error.name==='AbortError')return;
      if(error.name==='NotAllowedError')blocked.set(audio,current);
      else {blocked.delete(audio);onFailure?.(error);}
      refresh();window.ReaderMediaParity?.audioState({});
    });
  }
  function retry(){
    for(const [audio,valid] of [...blocked]){
      if(valid())attempt(audio,valid);
      else blocked.delete(audio);
    }
    refresh();
  }
  // 等这一下自己的事先做完：翻到下一句的，上一句就不再出声。
  function wake(){
    setTimeout(()=>{
      if(blocked.size)retry();
      const voice=window.PGRReaderEngine?.dialogue;
      if(voice?.state()==='blocked')voice.retry();
    });
  }
  // iPhone 只让读者点过的播放器出声：点完过几秒才新建的，没人点就放不出来。一章里几句没有录音，或自动往下放时，后面的就都没声音。
  // 做法和 howler.js 一样：趁读者点的那一下备好一批空播放器，要用时拿，用完还回来。
  const SPARE=12,spare=[],opened=new WeakSet();
  function open(){
    if(navigator.userActivation?.isActive===false)return;
    resume();
    while(spare.length<SPARE)spare.push(new Audio());
    // 点的时候 load() 一次，这个播放器以后就能自己出声。
    for(const audio of spare){audio.load();opened.add(audio);}
  }
  // Web Audio 停着时（来电话、刚切回来），接进去过的放不出声，先拿没接过的。
  function speaker(){
    const at=FIXED?spare.findLastIndex(audio=>nodes.has(audio)===running()):-1;
    return (at<0?spare.pop():spare.splice(at,1)[0])||new Audio();
  }
  const canSpeak=audio=>opened.has(audio)||!spare.length;
  /** 用完还回来。用 addEventListener 听过的、接进别处 Web Audio 的不能还，下一个用的人会受影响。 */
  function giveBack(audio){
    used.delete(audio);
    if(!opened.has(audio)||spare.includes(audio)||spare.length>=SPARE)return;
    audio.onended=audio.onerror=audio.onplaying=audio.onpause=null;
    audio.pause();
    if(audio.hasAttribute('src')){audio.removeAttribute('src');audio.load();}
    audio.loop=false;setVolume(audio,1);used.delete(audio);audio.defaultPlaybackRate=audio.playbackRate=1;
    spare.push(audio);
  }
  for(const type of ['click','keydown']){window.addEventListener(type,open,true);window.addEventListener(type,wake,true);}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&sound)resume();});
  window.PGRSoundPrompt={mount,stop,attempt,retry,isBlocked,refresh,clear,speaker,canSpeak,giveBack,setVolume,getVolume,ready,audioNode};
})();
