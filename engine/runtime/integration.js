(() => {
  const art=()=>window.PGRArt, audio=()=>window.PGRAudio||{};
  // 能放 Ogg Opus 的浏览器用小一些的音乐；旧 iPhone 和没有这包资源时用原来的 MP3。
  const opus=!!document.createElement('audio').canPlayType('audio/ogg; codecs="opus"');
  const opt=lang=>({lang,resolveMedia(path){return window.PGRActors?.media(path,art(),'art/manifest.js')?.src||''}});
  // The language the reader wants to hear: the one chosen for the voices, otherwise the one being read, otherwise Chinese.
  // Lines the game never recorded in it stay Chinese.
  const readVoice=()=>{const lang=window.PGRHome?.settings?.lang;return window.PGRVoiceLanguages?.includes(lang)?lang:'zh'};
  const wantedVoice=()=>{const chosen=window.PGRHome?.settings?.voiceLang;return window.PGRVoiceLanguages?.includes(chosen)?chosen:readVoice()};
  function voiceEvent(id,event) {
    const record=audio().voices?.[id],lang=wantedVoice(),dub=lang!=='zh'&&record?.dubs?.[lang];
    if(dub)return {kind:'voice',id:String(id),event,file:dub.file,ms:dub.ms,dubbed:lang};
    const original=record?.originalVoiceLanguage;
    const automatic=record?.languages?.zh || (!record?.languages && record);
    const clip=automatic || (original && record.languages?.[original]);
    if(clip?.file)return {kind:'voice',id:String(id),event,file:clip.file,ms:clip.ms||0,
      ...(automatic?{}:{originalLanguage:original})};
  }
  const playbackScenes=new WeakMap();
  function playbackScene(scene){
    window.PGRStageSpine?.prepare(scene);
    if(playbackScenes.has(scene))return playbackScenes.get(scene);
    const base = window.PGRStoryVideoAnchors?.playbackScene(scene) || scene;
    const source=window.PGROfficialFX?.decorate(base)||base;
    const lines=source.lines.slice(),nodes=source.nodes.map(e=>{
      if(e.line!=null||![503,512].includes(e.type))return e;
      const id=e.params?.[1],v=window.PGRVideo?.videoIds?.[id];
      if(!v||window.PGRVideo.reviewVideoNodes?.[scene.id+'/'+e.id]===Number(id))return e;
      const line=lines.push({id:'a'+e.id,text:{zh:'过场 · '+v.title,tw:'過場 · '+id,en:'Cinematic · '+id,ja:'ムービー · '+id,ko:'컷신 · '+id},production:true})-1;
      return {...e,line};
    });
    const result={...source,nodes,lines};playbackScenes.set(scene,result);return result;
  }
  const commander={zh:'指挥官',tw:'指揮官',en:'Commandant',ja:'指揮官',ko:'지휘관'};
  // <M>他们</M><W>她们</W> carries both forms of address; the reader's setting picks one.
  function addressed(text,gender){
    if(!text)return text;
    const result={...text};
    for(const [locale,name] of Object.entries(commander))if(typeof text[locale]==='string'){
      result[locale]=text[locale].replaceAll('【kuroname】',name)
        .replace(/<M>([\s\S]*?)<\/M><W>([\s\S]*?)<\/W>/g,(_,male,female)=>gender==='female'?female:male)
        .replace(/<\/?[MW]>/g,'');
    }
    return result;
  }
  function enrich(scene, choices, lang, gender = 'male') {
    const route=PGRStoryGraph.route(playbackScene(scene),choices,{...opt(lang), gender});
    if(!route.lines.length)route.lines.push({id:'stage',text:{zh:'本节为独立演出，没有台词。',tw:'本節為獨立演出，沒有台詞。',en:'This scene has no dialogue.',ja:'このシーンに台詞はありません。',ko:'이 장면에는 대사가 없습니다.'},events:scene.nodes,cast:[],backgrounds:[],overlays:[],inserts:[]});
    let bgm=null,musicId='',theme=null,gain=1;
    for(const l of route.lines){
      // Keep source strings intact for the action inspector and route audit.
      l.text=addressed(l.text,gender);
      if(l.speaker==='【kuroname】')l.speaker=commander[lang]||commander.zh;
      if(l.speakers)l.speakers=addressed(l.speakers,gender);
      if(l.choices)l.choices=l.choices.map(choice=>({...choice,label:addressed(choice.label,gender)}));
      l.events=l.events.map(e=>e.type===102&&e.regionalTheme?.[lang]?{...e,params:{...e.params,...e.regionalTheme[lang]}}:e);
      l.audioEvents=[];l.themeBefore=theme;l.musicGain=gain;
      for(const e of l.events||[]){
        const p=e.params||{},id=String(p[2]||''),cue=audio().cues?.[id];
        if(e.type===102)theme=e;
        if(e.type===401){
          const kind=({'1':'music','2':'effect','4':'voice'})[p[1]]||cue?.kind;
          if(kind==='music'){bgm=opus&&cue?.opus||cue?.file||null;musicId=id;if(l.staged){gain=Number(p[3]??1);l.audioEvents.push({gain,ms:0,event:e.id})}}
          else if(cue?.file)l.audioEvents.push({kind:kind||'effect',id,file:cue.file,ms:cue.ms||0,event:e.id,volume:p[3]==null?1:Number(p[3])});
        }else if(e.type===231){gain=Number(p[2]);l.audioEvents.push({gain,ms:1000*Number(p[3]),event:e.id});
        }else if(e.type===402){
          if(p[2])l.audioEvents.push({stop:String(p[2]),kind:'voice',event:e.id});
          if(p[1]){
            const stopId=String(p[1]);
            if(stopId===musicId){bgm=null;musicId=''}
            l.audioEvents.push({stop:stopId,event:e.id,...e.stage?.ms?{ms:e.stage.ms}:{}});
          }
        }
        else if(e.type===403||e.type===711){
          const voice=voiceEvent(p[e.type===403?1:2],e.id);
          if(voice)l.audioEvents.push(voice);
        }
      }
      l.bgm=bgm||'';l.bgmLoopStartMs=bgm?audio().cues?.[musicId]?.loopStartMs||0:0;
      const voice=voiceEvent(l.voiceCueId,Number(l.sourceId?.slice(1)));
      if(voice){l.voice=voice.file;l.voiceMs=voice.ms;if(voice.dubbed)l.voiceLang=voice.dubbed;l.audioEvents.push(voice);}
      const material=lineAsset(l);if(material)l.portrait=material.body.src;
      for(const e of [...l.events,...(l.afterEvents||[])])if([503,512].includes(e.type)){const id=e.params?.[1],v=window.PGRVideo?.videoIds?.[id];if(!v||window.PGRVideo.reviewVideoNodes?.[scene.id+'/'+e.id]===Number(id))continue;l.videos??=[];l.videos.push({id,title:v.title,file:v.file||null,voices:v.playback?.voices,subtitles:v.playback?.subtitles});}
    }
    window.PGRPerformance?.indexEffects(route.lines);
    window.PGRPerformance?.indexLoops(route.lines);
    window.PGRStoryFlash?.annotate(route.lines);
    window.PGRStoryCaptions?.annotate(route.lines,lang);
    for(const player of [window.PGRStoryPanels,window.PGRStoryStage3D,window.PGRStorySpecial,window.PGRStorySpine]){
      player?.annotate(route.lines,lang);
    }
    PGRInlineCG.collect(route.lines);
    return route.lines;
  }
  const lineAsset=l=>{const a=l.cast?.find(a=>l.talkingSlots?.includes(a.slot))||l.cast?.[0];return a&&window.PGRActors?.actor(a,art(),'art/manifest.js')};
  let owner,ownedFx,stageKey='',stageScope='',lastSettings='',voices=new Set(),audioKey='',stagePos=-1;
  let playingOriginal=false;
  const audioTimers=new Set();
  const pace=()=>window.PGRReaderEngine?.rate||1;
  // Cues start when the scene clock gets there, so they follow the rate of the story.
  function audioAt(fn,ms){
    if(!ms){fn();return;}
    const timer={};audioTimers.add(timer);
    timer.wait=left=>{
      timer.due=performance.now()+left;clearTimeout(timer.handle);
      timer.handle=setTimeout(()=>{audioTimers.delete(timer);fn();},left);
    };
    timer.wait(ms/pace());
  }
  // Only speech is spoken faster, at its own pitch. Sound effects keep their sound.
  function paced(entry){
    if(entry.kind!=='voice')return;
    entry.audio.preservesPitch=entry.audio.webkitPreservesPitch=true;
    entry.audio.defaultPlaybackRate=entry.audio.playbackRate=pace();
  }
  function repace(share){
    for(const timer of audioTimers)timer.wait(Math.max(0,timer.due-performance.now())*share);
    for(const entry of voices)paced(entry);
  }
  function cleanupAudio(){
    for(const timer of audioTimers)clearTimeout(timer.handle);
    audioTimers.clear();
    for(const item of voices){item.audio.pause();item.audio.removeAttribute('src');item.audio.load();window.PGRSoundPrompt.giveBack(item.audio)}voices.clear();audioKey=''}
  function stopVisual(){
    if(owner){ownedFx?.stop?.();PGRActors?.stop(owner)}
    if(owner)window.PGRReaderEngine?.release();
    owner=null;stageKey='';stageScope='';stagePos=-1;ownedFx=null;
  }
  function stop(){stopVisual();cleanupAudio()}
  let replayTarget=null;
  function requestReplay(ctx,line){replayTarget=[ctx.book.id,ctx.chapter.id,line.id]}
  function paint(frame,line,ctx,pref,idx,replayVersion){
    const requested=replayTarget&&replayTarget[0]===ctx.book.id&&replayTarget[1]===ctx.chapter.id&&replayTarget[2]===line.id;
    if(requested)replayTarget=null;
    const signature=JSON.stringify([line.events?.map(e=>e.id),line.cast,line.items,line.mask,line.filters,line.backgrounds,line.overlays,line.loopBefore,line.fxBefore?.map(e=>e.id)]);
    const key=ctx.book.id+'/'+ctx.chapter.id+'/'+line.id+'/'+replayVersion+'/'+signature;
    const scope=ctx.book.id+'/'+ctx.chapter.id+'/'+replayVersion;
    // Stepping back replays the target cue from its own pre-roll.
    const transition=PGRPerformance.stageTransition(scope===stageScope,ctx.mode==='theater'&&pref.playback==='step',
      stagePos,idx,!!requested,key!==stageKey);
    const {moving,seek}=transition,carry=transition.carry?ownedFx?.snapshot?.():null;
    const phases=transition.carry?ownedFx?.phases?.():null;
    const settings=[ctx.mode,ctx.lang,pref.sceneEffects,pref.portraits,pref.background,pref.art].join('/');
    if(!moving&&!line.storyPanel&&!line.storyRecap&&!line.pgrCaptions&&lastSettings===settings&&owner&&frame!==owner&&!frame.querySelector('video')&&ownedFx&&ownedFx.line===line){
      frame.replaceWith(owner);return;
    }
    if(owner&&owner!==frame){ownedFx?.stop?.();window.PGRActors?.stop(owner)}
    owner=frame;stageKey=key;stageScope=scope;stagePos=idx;lastSettings=settings;
    if(line.staged){window.PGRStageSpine?.prepare();window.PGRStageSpine?.follow(line);if(ctx.lines)window.PGRStageSpine?.preload(ctx.lines,idx);}
    window.PGRActors?.paint(frame,{...line,cast:pref.portraits?line.cast:[],backgrounds:pref.background?line.backgrounds:[],sceneImage:pref.background?line.sceneImage:'',overlays:pref.art?line.overlays:[],inserts:pref.art?line.inserts:[]},art(),{base:'art/manifest.js',portraits:pref.portraits,backgrounds:pref.background,art:pref.art,externalClock:true,timing:PGRPerformance.scheduleLine(line),replay:moving&&!seek&&pref.sceneEffects!==false});
    window.PGRActorInfo?.attach(frame,line,ctx);
    const options={movie:ctx.chapter.movie,carry,phases,step:ctx.mode==='theater'&&pref.playback==='step',art:pref.art,portraits:pref.portraits,background:pref.background,enabled:pref.sceneEffects!==false,seek:seek||!moving,replay:moving&&!seek,actors:(slot)=>window.PGRActors?.actorElement?.(frame,slot)||frame.querySelector('[data-slot="'+Number(slot)+'"],[data-pgr-slot="'+Number(slot)+'"]'),resolveAsset:k=>window.PGRActors?.media(k,art(),'art/manifest.js')?.src||''};
    ownedFx=window.PGRPerformance?.mount(frame,line,options);
    if(!ownedFx && options.step)window.PGRReaderEngine?.dialogue.fallback(line);
    if(ctx.mode==='theater')window.PGRReaderEngine?.dialogue.prepareOriginal(ctx.lines,idx);
    if(ctx.mode==='theater'&&window.PGRActors&&ctx.lines?.[idx]){
      window.PGRReaderEngine?.prepare(ctx.lines,idx,pref,{
        actor:c=>window.PGRActors.actor(c,art(),'art/manifest.js'),
        media:path=>window.PGRActors.media(path,art(),'art/manifest.js')
      });
    }
  }
  function setCueVolume(entry,pref){
    const gain=entry.kind==='voice'?(pref.voiceVolume??pref.volume):pref.volume;
    window.PGRSoundPrompt.setVolume(entry.audio,pref.soundMuted?0:Math.min(1,Math.max(0,gain*entry.vol)));
  }
  function syncAudioVolumes(pref){
    for(const entry of voices)setCueVolume(entry,pref);
  }
  // How loud the music is within the reader's own setting. It only moves in the newer stories.
  let level={from:1,to:1,at:0,ms:0},levelTimer=0;
  const musicGain=()=>level.from+(level.to-level.from)*Math.min(1,level.ms?(performance.now()-level.at)/level.ms:1);
  function setMusicGain(to,ms=0){
    level={from:ms?musicGain():to,to,at:performance.now(),ms};clearInterval(levelTimer);window.PGRStageMusic?.();
    if(ms)levelTimer=setInterval(()=>{window.PGRStageMusic?.();if(performance.now()-level.at>=ms)clearInterval(levelTimer)},50);
  }
  function fadeOut(entry,ms){
    const {audio}=entry,start=window.PGRSoundPrompt.getVolume(audio),at=performance.now();voices.delete(entry);audio.onended=null;
    const timer=setInterval(()=>{
      const left=1-(performance.now()-at)/ms;
      if(left<=0||audio.paused){clearInterval(timer);window.PGRSoundPrompt.giveBack(audio)}else window.PGRSoundPrompt.setVolume(audio,start*left);
    },40);
  }
  const cuePlaying=ids=>[...voices].some(entry=>ids.has(entry.id)&&!entry.audio.paused);
  function cueEnabled(entry,pref){
    return pref.sound&&(entry.kind==='voice'?pref.voiceEnabled&&(!entry.originalLanguage||pref.useOriginalVoice):pref.effectsEnabled);
  }
  function voiceDuration(line,pref){
    const cue=line.audioEvents?.find(e=>e.kind==='voice' && e.id===String(line.voiceCueId));
    return cue?.originalLanguage && !pref.useOriginalVoice?0:line.voiceMs||0;
  }
  function play(line,pref,key,allow){
    if(!pref.sound){cleanupAudio();return}
    const enabled=Boolean(pref.useOriginalVoice && pref.voiceEnabled);
    const addOriginal=key===audioKey && enabled && !playingOriginal && allow;
    if(key===audioKey||!allow){
      syncAudioVolumes(pref);
      for(const entry of voices)if(!cueEnabled(entry,pref)){
        entry.audio.pause();voices.delete(entry);window.PGRSoundPrompt.giveBack(entry.audio);
      }
      if(!allow)return;
      playingOriginal=enabled;
      if(!addOriginal)return;
    }else{
      cleanupAudio();audioKey=key;playingOriginal=enabled;
    }
    const timing=window.PGRPerformance?.scheduleLine(line);
    if(!addOriginal&&level.to!==(line.musicGain??1))setMusicGain(line.musicGain??1);
    for(const item of line.audioEvents||[]){
      if(addOriginal && !item.originalLanguage)continue;
      // The foreground dialogue is already bound to MovieClock. Keep separate
      // voice actions (403, 711) and effects, even when they reuse a cue ID.
      if(item.kind==='voice' && item.id===String(line.voiceCueId) &&
         item.event===Number(line.sourceId?.slice(1)) && window.PGRReaderEngine?.dialogue.owns(line))continue;
      if(item.gain!=null){audioAt(()=>{if(audioKey===key)setMusicGain(item.gain,item.ms/pace())},timing?.find(t=>t.id===item.event)?.at||0);continue}
      if(item.stop){
        const affected=[...voices].filter(a=>a.id===item.stop&&(!item.kind||a.kind===item.kind));
        const stop=()=>{for(const a of affected){if(!voices.has(a))continue;if(item.ms&&!a.audio.paused){fadeOut(a,item.ms/pace());continue}a.audio.pause();voices.delete(a);window.PGRSoundPrompt.giveBack(a.audio)}};
        const at=timing?.find(t=>t.id===item.event)?.at||0;
        audioAt(stop,at);
        continue;
      }
      if(!item.file||!cueEnabled(item,pref))continue;
      const a=window.PGRSoundPrompt.speaker(),vol=Number.isFinite(item.volume)?item.volume:1,entry={audio:a,vol,kind:item.kind,id:item.id,originalLanguage:item.originalLanguage};voices.add(entry);
      a.src=item.file;setCueVolume(entry,pref);paced(entry);
      const start=()=>{
        const current=()=>audioKey===key && voices.has(entry) && cueEnabled(entry,pref);
        if(current())window.PGRSoundPrompt.attempt(a,current);
      };
      const time=Array.isArray(timing)?Number(timing.find(x=>x.id===item.event)?.at||0):0;audioAt(start,time);
      a.onended=()=>{voices.delete(entry);window.PGRSoundPrompt.giveBack(a)};
    }
  }
  function inspector(ctx,line){
    const box=ctx.openDialog('本句演出时间线');const h=document.createElement('p');h.textContent=ctx.chapter.movie+' / '+line.id+'　'+(line.speaker||'')+'　'+(line.text?.zh||'');box.append(h);
    const info=document.createElement('p');info.textContent='按当前选择路径列出进入本句的动作。延迟来自脚本，单位为毫秒；点击、选择和素材播放可能改变实际经过的时间。';box.append(info);
    const reviews=[];
    for(const item of ctx.lines||[]){
      if(item.storyRecap)reviews.push(...item.storyRecap);
      if(item.id===line.id)break;
    }
    if(reviews.length){
      const log=document.createElement('details'),title=document.createElement('summary');
      title.textContent='剧情回顾（'+reviews.length+'）';log.append(title);
      for(const text of reviews){const row=document.createElement('p');row.textContent=text;log.append(row)}
      box.append(log);
    }
    const names={105:'加载或收起动态场景',106:'场景动画',107:'地点牌',108:'收起地点牌',307:'居中提示',309:'加入回顾',310:'全屏文字',506:'预制动画',601:'片尾字幕',701:'场景',702:'加载镜头',703:'切换镜头',704:'角色位置',707:'角色动作',708:'场景对白',712:'混合模式',713:'场景背景',101:'背景',201:'角色上场',202:'角色离场',203:'角色移动',204:'换表情',205:'淡入淡出',206:'缩放',211:'Spine 上场',212:'Spine 离场',301:'对话',302:'选择',303:'分支跳转',304:'旁白',401:'播放声音',402:'中断声音',501:'启动特效',505:'收起特效',509:'插图',510:'收起插图'};
    for(const [title,events] of [['进入本句',line.events],['本句之后',line.afterEvents]]){if(!events?.length)continue;const t=document.createElement('h3');t.textContent=title;box.append(t);
      for(const e of events){const d=document.createElement('details'),s=document.createElement('summary'),p=document.createElement('pre');s.textContent='#'+e.id+'　'+(names[e.type]||'动作 '+e.type)+(e.beginDelay?'　前延迟 '+e.beginDelay+' ms':'')+(e.endDelay?'　后延迟 '+e.endDelay+' ms':'')+(e.beginAnim?'　'+e.beginAnim:'')+(e.endAnim?'　'+e.endAnim:'');p.textContent=JSON.stringify(e.params,null,2);d.append(s,p);box.append(d)}
    }
    if(line.voiceCueId){const a=document.createElement('p');a.textContent='配音编号：'+line.voiceCueId+(line.voice?' · 已对应本机音频':' · 尚无可播放的准确匹配');box.append(a)}
    for(const cue of line.audioEvents||[])if(cue.originalLanguage==='ja'){
      const note=document.createElement('p');note.textContent='配音 '+cue.id+' · 原版日语';box.append(note);
    }
  }
  function mediaList(ctx){
    const result=new Map();
    const add=(raw,type)=>{if(raw&&!result.has(raw))result.set(raw,{raw,type,meta:{}})};
    for(const l of ctx.lines){for(const b of [...l.backgrounds||[],...l.inserts||[],...l.overlays||[]])add(window.PGRActors?.media(b.path,art(),'art/manifest.js')?.src,'image');
      for(const a of l.cast||[]){const r=window.PGRActors?.actor(a,art(),'art/manifest.js');add(r?.body.src,'image');add(r?.face?.src,'image')}
      for(const picture of [...l.cgBefore||[],...l.cgAfter||[]])add(picture.src,'image');
      add(l.illustration,'image');add(l.bgm,'audio');for(const q of l.audioEvents||[])add(q.file,'audio');for(const v of l.videos||[])add(v.file,'video');
    }return [...result.values()];
  }
  function videoLanguages(player,frame,clip,preferred){
    const labels={zh:'简体中文',en:'English',ja:'日本語','zh-Hant':'繁體中文',ko:'한국어'};
    const seconds=tc=>tc.split(':').reduce((s,n)=>s*60+Number(n),0);
    for(const [lang,source] of Object.entries(clip?.subtitles||{})){
      const track=player.addTextTrack('subtitles',labels[lang]||lang,lang);
      for(const block of (source.vtt||'').trim().split(/\r?\n\s*\r?\n/)){const [time,...rows]=block.split(/\r?\n/),pair=time.split(' --> ');if(pair.length===2&&rows.length)track.addCue(new VTTCue(seconds(pair[0]),seconds(pair[1]),rows.join('\n')))}
      const selected=preferred==='tw'?'zh-Hant':preferred;
      track.mode=lang===(clip.subtitles[selected]?selected:'zh')?'showing':'disabled';
    }
    const available=Object.entries(clip?.voices||{}).filter(([k,v])=>v.file&&['zh','ja','en'].includes(k));
    if(!available.length)return;
    const bar=document.createElement('div');bar.className='pgr-voice-menu';
    const choices=available.map(([k])=>[k,{zh:siteText('中文'),ja:siteText('日文'),en:siteText('英文')}[k]]);
    choices.push(['original','日文']); // every film with a dub has Japanese as its own sound
    const wanted=wantedVoice(),has=k=>available.some(([lang])=>lang===k);
    const first=wanted==='ja'?(has('ja')?'ja':'original'):has(wanted)?wanted:has('zh')?'zh':'original';
    const select=PGRUI.select(choices,first,null,{label:'过场音轨',size:'sm'});
    bar.append(select);frame.append(bar);
    const audio=new Audio();
    let quiet=player.muted,selected,waiting=false,generation=0;
    function apply(){
      generation++;audio.pause();
      selected=available.find(([k])=>k===select.value)?.[1];
      player.muted=Boolean(selected)||quiet;audio.muted=quiet;
      if(!selected)return;
      audio.preload='metadata';audio.src=selected.file;sync();
    }
    function fallback(){
      if(!selected||!frame.isConnected)return;
      select.value='original';apply();
      const status=frame.querySelector('.pgr-film-status');
      if(status)status.textContent='已切回日文';
    }
    function sync(){
      if(!selected || !frame.isConnected || 'awaitingSound' in player.dataset || player.seeking || waiting || player.paused || player.ended)return;
      audio.volume=player.volume;audio.playbackRate=player.playbackRate;
      if(Math.abs(audio.currentTime-player.currentTime)>.20)audio.currentTime=player.currentTime;
      if(audio.paused&&!audio.ended){
        const token=generation;
        audio.play().catch(error=>{
          if(token!==generation || error.name==='AbortError' || !frame.isConnected)return;
          if(error.name==='NotAllowedError')PGRReaderVideo.hold(player);
          else fallback();
        });
      }
    }
    player.addEventListener('pgr:film-mute',event=>{
      quiet=event.detail;audio.muted=quiet;
      if(selected)event.preventDefault();
    });
    select.addEventListener('change',()=>{
      apply();
    });
    audio.addEventListener('error',fallback);
    player.addEventListener('volumechange',()=>{
      if(selected&&!player.muted){select.value='original';apply()}
      else sync();
    });
    player.addEventListener('playing',()=>{waiting=false;sync()});
    player.addEventListener('waiting',()=>{waiting=true;audio.pause()});
    for(const type of ['seeked','ratechange','timeupdate'])player.addEventListener(type,sync);
    for(const type of ['pause','ended','seeking','emptied','error'])player.addEventListener(type,()=>audio.pause());
    const observer=new MutationObserver(()=>{
      if(frame.isConnected)return;
      observer.disconnect();generation++;selected=null;audio.pause();audio.removeAttribute('src');audio.load();
    });
    queueMicrotask(()=>{if(frame.isConnected)observer.observe(document.body,{subtree:true,childList:true})});
    apply();
  }
  window.PGRIntegration={readVoice,wantedVoice,addressed,enrich,playbackScene,musicGain,paint,requestReplay,stop,stopVisual,play,voiceDuration,syncAudioVolumes,cuePlaying,cleanupAudio,repace,inspector,mediaList,videoLanguages};
})();
