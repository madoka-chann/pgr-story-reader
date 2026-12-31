(() => {
  'use strict';
  const states=new WeakMap();
  function make(tag,cls,text) {
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    return el;
  }
  // shadcn ghost Buttons (PGRUI), like the toolbar row they sit in (reader-toolbar.js).
  function button(text,cls) {
    return PGRUI.button(text,null,{variant:'ghost',size:'sm',cls});
  }
  // Select lists are portalled to body: a press in one belongs to the control that opened it.
  const popup='[data-slot=select-content]';
  function close(stage,returnFocus) {
    const state=states.get(stage);
    if(!state?.open)return;
    state.open=false;
    const panel=stage.querySelector('.ss-panel');
    if(panel)panel.hidden=true;
    const trigger=stage.querySelector('.ss-trigger');
    trigger?.setAttribute('aria-expanded','false');
    if(returnFocus)trigger?.focus({preventScroll:true});
  }
  const touchLayout=matchMedia('(any-pointer:coarse), (max-width:760px)');
  const narrow=matchMedia('(max-width:480px)');
  function placeNavigation(stage){
    if(!stage?.classList.contains('rs-stage-illustrated'))return;
    const nav=stage.querySelector('.rs-stage-nav'),play=stage.querySelector('#ss-panel-play');
    if(!nav||!play)return;
    // Move the actual controls, including the live counter and slider. The reading
    // guide measures only a direct, sticky footer, so it can use all freed space.
    const focused=document.body.classList.contains('focus');
    const compact=focused||touchLayout.matches;
    if(compact&&nav.parentElement!==play)play.prepend(nav);
    if(!compact&&nav.parentElement!==stage)stage.querySelector('.rs-stage-body').after(nav);
    const options=stage.querySelector('.rt-mode-options');
    const overflow=stage.querySelector('.ss-display-options');
    if(!overflow||!options)return;
    const destination=focused&&narrow.matches?overflow:options;
    for(const control of stage.querySelectorAll('[data-rt-option]')){
      if(control.parentElement!==destination)destination.append(control);
    }
  }
  const reposition=()=>placeNavigation(document.querySelector('#reading > .rs-stage-illustrated'));
  for(const query of [touchLayout,narrow])query.addEventListener('change',reposition);
  function closeText(bar,restore){
    const panel=bar?.querySelector('.ss-text-panel');
    if(!panel||panel.hidden)return;
    panel.hidden=true;
    const entry=bar.querySelector('[data-rt-text]');
    entry.setAttribute('aria-expanded','false');
    if(restore)entry.focus({preventScroll:true});
  }
  function textTools(stage,bar,ctx){
    const entry=button('Aa','rt-text');
    entry.dataset.rtText='';entry.title='文字设置';
    entry.setAttribute('aria-label',entry.title);entry.setAttribute('aria-expanded','false');
    entry.setAttribute('aria-controls','ss-text-panel');
    const panel=make('section','ss-text-panel');
    panel.id='ss-text-panel';panel.hidden=true;panel.setAttribute('aria-label',entry.title);
    const head=make('header','ss-heading');
    const all=button('阅读设置','ss-reading');
    all.onclick=()=>{closeText(bar,true);document.querySelector('.top [data-action=settings]')?.click()};
    const dismiss=PGRUI.iconButton('x','关闭文字设置',()=>closeText(bar,true),{size:'icon-sm',cls:'ss-dismiss'});
    head.append(make('strong','','文字设置'),all,dismiss);panel.append(head);
    entry.onclick=()=>{
      if(!panel.hidden){closeText(bar,true);return}
      close(stage,false);window.PGRReaderToolbar.dismiss(bar);
      panel.replaceChildren(head);
      PGRReadingSettings.quick(panel,ctx.settings,ctx.onSettingsChange);
      fit(bar);panel.hidden=false;entry.setAttribute('aria-expanded','true');
      panel.querySelector('.pr-step:enabled')?.focus({preventScroll:true});
    };
    panel.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeText(bar,true)}
    };
    bar.querySelector('.rt-mode-options').prepend(entry);
    bar.append(panel);
  }
  function mount(stage,bar,ctx,transport,display,media,sceneSettings) {
    const contextKey=[ctx.mode,ctx.book.id,ctx.chapter.id].join('/');
    let state=states.get(stage);
    if(!state || state.key!==contextKey){
      state={key:contextKey,open:false,tab:'view'};
      states.set(stage,state);
    }
    bar.classList.add('ss-bar');
    const primary=make('div','ss-primary');
    const cinema=bar.querySelector('.pgr-cinema-tools');
    const viewActions=make('div','ss-actions'),playActions=make('div','ss-actions');
    let fullscreen=null;
    if(cinema){
      for(const action of Array.from(cinema.children)){
        // The shared navigation is mounted once by the toolbar.
        if(action.matches('[data-immersion]'))fullscreen=action;
        else viewActions.append(action);
      }
      cinema.remove();
    }
    const playback=transport.querySelector('pgr-select[aria-label="台词播放方式"]');
    for(const control of Array.from(transport.children)){
      if(playback && control.contains(playback))continue;
      if(control.querySelector('[aria-label="剧场缩放"]'))viewActions.append(control);
      else playActions.append(control);
    }
    transport.remove();
    sceneSettings.className='ss-fields';
    const trigger=button(ctx.mode==='theater'?'剧场设置':'场景设置','rs-stage-btn ss-trigger');
    trigger.dataset.ssTrigger='';
    trigger.setAttribute('aria-label',trigger.textContent);
    trigger.title=trigger.textContent;
    trigger.textContent='设置';
    trigger.setAttribute('aria-controls','pgr-stage-settings');
    trigger.setAttribute('aria-expanded',String(state.open));
    const panel=make('section','ss-panel');
    panel.id='pgr-stage-settings';panel.hidden=!state.open;
    panel.setAttribute('aria-label',trigger.title);
    const heading=make('header','ss-heading');
    const dismiss=PGRUI.iconButton('x','关闭设置',null,{size:'icon-sm',cls:'ss-dismiss'});
    const read=button('阅读设置','ss-reading');
    read.onclick=()=>{
      close(stage,true);
      document.querySelector('.top [data-action=settings]')?.click();
    };
    heading.append(make('strong','',trigger.title),read,dismiss);
    const tabs=make('div','ss-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','设置分类');
    panel.append(heading,tabs);
    const views=new Map(),buttons=new Map();
    const entries=[['view','画面'],['play','播放'],['resources','资源']];
    function activate(key,focus){
      state.tab=key;
      for(const [id,tab] of buttons){
        const selected=id===key;
        tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
        views.get(id).hidden=!selected;
      }
      if(focus)buttons.get(key).focus({preventScroll:true});
    }
    for(const [key,title] of entries){
      const tab=button(title,'ss-tab'),part=make('div','ss-tab-content');
      tab.id='ss-tab-'+key;part.id='ss-panel-'+key;
      tab.setAttribute('role','tab');tab.setAttribute('aria-controls',part.id);
      part.setAttribute('role','tabpanel');part.setAttribute('aria-labelledby',tab.id);
      tab.onclick=()=>activate(key,false);
      tab.onkeydown=e=>{
        const i=entries.findIndex(([id])=>id===key);
        const dest={ArrowRight:(i+1)%entries.length,ArrowLeft:(i+entries.length-1)%entries.length,Home:0,End:entries.length-1}[e.key];
        if(dest==null)return;
        e.preventDefault();e.stopPropagation();activate(entries[dest][0],true);
      };
      tabs.append(tab);panel.append(part);views.set(key,part);buttons.set(key,tab);
    }
    // IllustratedParity adds pin/zoom controls to the last rs-stage-toolset.
    const view=views.get('view');
    if(ctx.mode==='illustrated')view.append(make('div','ss-display-options'));
    view.append(viewActions,display,sceneSettings);
    if(ctx.mode==='theater'){
      // Scene actions share one row. Keep the type control above display switches.
      const actions=make('div','ss-scene-actions');
      actions.append(display,...sceneSettings.querySelectorAll(':scope > button'));
      view.append(actions);
    }
    if(viewActions.querySelector('[data-browser-fullscreen]')){
      const note=make('div','ss-native-note');note.setAttribute('role','status');viewActions.append(note);
    }
    const checks=[...sceneSettings.querySelectorAll('.rs-stage-check')];
    if(checks.length){
      const toggles=make('div','ss-switches');
      checks[0].before(toggles);toggles.append(...checks);
    }
    // Keep chapter navigation separate from dialogue and battle decisions.
    if(ctx.mode==='theater' && ctx.onNextChapter){
      const next=button('跳到下一节','rs-stage-btn');
      next.onclick=()=>{close(stage,false);ctx.onNextChapter()};
      playActions.append(next);
    }
    if(ctx.mode==='illustrated' && ctx.lines.length){
      const locate=button('本节定位','raven-play-locate');
      locate.setAttribute('aria-haspopup','dialog');
      locate.onclick=()=>{close(stage,true);window.PGRReaderRail.openLocator();};
      playActions.prepend(locate);
    }
    views.get('play').append(playActions);
    activate(state.tab,false);
    if(state.open&&state.scrollTop){
      const current=views.get(state.tab);
      queueMicrotask(()=>{if(current.isConnected)current.scrollTop=state.scrollTop});
    }
    trigger.onclick=()=>{
      if(state.open){close(stage,true);return;}
      closeText(bar,false);window.PGRReaderToolbar.dismiss(bar);
      fit(bar);state.open=true;panel.hidden=false;trigger.setAttribute('aria-expanded','true');
      buttons.get(state.tab).focus({preventScroll:true});
    };
    dismiss.onclick=()=>close(stage,true);
    panel.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(stage,true);}
    };
    window.PGRReaderToolbar.mount(primary,ctx.mode,playback,media,trigger,fullscreen);
    bar.replaceChildren(primary,panel);
    if(ctx.mode==='illustrated'){
      textTools(stage,bar,ctx);
      window.PGRReaderRail.mountMeter(bar);
    }
    window.PGRReaderToolbar.wire(bar);
    if(state.open)queueMicrotask(()=>fit(bar));
    bar.addEventListener('toggle',e=>{if(e.target.matches('.mp-player[open]'))fit(bar)},true);
  }
  function rememberFocus(stage){
    const state=states.get(stage),current=document.activeElement;
    // 舞台重画前把 className 覆写掉了；补回 pgr-immersive，免得后面 replaceChildren 移走获焦的选项键时触发样式重算、重播淡入闪屏。
    if(state&&document.body.classList.contains('pgr-cinema')&&stage.classList.contains('rs-stage-theater'))stage.classList.add('pgr-immersive');
    fittedBar=null;
    window.PGRReaderToolbar.beforeRender(stage);
    if(!state)return;
    state.focus=null;
    // Reading scrollTop after moving the toolbar forces layout of the outgoing scene.
    state.scrollTop=state.open ? stage.querySelector('.ss-tab-content:not([hidden])')?.scrollTop||0 : 0;
    if(!stage.contains(current)||!current.closest('.ss-panel,.ss-trigger'))return;
    state.focus={tag:current.tagName,name:current.getAttribute('aria-label')||current.labels?.[0]?.textContent||current.textContent};
  }
  function restoreFocus(stage){
    const state=states.get(stage);
    if(!state?.focus)return false;
    const {tag,name}=state.focus;state.focus=null;
    const el=Array.from(stage.querySelectorAll('.ss-panel :is(button,input,select,summary,[data-pgr-focus]),.ss-trigger')).find(node=>
      node.tagName===tag && node.getClientRects().length && (node.getAttribute('aria-label')||node.labels?.[0]?.textContent||node.textContent)===name);
    if(el)el.focus({preventScroll:true});
    return !!el;
  }
  document.addEventListener('pointerdown',event=>{
    const quick=document.querySelector('.ss-text-panel:not([hidden])');
    if(quick&&!event.target.closest('.ss-text-panel,[data-rt-text],dialog,[role=dialog],'+popup))closeText(quick.closest('.ss-bar'),false);
    const panel=document.querySelector('.ss-panel:not([hidden])');
    if(panel && !event.target.closest('.ss-panel,.ss-trigger,dialog,[role=dialog],'+popup))close(panel.closest('.rs-stage'),false);
    const sound=document.querySelector('.ss-bar .mp-player[open]');
    if(sound && !sound.contains(event.target) && !event.target.closest('dialog,[role=dialog],'+popup))sound.open=false;
  },true);
  // The bar may begin partway down a page, before it becomes sticky. Cap
  // open panels at the actual remaining height, including when the user rotates.
  let fittedBar=null;
  function fit(bar){
    if(!bar?.isConnected)return;
    fittedBar=bar;
    const bottom=bar.getBoundingClientRect().bottom;
    bar.style.setProperty('--ss-start',Math.ceil(bottom+4)+'px');
  }
  let resizeFrame=0;
  function fitOpen(){
    if(resizeFrame||!fittedBar)return;
    resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=0;
      if(!fittedBar?.isConnected||!fittedBar.querySelector('.ss-panel:not([hidden]),.ss-text-panel:not([hidden]),.mp-player[open]')){
        fittedBar=null;return;
      }
      fit(fittedBar);
    });
  }
  addEventListener('resize',fitOpen,{passive:true});
  addEventListener('scroll',fitOpen,{passive:true});
  function reset(stage){
    fittedBar=null;
    window.PGRReaderToolbar.reset(stage);
    states.delete(stage);
  }
  window.PGRStageSettings={mount,rememberFocus,restoreFocus,reset,close,closeText,placeNavigation};
})();
