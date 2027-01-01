/* Self-contained illustrated reader and theatre. All media come from the active book. */
(() => {
  'use strict';
  const preferences = {sound:false, musicEnabled:true, effectsEnabled:true, volume:0.35, speed:1, scale:100, font:0, background:true, portraits:true, art:true, follow:'center',playback:'step',sceneEffects:true,voiceEnabled:true,showPerformanceButtons:false};
  try { Object.assign(preferences, JSON.parse(localStorage.getItem('reader-stage-preferences') || '{}')); } catch {}
  if (!preferences.soundByMode || typeof preferences.soundByMode !== 'object') preferences.soundByMode={};
  function modeSound(mode) {
    const choice=preferences.soundByMode[mode];
    return typeof choice==='boolean'?choice:mode==='theater';
  }
  if (!Number.isFinite(preferences.volume)) preferences.volume = .35;
  preferences.volume = Math.max(0, Math.min(1, preferences.volume));
  preferences.voiceVolume = Number.isFinite(preferences.voiceVolume)
    ? Math.max(0, Math.min(1, preferences.voiceVolume)) : preferences.volume;
  preferences.soundMuted = preferences.soundMuted === true;
  function musicAndEffectsVolume() {
    return preferences.soundMuted ? 0 : (preferences.musicVolume ?? preferences.volume);
  }
  const media = {music:null, musicUrl:'', effect:null, activeCue:'', preloads:new Map()};
  let context, mount, root, timer, wheelTime = 0, auto = false, expanded = false, controls = false;
  let sceneKey = '', activeKey = '', revealed = new Set(), replayVersion = 0;
  let textScroll = 0, pointerIndex = null, previewHidden = false;
  let activeVideo, keyboardActive = false, floating = false, geometry = null;
  let trackFrame = 0, trackClock = 0, trackPosition = 0, syncingTrack = false;
  let performanceHost=null,performanceCue='',performancePlaying=false,pendingPerformance='';
  const readingLine = 24;
  function continuous() {return context?.mode === 'theater' && preferences.playback === 'continuous';}
  const previousMediaErrors = new Map();
  const warmedChapters = new WeakMap();
  let chapterJob = null;

  function save() {
    try { localStorage.setItem('reader-stage-preferences', JSON.stringify(preferences)); } catch {}
  }
  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }
  // The reader's own controls are shadcn Buttons (PGRUI). The script's words and the game's response
  // list are content, drawn by the stage's own CSS, so they stay plain buttons.
  const controlLooks = [
    [/(?:^|\s)rs-stage-mark(?:\s|$)/, 'ghost', 'icon-sm'],
    [/(?:^|\s)(?:rs-theater-inline|pgr-watch|pgr-track-next)(?:\s|$)/, 'outline', 'xs'],
    [/(?:^|\s)(?:rs-stage-reveal|rs-stage-row-jump)(?:\s|$)/, 'ghost', 'xs']
  ];
  function control(label, handler, options = {}) {
    const className = options.className || 'rs-stage-btn';
    let button;
    if (/(?:^|\s)rs-stage-(?:word|option)(?:\s|$)/.test(className)) button = node('button', className, label);
    else {
      const [, variant, size] = controlLooks.find(([pattern]) => pattern.test(className)) || [null, 'ghost', 'sm'];
      button = PGRUI.button(label, null, {variant: options.variant || variant, size: options.size || size, cls: className});
    }
    button.type = 'button';
    button.disabled = Boolean(options.disabled);
    if (options.title) { button.title = options.title; button.setAttribute('aria-label', options.title); }
    if (options.pressed !== undefined) button.setAttribute('aria-pressed', String(options.pressed));
    button.addEventListener('click', handler);
    return button;
  }
  function select(label, values, current, change) {
    const wrap = node('label','rs-stage-select',label);
    const field = PGRUI.select(values.map(([value, name]) => [String(value), name]), String(current), value => change(value), {label, size:'sm'});
    wrap.append(field);
    return wrap;
  }
  // A setting row: the visible text toggles the switch as a native checkbox label did.
  function toggleRow(setting, input) {
    setting.addEventListener('click', event => {
      if (input.contains(event.target)) return;
      event.preventDefault();
      input.click();
    });
  }
  function translated(value, language) {
    if (typeof value === 'string') return value;
    const text = value && value[language];
    return typeof text === 'string' ? text : '';
  }
  function path(value) {
    if (!value || typeof value !== 'string') return '';
    try {
      const url = new URL(value, document.baseURI);
      if (['https:','http:','file:','blob:'].includes(url.protocol) || /^data:(?:audio|image|video)\//i.test(value)) return url.href;
    } catch {}
    return '';
  }
  function linkMedia(el, raw, onFailed) {
    if(window.ReaderMediaParity) {
      el.folioDetach?.();
      el.folioDetach=window.ReaderMediaParity.attach(el,context.book,raw,onFailed);
      return;
    }
    if(onFailed)el.addEventListener('error',onFailed,{once:true});
    el.src=raw;
  }
  function playerState() {
    const performance = window.ReaderPerformance?.audioState();
    PGRSoundPrompt.refresh();
    window.ReaderMediaParity?.audioState(performance || {playing:Boolean(media.music&&!media.music.paused&&media.music.readyState>=2),error:Boolean(media.music?.error),hasMusic:Boolean(media.musicUrl),performance:false,silent:false,paused:false});
  }
  function audioSettings() {
    return {music:preferences.sound && preferences.musicEnabled, effects:preferences.sound && preferences.effectsEnabled, volume:musicAndEffectsVolume()};
  }
  function audioChanged() {
    window.ReaderPerformance?.syncAudio();
    if(media.music)media.music.volume = musicAndEffectsVolume();
    if(media.effect)media.effect.volume = musicAndEffectsVolume();
    updateAudio();
  }
  function enableSound(value) {
    preferences.soundByMode[context.mode]=value;
    if(context.mode==='illustrated')preferences.illustratedSoundHintDismissed=true;
    if(!value)PGRSoundPrompt.clear();
    setPreference('sound',value,false);
    if(value)PGRSoundPrompt.retry();
    audioChanged();
  }
  function setChannel(key,value) {
    if(!preferences.sound && value) {
      preferences.musicEnabled=preferences.effectsEnabled=false;
      preferences.sound=true;
      preferences.soundByMode[context.mode]=true;
    }
    setPreference(key,value,false);
    audioChanged();
  }
  function effective(index, key) {
    for(let j = index; j >= 0; j--) {
      const line = context.lines[j];
      if (Object.hasOwn(line, key)) return path(line[key]);
    }
    return '';
  }
  function imageFocus(index) {
    for(let i=index;i>=0;i--){
      const line=context.lines[i];
      if(!Object.hasOwn(line,'image'))continue;
      const value=line.imageFocus;
      return Number.isFinite(value)?Math.max(0,Math.min(100,value)):50;
    }
    return 50;
  }
  function clearAudio(audio) {
    if (!audio) return;
    audio.folioDetach?.();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  function notifyAudio(message) {
    if (!root || !root.isConnected) return;
    const region = root.querySelector('.rs-stage-audio-status');
    if (region) region.textContent = message;
  }
  function playAudio(audio, message) {
    // A late canplay event must not restart the soundtrack over an open film.
    if(window.PGRReaderVideo?.inlinePlaying() || (activeVideo && !activeVideo.paused) || document.querySelector('dialog[open] video.rs-stage-video,dialog[open] video[data-sv-video]'))return;
    audio.volume=audio===media.effect?preferences.volume:musicAndEffectsVolume();
    if (!audio.paused) return;
    const current=()=>preferences.sound && !performancePlaying &&
      ((audio===media.music && preferences.musicEnabled) || (audio===media.effect && preferences.effectsEnabled));
    PGRSoundPrompt.attempt(audio,current,()=>notifyAudio(message));
  }
  function updateAudio(allowEffect = true) {
    if(window.PGRReaderVideo?.inlinePlaying() || (activeVideo && !activeVideo.paused))return;
    const index=context.index;
    const line=context.lines[index];
    const url = effective(index,'bgm');if(line&&context.chapter.movie)PGRIntegration.play(line,preferences,sceneKey+'/'+line.id+'/'+replayVersion,allowEffect);
    if(url !== media.musicUrl) {
      clearAudio(media.music);
      media.music = null;
      media.musicUrl = url;
    }
    if (!preferences.sound || !line || performancePlaying) {
      media.music?.pause();
      media.effect?.pause();
      if (!preferences.sound) media.activeCue = '';
      playerState();
      return;
    }
    if(!preferences.musicEnabled)media.music?.pause();
    if(url && preferences.musicEnabled) {
      if (!media.music) {
        const track=media.music=new Audio();
        const restartAt=context.chapter.movie?Number(line?.bgmLoopStartMs||0)/1000:0;
        track.loop=restartAt<=0;
        if(restartAt>0)track.addEventListener('ended',()=>{if(media.music===track&&preferences.sound&&preferences.musicEnabled&&!performancePlaying){track.currentTime=restartAt;playAudio(track,'背景音乐暂时无法播放');}});
        for(const name of ['playing','pause','waiting','error'])track.addEventListener(name,()=>{if(track===media.music)playerState();});
        track.addEventListener('canplay',()=>{if(track===media.music&&audioSettings().music&&!performancePlaying)playAudio(track,'背景音乐暂时无法播放');});
        linkMedia(track,url,()=>{if(track===media.music){notifyAudio('背景音乐暂时无法播放');playerState();}});
      }
      playAudio(media.music,'背景音乐暂时无法播放');
    }
    const cueKey = sceneKey + '/' + line.id + '/' + replayVersion;
    if(!preferences.effectsEnabled) {clearAudio(media.effect);media.effect=null;}
    else if(media.activeCue !== cueKey && allowEffect) {
      clearAudio(media.effect);
      media.effect = null;
      media.activeCue = cueKey;
      const sound = path(line.sound);
      if(sound) {
        const effect=media.effect=new Audio();
        linkMedia(effect,sound,()=>{if(effect===media.effect)notifyAudio('本句音效暂时无法播放');});
        effect.addEventListener('canplay',()=>{if(effect===media.effect&&audioSettings().effects&&!performancePlaying)playAudio(effect,'本句音效暂时无法播放');},{once:true});
        playAudio(media.effect,'本句音效暂时无法播放');
      }
    }
    playerState();
  }
  function preload() {
    const next = new Map();
    for(let j = context.index; j < Math.min(context.index + 3, context.lines.length); j++){
      const line = context.lines[j];
      for(const key of ['image','portrait','illustration','bgm','sound']) {
        const url = path(line[key]);
        if (!url || next.has(url)) continue;
        let item = media.preloads.get(url);
        if (!item) {
          if(key === 'bgm' || key === 'sound') {
            if(!preferences.sound) continue;
            item = new Audio();
            item.preload = 'metadata';
          } else { item = new Image(); }
          linkMedia(item,url);
        }
        next.set(url, item);
      }
    }
    for (const [url, item] of media.preloads) {
      if (!next.has(url) && item instanceof HTMLAudioElement) clearAudio(item);
    }
    media.preloads = next;
  }
  function chapterMedia() {
    const files = new Map();
    for(const line of context.chapter?.lines || context.lines) {
      for(const [key,kind] of [['image','image'],['portrait','image'],['illustration','image'],['bgm','audio'],['sound','audio'],['video','video']]) {
        const url = path(line[key]);
        if(url) files.set(url,kind);
      }
    }
    return [...files];
  }
  function preloadElement(url, kind, signal) {
    return new Promise((resolve,reject)=>{
      const item = kind === 'image' ? new Image() : document.createElement(kind);
      const loaded = kind === 'image' ? 'load' : 'canplaythrough';
      const done = error => {
        item.removeEventListener(loaded,success); item.removeEventListener('error',failure);
        signal.removeEventListener('abort',cancel);
        if(kind !== 'image'){item.removeAttribute('src');item.load();}
        if(error) reject(error); else resolve();
      };
      const success = () => done();
      const failure = () => done(new Error('media'));
      const cancel = () => done(new Error('aborted'));
      if(signal.aborted) {cancel();return;}
      signal.addEventListener('abort',cancel,{once:true});
      item.addEventListener(loaded,success,{once:true}); item.addEventListener('error',failure,{once:true});
      if(kind !== 'image') item.preload = 'auto';
      item.src = url;
      if(kind !== 'image') item.load();
    });
  }
  async function warmFile(url, kind, signal) {
    if(new URL(url).protocol !== 'file:') {
      try {
        const response=await fetch(url,{signal,cache:'force-cache'});
        if(!response.ok) throw new Error('http');
        if(response.body) {
          const reader=response.body.getReader();
          try { while(!(await reader.read()).done) {} } finally {reader.releaseLock();}
        } else await response.blob();
        return;
      } catch(error) {if(signal.aborted)throw error;}
    }
    await preloadElement(url,kind,signal);
  }
  function preloadStatus() {
    if(!context || !root) return;
    const panel = root.querySelector('.rs-stage-preload');
    if(!panel) return;
    if(window.ReaderMediaParity) {
      window.ReaderMediaParity.mount(panel,context,preferences,{
        setSound:enableSound,
        setChannel,
        setOriginalVoice(value){setPreference('useOriginalVoice',value,false);audioChanged();schedule();},
        setMuted(value){setPreference('soundMuted',value,false);audioChanged();},
        setVoiceVolume(value){
          setPreference('voiceVolume',value,false);
          PGRIntegration.syncAudioVolumes(preferences);
          playerState();
        },
        setVolume(value){setPreference('volume',value,false);audioChanged();},
        onRouteChange(){previousMediaErrors.clear();media.musicUrl='';media.activeCue='';paint();}
      });
      return;
    }
    const prev=panel.contains(document.activeElement);
    panel.replaceChildren();
    const job = chapterJob || warmedChapters.get(context.chapter);
    const button=control(chapterJob?'取消预加载':job?.failed?'重试预加载':'预加载本章',()=>{
      if(chapterJob) { chapterJob.controller.abort(); } else warmChapter();
    });
    panel.append(button);
    if(job) {
      const label = job.running ? '正在预加载' : job.cancelled ? '已取消' : job.total ? '预加载完成' : '本章没有媒体';
      const status=node('span','rs-stage-preload-progress',label+(job.total?' '+job.done+'/'+job.total:'')+(job.failed?' · '+job.failed+' 项未载入':''));
      status.setAttribute('role','status'); panel.append(status);
    }
    if(prev)button.focus({preventScroll:true});
  }
  async function warmChapter() {
    if(chapterJob || !context) return;
    const files=chapterMedia(), chapter=context.chapter, controller=new AbortController();
    const job={controller,total:files.length,done:0,failed:0,running:true,cancelled:false};
    chapterJob=job; preloadStatus();
    let next=0;
    async function worker() {
      while(!controller.signal.aborted && next<files.length) {
        const [url,kind]=files[next++];
        const guard=new AbortController();
        const timeout=setTimeout(()=>guard.abort(),20000);
        const cancel=()=>guard.abort();
        controller.signal.addEventListener('abort',cancel,{once:true});
        try {await warmFile(url,kind,guard.signal);}
        catch {if(!controller.signal.aborted) job.failed++;}
        finally {clearTimeout(timeout);controller.signal.removeEventListener('abort',cancel);}
        if(!controller.signal.aborted)job.done++;
        if(chapterJob===job)preloadStatus();
      }
    }
    await Promise.all(Array.from({length:Math.min(4,files.length)},worker));
    job.running=false; job.cancelled=controller.signal.aborted;
    if(chapter && typeof chapter === 'object')warmedChapters.set(chapter,job);
    if(chapterJob===job){chapterJob=null;preloadStatus();}
  }
  function stopAuto() {
    auto = false;
    clearTimeout(timer);
    cancelAnimationFrame(trackFrame); trackFrame=0; trackClock=0;
  }
  function pauseForDialog() {
    window.PGRReaderVideo?.pauseInline();window.PGRStageCinematics?.pause();window.PGRIntegration?.cleanupAudio();
    if(!context)return;
    stopAuto();
    updateAutoControl();
    media.music?.pause();media.effect?.pause();
    window.ReaderPerformance?.pause();
    activeVideo?.pause();
  }
  function firstUnchosen() {
    return context.lines.findIndex((line, index) => index >= context.index && line.choices?.length && !line.choices.some(option => option.id === context.choices?.[line.id]));
  }
  function canAdvance() {
    if(context.mode==='illustrated')return true;
    const pending = firstUnchosen();
    return pending < 0 || context.index < pending;
  }
  function jump(index, manual = true) {
    if (manual) stopAuto();
    const pending = context.mode==='illustrated' ? -1 : firstUnchosen();
    const last = pending < 0 ? context.lines.length - 1 : pending;
    const next = Math.max(0, Math.min(last, index));
    if(next === context.index) { paint(); return; }
    pointerIndex = null;
    const body=root?.querySelector('.rs-stage-body[data-dialog-exit]');
    if(body && next===context.index+1){
      if(body.classList.contains('dialog-leaving')){
        // A second deliberate forward step finishes the pending transition
        // immediately and still counts as a separate step.
        context.onIndex(next);
        if(context?.index===next && next+1<context.lines.length)jump(next+1,manual);
        return;
      }
      const from=context;
      body.classList.add('dialog-leaving');
      const exit=body.querySelector('.rs-stage-speech')?.getAnimations().find(a=>a.animationName==='pgr-dialog-out');
      if(exit){
        exit.finished.then(()=>{
          if(body.isConnected && context===from && context.index===next-1)context.onIndex(next);
        },()=>{});
        return;
      }
    }
    context.onIndex(next);
  }
  function schedule() {
    clearTimeout(timer);
    if (!auto || !context || performancePlaying || !canAdvance() || context.index >= context.lines.length - 1 ||
        (activeVideo && !activeVideo.paused) || (context.mode==='theater' && videoSource(context.lines[context.index]) && !activeVideo?.ended)) {
      auto = false;
      return;
    }
    if(continuous()){startTrack();return;}
    const text = translated(context.lines[context.index].text, context.lang);
    const duration = Math.min(10500, Math.max(2400, text.length * (context.lang === 'en' ? 55 : 125) + 1050));
    timer = setTimeout(() => {
      if (!mount?.isConnected) { stop(); return; }
      if (document.hidden || document.querySelector('pgr-dialog[open], dialog[open], [aria-modal="true"]:not([hidden])') || window.getSelection()?.toString()) {
        stopAuto();
        paint();
      } else jump(context.index + 1, false);
    }, Math.max(duration / preferences.speed,PGRTypewriter.remaining()+400,preferences.sound&&preferences.voiceEnabled?PGRIntegration.voiceDuration(context.lines[context.index],preferences):0));
  }
  function appendWords(parent, value, language, enable, line) {
    if (!value) {
      parent.append(node('span','rs-stage-missing','本句暂无该语言'));
    } else if (language !== 'en' || !enable || !context.onLookup || context.settings?.lookup === false) {
      parent.append(document.createTextNode(value));
    } else {
      const pieces = value.split(/([A-Za-z]+(?:['’][A-Za-z]+)*)/);
      pieces.forEach((piece, i) => {
        if(i % 2 === 0) {
          const mark=i && context.mode==='illustrated' && /^[,.;:!?…)”’]+/.exec(piece);
          if(mark && parent.lastChild?.classList?.contains('rs-stage-word')){
            const run=node('span','raven-word-end');
            run.append(parent.lastChild,mark[0]);
            parent.append(run,piece.slice(mark[0].length));
          }else parent.append(document.createTextNode(piece));
        }
        else parent.append(control(piece, () => { stopAuto(); context.onLookup(piece, line); }, {className:'rs-stage-word',title:'查词 ' + piece}));
      });
    }
  }
  function parallelText(line, current, option = false) {
    const group = node('div','rs-stage-dialogue');
    const layout = context.settings?.layout || 'auto'; group.dataset.layout = ['columns','parallel','side','side-by-side'].includes(layout) ? 'columns' : layout;
    const key = line.id;
    const data = option ? line.label : line.text;
      if(!Object.values(data||{}).some(Boolean)) {group.hidden=true;return group}
      function write(parent,lang){const item=PGRReaderControls.variant(data,lang);if(!item)return;
        parent.lang=item.lang;if(item.lang!==lang)parent.append(node('small','pgr-source-lang',(ReaderContent.languages[item.lang]||item.lang)+'原文'));
        if(item.lang==='ja'&&context.onLookup&&context.settings?.lookup!==false&&window.ReaderJapanese){
          ReaderJapanese.decorate(parent,item.value,{movie:context.chapter.movie,line,onLookup:context.onLookup});
        }else PGRBattleReader.writeText(parent,item.value,line.battleEmphasis?.[item.lang],(target,value)=>appendWords(target,value,item.lang,current&&!option,line));}
      
    const main = node('p','rs-stage-primary');
    main.lang = context.lang;
    write(main,context.lang);
    group.append(main);
    if(context.secondLang) {
      if (context.settings?.showTranslation !== false || revealed.has(key)) {
        const second = node('p','rs-stage-secondary');
        second.lang = context.secondLang;
        write(second,context.secondLang);
        group.append(second);
        if(context.mode==='illustrated' && !option && context.settings?.showTranslation===false){
          group.append(control('收起译文',()=>{revealed.delete(key);PGRReadingLayout.preserve(paint);},{className:'rs-stage-reveal'}));
        }
      } else if (current && !option) {
        group.append(control('查看译文', () => { revealed.add(key); if(context.mode==='illustrated')PGRReadingLayout.preserve(paint);else paint(); }, {className:'rs-stage-reveal'}));
      }
    }
    return group;
  }
  function renderChoices(line) {
    const group = node('div','rs-stage-choices');const title=line.battle==='outcome'?'选择战斗结果':'回应选项';group.setAttribute('aria-label',title);group.append(node('div','pgr-choices-title',title));
    for (const opt of line.choices || []) {
      const selected = context.choices?.[line.id] === opt.id;
      const button = control('', () => { stopAuto();
        const step=context.mode==='theater' && !continuous(), scene=sceneKey;
        if(!step || context.choices?.[line.id]!==opt.id)context.onChoice(line.id,opt.id);
        if(step && context && sceneKey===scene && context.lines[context.index]?.id===line.id && canAdvance()) advanceDialogue(); }, {className:'rs-stage-option',pressed:selected});
      PGRReaderControls.optionButton(button,opt,line,{...context,showSecond:context.settings?.showTranslation!==false||revealed.has(line.id)});
      group.append(button);
    }
    return group;
  }
  function bookmark(line) {
    const chosen = Boolean(context.isBookmarked?.(line));
    return PGRReaderInteractions.bookmarkIcon(control(chosen ? '已收藏' : '收藏', () => {
      context.onBookmark?.(line);
      if (context) paint();
    }, {className:'rs-stage-mark',title:chosen ? '取消收藏本句' : '收藏本句',pressed:chosen}));
  }
  function credit(line, index) {
    const credits = node('div','rs-stage-credit');
    const step = context.mode === 'theater' && !continuous();
    if (!step || context.settings?.showStepLineNumbers) {
      const number = node('span','rs-stage-number',String(index + 1).padStart(2,'0'));
      // Step mode has its own switch, independent of transcript hover visibility.
      if (step) number.style.opacity = '1';
      credits.append(number);
    }
    const name = translated(line.speaker,context.lang) || (typeof line.speaker === 'object' ? translated(line.speaker,'zh') : '');
    if (PGRNarration.isLine(line)) {
      credits.append(PGRNarration.label(node('span'),PGRNarration.name(context.lang)));
      return credits;
    }
    if (!name) return credits;
    const openPerson=context.onPerson || context.onSpeaker;
    const speaker = node(name && openPerson ? 'button' : 'span','rs-stage-speaker',name);
    if(speaker.tagName === 'BUTTON') {speaker.type='button';speaker.onclick=()=>{stopAuto();updateAutoControl();openPerson(name,line);}; }
    if(speaker.tagName==='BUTTON'&&context.book?.pgr){
      speaker.textContent=line.speakers?.[context.lang]||name;
      window.PGRPersonProfile?.bind(speaker,line,context);
    }
    if(context.mode==='illustrated' && context.settings?.speakerAvatars && context.chapter.movie && name){
      const avatar=PGRReaderControls.avatar(line);if(avatar)credits.append(avatar);
    }
    credits.append(speaker);
    return credits;
  }
  function replay() {
    stopAuto();
    replayVersion++;
    media.activeCue = '';
    try { if (media.music) media.music.currentTime = 0; } catch {}
    if(context.index === 0) paint();
    else jump(0);
  }
  function videoSource(line) {
    return path(line?.video || line?.videos?.find(clip=>clip.file)?.file);
  }
  function mediaFrame(index) {
    const line = context.lines[index];
    const frame = node('figure','rs-stage-art');
    frame.dataset.stageIndex=String(index);frame.dataset.followLine=line.id;if(line.battle&&!line.videos?.length)return PGRBattleReader.frame(frame,line,preferences.background);if(line.battle)PGRIntegration.stopVisual();
    const image = preferences.background ? effective(index, 'image') : '';
    const portrait = preferences.portraits ? effective(index, 'portrait') : '';
    const illustration = preferences.art ? path(line.illustration) : '';
    const video = context.mode==='illustrated'?'':videoSource(line);
    let mediaCount = 0;
    function addImage(src, name, className) {
      if(!src) return;
      mediaCount++;
      const img = node('img',className);
      img.alt = name;
      if(className==='rs-stage-background')img.style.objectPosition=imageFocus(index)+'% center';
      const fallback = () => {
        img.hidden = true;
        const note = node('div','rs-stage-load-note', name + '暂时无法加载');
        note.append(control('重试', () => {
          previousMediaErrors.delete(src);
          img.hidden = false;
          note.remove();
          linkMedia(img,src,failed);
        },{className:'rs-stage-reveal'}));
        frame.append(note);
      };
      const failed=() => {previousMediaErrors.set(src,true);fallback();};
      if(previousMediaErrors.has(src)) fallback();
      else linkMedia(img,src,failed);
      frame.append(img);
    }
    if(!context.chapter.movie)addImage(image,'场景背景','rs-stage-background');
    if(!context.chapter.movie)addImage(portrait,'角色立绘','rs-stage-portrait');
    addImage(illustration,'场景插画','rs-stage-illustration');
    if(!video && context.mode!=='illustrated' && line.videos?.length)frame.append(node('div','rs-stage-load-note','本地缺少这段影片。'));
    if(video) {
      const player = node('video','rs-stage-video');
      player.controls = true;
      player.playsInline = true;
      player.preload = 'metadata';
      player.addEventListener('play',() => {
        if(!player.isConnected || activeVideo!==player){player.pause();return;}
        stopAuto();updateAutoControl();media.music?.pause();media.effect?.pause();
        window.PGRIntegration?.cleanupAudio();
      });
      player.addEventListener('ended',()=>{
        if(player.isConnected && activeVideo===player)updateAudio(false);
      });
      linkMedia(player,video,() => {const note=node('div','rs-stage-load-note','过场视频暂时无法播放');frame.append(note);});
      frame.append(player);
      if(context.chapter.movie){
        const clip=line.videos?.find(v=>v.file);
        const step=context.mode==='theater' && !continuous();
        const next=context.mode==='theater' && canAdvance() && (index<context.lines.length-1 || context.onNextChapter);
        PGRReaderVideo.mount(player,frame,clip,context.lang,next?()=>{
          if(!player.isConnected || activeVideo!==player || context.lines[context.index]?.id!==line.id)return;
          player.pause();advanceDialogue();
        }:null,step);
        if(step)queueMicrotask(()=>{
          if(player.isConnected && activeVideo===player && !player.dataset.resume && !document.querySelector('dialog[open],pgr-dialog[open]'))PGRReaderVideo.start(player);
        });
      }
      activeVideo = player;
      mediaCount++;
    }
    if(context.chapter.movie&&!line.battle){mediaCount++; const ctx=context,ver=replayVersion;queueMicrotask(()=>{if(frame.isConnected)PGRIntegration.paint(frame,line,ctx,preferences,index,ver)});}if(!mediaCount) frame.append(node('span','rs-stage-empty', '本句没有场景画面'));
    const caption = translated(line.caption,context.lang) || translated(line.caption,'zh');
    if(caption) frame.append(node('figcaption','rs-stage-caption',caption));
    if(line.performance)frame.append(node('div','rs-stage-performance'));
    return frame;
  }
  function syncPerformance() {
    const frame=root?.querySelector('.rs-stage-art');
    let host=frame?.querySelector('.rs-stage-performance');
    const line=frame && context?.lines[Number(frame.dataset.stageIndex)];
    if(!window.ReaderPerformance)return;
    if(!host || !line?.performance) {
      if(performanceHost)window.ReaderPerformance.stop();
      performanceHost=null;performanceCue='';performancePlaying=false;
      return;
    }
    const cue=sceneKey+'/'+line.id;
    const requested=pendingPerformance===cue;
    const existing=performanceHost && cue===performanceCue && !requested;
    if(existing){
      if(host!==performanceHost)host.replaceWith(performanceHost);
      host=performanceHost;
    }else{
      window.ReaderPerformance.stop();performancePlaying=false;
    }
    const automatic=requested || (performanceCue!==cue && line.performance.auto===true);
    performanceHost=host;performanceCue=cue;pendingPerformance='';
    window.ReaderPerformance.mount(host,{line,showWatchButton:preferences.showPerformanceButtons,book:context.book,lang:context.lang,secondLang:context.secondLang,getAudio:audioSettings,onEnableSound:()=>enableSound(true),onAudioState:playerState,
      volume:musicAndEffectsVolume(),automatic,requested,onStart:()=>{performancePlaying=true;stopAuto();updateAutoControl();media.music?.pause();media.effect?.pause();},
      onFinish:()=>{performancePlaying=false;if(context){updateAudio(false);updateAutoControl();}}});
  }
  function updateAutoControl() {
    const button = root?.querySelector('[data-stage-auto]');
    if(button) {
      button.textContent = auto ? '暂停自动' : '自动';
      button.setAttribute('aria-pressed',String(auto));
      button.disabled = performancePlaying || !canAdvance() || context.index >= context.lines.length - 1;
      root.querySelector('[data-stage-manual]')?.setAttribute('aria-pressed',String(!auto));
    }
  }
  function addGamePerformance(row,line,index) {
    if(!preferences.showPerformanceButtons||line.performance||!context.chapter.movie||preferences.sceneEffects===false||!window.PGRPerformance?.hasVisualCue(line))return;
    row.append(control('观看演出',()=>playPerformance(index),{className:'pgr-watch'}));
  }
  function playPerformance(index) {
    const line=context?.lines[index];
    if(!line)return;
    if(context.mode==='illustrated') {
      const original=context;
      original.go(original.book.id,original.chapter.id,line.id,{mode:'theater'}).then(()=>{
        if(context?.mode==='theater' && context.book.id===original.book.id && context.chapter.id===original.chapter.id &&
           context.lines[context.index]?.id===line.id)playPerformance(context.index);
      });
      return;
    }
    if(!line.performance){
      if(!context.chapter.movie||!window.PGRPerformance?.hasVisualCue(line))return;
      stopAuto(); replayVersion++; media.activeCue='';
      PGRIntegration.requestReplay(context,line);

      if(context.index!==index)context.onIndex(index);else paint();
      return;
    }
    stopAuto();pendingPerformance=sceneKey+'/'+line.id;

    if(context.index!==index)context.onIndex(index);
    else paint();
  }
  function setPreference(key, value, redraw = true) {
    preferences[key] = value;
    save();
    if (redraw) paint();
  }
  function toolSettings() {
    const box = node('div','rs-stage-panel');
    box.setAttribute('aria-label','场景设置');if(context.mode==='theater')box.append(control('自定义快捷键',()=>PGRReaderControls.shortcuts(context)));
    if(context.mode === 'illustrated' && PGRIllustratedReading.get().mini) box.append(select('小窗跟随',[['select','当前台词'],['center','阅读区中线'],['top','阅读区顶部'],['hover','鼠标悬停']],preferences.follow,value=>setPreference('follow',value)));
    if(context.mode==='theater' && window.ReaderTheaterParity)box.append(window.ReaderTheaterParity.fontControl(preferences.font,context.settings?.size||18,value=>setPreference('font',value)));
    else if(context.mode==='theater')box.append(select('台词字号',[[0,'自动'],[14,'14'],[16,'16'],[18,'18'],[20,'20'],[22,'22'],[24,'24']],preferences.font,value=>setPreference('font',Number(value))));
    for(const [key,label] of [['background','背景'],['portraits','立绘'],['art','插画'],['showPerformanceButtons','显示“观看演出”按钮'],...(context.chapter.movie?[['sceneEffects','脚本演出'],['voiceEnabled','剧情配音']]:[])]) {
      if(context.mode==='illustrated' && !PGRIllustratedReading.get().mini && ['background','portraits','art','sceneEffects'].includes(key))continue;
      const setting = node('label','rs-stage-check');
      const input = PGRUI.switchControl(preferences[key], null, {label});
      // Only the switch's own change: the hidden native checkbox inside it fires one as well.
      input.onchange = event => { if(event.target===input) setPreference(key,input.checked); };
      toggleRow(setting,input);
      setting.append(input,label); box.append(setting);
    }
    if(context.chapter.movie)box.append(control('本句演出时间线',()=>PGRIntegration.inspector(context,context.lines[pointerIndex??context.index])));const volume = node('label','rs-stage-volume','音量');
    const slider = PGRUI.slider(0, 1, 0.05, preferences.volume, null, null, {label:'音量'});
    slider.oninput = () => {
      setPreference('volume',Number(slider.value),false);
      audioChanged();
    };
    if(!window.ReaderMediaParity){volume.append(slider);box.append(volume);}
    return box;
  }
  function toolsBar() {
    const bar = node('div','rs-stage-toolbar');
    const transport = node('div','rs-stage-toolset');
    if(context.mode==='theater'){
      transport.append(select('台词播放方式',[['step','逐句'],['continuous','连续滚动']],preferences.playback || 'continuous',value=>{
        stopAuto(); setPreference('playback',value);
      }));
      const manual=control('手动',()=>{stopAuto();updateAutoControl();},{pressed:!auto});manual.dataset.stageManual='';transport.append(manual);
    }
    const autoButton = control(auto ? '暂停自动' : '自动',() => {
      auto = !auto;
      schedule(); updateAutoControl();
    },{pressed:auto,disabled:!canAdvance() || context.index >= context.lines.length-1,title:'自动逐句播放或暂停'});
    autoButton.dataset.stageAuto = '';
    transport.append(autoButton);
    const speeds=[0.5,0.75,1,1.25,1.5,1.75,2,2.5,3,4].map(value=>[value,value+'×']);
    transport.append(select(context.mode==='theater'?'滚动倍速':'速度',speeds,preferences.speed,value=>{setPreference('speed',Number(value),false);schedule();updateAutoControl();}));
    if(context.mode==='theater')transport.append(select('剧场缩放',[[70,'70%'],[80,'80%'],[90,'90%'],[100,'100%']],preferences.scale,value=>setPreference('scale',Number(value))));
    transport.append(control('重播',replay,{title:'从章节开头重播'}));
    const display = node('div','rs-stage-toolset');
    if(!window.ReaderMediaParity)display.append(control(preferences.sound ? '关闭声音' : '开启声音',() => setPreference('sound',!preferences.sound),{pressed:preferences.sound}));
    if(context.mode==='theater' && window.ReaderTheaterParity)display.append(control('放大',()=>{stopAuto();updateAutoControl();const box=root.querySelector('.rs-stage-body');
      PGRStageSettings.close(root,true);
      if(box?.querySelector('.pgr-film')){
        PGRIllustratedReading.enlarge(box,document.activeElement);
      }
      else window.ReaderTheaterParity.showScene(root.querySelector('.rs-stage-art'));},{title:'放大场景'}));
    else if(context.mode==='theater') display.append(control(expanded ? '退出放大' : '放大',() => {expanded=!expanded;paint();},{pressed:expanded}));
    PGRReaderControls.toolbar(root,bar,context);const cache=node('div','rs-stage-preload'); bar.append(transport,display,cache);
    if(context.mode==='illustrated')PGRReadingLayout.chapterArt(context,preferences.background);
    PGRStageSettings.mount(root,bar,context,transport,display,cache,toolSettings());
    return bar;
  }
  function replacePreview(index) {
    const old=root?.querySelector('.rs-stage-floating .rs-stage-art');
    if(!old||!context.lines[index])return;
    old.querySelector('video.rs-stage-video')?.pause();
    activeVideo=null;
    const frame=mediaFrame(index);
    old.replaceWith(frame);
    syncPerformance();
    return frame;
  }
  function floatingFrame(index) {
    const box = node('aside','rs-stage-floating');
    box.setAttribute('aria-label','场景浮窗');
    const bounds=()=>{geometry=PGRIllustratedReading.place(box,geometry);};
    function handle(el, kind) {
      let start;
      const move = (dx,dy,from) => {
        geometry = kind === 'move' ? {...from,manual:true,left:from.left+dx,top:from.top+dy} : {...from,sized:true,width:from.width+dx};
        bounds();
      };
      el.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        e.preventDefault(); el.focus({preventScroll:true}); el.setPointerCapture(e.pointerId);
        start={x:e.clientX,y:e.clientY,geometry:{...geometry}};
      });
      el.addEventListener('pointermove',e=>{if(start)move(e.clientX-start.x,e.clientY-start.y,start.geometry);});
      el.addEventListener('lostpointercapture',()=>{start=null;});
      el.addEventListener('keydown',e=>{
        const d={ArrowRight:[16,0],ArrowLeft:[-16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[e.key];
        if(!d)return;
        e.preventDefault(); e.stopPropagation();
        move(kind==='resize'&&!d[0]?-d[1]:d[0],d[1],{...geometry});
      });
    }
    const row=node('div','rs-stage-float-tools');
    const drag=control('移动',()=>{}, {title:'拖动或用方向键移动浮窗'});
    const resize=control('缩放',()=>{}, {title:'拖动或用方向键调整浮窗大小'});
    handle(drag,'move'); handle(resize,'resize');
    row.append(drag,resize,control('复位',()=>{
      geometry=null;
      box.classList.remove('pgr-roomy-float');
      const size=box.querySelector('.ip-float-size');
      if(size){size.textContent='大窗';PGRUI.setPressed(size,false);}
      bounds();
    }),control('重播',()=>{
      const current=Number(box.querySelector('.rs-stage-art').dataset.stageIndex);
      const line=context.lines[current];
      replayVersion++;media.activeCue='';
      if(context.chapter.movie)PGRIntegration.requestReplay(context,line);
      if(line.performance)pendingPerformance=sceneKey+'/'+line.id;
      const frame=replacePreview(current);
      const video=frame?.querySelector('video.rs-stage-video');if(video)PGRReaderVideo.play(video);
      if(current===context.index)updateAudio(true);
    },{title:'重播本句'}), control('放大',event=>PGRIllustratedReading.enlarge(box,event.currentTarget),{title:'放大场景'}),
    control('收起',()=>PGRIllustratedReading.set('mini',false),{title:'收起场景浮窗'}));
    PGRIllustratedReading.touchTools(row);
    box.append(row,mediaFrame(index));
    PGRIllustratedReading.track(box,bounds);
    return box;
  }

  let illustratedEntryLine;

  function dialogueName(line, lang) {
    const names = line.speakers || (typeof line.speaker === 'object' ? line.speaker : {});
    return PGRReaderControls.variant(names,lang) ||
      (typeof line.speaker === 'string' && line.speaker ? {value:line.speaker,lang:''} : null);
  }

  function speakingRoles(line) {
    return (line.cast || []).filter(actor =>
      (actor.spine ? line.talkingSpineSlots : line.talkingSlots)?.includes(actor.slot)
    ).map(actor => actor.roleId).filter(Boolean).sort().join('|');
  }

  const unclearSpeaker = /^(?:[?？…\.\s]+|未知|神秘人|陌生声音|不明声音)$/u;

  // A choice, CG, video or branch between two lines starts a new speech even when the name repeats.
  function interruptsSpeech(previous, line) {
    if (!previous ||
        previous.choices?.length || line.choices?.length ||
        previous.cgAfter?.length || line.cgBefore?.length || previous.illustration ||
        previous.video || previous.videos?.length || line.video || line.videos?.length) return true;
    const previousEvent = previous.events?.at(-1);
    if (previousEvent?.nextActionId || line.events?.some((event,i,events) =>
      [302,303,305,308].includes(event.type) || (i < events.length - 1 && event.nextActionId)
    )) return true;
    return previous.when?.line !== line.when?.line || previous.when?.option !== line.when?.option;
  }

  // Theater scroll list. Unlike the illustrated prose it labels narration, so a run of narration
  // also keeps one label. Only the primary-language name is shown there.
  function continuesTrackSpeech(previous, line) {
    if (interruptsSpeech(previous,line) || previous.battle || line.battle || previous.performance?.auto) return false;
    const spoken = item => Object.values(item.text || {}).some(Boolean);
    if (!spoken(previous) || !spoken(line) || PGRNarration.isLine(previous) !== PGRNarration.isLine(line)) return false;
    const name = dialogueName(line,'zh')?.value || '';
    if (name !== (dialogueName(previous,'zh')?.value || '') || unclearSpeaker.test(name)) return false;
    if (speakingRoles(previous) !== speakingRoles(line)) return false;
    const shown = dialogueName(line,context.lang), shownBefore = dialogueName(previous,context.lang);
    return shown?.value === shownBefore?.value && shown?.lang === shownBefore?.lang;
  }

  function continuesSpeech(previous, line) {
    if (line.id === illustratedEntryLine || interruptsSpeech(previous,line)) return false;
    const name = dialogueName(line,'zh')?.value;
    if (!name || name !== dialogueName(previous,'zh')?.value || unclearSpeaker.test(name)) return false;
    if (speakingRoles(previous) !== speakingRoles(line)) return false;
    const visibleTranslation = context.secondLang && context.settings?.showTranslation !== false;
    if (context.secondLang && !visibleTranslation &&
        (revealed.has(line.id) || revealed.has(previous.id))) return false;
    const languages = visibleTranslation ? [context.lang,context.secondLang] : [context.lang];
    return languages.every(lang => {
      const currentName = dialogueName(line,lang), previousName = dialogueName(previous,lang);
      return !!line.text?.[lang] && !!previous.text?.[lang] &&
        currentName?.value === previousName?.value && currentName?.lang === previousName?.lang;
    });
  }

  function illustratedByline(line, lang) {
    if (PGRNarration.isLine(line))
      return PGRNarration.label(node('span'),PGRNarration.name(lang));
    const name = dialogueName(line,lang);
    if (!name) return null;
    const byline = node('div','pgr-dialogue-byline');
    const openPerson = context.onPerson || context.onSpeaker;
    const speaker = node(openPerson ? 'button' : 'span','pgr-dialogue-speaker',name.value);
    if (name.lang) speaker.lang = name.lang;
    if (openPerson) {
      const personContext = {...context,lang};
      const profile = context.book?.pgr && window.PGRPersonProfile;
      const canonical = dialogueName(line,'zh')?.value || name.value;
      speaker.type = 'button';
      speaker.setAttribute('aria-haspopup','dialog');
      speaker.onclick = () => {
        stopAuto(); updateAutoControl();
        if (profile && personContext.openDialog) profile.open(personContext,canonical,line);
        else openPerson(canonical,line,'profile');
      };
      if (profile) profile.bind(speaker,line,personContext);
    }
    byline.append(speaker);
    if (context.settings?.speakerAvatars && context.chapter.movie) {
      const avatar = PGRReaderControls.avatar(line);
      if (avatar) byline.append(avatar);
    }
    return byline;
  }

  function illustratedText(line, continued) {
    const group = parallelText(line,true);
    for (const text of group.querySelectorAll(':scope > .rs-stage-primary, :scope > .rs-stage-secondary')) {
      const lang = text.classList.contains('rs-stage-primary') ? context.lang : context.secondLang;
      const column = node('div',text.className);
      column.lang = lang;
      text.replaceWith(column);
      text.className = 'pgr-dialogue-text';
      if (!continued) {
        const byline = illustratedByline(line,lang);
        if (byline) column.append(byline);
      }
      column.append(text);
    }
    return group;
  }

  function illustratedLanguageBar(transcript) {
    const bar = node('div','pgr-dialogue-languages');
    bar.dataset.layout = transcript.querySelector('.rs-stage-dialogue')?.dataset.layout || 'auto';
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','正文语言');
    const labels = node('div','pgr-dialogue-language-labels');
    const label = (lang,cls) => {
      const name = node('span',cls,window.PGRCatalog?.languageNames?.[lang] || ReaderContent.languages[lang] || lang);
      name.lang = lang;
      labels.append(name);
    };
    label(context.lang,'pgr-dialogue-primary-label');
    if (context.secondLang && context.settings?.showTranslation !== false)
      label(context.secondLang,'pgr-dialogue-secondary-label');
    bar.append(labels);
    return bar;
  }

  function renderTranscript() {
    const wrap = node('div','rs-stage-transcript');
    wrap.setAttribute('aria-label','剧情台词');
    context.lines.forEach((line,index) => {
      const current = index === context.index;
      const row = node('article','rs-stage-row');
      row.dataset.stageRow = String(index);PGRBattleReader.mark(row,line);
      if(current) row.setAttribute('aria-current','step');
      const header = node('div','rs-stage-credit');
      header.append(node('span','rs-stage-number',String(index + 1).padStart(2,'0')),bookmark(line));
      const continued = continuesSpeech(context.lines[index - 1],line);
      if (continued) row.dataset.sameSpeaker = 'true';
      row.append(header,illustratedText(line,continued));addGamePerformance(row,line,index);
      if(videoSource(line)){
        PGRReaderVideo.inline(row,videoSource(line),line.videos?.find(v=>v.file),context.lang,()=>{
          stopAuto();updateAutoControl();media.music?.pause();media.effect?.pause();
          window.PGRIntegration?.cleanupAudio();
        });
      }else if(line.videos?.length)row.append(node('p','help','本地缺少这段影片。'));
      if(line.choices?.length) row.append(renderChoices(line));
      const initiate = () => jump(index);
      row.append(control('定位此句',initiate,{className:'rs-stage-row-jump',title:'定位到第 '+(index+1)+' 句'}));
      row.onclick = event => { if(index!==context.index && !event.target.closest('button,a,input,video,.pgr-film') && !window.getSelection()?.toString()) initiate(); };
      wrap.append(row);
    });
    const updatePreview = index => {
      if(previewHidden || context.mode!=='illustrated' || pointerIndex===index || !context.lines[index]) return;
      pointerIndex=index;
      const old = root.querySelector('.rs-stage-art');
      if(old) old.replaceWith(mediaFrame(index));
    };
    wrap.addEventListener('pointerover',event => {
      if(!window.IllustratedParity && preferences.follow === 'hover' && event.pointerType !== 'touch') {
        const row = event.target.closest('[data-stage-row]');
        if(row) updatePreview(Number(row.dataset.stageRow));
      }
    });
    wrap.addEventListener('scroll', () => {
      textScroll = wrap.scrollTop;
      if(window.IllustratedParity)return;
      if (preferences.follow !== 'top' && preferences.follow !== 'center') return;
      const rect = wrap.getBoundingClientRect();
      const point = document.elementFromPoint(rect.left + Math.min(40,rect.width/2),rect.top + (preferences.follow === 'top' ? 15 : rect.height/2));
      const row = point?.closest('[data-stage-row]');
      if (row && wrap.contains(row)) updatePreview(Number(row.dataset.stageRow));
    },{passive:true});
    return wrap;
  }
  function trackTarget(view, index) {
    const row=view.querySelector('[data-track-row="'+index+'"]');
    return row ? Math.max(0,row.offsetTop - readingLine) : null;
  }
  function readTrackPosition(view) {
    const rows=view.children;
    const focus=view.scrollTop+readingLine+1;
    let low=0, high=rows.length-1, index=0;
    while(low<=high){
      const mid=Math.floor((low+high)/2);
      if(rows[mid].offsetTop<=focus){index=mid;low=mid+1;} else high=mid-1;
    }
    if(index===context.index || !rows.length)return;
    syncingTrack=true;
    try {context.onIndex(index);} finally {syncingTrack=false;}
  }
  function refreshTrack() {
    const view=root.querySelector('.rs-stage-track');
    if(!view)return;
    const prev=view.querySelector('[aria-current="step"]');
    prev?.removeAttribute('aria-current');
    const oldPlay=prev?.querySelector('.pgr-track-film');
    if(oldPlay)oldPlay.textContent='播放过场';
    view.children[context.index]?.setAttribute('aria-current','step');
    const old=root.querySelector('.rs-stage-art');
    activeVideo?.pause();activeVideo=null;
    if(old) old.replaceWith(mediaFrame(context.index));
    refreshNavigation();
    syncPerformance();updateAudio();preload();updateAutoControl();
  }
  function renderTrack() {
    const panel=node('section','rs-stage-track-panel');
    const marker=node('div','rs-stage-track-marker');
    marker.setAttribute('aria-hidden','true');
    const view=node('div','rs-stage-track');
    view.tabIndex=0;
    view.setAttribute('aria-label','连续滚动双语台词，阅读线处的台词决定当前画面');
    for(let i=0;i<context.lines.length;i++){
      const line=context.lines[i], row=node('article','rs-stage-track-row');
      row.dataset.trackRow=String(i);PGRBattleReader.mark(row,line);
      if(i===context.index)row.setAttribute('aria-current','step');
      const heading=credit(line,i);heading.append(bookmark(line));if(line.choices?.length&&!Object.values(line.text||{}).some(Boolean))heading.querySelector('.rs-stage-speaker')?.remove();
      if (continuesTrackSpeech(context.lines[i - 1],line)) row.dataset.sameSpeaker = 'true';
      row.append(heading,parallelText(line,true));addGamePerformance(row,line,i);
      if(line.choices?.length)row.append(renderChoices(line));
      if(line.illustration && preferences.art && window.ReaderTheaterParity)row.append(control('查看插画',()=>{
        stopAuto();updateAutoControl();window.ReaderTheaterParity.showScene(null,{url:path(line.illustration),book:context.book});
      },{className:'rs-theater-inline'}));
      if(preferences.showPerformanceButtons && line.performance)row.append(control('观看演出',()=>playPerformance(i),{className:'rs-theater-inline pgr-watch'}));
      if(videoSource(line))row.append(control('播放过场',()=>{
        stopAuto();if(context.index!==i)jump(i);updateAutoControl();
        if(context.index!==i || !activeVideo)return;
        if(!activeVideo.paused)activeVideo.pause();
        else if(window.PGRReaderVideo)PGRReaderVideo.play(activeVideo);
        else activeVideo.play().catch(()=>notifyAudio('视频暂时无法播放'));
      },{className:'rs-theater-inline pgr-track-film'}));
      const pending=line.choices?.length && !line.choices.some(option=>context.choices?.[line.id]===option.id);
      if(videoSource(line) || line.performance?.auto || pending || i===context.lines.length-1)row.dataset.trackPause='';
      if(i===context.lines.length-1 && context.onNextChapter && !line.choices?.length){
        row.append(control('下一节 →',()=>{
          stopAuto();
          if(context.index!==i)context.onIndex(i);
          context.onNextChapter?.();
        },{className:'pgr-track-next'}));
      }
      view.append(row);
    }
    const engageManually=()=>{stopAuto();updateAutoControl();};
    view.addEventListener('wheel',engageManually,{passive:true});
    view.addEventListener('pointerdown',engageManually);
    view.addEventListener('scroll',()=>{if(view.isConnected && continuous())readTrackPosition(view);},{passive:true});
    panel.append(marker,view);
    window.ReaderTheaterParity?.trackTools(panel,view,engageManually,context.settings?.wheel ? step=>jump(context.index+step) : null);
    return panel;
  }
  // Scroll playback gives the current line the time step playback would give it (reading time, or its
  // voice when that is longer): the row crosses the reading line in that time, whatever its height.
  function trackPace(view) {
    const row=view.children[context.index], line=context.lines[context.index];
    if(!row||!line)return .036*preferences.speed;
    const text=translated(line.text, context.lang)||'';
    const reading=Math.min(10500, Math.max(2400, text.length * (context.lang === 'en' ? 55 : 125) + 1050));
    const dwell=Math.max(reading / preferences.speed,preferences.sound&&preferences.voiceEnabled?PGRIntegration.voiceDuration(context.lines[context.index],preferences):0);
    return row.offsetHeight/dwell;
  }
  function startTrack() {
    if(trackFrame || !auto)return;
    const view=root.querySelector('.rs-stage-track');
    if(!view)return;
    trackClock=0;trackPosition=view.scrollTop;
    // The pause markers belong to this track. Their coordinates may still change on resize.
    const pauses=Array.from(view.querySelectorAll('[data-track-pause]'),row=>Number(row.dataset.trackRow));
    function tick(now) {
      trackFrame=0;
      if(!auto||!view.isConnected||!continuous())return;
      if(document.hidden || document.querySelector('pgr-dialog[open], dialog[open], [aria-modal="true"]:not([hidden])') || window.getSelection()?.toString()){
        stopAuto();updateAutoControl();return;
      }
      const dt=trackClock?Math.min(now-trackClock,70):0;
      trackClock=now;
      const pause=pauses.find(index=>index>context.index || (index===context.index && !activeVideo?.ended));
      const end=pause===undefined?view.scrollHeight-view.clientHeight:trackTarget(view,pause);
      trackPosition=Math.max(0,Math.min(end,trackPosition+dt*trackPace(view)));
      view.scrollTop=trackPosition;
      readTrackPosition(view);
      if(trackPosition>=end-.01){stopAuto();updateAutoControl();return;}
      trackFrame=requestAnimationFrame(tick);
    }
    trackFrame=requestAnimationFrame(tick);
  }
  // Scrolling changes the index without repainting the chapter. Keep the mounted
  // slider and keyboard focus, including when the last button changes its action.
  function refreshNavigation(bar=root.querySelector('.rs-stage-nav')) {
    if(!bar)return;
    const current=context.index+1,total=context.lines.length,allowed=canAdvance();
    const nextChapter=current===total && Boolean(context.onNextChapter);
    const next=bar.lastElementChild,slider=bar.querySelector('pgr-slider');
    bar.firstElementChild.disabled=current<=1;
    next.disabled=!nextChapter && (!allowed || current>=total);
    const label=nextChapter?'下一节 →':'下一句 →';
    if(next.textContent!==label)next.textContent=label;
    if(Number(slider.max)!==Math.max(2,total))slider.max=Math.max(2,total);
    if(slider.disabled!==(total<2))slider.disabled=total<2;
    if(slider.valueAsNumber!==current)slider.valueAsNumber=current;
    bar.querySelector('.rs-stage-progress > span').textContent=current+' / '+total;
  }
  function advanceDialogue() {
    if(PGRTypewriter.complete())return true;
    if(!context||!canAdvance()||performancePlaying||activeVideo&&!activeVideo.paused)return;
    if(context.index<context.lines.length-1)jump(context.index+1);
    else if(context.onNextChapter){stopAuto();context.onNextChapter();}
  }
  function navigation() {
    const bar = node('div','rs-stage-nav');
    const current = context.index + 1, total = context.lines.length;
    const prev = control('← 上一句',()=>jump(context.index-1));
    const next = control('下一句 →',() => {
      if(PGRTypewriter.complete())return;
      if(context.index===context.lines.length-1 && context.onNextChapter) {stopAuto();context.onNextChapter();}
      else jump(context.index+1);
    });
    const progress = node('label','rs-stage-progress');
    const counter = node('span');
    // A one-line chapter has nowhere to jump; the slider keeps a range of two so its thumb has a place.
    const slider = PGRUI.slider(1, Math.max(2,total), 1, current, null, value=>jump(value-1), {label:'跳转到章节中的一行', disabled:total<2});
    progress.append(slider,counter); bar.append(prev,progress,next);
    refreshNavigation(bar);
    return bar;
  }
  function paint(bringIntoView = false) {
    if(!context || !root) return;
    if(syncingTrack && continuous() && root.querySelector('.rs-stage-track')){refreshTrack();return;}
    const oldTrack = root.querySelector('.rs-stage-track');
    const oldTrackScroll = oldTrack?.scrollTop;
    cancelAnimationFrame(trackFrame);trackFrame=0;trackClock=0;
    const focused = root.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '' : '';
    PGRIllustratedReading.untrack();
    const oldTranscript = root.querySelector('.rs-stage-transcript');
    if(oldTranscript) textScroll = oldTranscript.scrollTop;
    activeVideo?.pause();activeVideo = null;
    root.className = 'rs-stage rs-stage-' + context.mode + (expanded?' rs-stage-expanded':'');
    const step=context.mode==='theater' && !continuous();
    const size=context.mode==='theater' && preferences.font || context.settings?.size || 18;
    root.style.setProperty('--rs-stage-size',step && !preferences.font ? 'clamp(16px, min(1.45vw, 2.65vh), 26px)' : size+'px');
    root.style.setProperty('--rs-stage-scale', String(preferences.scale / 100));
    PGRStageSettings.rememberFocus(root);
    root.replaceChildren();
    const line = context.lines[context.index];
    if(!line) {stopAuto();clearAudio(media.effect);clearAudio(media.music);media.effect=media.music=null;media.musicUrl='';root.append(node('p','rs-stage-empty','本章节没有可显示的台词'));return;}
    const body = node('div','rs-stage-body');
    if(context.mode==='illustrated') {
      const transcript=renderTranscript();
      body.append(illustratedLanguageBar(transcript),transcript);
      body.classList.add('rs-stage-text-only');
      if(PGRIllustratedReading.get().mini)body.append(floatingFrame(pointerIndex ?? context.index));
    } else {
      body.append(mediaFrame(context.index));
      if(continuous())body.append(renderTrack());
      else {
      const speech = node('section','rs-stage-speech');PGRBattleReader.mark(speech,line);
      const heading = credit(line,context.index); heading.append(bookmark(line));if(line.choices?.length&&!Object.values(line.text||{}).some(Boolean))heading.querySelector('.rs-stage-speaker')?.remove();
      speech.append(heading, parallelText(line,true));
      if(line.choices?.length) speech.append(renderChoices(line));
      const options=speech.querySelector('.rs-stage-choices');
      // Resolve the actual text action, not effects carried from older lines.
      const action=line.events?.findLast(e=>Number.isInteger(e.line))?.type;
      speech.dataset.prose=String(!options && !line.videos?.length && !line.performance &&
        (!line.battle || line.battle==='dialogue') && !line.pgrCaptions?.current &&
        (action==null || action===301 || action===708) && !!speech.querySelector('.rs-stage-primary')?.textContent.trim());
      if(options){
        // A reply without its own text keeps the preceding line on screen. The
        // bookmark, line number, audio and choices still belong to this node.
        const prior=context.lines[context.index-1];
        const caption=node('div','pgr-reply-context');
        if(!line.battle && !Object.values(line.text||{}).some(Boolean) &&
           prior && !prior.battle && !prior.choices?.length && Object.values(prior.text||{}).some(Boolean)){
          const byline=credit(prior,context.index);
          if(!context.settings?.showStepLineNumbers)byline.querySelector('.rs-stage-number')?.remove();
          byline.append(heading.querySelector('.rs-stage-mark'));
          caption.append(byline,parallelText(prior,false));
          heading.remove();speech.querySelector('.rs-stage-dialogue').remove();
        }else caption.append(heading,speech.querySelector('.rs-stage-dialogue'));
        speech.prepend(caption);
        PGRReaderInteractions.hintChoices(options,line.battle==='outcome'?'确认结果':'确认回应');
      }
      else if(canAdvance()&&(context.index<context.lines.length-1||context.onNextChapter))speech.append(PGRReaderInteractions.hint('下一句'));
      body.append(speech);
      }
    }
    root.append(toolsBar()); preloadStatus();

    root.append(body,navigation());
    if(context.mode==='illustrated')PGRStageSettings.placeNavigation(root);
    PGRSoundPrompt.mount(root,context,preferences,enableSound,save);
    const view=root.querySelector('.rs-stage-track');
    if(view){
      const target=trackTarget(view,context.index) ?? 0;
      view.scrollTop=bringIntoView || oldTrackScroll===undefined ? target : oldTrackScroll;
    }
    const status = node('div','rs-stage-audio-status'); status.setAttribute('role','status'); root.append(status);
    if(context.mode==='illustrated') {
      const transcript=root.querySelector('.rs-stage-transcript');
      transcript.scrollTop=textScroll;
      let readingGesture=false;
      for(const type of ['wheel','touchmove','keydown','pointerdown']){
        transcript.addEventListener(type,event=>{
          if(!event.isTrusted)return;
          if(type==='keydown' && !['End','PageDown','ArrowDown',' '].includes(event.key))return;
          if(type==='pointerdown' && event.target!==transcript)return;
          readingGesture=true;
        },{passive:true});
      }
      transcript.addEventListener('scroll',()=>{
        if(!readingGesture||context?.mode!=='illustrated'||!transcript.isConnected||document.querySelector('pgr-dialog[open],dialog[open]'))return;
        const last=transcript.querySelector('[data-stage-row="'+(context.lines.length-1)+'"]');
        if(!last)return;
        const edge=last.getBoundingClientRect().bottom,viewport=transcript.getBoundingClientRect();
        if(edge>=viewport.top && edge<=viewport.bottom+2)context.onVisibleEnding?.();
      },{passive:true});
      if(bringIntoView) {
        const row=transcript.querySelector('[aria-current="step"]');
        if(row) {
          const rect = row.getBoundingClientRect(), viewport = transcript.getBoundingClientRect();
          if(rect.top<viewport.top || rect.bottom>viewport.bottom) transcript.scrollTop += rect.top - viewport.top - 8;
        }
      }
    }
    if(!PGRStageSettings.restoreFocus(root) && focused) {
      const next=Array.from(root.querySelectorAll('button,input,select')).find(el=>!el.disabled && (el.getAttribute('aria-label') || el.textContent)===focused);
      if(next) next.focus({preventScroll:true});
    }
    syncPerformance();
    PGRTypewriter.mount(root,activeKey,line);
    updateAudio(); preload(); schedule(); updateAutoControl();
    if(context.mode==='illustrated')window.IllustratedParity?.enhance(root,context,{selectLine:jump,playPerformance:preferences.showPerformanceButtons ? playPerformance : null,follow:preferences.follow,showIllustrations:PGRIllustratedReading.get().inlineCG,
      readingPosition(index){
        if(context.index===index || !context.lines[index])return;
        const transcript=body.querySelector('.rs-stage-transcript');
        transcript.querySelector('[aria-current="step"]')?.removeAttribute('aria-current');
        transcript.querySelector('[data-stage-row="'+index+'"]')?.setAttribute('aria-current','step');
        context.index=index;
        activeKey=sceneKey+'/'+context.lines[index].id;
        refreshNavigation();
        context.onReadingPosition?.(index);updateAudio(false);
      },
      previewIndex:()=>Number(root.querySelector('.rs-stage-floating .rs-stage-art')?.dataset.stageIndex ?? context.index),preview(index){
        if(!PGRIllustratedReading.get().mini || !context.lines[index])return;
        if(root.querySelector('.pgr-floating-viewer[open]') || (activeVideo && !activeVideo.paused))return;
        pointerIndex=index;replacePreview(index);
      }});
  }
  function keydown(event) {
    if(stageHandle.locked||document.body.dataset.clean==='true')return;
    if(!root?.isConnected || !context || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return;
    const target = event.target;
    if(target.closest?.('.ss-panel,.ss-trigger,.mp-player'))return;
    if(context.mode==='theater'){
      PGRReaderControls.keyboard(event,root,context,(step,confirm)=>{if(confirm&&PGRTypewriter.complete())return;if(step>0&&context.index===context.lines.length-1&&canAdvance()&&context.onNextChapter){stopAuto();context.onNextChapter()}else jump(context.index+step)});
      return;
    }
    if (expanded && event.key==='Escape') {event.preventDefault(); expanded=false; paint(); return;}
    if (target.closest?.('textarea,input,select,video,.pgr-film,pgr-select,pgr-slider,[contenteditable="true"],dialog,[role="dialog"]') ||
        document.querySelector('pgr-dialog[open], dialog[open], [aria-modal="true"]:not([hidden])')) return;
    if (target !== document.body && target !== document.documentElement && !root.contains(target)) return;
    if(!['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    if(!event.repeat) jump(context.index + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1));
  }
  function wheel(event) {
    const speech=event.target.closest('.rs-stage-speech');
    if(speech?.querySelector('.rs-stage-choices') && speech.scrollHeight>speech.clientHeight)return;
    if(!context?.settings?.wheel || event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX)>Math.abs(event.deltaY) ||
        event.target.closest('select,input,button,video,pgr-select,pgr-slider,.rs-stage-panel,.rs-stage-track')) return;
    event.preventDefault();
    const now=performance.now();
    if(now-wheelTime<180) return;
    wheelTime=now; jump(context.index+(event.deltaY>0?1:-1));
  }
  function stop() {
    stageHandle.locked=false;stageHandle.video=null;stageHandle.dialogue.leave();
    PGRTypewriter.stop();
    document.body.classList.remove('pgr-cinema');window.PGRIntegration?.stop();window.PGRReaderVideo?.pauseInline();stopAuto();
    if(root && context?.mode==='illustrated')window.IllustratedParity?.stop(root);
    window.ReaderTheaterParity?.closeScene();
    window.ReaderPerformance?.stop();performanceHost=null;performanceCue='';pendingPerformance='';performancePlaying=false;
    PGRSoundPrompt.stop();
    PGRIllustratedReading.untrack();
    window.ReaderMediaParity?.stop();
    PGRStageSettings.reset(root);
    if(chapterJob){ chapterJob.controller.abort(); chapterJob=null; }
    if(keyboardActive) window.removeEventListener('keydown',keydown);
    keyboardActive = false;
    clearAudio(media.music); clearAudio(media.effect);
    media.music=null; media.musicUrl=''; media.effect=null; media.activeCue='';
    for(const item of media.preloads.values()) if(item instanceof HTMLAudioElement) clearAudio(item);
    media.preloads.clear();
    if(activeVideo) activeVideo.pause();
    activeVideo=null;
    root?.remove();
    context=mount=root=null; sceneKey=activeKey=''; expanded=controls=floating=false; geometry=null; pointerIndex=null; textScroll=0; revealed.clear();
  }
  const stageHandle={
    get dialogue(){return window.PGRReaderEngine.dialogue;},
    advance:advanceDialogue,
    ready:()=>!!context&&!performancePlaying&&(!activeVideo||activeVideo.ended||!!activeVideo.error)&&canAdvance(),
    pause(on){
      if(!context)return;
      this.locked=on;
      PGRTypewriter.suspend(on);
      if(on){
        window.PGRReaderEngine?.pause();media.music?.pause();media.effect?.pause();
        this.video=activeVideo&&!activeVideo.paused?activeVideo:null;
        activeVideo?.pause();PGRIntegration.cleanupAudio();
      }else{
        window.PGRReaderEngine?.resume();updateAudio(false);
        if(this.video && this.video===activeVideo)this.video.play().catch(()=>{});
        this.video=null;
      }
    },
    mix({music,effects,master,muted,original,duck,narration}){
      preferences.playback='step';
      preferences.sound=!muted;preferences.soundMuted=muted;
      preferences.musicEnabled=!!music;preferences.effectsEnabled=!!effects;
      preferences.musicVolume=music*master*(duck ? .32 : 1);
      preferences.volume=effects*master;
      preferences.voiceVolume=original*master;
      preferences.voiceEnabled=original>0;
      preferences.narration=narration;
      if(!context)return;
      if(media.music)media.music.volume=musicAndEffectsVolume();
      if(media.effect)media.effect.volume=preferences.volume;
      PGRIntegration.syncAudioVolumes(preferences);
      window.ReaderPerformance?.syncAudio();
    },
    resumeAudio(){if(context)updateAudio(false);},
  };
  function render(host, value) {
    preferences.playback='step';
    if(value.lines.length){
      if(value.mode==='illustrated'&&context)stop();
      const line=value.lines[value.index];
      if(value.mode==='theater'&&line){
        const clock=stageHandle.dialogue;
        clock.enter(line,PGRPerformance.scheduleLine(line),value.book.id+'/'+value.chapter.id);
        if(!value.chapter.movie||line.battle)clock.fallback(line);
      }else stageHandle.dialogue.leave();
      PGRReader.render(value,stageHandle);
      if(value.mode==='illustrated'){host.replaceChildren();return;}
    }else{stageHandle.dialogue.leave();PGRReader.close();}
    if(!host || !value || !Array.isArray(value.lines)) return;
    const lastKey = activeKey;
    const nextScene = [value.book?.id || '',value.chapter?.id || ''].join('/');
    if(sceneKey !== nextScene) { if(chapterJob){chapterJob.controller.abort();chapterJob=null;} stopAuto(); media.activeCue=''; pointerIndex=null; textScroll=0; revealed.clear(); }
    const currentMode=context?.mode;
    if (value.mode === 'illustrated' && (currentMode !== 'illustrated' ||
        sceneKey !== nextScene || Math.abs(context.index - value.index) > 1))
      illustratedEntryLine = value.lines[value.index]?.id;
    if(!value.lines.length&&currentMode!==value.mode)preferences.sound=modeSound(value.mode);
    if(currentMode && currentMode !== value.mode) {
      if(currentMode==='illustrated')window.IllustratedParity?.stop(root);
      stopAuto(); expanded=floating=false; pointerIndex=null;
    }

    sceneKey=nextScene;
    context={...value,index:Math.max(0,Math.min(value.lines.length-1,Number(value.index)||0))};
    activeKey=sceneKey+'/'+(context.lines[context.index]?.id ?? '');
    if(lastKey!==activeKey) pointerIndex=null;
    if(!root) {
      root=node('section','rs-stage');
      root.addEventListener('wheel',wheel,{passive:false});
      root.addEventListener('pointerdown',event => {
        if(!event.target.closest('button,input,select,textarea,video,pgr-select,pgr-slider,pgr-switch')) root.focus({preventScroll:true});
      });
      root.tabIndex=-1; PGRReaderInteractions.bindStage(root,()=>context?.settings,advanceDialogue);
    }
    mount=host;
    if(root.parentElement!==host) host.replaceChildren(root);
    if(!keyboardActive) { window.addEventListener('keydown',keydown); keyboardActive=true; }
    root.setAttribute('aria-label',context.mode==='theater'?'剧场阅读器':'图文阅读器');
    paint(lastKey!==activeKey);
  }
  window.addEventListener('pgr-illustrated-change',event=>{
    if(context?.mode!=='illustrated'||!root?.isConnected)return;
    const shown=!!root.querySelector('.rs-stage-floating');
    if(event.detail.mini===shown){
      PGRReadingLayout.preserve(()=>IllustratedParity.setIllustrations(root,event.detail.inlineCG));
      return;
    }
    pointerIndex=null;
    if(!event.detail.mini){
      activeVideo?.pause();
      if(context.chapter.movie)PGRIntegration.stopVisual();
    }
    PGRReadingLayout.preserve(paint);
  });
  window.ReaderStage = {render,stop,pauseForDialog,isStep:()=>preferences.playback==='step'};
})();




