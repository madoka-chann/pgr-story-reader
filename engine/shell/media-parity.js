(() => {
  'use strict';
  const imageFields = ['image','portrait','illustration'];
  const audioFields = ['bgm','sound'];
  const cacheName = 'folio-reader-media-v2';
  const prefsKey = 'folio-reader-media-panel-v2';
  const cacheVersion = new WeakMap(), manifests = new WeakMap(), memory = new Map();
  const fields = {route:'auto',includeAudio:false};
  try {Object.assign(fields, JSON.parse(localStorage.getItem(prefsKey) || '{}'));} catch {}
  if (!['auto','primary','alternate'].includes(fields.route)) fields.route='auto';
  let state, playerState = {};
  let playerOpen=false, preloadOpen=false, job=null, summary=null, ticket=0;
  function save() {try {localStorage.setItem(prefsKey,JSON.stringify(fields));} catch {}}
  function element(tag, cls, value) {
    const el=document.createElement(tag); if(cls)el.className=cls; if(value!==undefined)el.textContent=value;return el;
  }
  function button(text, fn) {
    return PGRUI.button(text,fn,{variant:'outline',size:'sm',cls:'rs-stage-btn'});
  }
  function absolute(raw) {
    if(typeof raw!=='string'||!raw)return '';
    try {
      const url=new URL(raw,document.baseURI);
      if(['http:','https:','file:','blob:'].includes(url.protocol)||/^data:(image|audio|video)\//i.test(raw))return url.href;
    } catch {}
    return '';
  }
  function mappings(book) {
    if (cacheVersion.has(book)) return cacheVersion.get(book);
    const alternate=new Map(), integrity=new Map();
    for(const [raw,url] of Object.entries(book.mediaFallbacks||{})) {
      const primary=absolute(raw), backup=absolute(url);
      if(primary&&backup&&primary!==backup) alternate.set(primary,backup);
    }
    for(const [raw,meta] of Object.entries(book.mediaIntegrity||{})) {const url=absolute(raw);if(url)integrity.set(url,meta);}
    const result={alternate,integrity};cacheVersion.set(book,result);return result;
  }
  function routes(book, raw) {
    const primary=absolute(raw); if(!primary)return [];
    const alternate=book && mappings(book).alternate.get(primary);
    if(fields.route==='alternate')return [alternate||primary];
    return fields.route==='auto' && alternate ? [primary,alternate] : [primary];
  }
  function checkedKey(book,url,raw) {
    const meta=mappings(book).integrity.get(absolute(raw))||{};
    return book.id+'\n'+url+'\n'+(meta.sha256||'')+'\n'+(meta.bytes??'');
  }
  function available(book,url,raw) {
    return memory.get(checkedKey(book,url,raw)) || url;
  }
  function source(book,raw) {
    const chain=routes(book,raw);
    return chain.length ? available(book,chain[0],raw) : '';
  }
  function fallback(book,raw,last) {
    const chain=routes(book,raw).map(url=>available(book,url,raw));
    const index=chain.indexOf(last);
    return index>=0 ? chain[index+1]||'' : '';
  }
  function attach(el,book,raw,onFailed) {
    const chain=[...new Set(routes(book,raw).map(url=>available(book,url,raw)))];
    let i=0;
    const clear=()=>el.removeEventListener('error',onError);
    const onError=()=>{ if(++i<chain.length) el.src=chain[i];else {clear();onFailed?.();} };
    if(chain.length) {el.addEventListener('error',onError);el.src=chain[0];}
    return clear;
  }
  function assets(ctx) {if(ctx.chapter?.movie)return window.PGRIntegration.mediaList(ctx);
    const prior=manifests.get(ctx.chapter);
    if(prior?.book===ctx.book)return prior.files;
    const distinct=new Map();
    function collect(row) {
      for(const [type,keys] of [['image',imageFields],['audio',audioFields],['video',['video']]]) {
        for(const key of keys) {
          const raw=row[key], url=absolute(raw);
          if(url&&!distinct.has(url)) {
            const meta=mappings(ctx.book).integrity.get(url) || {};
            const size=meta.bytes ?? (url.startsWith('data:')?inlineBytes(url):undefined);
            distinct.set(url,{type,raw,size,meta});
          }
        }
      }
    }
    for(const line of ctx.chapter?.lines||ctx.lines||[]) {
      collect(line); for(const frame of line.performance?.frames||[]) collect(frame);
    }
    const files=[...distinct.values()];
    if(ctx.chapter)manifests.set(ctx.chapter,{book:ctx.book,files});
    return files;
  }
  function inlineBytes(url) {
    const comma=url.indexOf(','); if(comma<0)return;
    const body=url.slice(comma+1);
    if(url.slice(0,comma).endsWith(';base64'))return Math.floor(body.length*3/4)-(body.endsWith('==')?2:body.endsWith('=')?1:0);
    try {return new TextEncoder().encode(decodeURIComponent(body)).length;} catch {}
  }
  function sizeLabel(value) {
    if(value>=1e6) return (value/1e6).toFixed(1)+' MB';
    if(value>=1000)return Math.ceil(value/1e3)+' KB';
    return value+' B';
  }
  function ownKey(book,url,raw) {
    if(!/^https?:/.test(url)) return null;
    const key=new URL(url);key.hash='';
    key.searchParams.set('__folio_media_cache__',checkedKey(book,'',raw));
    return key.href;
  }
  async function getCache() {try{return await window.caches?.open(cacheName);}catch{return null;}}
  function putMemory(book,url,raw,blob) {
    const key=checkedKey(book,url,raw);
    if(!memory.has(key))memory.set(key,URL.createObjectURL(blob));
  }
  function assertActive(signal) {if(signal.aborted)throw signal.reason||Error('预加载已停止');}
  async function checkBlob(blob,meta) {
    if(meta.bytes!==undefined && blob.size!==meta.bytes)throw Error('文件大小与作品清单不符');
    if(meta.sha256) {
      if(!crypto.subtle)throw Error('当前环境不支持摘要校验');
      const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
      const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      if(hex!==meta.sha256.toLowerCase())throw Error('文件摘要与作品清单不符');
    }
  }
  function loadLocal(url,type,signal) {
    return new Promise((resolve,reject)=>{
      const media=type==='image'?new Image():document.createElement(type);
      const event=type==='image'?'load':'loadedmetadata';
      const done=error=>{
        media.removeEventListener(event,ok);media.removeEventListener('error',bad);signal.removeEventListener('abort',abort);
        if(type!=='image'){media.removeAttribute('src');media.load();}
        error?reject(error):resolve();
      };
      const ok=()=>done(),bad=()=>done(Error('本机素材无法读取')),abort=()=>done(Error('预加载已停止'));
      assertActive(signal); media.addEventListener(event,ok,{once:true});media.addEventListener('error',bad,{once:true});
      signal.addEventListener('abort',abort,{once:true});if(type!=='image')media.preload='metadata';media.src=url;
    });
  }
  async function loadAsset(book,item,signal,cache) {
    let lastError;
    for(const url of routes(book,item.raw)) {
      assertActive(signal);
      try {
        const key=ownKey(book,url,item.raw), memoryKey=checkedKey(book,url,item.raw);
        if(memory.has(memoryKey))return cache&&key?'persistent':'session';
        // file:// media resolve through native elements even when local fetch is unavailable.
        if(url.startsWith('file:')&&!item.meta.sha256&&item.meta.bytes===undefined){await loadLocal(url,item.type,signal);return 'local';}
        let blob=null;
        if(cache&&key) {
          const stored=await cache.match(key);
          if(stored) {
            try {blob=await stored.blob();await checkBlob(blob,item.meta);}
            catch {blob=null;await cache.delete(key);}
          }
        }
        if(!blob) {
          const response=await fetch(url,{signal,cache:'no-cache'});
          if(!response.ok||response.status===206)throw Error('下载失败（'+response.status+'）');
          blob=await response.blob();assertActive(signal);
          if(!blob.size||/^(text\/html|application\/(json|xml))/i.test(blob.type))throw Error('返回内容不是媒体文件');
          await checkBlob(blob,item.meta);
          if(cache&&key){assertActive(signal);await cache.put(key,new Response(blob));}
        }
        assertActive(signal);
        if(!url.startsWith('data:')) {
          putMemory(book,url,item.raw,blob);
        }
        return url.startsWith('data:')?'local':cache&&key?'persistent':'session';
      }catch(error){if(signal.aborted)throw error;lastError=error;}
    }
    throw lastError||Error('未设置素材地址');
  }
  async function restore(ctx) {
    const version=++ticket, cache=await getCache();
    if(!cache||version!==ticket)return;
    let changed=false;
    for(const item of assets(ctx)) {
      for(const url of routes(ctx.book,item.raw)) {
        const key=ownKey(ctx.book,url,item.raw);
        if(!key||memory.has(checkedKey(ctx.book,url,item.raw)))continue;
        try {
          const stored=await cache.match(key);
          if(!stored)continue;
          const blob=await stored.blob();
          await checkBlob(blob,item.meta);
          if(version!==ticket)return;
          putMemory(ctx.book,url,item.raw,blob);changed=true;
        }catch{}
      }
    }
    if(changed&&version===ticket)state?.adapters.onRouteChange?.();
  }
  async function run() {
    if(!state||job)return;
    const {ctx}=state, toLoad=assets(ctx).filter(a=>a.type==='image'||fields.includeAudio&&a.type==='audio');
    if(!toLoad.length)return;
    const controller=new AbortController(), current={controller,done:0,total:toLoad.length,errors:[],session:0,running:true,stopped:false};
    job=summary=current;preloadOpen=false;refreshUI();
    let next=0;
    const cache=await getCache();
    async function worker() {
      while(!controller.signal.aborted&&next<toLoad.length){
        const item=toLoad[next++], task=new AbortController();
        const cancel=()=>task.abort();controller.signal.addEventListener('abort',cancel,{once:true});
        const timeout=setTimeout(()=>task.abort(),30000);
        try {if(await loadAsset(ctx.book,item,task.signal,cache)==='session')current.session++;}
        catch(e){if(!controller.signal.aborted)current.errors.push({name:shortName(item.raw),error:task.signal.aborted?'超时':e.message});}
        finally {clearTimeout(timeout);controller.signal.removeEventListener('abort',cancel);}
        if(!controller.signal.aborted)current.done++;
        if(job===current)updateProgress();
      }
    }
    await Promise.all(Array.from({length:Math.min(3,toLoad.length)},worker));
    current.running=false;current.stopped=controller.signal.aborted;
    if(job===current){job=null;refreshUI();}
  }
  function shortName(value) {
    if(value.startsWith('data:'))return '内嵌素材';
    try{return decodeURIComponent(new URL(value,document.baseURI).pathname.split('/').at(-1))||'素材';}
    catch{return '素材';}
  }
  function setRoute(route) {
    if(route===fields.route)return;
    job?.controller.abort();job=summary=null;fields.route=route;save();
    if(state){restore(state.ctx);state.adapters.onRouteChange?.();}
  }
  function volume(value) {
    if(!state)return;
    const next=Math.max(0,Math.min(1,Number(value)));
    state.adapters.setVolume(next);updatePlayer();
  }
  function audioLabel() {
    const prefs=state.prefs;
    if(playerState.paused)return '演出已暂停';
    if(playerState.silent)return '本次演出静音';
    if(!prefs.sound)return '声音已关闭';
    if(prefs.soundMuted)return '已静音';
    const voiceOn = state.ctx.chapter.movie && prefs.voiceEnabled && prefs.voiceVolume > 0;
    if(!prefs.volume || (!prefs.musicEnabled && !prefs.effectsEnabled))
      return voiceOn ? '仅人物配音有声' : '声音已关闭';
    if(prefs.musicEnabled===false)return '背景音乐已暂停 · 音效已开启';
    if(playerState.error)return '背景音乐暂时无法播放';
    if(!playerState.hasMusic)return prefs.effectsEnabled===false?'没有背景音乐 · 音效已关闭':'没有背景音乐 · 音效已开启';
    return playerState.playing ? (state.prefs.volume===0?'正在播放 · 已静音':'正在播放') : '正在载入音乐…';
  }
  function updatePlayer() {
    if(!state?.host)return;
    const host=state.host,prefs=state.prefs, play=host.querySelector('.mp-play'), mute=host.querySelector('.mp-mute');
    if(!play)return;
    const originalNotice=host.querySelector('.mp-original-voice');
    if(originalNotice){
      const current=state.ctx.lines[state.ctx.index];
      const active=current?.audioEvents?.some(c=>c.originalLanguage==='ja');
      originalNotice.hidden=!active;
      originalNotice.textContent=active?'本句配音：原版日语'+(prefs.useOriginalVoice?'':'（未启用）'):'';
    }
    const sound=host.querySelector('.ss-sound-toggle');
    if(sound){
      sound.textContent=window.PGRSoundPrompt?.isBlocked?.()?'重试声音':prefs.sound?'声音已开':'声音已关';
      sound.setAttribute('aria-pressed',String(!!prefs.sound));
    }
    const music=!!prefs.sound && prefs.musicEnabled!==false, effects=!!prefs.sound && prefs.effectsEnabled!==false;
    play.textContent=music?'暂停背景音乐':'播放背景音乐';play.setAttribute('aria-pressed',String(music));
    const effectsButton=host.querySelector('.mp-effects');
    effectsButton.textContent=effects?'关闭音效':'开启音效';effectsButton.setAttribute('aria-pressed',String(effects));
    mute.textContent=prefs.soundMuted?'取消静音':'静音';mute.setAttribute('aria-pressed',String(prefs.soundMuted));
    host.querySelector('.mp-slider').value=String(prefs.volume);
    host.querySelector('.mp-level').textContent=Math.round(prefs.volume*100)+'%';
    host.querySelector('.mp-track').textContent=playerState.hasMusic?(playerState.performance?'当前分镜音乐':'当前场景音乐'):'此处无背景音乐';
    host.querySelector('.mp-status').textContent=audioLabel();
  }
  function updateProgress() {
    if(!state||!summary)return;
    const resources=state.resources;
    const label=resources.querySelector('.mp-preload summary'), status=resources.querySelector('.mp-progress');
    if(!label||!status)return;
    const good=summary.done-summary.errors.length;
    label.textContent=summary.running?'预加载 '+good+'/'+summary.total:summary.stopped?'预加载已停止':summary.errors.length?'预加载 '+good+'/'+summary.total:'本章已预加载';
    status.textContent=(summary.stopped?'已停止 · ':'')+'已准备 '+good+' / '+summary.total+(summary.errors.length?'，失败 '+summary.errors.length+' 项':'')+(summary.session?'；'+summary.session+' 项仅在本次打开期间保留':'');
  }
  function refreshUI() {
    if(!state)return;
    const {host,resources,ctx,prefs,adapters}=state;
    host.replaceChildren();resources.replaceChildren();
    const route=element('label','mp-route','图片线路 '), noAlternate=!mappings(ctx.book).alternate.size;
    const routesSelect=PGRUI.select([['auto','自动'],['primary','线路一 · 主源'],['alternate','线路二 · 备用',{disabled:noAlternate}]],
      fields.route==='alternate'&&noAlternate?'auto':fields.route,null,{label:'图片线路',size:'sm'});
    routesSelect.onchange=()=>setRoute(routesSelect.value);route.append(routesSelect);
    const player=element('details','mp-player');player.open=playerOpen;player.ontoggle=()=>{if(player.isConnected)playerOpen=player.open;};
    // The player stays a native <details> popover (stage-settings.js and reader-toolbar.js open and close it); its summary is a Button.
    const ps=PGRUI.asButton(element('summary','','音频播放器'),'ghost','sm'), playerBody=element('div','mp-card');
    function toggle(key) {
      const next=!(prefs.sound && prefs[key]!==false);
      if(adapters.setChannel)adapters.setChannel(key,next);else adapters.setSound(next);
      updatePlayer();
    }
    const play=button('',()=>toggle('musicEnabled'));play.classList.add('mp-play');
    const effects=button('',()=>toggle('effectsEnabled'));effects.classList.add('mp-effects');
    const track=element('strong','mp-track'), status=element('span','mp-status');status.setAttribute('role','status');
    const mute=button('',()=>{
      adapters.setMuted(!prefs.soundMuted);
      updatePlayer();
    });mute.classList.add('mp-mute');
    const slider=PGRUI.slider(0,1,.05,prefs.volume,null,null,{cls:'mp-slider'});
    slider.setAttribute('aria-label',ctx.chapter.movie?'音乐与音效音量':'图文音量');slider.oninput=()=>volume(slider.value);
    const level=element('output','mp-level'),row=element('div','mp-volume');row.append(slider,level);
    playerBody.append(track,status,play,effects,mute);
    if(ctx.chapter.movie) {
      const mixLabel=element('label','mp-volume','音乐与音效');
      mixLabel.append(slider,level);
      const voiceLabel=element('label','mp-volume','人物配音');
      const voice=PGRUI.slider(0,1,.01,prefs.voiceVolume,null,null,{cls:'mp-slider'}), percent=element('output','mp-level');
      voice.setAttribute('aria-label','人物配音音量');
      function showVoiceLevel() {
        const value=Math.round(prefs.voiceVolume*100)+'%';
        percent.textContent=value;
        voice.setAttribute('aria-valuetext',value);
      }
      voice.value=prefs.voiceVolume;
      showVoiceLevel();
      voice.oninput=()=>{
        adapters.setVoiceVolume(voice.valueAsNumber);
        showVoiceLevel();
        updatePlayer();
      };
      voiceLabel.append(voice,percent);
      const original=PGRUI.switchControl(!!prefs.useOriginalVoice,null,{label:'无中文配音时播放原版日语'});
      original.onchange=e=>{if(e.target!==original)return;adapters.setOriginalVoice(original.checked);updatePlayer();};
      const allow=element('label','mp-original-option');allow.append(original,' 无中文配音时播放原版日语');
      // The text toggles the switch, as it did the checkbox it labelled.
      allow.addEventListener('click',e=>{if(!original.contains(e.target)){e.preventDefault();original.click();}});
      const notice=element('span','mp-original-voice');
      playerBody.append(mixLabel,voiceLabel,allow,notice);
    } else {
      playerBody.append(row);
    }
    player.append(ps,playerBody);
    const pre=element('details','mp-preload');pre.open=preloadOpen;
    const title=PGRUI.asButton(element('summary','','预加载'),'outline','sm'),card=element('div','mp-card');
    card.append(element('p','','提前准备本章素材，加载期间可继续阅读。'));
    const list=assets(ctx),filtered=list.filter(a=>a.type==='image'||fields.includeAudio&&a.type==='audio');
    const fieldset=element('fieldset'),legend=element('legend','','资源类型');fieldset.append(legend);
    const kind=PGRUI.radioGroup([['images','仅图片'],['audio','图片＋音频']],fields.includeAudio?'audio':'images',
      v=>{fields.includeAudio=v==='audio';summary=null;preloadOpen=true;save();refreshUI();},{label:'资源类型',disabled:!!job});
    fieldset.append(kind);
    card.append(fieldset);
    const estimate=element('p','mp-estimate');
    function showSize() {
      const bytes=filtered.reduce((n,r)=>n+(r.size||0),0), unknown=filtered.filter(r=>r.size===undefined).length;
      estimate.textContent=filtered.length+' 项 · '+(unknown?(bytes?sizeLabel(bytes)+'，':'')+unknown+' 项大小未知':sizeLabel(bytes));
    }
    showSize();card.append(estimate);
    pre.ontoggle=()=>{
      if(!pre.isConnected)return;preloadOpen=pre.open;if(!pre.open)return;
      const unknown=filtered.filter(r=>r.size===undefined&&!r.measuring);
      let index=0;
      async function measure() {
        while(index<unknown.length && pre.isConnected&&pre.open){
          const item=unknown[index++],url=routes(ctx.book,item.raw)[0];if(!/^https?:/.test(url))continue;
          item.measuring=true;
          try {
            const response=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(3500)});
            const length=response.headers.get('content-length');
            if(response.ok&&length!==null&&Number.isSafeInteger(Number(length))&&Number(length)>0)item.size=Number(length);
          }catch{}finally{item.measuring=false;}
          if(pre.isConnected)showSize();
        }
      }
      void Promise.all(Array.from({length:Math.min(3,unknown.length)},measure));
    };
    const start=button(job?'停止预加载':summary?.errors.length?'重试预加载':'开始预加载',()=>{if(job)job.controller.abort();else void run();});
    start.disabled=!job&&!filtered.length;card.append(start);
    const progress=element('p','rs-stage-preload-progress mp-progress');progress.setAttribute('role','status');card.append(progress);
    if(summary?.errors.length) {
      const fail=element('ul','mp-errors');
      for(const rec of summary.errors)fail.append(element('li','',rec.name+' · '+rec.error));
      card.append(fail);
    }
    pre.append(title,card);
    ps.textContent='音量';ps.setAttribute('aria-label','音频播放器');
    const sound=button('',()=>{
      adapters.setSound(window.PGRSoundPrompt?.isBlocked?.() || !prefs.sound);
      updatePlayer();
    });
    sound.classList.add('ss-sound-toggle');sound.setAttribute('aria-label','声音总开关');
    playerBody.prepend(sound);host.append(player);resources.append(route,pre);updateProgress();updatePlayer();
    for(const details of [pre,player])details.onkeydown=e=>{if(e.key==='Escape'&&details.open){e.stopPropagation();details.open=false;details.querySelector('summary').focus();}};
  }
  function mount(host,ctx,prefs,adapters) {
    const changed=state?.ctx.book!==ctx.book||state?.ctx.chapter!==ctx.chapter;
    const resources=host.closest('.ss-bar')?.querySelector('#ss-panel-resources')||host;
    state={host,resources,ctx,prefs,adapters};
    if(changed){job?.controller.abort();job=summary=null;preloadOpen=false;void restore(ctx);}
    refreshUI();
  }
  function audioState(value){playerState={...playerState,...value};updatePlayer();}
  function stop(){ticket++;job?.controller.abort();job=summary=state=null;playerState={};preloadOpen=playerOpen=false;}
  window.addEventListener('pagehide',()=>{stop();for(const url of memory.values())URL.revokeObjectURL(url);memory.clear();});
  window.ReaderMediaParity={mount,stop,source,fallback,attach,audioState};
})();
