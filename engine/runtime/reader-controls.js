(() => {
  'use strict';
  const actions = [
    ['back','上一句','ArrowLeft'],['forward','下一句','ArrowRight'],
    ['up','上一项回应','ArrowUp'],['down','下一项回应','ArrowDown'],['confirm','继续 / 确认回应','Enter']
  ];
  const defaults = Object.fromEntries(actions.map(([id,,key])=>[id,key]));
  const displayKey=key=>({ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Enter:'Enter',Space:'空格'}[key]||key.replace(/^Key|^Digit/,''));
  let bindings={...defaults}, immersive=true;
  try {
    const stored=JSON.parse(localStorage.getItem('pgr-theater-keys')||'null');
    if(stored&&actions.every(([id])=>typeof stored[id]==='string')&&new Set(Object.values(stored)).size===actions.length)bindings=stored;
    immersive=localStorage.getItem('pgr-theater-immersive')!=='off';
  }catch{}
  const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
  // The reader's own buttons are shadcn Buttons (PGRUI); the dialogue box's 上一句 keeps the game's look.
  const action=(text,onclick,opts={})=>PGRUI.button(text,onclick||null,{variant:'ghost',size:'sm',...opts});
  function persist(name,value){try{localStorage.setItem(name,value)}catch{}}
  function shortcuts(ctx){
    PGRStageSettings.close(document.querySelector('#reading > .rs-stage'),true);
    const panel=ctx.openDialog('剧场快捷键');
    const hint=make('p','点击要修改的按键，再按下新的键。数字 1–9 可直接选择对应的回应。');
    const status=make('p');status.setAttribute('role','status');
    const controls=new Map();let recording=null;
    const refresh=()=>{for(const [id,b] of controls){b.textContent=recording===id?'等待按键…':displayKey(bindings[id]);b.setAttribute('aria-pressed',String(recording===id))}};
    panel.append(hint);
    for(const [id,label] of actions){
      const row=make('div',null,'pgr-key-row'),b=action('',null,{variant:'outline',label:'设置'+label+'快捷键'});
      controls.set(id,b);b.onclick=()=>{recording=id;status.textContent='';refresh()};b.onkeydown=e=>{
        if(recording!==id)return;
        e.preventDefault();e.stopPropagation();
        if(e.key==='Escape'){recording=null;refresh();return}
        if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!/^(Arrow(Left|Right|Up|Down)|Enter|Space|Key[A-Z]|Digit0|Home|End|PageUp|PageDown)$/.test(e.code)){
          status.textContent='请选择方向键、字母、空格、Enter、Home、End 或翻页键。';return;
        }
        if(actions.some(([other])=>other!==id&&bindings[other]===e.code)){status.textContent='这个键已有操作，请先调整另一项。';return}
        bindings[id]=e.code;persist('pgr-theater-keys',JSON.stringify(bindings));recording=null;status.textContent='已保存';refresh();
      };
      row.append(make('span',label),b);panel.append(row);
    }
    const reset=action('恢复默认按键',null,{variant:'outline',size:'default',icon:'rotate-ccw'});reset.onclick=()=>{bindings={...defaults};persist('pgr-theater-keys',JSON.stringify(bindings));recording=null;refresh();status.textContent='已恢复默认按键'};
    panel.append(status,reset);refresh();
  }
  function activeChoices(stage,ctx){
    const area=stage.querySelector('.rs-stage-speech')||stage.querySelector('[data-track-row="'+ctx.index+'"]');
    return Array.from(area?.querySelectorAll('.rs-stage-option')||[]);
  }
  function confirmOption(group,focused=document.activeElement){
    const option=focused?.closest?.('.rs-stage-option');
    if(option&&group.contains(option))return option;
    return group.querySelector('.rs-stage-option[aria-pressed=true]') ||
      group.querySelector('.rs-stage-option');
  }
  function keyboard(e,stage,ctx,move){
    if(ctx.mode!=='theater'||document.querySelector('pgr-dialog[open],dialog[open]')||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest?.('input,select,textarea,video,.pgr-film,pgr-select,pgr-slider,pgr-switch,pgr-checkbox,[contenteditable=true]'))return false;
    if(e.target!==document.body&&e.target!==document.documentElement&&!stage.contains(e.target))return false;
    const options=activeChoices(stage,ctx),at=options.indexOf(document.activeElement);
    if(e.code==='Escape'&&stage.classList.contains('pgr-immersive')){leaveImmersive(stage);e.preventDefault();return true}
    if(e.target.closest?.('.ss-bar,pgr-radio-group'))return false;
    const action=actions.find(([id])=>bindings[id]===(e.code||e.key))?.[0];
    if(!action&&!/^(Digit|Numpad)[1-9]$/.test(e.code))return false;
    if(action==='confirm' && document.activeElement?.closest('button,[role=button],a,summary') && at<0)return false;
    const film=stage.querySelector('.rs-stage-body .pgr-film video');
    if(action==='confirm' && film && !film.ended && !film.error && !options.length){
      e.preventDefault();if(!e.repeat)film.closest('.pgr-film').querySelector('.pgr-film-toggle').click();return true;
    }
    if(action==='back'||action==='forward'){
      e.preventDefault();if(!e.repeat)move(action==='forward'?1:-1);return true;
    }
    if(!options.length){
      if(action!=='confirm'||!stage.querySelector('.rs-stage-speech'))return false;
      e.preventDefault();if(!e.repeat)move(1,true);return true;
    }
    e.preventDefault();if(e.repeat)return true;
    if(action==='up'||action==='down')options[at<0?(action==='up'?options.length-1:0):(at+options.length+(action==='up'?-1:1))%options.length].focus({preventScroll:true});
    else if(action==='confirm')confirmOption(options[0].parentElement)?.click();
    else options[Number(e.code.slice(-1))-1]?.click();
    return true;
  }
  // Full page is always available. A browser may decline native fullscreen.
  const coarse=()=>matchMedia('(pointer:coarse)').matches;
  const shortLandscape=matchMedia('(orientation:landscape) and (max-height:540px)');
  // On a phone the windowed stage sits under five rows of page furniture, so 剧场 there is always 全屏:
  // choosing 剧场 enters it, and leaving it goes back to 图文. A tablet keeps the windowed stage.
  // innerWidth can temporarily include overflow from the previous wide layout
  // when an iPad window narrows. Use the CSS viewport for both detection and changes.
  const compactScreen=matchMedia('(pointer:coarse) and (max-width:540px),(pointer:coarse) and (max-height:540px)');
  const phone=()=>compactScreen.matches;
  // The tap that chose 剧场 is the user gesture real fullscreen needs; the stage is painted just after it.
  let theaterTap=0;
  document.addEventListener('click',e=>{
    // Only a tap that changes the mode paints a stage; one on 剧场 while in 剧场 must not mark a later repaint.
    const chosen=e.target.closest?.('[data-mode="theater"]');
    if(chosen&&chosen.getAttribute('aria-pressed')!=='true')theaterTap=performance.now();
  },true);
  function leaveImmersive(stage){
    if(!phone()){
      setImmersive(stage,false);
      if(focusOn())toggleFocus();
      return;
    }
    // The saved choice belongs to the wider screens, where 全屏 can be turned off; it is left as it is.
    setImmersive(stage,false,false);
    // 图文 first: putting its focus view away while still in 剧场 would paint the stage once more.
    document.querySelector('[data-mode="illustrated"]')?.click();
    if(focusOn())toggleFocus();
  }
  // Keep the page layout independent from a browser fullscreen session. A linked
  // session follows a touch gesture. A desktop browser session is independent.
  // PGRScreen also keeps a phone sideways while the immersive mode fills the screen.
  const outer=PGRScreen.page.document;
  const pageFull=()=>PGRScreen.full;
  const canRequest=()=>PGRScreen.canFull;
  let session=null,tipShown=false,tipTimer=0;
  function syncNative(){
    for(const button of document.querySelectorAll('[data-browser-fullscreen]')){
      button.textContent=pageFull()?'退出浏览器全屏':'浏览器全屏';
      button.setAttribute('aria-pressed',String(pageFull()));
      button.disabled=!!session?.pending||!!outer.fullscreenElement&&!pageFull();
    }
  }
  async function requestNative(kind){
    if(!canRequest()||session?.pending||outer.fullscreenElement&&!pageFull())return;
    if(!pageFull()){
      const request={kind,pending:true};
      session=request;syncNative();
      try{
        await PGRScreen.enter();
      }catch{
        if(session===request){
          session=null;syncNative();
          const note=document.querySelector('.ss-native-note');
          if(note)note.textContent='浏览器未允许全屏，仍可用工具栏的全屏阅读。';
        }
        return;
      }
      // The reader may have left the mode while permission was pending.
      if(session!==request){
        if(!session&&pageFull())PGRScreen.exit().catch(()=>{});
        return;
      }
      if(!pageFull())session=null;
      request.pending=false;syncNative();
    }
  }
  function leaveNative(all=false){
    if(!session||(!all&&session.kind!=='linked'))return;
    session=null;
    if(pageFull())PGRScreen.exit().catch(syncNative);
  }
  outer.addEventListener('fullscreenchange',()=>{
    syncNative();
    if(outer.fullscreenElement||!session||session.pending)return;
    const linked=session.kind==='linked';
    session=null;
    if(!linked)return;
    const stage=document.querySelector('.rs-stage.pgr-immersive');
    if(stage)leaveImmersive(stage);
    else if(focusOn())toggleFocus();
  });
  function browserButton(){
    const physical=action('浏览器全屏',null,{cls:'rs-stage-btn'});
    physical.dataset.browserFullscreen='';
    physical.onclick=()=>{
      if(pageFull()){
        if(session)leaveNative(true);
        else PGRScreen.exit().catch(syncNative);
      }else requestNative('browser');
    };
    queueMicrotask(syncNative);
    return physical;
  }
  function setMenu(stage,open){
    if(open)stage.dataset.pgrMenu='open';else delete stage.dataset.pgrMenu;
    stage.querySelector(':scope > .pgr-stage-menu')?.setAttribute('aria-expanded',String(open));
  }
  // The toolbar hides in a short landscape window; say once where it went, and again on each entry by tap.
  function announce(stage,again){
    if(tipShown&&!again)return;
    tipShown=true;stage.dataset.pgrTip='show';
    clearTimeout(tipTimer);tipTimer=setTimeout(()=>{delete stage.dataset.pgrTip},3200);
  }
  // A tap outside the shown toolbar only puts it away: it must not also advance the line or open a character.
  let putAway=0;
  document.addEventListener('pointerdown',e=>{
    putAway=0;
    const stage=document.querySelector('.rs-stage[data-pgr-menu=open]');
    const interactive=e.target.closest('a,button,summary,input,video,.pgr-sound-prompt,[role=button]');
    if(!interactive&&e.target.closest('.rs-stage-theater .rs-stage-body')&&
       document.querySelector('.rs-stage-theater .ss-bar :is(.ss-panel:not([hidden]),.mp-player[open],[data-rt-languages][aria-expanded=true])')){
      putAway=performance.now();
    }
    // A select list opened from the toolbar is portalled outside it (shadcn Select); a press there stays in the toolbar.
    if(stage&&!e.target.closest('.ss-bar,.pgr-stage-menu,dialog,[role=dialog],[data-slot=select-content]')){
      setMenu(stage,false);
      if(!e.target.closest('.pgr-sound-prompt'))putAway=performance.now();
    }
  },true);
  document.addEventListener('click',e=>{
    if(!putAway||performance.now()-putAway>700){putAway=0;return}
    putAway=0;e.preventDefault();e.stopPropagation();
  },true);
  // Closing a toolbar layer must not also step the story or leave fullscreen.
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||
       document.querySelector('pgr-dialog[open],dialog[open],[role=dialog]:not([hidden]),[data-slot=select-content]'))return;
    const stage=document.querySelector('#reading > .rs-stage'),bar=stage?.querySelector('.ss-bar');
    if(!bar)return;
    if(bar.querySelector('.ss-text-panel:not([hidden])'))PGRStageSettings.closeText(bar,true);
    else if(bar.querySelector('.ss-panel:not([hidden])'))PGRStageSettings.close(stage,true);
    else if(bar.querySelector('.mp-player[open],[data-rt-languages][aria-expanded=true]'))return;
    else if(stage.dataset.pgrMenu==='open'){
      setMenu(stage,false);stage.querySelector('.pgr-stage-menu')?.focus({preventScroll:true});
    }else if(stage.classList.contains('pgr-immersive')&&event.target.closest?.('.ss-bar,.pgr-stage-menu')){
      leaveImmersive(stage);
    }else return;
    event.preventDefault();event.stopPropagation();
  },true);
  shortLandscape.addEventListener('change',e=>{
    const stage=document.querySelector('.rs-stage.pgr-immersive');
    if(!stage)return;
    const panel=stage.querySelector('.ss-panel:not([hidden]),.mp-player[open]');
    setMenu(stage,e.matches&&Boolean(panel));if(e.matches&&!panel)announce(stage,true);
  });
  // Keep a page-only fallback for mobile browsers without the fullscreen API.
  const standalone=()=>PGRScreen.app;
  const barsStay=()=>coarse()&&!canRequest()&&!standalone();
  for(const name of ['apple-mobile-web-app-capable','mobile-web-app-capable']){
    if(document.querySelector('meta[name="'+name+'"]'))continue;
    const tag=document.createElement('meta');tag.name=name;tag.content='yes';document.head.append(tag);
  }
  // 全屏 runs to the edges of the screen, under the notch and the rounded corners; every other page keeps
  // the browser's safe margins, and so does a dialog opened over the stage.
  const viewport=document.querySelector('meta[name=viewport]'),viewportBase=viewport?.content||'';
  function cover(){
    if(!viewport)return;
    const on=Boolean(document.querySelector('.rs-stage.pgr-immersive'))&&!document.querySelector('pgr-dialog[open],dialog[open]');
    const content=on?viewportBase+', viewport-fit=cover':viewportBase;
    if(viewport.content!==content)viewport.content=content;
  }
  new MutationObserver(cover).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
  function homeGuide(ctx){
    const panel=ctx.openDialog('添加到主屏幕');
    panel.append(make('p','从主屏幕的图标打开文库时，没有浏览器的地址栏和工具栏，剧场全屏可以铺满整个屏幕。'));
    const steps=make('ol',null,'pgr-home-steps');
    const share=make('li');
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 256 256');icon.setAttribute('aria-hidden','true');
    // Phosphor Duotone “export”，和 icons.json 里的 share 相同。
    icon.innerHTML='<path opacity=".2" d="M208,104V216H48V104Z"/><path d="M216,112v96a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V112A16,16,0,0,1,56,96H80a8,8,0,0,1,0,16H56v96H200V112H176a8,8,0,0,1,0-16h24A16,16,0,0,1,216,112ZM93.66,69.66,120,43.31V136a8,8,0,0,0,16,0V43.31l26.34,26.35a8,8,0,0,0,11.32-11.32l-40-40a8,8,0,0,0-11.32,0l-40,40A8,8,0,0,0,93.66,69.66Z"/>';
    share.append('在 Safari 里点工具栏上的“分享”按钮 ',icon);
    steps.append(share,make('li','在列表里选“添加到主屏幕”。'),make('li','保持“作为网页 App 打开”开启，点“添加”。'));
    panel.append(steps,
      make('p','其他浏览器（如 Alook）在各自的菜单里找同名的一项。','pgr-home-note'),
      make('p','从图标打开时，阅读进度和书签与浏览器里的分开保存；电脑的局域网地址变了，需要重新添加一次。','pgr-home-note'));
  }
  // While 全屏 fills the page, the page keeps a stretch to scroll under the fixed stage (gray-raven.css).
  // 叠加 scrolls its lines with it: the page is as long as the list, wherever on the screen a finger or
  // the wheel moves it, and the list follows; the list's own moves (auto scroll, a step) move the page.
  // On a phone whose browser keeps its bars, 逐句 and 滚动 get a short stretch: a swipe up on the scene
  // puts the bars away, a swipe down brings them back.
  const portrait=matchMedia('(orientation:portrait)');
  let run=null;
  function fromList(){
    const view=run?.view;
    if(view===this&&Math.abs(window.scrollY-view.scrollTop)>1)window.scrollTo({top:view.scrollTop,behavior:'instant'});
  }
  function release(){
    if(!run)return;
    const back=run.back;run=null;
    document.body.classList.remove('pgr-runway');document.body.style.removeProperty('--pgr-runway');
    window.scrollTo({top:back,behavior:'instant'});
  }
  function runway(stage){
    const on=stage?.isConnected&&stage.classList.contains('pgr-immersive');
    const view=null;
    if(!view&&!(on&&barsStay()&&!outer.fullscreenElement)){release();return}
    const fresh=!run;
    if(fresh){run={back:window.scrollY};document.body.classList.add('pgr-runway')}
    run.stage=stage;
    document.body.style.setProperty('--pgr-runway',(view?Math.max(0,view.scrollHeight-view.clientHeight):160)+'px');
    if(run.view!==view){
      run.view?.removeEventListener('scroll',fromList);
      run.view=view;
      view?.addEventListener('scroll',fromList,{passive:true});
    }
    if(view){if(Math.abs(window.scrollY-view.scrollTop)>1)window.scrollTo({top:view.scrollTop,behavior:'instant'})}
    else if(fresh)window.scrollTo({top:0,behavior:'instant'});
  }
  addEventListener('scroll',()=>{
    const view=run?.view;
    if(!view?.isConnected)return;
    const y=Math.min(window.scrollY,view.scrollHeight-view.clientHeight);
    if(Math.abs(view.scrollTop-y)>1)view.scrollTop=y;
  },{passive:true});
  // A reader moving the page takes over from automatic scrolling, as a touch on the list itself does.
  for(const type of ['wheel','touchmove'])document.addEventListener(type,event=>{
    if(event.isTrusted&&run?.view?.isConnected&&!event.target.closest?.('pgr-dialog,dialog,[role=dialog],[data-slot=select-content],.ss-bar'))run.view.dispatchEvent(new Event('wheel'));
  },{capture:true,passive:true});
  const again=()=>{const stage=document.querySelector('.rs-stage.pgr-immersive')||run?.stage;if(stage)runway(stage)};
  addEventListener('resize',again,{passive:true});
  outer.addEventListener('fullscreenchange',again);
  // The stage can leave the page without a repaint of its toolbar (another section failing to open).
  const paper=document.getElementById('reading');
  if(paper)new MutationObserver(()=>{if(run&&!run.stage.isConnected){release();cover()}}).observe(paper,{childList:true});
  let chromeTipShown=false, chromeTimer=0;
  function setImmersive(stage,on,save=true,b=stage.querySelector('[data-immersion]'),tapped=false){
    if(save){immersive=on;persist('pgr-theater-immersive',on?'on':'off')}
    stage.classList.toggle('pgr-immersive',on);
    document.body.classList.toggle('pgr-cinema',on);
    if(b)label(b,on);
    cover();
    // The list or dialogue box is built after the toolbar, in the same pass.
    queueMicrotask(()=>runway(stage));
    if(!on){setMenu(stage,false);delete stage.dataset.pgrTip;delete stage.dataset.pgrChromeTip;leaveNative();return}
    if(tapped){
      if(coarse())requestNative('linked');
      if(shortLandscape.matches)announce(stage,true);
      if(barsStay()&&!chromeTipShown){
        chromeTipShown=true;stage.dataset.pgrChromeTip='show';
        clearTimeout(chromeTimer);chromeTimer=setTimeout(()=>{delete stage.dataset.pgrChromeTip},7000);
      }
    }
  }
  const extras=':scope > :is(.pgr-stage-menu,.pgr-stage-tip,.pgr-rotate-tip,.pgr-chrome-tip)';
  function stageExtras(stage,ctx){
    stage.querySelectorAll(extras).forEach(node=>node.remove());
    const menu=action('菜单',null,{cls:'pgr-stage-menu'});
    menu.setAttribute('aria-label','显示工具栏');menu.setAttribute('aria-expanded',String(stage.dataset.pgrMenu==='open'));
    menu.onclick=()=>setMenu(stage,stage.dataset.pgrMenu!=='open');
    const tip=make('div','点右上角“菜单”可打开工具栏、退出全屏','pgr-stage-tip');tip.setAttribute('role','status');
    stage.append(menu,tip);
    if(barsStay()){
      // Shown once, on the first 全屏 entered by a tap (setImmersive).
      const chrome=make('div',null,'pgr-chrome-tip');chrome.setAttribute('role','status');
      const how=action('添加到主屏幕',null,{variant:'outline'});
      how.onclick=()=>{delete stage.dataset.pgrChromeTip;homeGuide(ctx)};
      chrome.append(make('span','在画面上向上滑，可收起浏览器的工具栏。想完全去掉：'),how);
      stage.append(chrome);
    }
    let dismissed=false;try{dismissed=localStorage.getItem('pgr-rotate-tip')==='off'}catch{}
    if(dismissed)return;
    const rotate=make('div',null,'pgr-rotate-tip');rotate.setAttribute('role','note');
    rotate.append(make('span','横屏体验更佳'));
    if(canRequest()&&screen.orientation?.lock){
      const go=action('横屏全屏',null,{variant:'outline'});go.onclick=()=>requestNative('linked');rotate.append(go);
    }
    const close=PGRUI.iconButton('x','不再提示横屏',null,{size:'icon-sm'});
    close.onclick=()=>{persist('pgr-rotate-tip','off');rotate.remove()};
    rotate.append(close);stage.append(rotate);
  }
  // 逐句 in 全屏 has no line navigation on screen; a round button at the left of the dialogue box steps back,
  // opposite the arrow that steps forward. It presses the hidden 上一句, so stepping back stays in one place.
  function backButton(stage,ctx){
    const speech=stage.querySelector('.rs-stage-body > .rs-stage-speech');
    if(!speech||speech.querySelector(':scope > .pgr-stage-back'))return;
    const back=make('button',null,'pgr-stage-back');back.type='button';
    back.setAttribute('aria-label','上一句');back.title='上一句（'+displayKey(bindings.back)+'）';
    back.disabled=!(ctx.index>0);
    back.onclick=()=>stage.querySelector(':scope > .rs-stage-nav > button')?.click();
    speech.append(back);
  }
  // 图文 has the same 全屏 button in the same place. There it is the reader's focus view: the rail, the
  // breadcrumb row and the heading are put away, with navigation available under 播放.
  const focusOn=()=>document.body.classList.contains('focus');
  const toggleFocus=()=>window.PGRReaderFocus?window.PGRReaderFocus():document.getElementById('focusButton')?.click();
  function label(b,on){b.textContent=on?'退出全屏':'全屏';b.title=b.textContent;b.setAttribute('aria-label',b.textContent);b.setAttribute('aria-pressed',String(on))}
  function focusChanged(on){
    const stage=document.querySelector('#reading > .rs-stage');
    if(!on)leaveNative();
    if(!stage)return;
    PGRStageSettings.placeNavigation(stage);
    const button=stage.querySelector('[data-immersion]');
    if(button)label(button,on||stage.classList.contains('pgr-immersive'));
  }
  // Split view can cross the phone threshold without a scene repaint. Keep the
  // saved windowed tablet preference and restore it when the screen widens.
  compactScreen.addEventListener('change',()=>{
    const stage=document.querySelector('#reading > .rs-stage-theater');
    if(stage)setImmersive(stage,phone()||immersive||focusOn(),false);
  });
  function toolbar(stage,bar,ctx){
    const cluster=make('div',null,'rs-stage-toolset pgr-cinema-tools');
    const b=action(null,null,{cls:'rs-stage-btn'});b.dataset.immersion='';
    // On a phone whose browser keeps its bars: how to open the library from the home screen (设置 → 画面).
    const home=action('添加到主屏幕',null,{cls:'rs-stage-btn'});home.onclick=()=>homeGuide(ctx);
    if(canRequest()&&!coarse())cluster.append(browserButton());
    if(ctx.mode!=='theater'){
      stage.classList.remove('pgr-immersive');document.body.classList.remove('pgr-cinema');
      setMenu(stage,false);delete stage.dataset.pgrTip;delete stage.dataset.pgrChromeTip;delete stage.dataset.pgrTrack;
      stage.querySelectorAll(extras).forEach(node=>node.remove());
      release();cover();
      const on=focusOn();
      if(!on)leaveNative();
      label(b,on);
      b.onclick=()=>{if(!focusOn()&&coarse())requestNative('linked');toggleFocus()};
      if(barsStay())cluster.append(home);
      cluster.append(b);bar.prepend(cluster);
      return;
    }
    // Coming from 图文 with its 全屏 still on, this button leaves that one as well.
    b.onclick=()=>{
      const on=stage.classList.contains('pgr-immersive')||focusOn();
      if(on&&phone()){leaveImmersive(stage);return}
      setImmersive(stage,!on,true,b,true);
      if(on&&focusOn())toggleFocus();
    };
    if(window.PGRLocal?.hasSearch){
      const back=action('返回搜索结果',null,{cls:'rs-stage-btn'});
      back.onclick=()=>document.getElementById('backToResults')?.click() ?? ctx.tools?.('search',true);
      cluster.append(back);
    }
    cluster.append(b);
    if(barsStay())cluster.append(home);
    bar.prepend(cluster);
    const forced=phone(), full=true, tapped=forced&&theaterTap>0&&performance.now()-theaterTap<1500;
    theaterTap=0;
    setImmersive(stage,full,false,b,tapped);
    if(stage.dataset.pgrMenu==='open')queueMicrotask(()=>{
      if(stage.querySelector('.pgr-film'))setMenu(stage,false);
    });
    stageExtras(stage,ctx);
    if(full&&shortLandscape.matches)announce(stage,false);
    // The dialogue box is built after the toolbar, in the same pass; add to it once that pass is over.
    queueMicrotask(()=>backButton(stage,ctx));
  }
  function variant(data,lang){if(data?.[lang])return {value:data[lang],lang};const key=data?.zh?'zh':Object.keys(data||{}).find(k=>data[k]);return key?{value:data[key],lang:key}:null}
  // Marks in the game's text: phonetic annotations, outline, underline, dashed underline, strike and glossary links.
  // Nothing else is markup: characters do say things like <execute>. Never executable HTML.
  const MARKS=/<(?:(phonetic|link)=([^<>]+)|(o|ud|u|s)(?:=([^<>]*))?|\/(phonetic|link|o|ud|u|s))>/gi;
  const inkOf=value=>/^#?([\da-f]{8}|[\da-f]{6})$/i.exec(value||'')?.[1].replace(/^/,'#');
  function openMark(parent,tag,arg){
    if(tag==='phonetic'){
      const ruby=make('ruby',null,'pgr-phonetic'),base=make('span',null,'pgr-phonetic-base');
      ruby.append(base,make('rt',arg));parent.append(ruby);return base;
    }
    // The dialogue box has no glossary, so a linked word is an ordinary word here.
    if(tag==='link')return parent;
    const mark=make('span',null,'pgr-mark-'+tag),[ink,wide]=(arg||'').split('|');
    if(tag==='o'){
      mark.style.setProperty('--ink',inkOf(ink)||'#000');
      mark.style.setProperty('--wide',Math.min(4,Number(wide)||1)*.035+'em');
    }else if(inkOf(ink))mark.style.textDecorationColor=inkOf(ink);
    parent.append(mark);return mark;
  }
  function writeRubyText(parent,text,write=(target,value)=>target.append(document.createTextNode(value))){
    if(typeof text!=='string'||!text)return write(parent,text);
    const open=[{into:parent}];
    let offset=0;
    for(const match of text.matchAll(MARKS)){
      if(match.index>offset)write(open.at(-1).into,text.slice(offset,match.index));
      offset=match.index+match[0].length;
      const tag=(match[1]||match[3]||match[5]).toLowerCase();
      if(!match[5])open.push({tag,into:openMark(open.at(-1).into,tag,match[2]??match[4])});
      else{
        const at=open.findLastIndex(mark=>mark.tag===tag);
        if(at>0)open.length=at;
      }
    }
    if(offset<text.length)write(open.at(-1).into,text.slice(offset));
  }
  function value(parent,data,lang,opts){
    const item=variant(data,lang);if(!item)return;
    parent.lang=item.lang;if(item.lang!==lang){const badge=make('small',(window.ReaderContent?.languages[item.lang]||item.lang)+'原文','pgr-source-lang');parent.append(badge)}
    if(item.lang==='ja'&&opts.onLookup&&window.ReaderJapanese)ReaderJapanese.decorate(parent,item.value,opts);
    else writeRubyText(parent,item.value);
  }
  function optionButton(button,opt,line,ctx){
    button.dataset.choiceId=opt.id;
    button.replaceChildren();const primary=make('span');
    const options={movie:ctx.chapter.movie,line,onLookup:ctx.settings.lookup===false?null:ctx.onLookup,choice:true};
    value(primary,opt.label,ctx.lang,options);button.append(primary);
    if(ctx.secondLang&&ctx.showSecond&&opt.label?.[ctx.secondLang]&&opt.label[ctx.secondLang]!==variant(opt.label,ctx.lang)?.value){
      const secondary=make('small');value(secondary,opt.label,ctx.secondLang,options);button.append(secondary);
    }
  }
  function avatar(line){
    const name=line.speakers?.zh||line.speaker;if(!name)return;
    const cast=line.cast||[],matches=cast.filter(a=>!a.spine&&window.PGRArt?.roles?.[a.roleId]?.name===name);
    const slots=new Set(line.talkingSlots||[]);
    const actor=matches.find(a=>slots.has(a.slot))||(matches.length===1?matches[0]:null);
    const roles=window.PGRArt?.roles;
    // 每读一节，角色目录会多几位，名字对应的头像要重新数。
    if(avatar.roles!==roles){avatar.roles=roles;avatar.byName=new Map()}
    const ids=avatar.byName;
    if(!ids.size)for(const [id,r] of Object.entries(roles||{}))if(window.PGRAvatars?.[id]){const group=ids.get(r.name)||new Set();group.add(PGRAvatars[id]);ids.set(r.name,group)}
    const byName=ids.get(name);
    const file=window.PGRAvatars?.[actor?.roleId]||(byName?.size===1?[...byName][0]:null);
    if(!file)return;
    const img=make('img',null,'pgr-speaker-avatar');img.alt='';img.loading='lazy';img.src='art/reader-avatars/'+file;return img;
  }
  window.PGRReaderControls={shortcuts,keyboard,toolbar,focusChanged,optionButton,confirmOption,value,variant,writeRubyText,avatar,confirmLabel:()=>displayKey(bindings.confirm)};
})();
