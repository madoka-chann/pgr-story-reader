import { icon, mountLifeTree } from './life-tree-view.mjs';
import './key-face.mjs';
import { attachGameCovers, buildLifeTreeModel, findChapters } from './life-tree-data.mjs';
import { faceOf, forcesOf } from './life-tree-people.mjs';
import { closeMist, dropMist, mapReady, openMist } from './life-tree-gate.mjs';
import { followReadingOrder, inStoryOrder } from './reading-order.mjs';
import { crossDirectory } from './life-tree-cross.mjs';
import { passed } from './section-state.mjs';
import { placesIn } from './world-map.mjs';
import './person-thread.mjs';
import './site-music.mjs';
import './site-news.mjs';
import './panel-leave.mjs';

(() => {
  'use strict';
  if (window.ReaderStage) followReadingOrder();
  const artRoot = new URL('game-directory-art/', document.currentScript.src);
  const imageUrl = name => new URL(name, artRoot).href;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  function action(text, id, run, cls = '') {
    const b = el('button', cls, text);
    b.type = 'button'; b.dataset.gd = id; b.onclick = run;
    return b;
  }
  // A key of the bar: its picture and its name. The page's style decides which of them is seen.
  function tool(name,picture,id,run,cls=''){
    const b=action('',id,run,'gd-tool '+cls);b.title=name;b.append(icon(picture,20),el('span','',name));b.setAttribute('aria-label',name);
    return b;
  }
  const title = (entry, lang) => entry?.regionalNames?.[lang] || entry?.title || '';
  // The chapter whose map the reader entered through the mist, with the mist's colour. `open`: that map is on the page.
  // The way back uses it once.
  let gate = null;
  const pct = (count, total) => total ? Math.round(count / total * 100) : 0;
  const visited = (positions, b, ch) => Object.hasOwn(positions || {}, JSON.stringify([b.id, ch.id]));
  // `entries` names the sections of a story that has no book of its own.
  function readingOf(positions, book, entries) {
    if(entries){
      const at=entries.map(v=>positions?.[JSON.stringify([v.book,v.section])]), read=at.filter(Boolean).length, ended=at.filter(v=>v?.readToEnd===true).length;
      const confirmed=entries.length>0&&entries.every(v=>positions?.[JSON.stringify([v.book])]?.readConfirmed===true);
      return {read,ended,confirmed,complete:confirmed||(ended>0&&ended===entries.length),total:entries.length,percent:pct(read,entries.length)};
    }
    const sections = book?.chapters || [];
    const read = sections.reduce((n, ch) => n + Number(visited(positions, book, ch)), 0);
    const ended = sections.reduce((n,ch)=>n+Number(positions?.[JSON.stringify([book.id,ch.id])]?.readToEnd===true),0);
    const confirmed=positions?.[JSON.stringify([book?.id])]?.readConfirmed===true;
    return {read, ended, confirmed, complete:confirmed || (ended>0 && sections.every(ch=>passed(ch,positions?.[JSON.stringify([book.id,ch.id])]))), total: sections.length, percent: pct(read, sections.length)};
  }

  function open(ctx, classic) {
    const modules = window.PGRGameDirectoryData;
    if (!modules?.length) return classic(ctx);
    const home=ctx.home;
    const box=home?home.container():ctx.openDialog('剧情目录');
    const remember=(name,value)=>{
      if(!home)return value;
      if(!home.history.has(name))home.history.set(name,value);
      return home.history.get(name);
    };
    const shell = el('section', 'gd-shell');
    shell.setAttribute('aria-label', '剧情目录');
    box.append(shell);
    const books = new Map(ctx.books.map(b => [b.id, b]));
    const sideState=remember('side',{}),roleState=remember('roles',{}),treeState=remember('tree',{});
    let selectedCharacter, selectedSideItem, sideOrigin, sideFocus, returnSection, locations, stageList=false;
    let stageState=remember('stages',{});
    let activeTree = null;
    // What the page on screen needs to come back as the reader left it. Its entry in the history keeps it, so that it
    // also outlives a refresh. `held` is that of the page now opened again; `pressed` is what was last pressed on it.
    let held=home?.ui, stow=null, pressed=null;
    const keep=()=>{if(stow)home.remember(stow());};
    // The parts that name a button of this directory, and its place among those named alike.
    function spotOf(node){
      const selector=Object.entries(node.dataset).filter(([name])=>['gd','gdSection','originSection'].includes(name))
        .map(([name,value])=>'[data-'+name.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+CSS.escape(value)+'"]').join('');
      return [selector,[...shell.querySelectorAll(selector)].indexOf(node)];
    }
    const spot=([selector,index])=>shell.querySelectorAll(selector)[index];
    if(home){
      shell.addEventListener('click',e=>{const node=e.target.closest('[data-gd]:not(.gd-back)');if(node)pressed=spotOf(node);keep();},true);
      shell.addEventListener('scroll',keep,true);
      if(held?.stage)stageState[held.stage[0]]??=held.stage[1];
      if(held?.side)(sideState.maps??={})[held.side[0]]??=held.side[1];
      // A directory opened anew stands at what the reader reads next instead.
      if(held?.tree&&!home.loaded&&!treeState.selectedNodeId)Object.assign(treeState,held.tree);
      if(home.view==='roles'){
        if(held?.roles&&!Object.keys(roleState).length)Object.assign(roleState,held.roles);
        roleState.role=home.role??null;
      }
    }
    const stats = (book, entries) => readingOf(ctx.positions, book, entries);
    let view = 'tree', previous = 'tree', selectedBook, restoreFocus = null;
    if(home?.start)treeState.start=home.start;
    const dialog = box.closest('#dialog,dialog');
    function forgetTree() { activeTree?.dispose(); activeTree = null; }
    function dispose() {
      forgetTree(); document.removeEventListener('keydown', onPageKey); document.removeEventListener('pgr-read-marks', remarked); dialog?.removeEventListener('close', dispose);
      dialog?.removeEventListener('cancel', onCancel);
    }
    function onCancel(e) {
      if (!shell.isConnected) return dispose();
      if (view !== 'tree') { e.preventDefault(); back(); }
    }
    if(home)home.attach(dispose);
    // 在搜索里标了读过的章节，或撤销了一次标记，这一页重画。
    // 重画会换掉所有的键，焦点放回同一颗。
    const remarked=()=>{
      if(!shell.checkVisibility())return;
      const tool=shell.contains(document.activeElement)&&document.activeElement.closest('.lt-tool')?.className;
      render();
      if(tool)[...shell.querySelectorAll('.lt-tool')].find(node=>node.className===tool)?.focus({preventScroll:true});
    };
    document.addEventListener('pgr-read-marks',remarked);
    dialog?.addEventListener('close', dispose);
    dialog?.addEventListener('cancel', onCancel);
    shell.addEventListener('keydown',onKey);
    document.addEventListener('keydown',onPageKey);
    function onKey(e){
      if(e.key==='Home' && onMap() && !e.defaultPrevented && !e.ctrlKey && !e.metaKey &&
         !e.target.closest('input,textarea,select,[contenteditable=true]') && !shell.querySelector(':is(.sd-detail-layer,.c13-detail,.gs-native-detail,.gs-map-detail,.ar-dialog):not([data-leaving])')){
        e.preventDefault();mode('tree');return;
      }
      if (e.key!=='Escape') return;
      e.preventDefault(); e.stopPropagation();
      // Holding the key goes back once.
      if (!e.repeat) back();
    }
    // A click on a picture or an empty place leaves the focus on the page itself. Its keys still belong to the directory.
    function onPageKey(e){
      if(!shell.isConnected)return document.removeEventListener('keydown',onPageKey);
      if(e.target===document.body && !e.defaultPrevented && shell.checkVisibility() && !document.querySelector('pgr-dialog[open],dialog[open],[role=dialog]:not([hidden])'))onKey(e);
    }
    const onMap=()=>['stage','side-map','archive-chapter'].includes(view);
    function leave(fn) { keep(); if(gate)gate.open=false; if(!home)dispose(); fn(); }
    // From such a map to the directory the mist closes first.
    function throughGate(run){
      if(!home || view!=='stage' || previous!=='tree' || returnSection || gate?.book!==selectedBook?.id)return run();
      if(gate.leaving)return;
      gate.leaving=true;const at=gate;
      closeMist(at.colour,false,()=>{if(gate!==at || !shell.isConnected){openMist();return;}run();});
    }
    function back() {
      if(view==='stage' && gate && !gate.leaving && window.PGRStageDirectory?.back(shell))return;
      throughGate(goBack);
    }
    function goBack() {
      if(view==='side-map'){
        if(!window.PGRGameSide.closeDetail(shell)){
          if(home?.back())return;
          if(returnSection){restoreSection();return;}
          view=sideOrigin;render(true);
        }
        return;
      }
      // On the site one character's stories are a page of their own, which was opened from the list or from a chapter.
      if(view==='roles' && home && roleState.role!=null){if(!home.back()){roleState.role=null;render(true);}return;}
      if(view==='roles' && window.PGRGameRoles?.back(shell)) return;
      if(view==='archive-chapter'){
        if(!window.PGRArchiveStage?.back(shell)){if(home?.back())return;view=previous;render(true);}
        return;
      }
      if(view==='stage' && window.PGRStageDirectory?.back(shell))return;
      if(view==='timeline'){activeTree?.closeTimeline();return;}
      if(home&&(view==='tree'||home.back()))return;
      if(view==='stage' && returnSection){restoreSection();return;}
      if(view==='section' && stageList){stageList=false;view='stage';render(true);return;}
      if(view==='stage'){view=previous;render();return;}
      if (view === 'section') { view = previous; render(); }
      else if (view !== 'tree') { view = 'tree'; render(); }
      else leave(() => ctx.closeDialog());
    }
    function showBook(book, focusKey) {
      if (!book) return;
      locations=null;stageList=false;if(!home)stageState={};
      restoreFocus = focusKey; previous = view; selectedBook = book;
      const side=window.PGRSideExhibitionData;
      const sideMaps=side?.groups?.flatMap(group=>group.items).filter(item=>item.book===book.id && item.stageMap) || [];
      const item=side?.bookMaps?.[book.id] || (sideMaps.length===1?sideMaps[0]:null);
      const standard=window.PGRStageDirectory?.has(book.id);
      if(!standard && view!=='side-map' && item && window.PGRGameSide?.mountMap){
        openSideMap(item);return;
      }
      view=standard?'stage':window.PGRArchiveStage?.has(book.id)?'archive-chapter':'section'; render(true);
    }
    function restoreSection(){
      ({selectedBook,previous,locations}=returnSection);
      const {sectionId,routeIndex}=returnSection;
      returnSection=null;view='section';render();
      shell.querySelectorAll('[data-origin-section="'+CSS.escape(sectionId)+'"]')[routeIndex]?.focus();
    }
    function openOrigin(route,sectionId,routeIndex){
      const side=window.PGRSideExhibitionData;
      const sideItem=route.type==='side'?side.groups.flatMap(g=>g.items).find(i=>String(i.id)===String(route.key) && i.stageMap?.variants.some(v=>v.id===route.variant)):
        route.type==='trust'?side.trustMaps?.[route.key]:side.bookMaps?.[route.key];
      if(route.type==='standard' || route.type==='chapter13'){
        const book=books.get(route.key);
        if(!book || !window.PGRStageDirectory?.has(book.id))return;
        returnSection={selectedBook,previous,locations,sectionId,routeIndex};
        selectedBook=book;
        const target = route.type==='chapter13'
          ? {chain:[{page:route.page,mode:route.variant,area:route.area,region:route.region,
                     place:route.place,group:route.group,selected:route.stage}]}
          : {variant:route.variant,focusStage:route.stage};
        stageState={[book.id]:target};view='stage';render(true);
      }else if(sideItem){
        returnSection={selectedBook,previous,locations,sectionId,routeIndex};
        openSideMap(sideItem,route);
      }
    }
    function openSideMap(item,focus){
      sideFocus=focus;
      if(focus){
        sideState.maps ||= {};
        const key=String(item.book || item.storyId || item.id);
        sideState.maps[key]={variant:focus.variant};
      }
      sideOrigin=view;selectedSideItem=item;
      view='side-map';render(true);
    }
    function showLocations(name, entries, focusKey, sub, cover){
      stageList=false;locations={name,entries,sub,cover}; restoreFocus=focusKey; previous=view; view='section'; render(true);
    }
    function mode(id) {
      if(id==='tree'&&view==='stage'&&!gate?.leaving){throughGate(()=>switchTo(id));return;}
      switchTo(id);
    }
    function switchTo(id) {
      if(id==='tree'&&view!=='tree'&&home?.toTree())return;
      if(id==='roles'&&selectedCharacter==null)roleState.role=null;
      returnSection=null;view=id;restoreFocus=null;
      render(true);
    }
    function openStory(node,colour){
      gate=home&&colour?{book:node.bookId,colour}:null;
      if(node.item?.stageMap?.variants?.length)openSideMap(node.item);
      else if(node.item)showLocations(node.title,node.entries,node.id,node.subLabel||node.sub,node.isPortraitCover?(node.bannerUrl||''):node.coverUrl);
      else showBook(node.book,node.bookId);
    }
    function showList(){stageList=true;view='section';render(true);}
    // The maps of side stories and archives lead to the very same list.
    function listOf(book){stageList=false;locations=null;previous=view;selectedBook=book;view='section';render(true);}
    // What the directory itself offers beside the chapters. Only tools this library can serve are listed.
    function tools(){
      return [
        home&&{id:'resume',icon:'play',name:home.resume?'继续阅读':'开始阅读',note:home.title,book:home.resumeBook,run:home.read},
        ctx.onFavorites&&{id:'favorites',icon:'pin',name:siteText('书签##一页'),note:'加过书签的句子',run:()=>leave(ctx.onFavorites)},
        {id:'roles',icon:'users',name:'角色剧情',note:'按人物查看全部剧情',run:()=>mode('roles')},
      ].filter(Boolean);
    }
    // Named after the page it leads to: the one behind this in the history, or else the one above it.
    function nameBack(){
      const above=view==='section'&&stageList?'stage':'tree';
      const to=home?home.behind()||above:returnSection?'section':view==='side-map'?sideOrigin:above==='stage'?above:view==='roles'?'tree':previous;
      const button=shell.querySelector('.gd-top [data-gd=back]');
      if(!button)return;
      button.title='返回'+({roles:'角色剧情',section:'小节列表',timeline:'年表',stage:'地图','side-map':'地图','archive-chapter':'地图'}[to]||'目录');
      button.setAttribute('aria-label',button.title);
    }
    function toolbar() {
      const bar = el('header', 'gd-top');
      const backButton = action('返回', 'back', () => { if(view==='stage')window.PGRStageDirectory?.fold(shell); back(); }, 'gd-back');
      bar.append(backButton);
      const home=action('主界面','stage-home',()=>mode('tree'),'gd-back');
      bar.append(home);
      home.title='返回剧情目录';
      const tools = el('div', 'gd-tools');
      const mapped=view==='side-map'?books.get(selectedSideItem?.book):view==='archive-chapter'?selectedBook:null;
      if(view==='stage')tools.append(tool('小节列表','list','stage-list',showList));
      else if(mapped)tools.append(tool('小节列表','list','stage-list',()=>listOf(mapped)));
      if (ctx.onSearch) tools.append(tool('搜索','search','search',()=>leave(ctx.onSearch)));
      if (ctx.onFavorites) tools.append(tool(siteText('书签##一页'),'pin','favorites',()=>leave(ctx.onFavorites)));
      if(PGRSiteMusic.ready&&['stage','side-map','archive-chapter'].includes(view)){
        const music=tool('背景音乐','sound','music',()=>{PGRSiteMusic.turn(!PGRSiteMusic.on);music.setAttribute('aria-checked',String(PGRSiteMusic.on));},'gd-music');
        music.setAttribute('role','switch');music.setAttribute('aria-checked',String(PGRSiteMusic.on));tools.append(music);
      }
      if(view==='roles')tools.append(tool('剧情目录','layers','map-link',()=>mode('tree'),'gd-role'));
      else tools.append(tool('角色剧情','users','roles',()=>mode('roles'),'gd-role'));
      // “收进菜单”那种摆法用的键，平时不显示（site-design.css）。
      if(view==='stage'){
        const turn=on=>{bar.toggleAttribute('data-more',on);more.setAttribute('aria-expanded',String(on));};
        const more=tool('更多','menu','more',()=>turn(!bar.hasAttribute('data-more')),'gd-more');
        more.setAttribute('aria-expanded','false');bar.append(more);
        bar.addEventListener('click',event=>{if(event.target===bar)turn(false);});
      }
      bar.append(tools);
      return bar;
    }
    function render(focus = false) {
      forgetTree(); keep(); stow=null;
      shell.replaceChildren(); shell.dataset.view = view;
      const card=modules.find(m=>m.cards.some(c=>c.book===selectedBook?.id))||modules[0];
      shell.style.setProperty('--gd-bg', 'url("' + imageUrl(card.background) + '")');
      // The 3D directory draws its own bar over the full stage.
      const onTree=view==='tree'||view==='timeline';
      if(!onTree){
        shell.append(toolbar());
        // The maps may ask for another skin when they open.
        PGRNativeStageDetail.navigation(shell,'classic');
      }
      // Each map says which one it is when it draws. The list of sections keeps what is playing.
      if(onTree||view==='roles')PGRSiteMusic.at(null);
      else if(view==='archive-chapter')PGRSiteMusic.at('archive-'+selectedBook.id);
      let custom=false;
      const came=home?.came();
      let filled;
      if (onTree) {
        custom = true;
        const from=view==='tree'&&!home?.start&&gate?.open?gate:null;gate=null;
        activeTree = mountLifeTree({
          emerge: from?.book, veil: () => dropMist(from.colour,false), unveil: openMist,
          shell, ctx, stats, state: treeState, openStory, imageUrl, timeline: view==='timeline',
          openBook: book => showBook(book, book.id), openRoles: id => { selectedCharacter = id; mode('roles'); },
          openPerson: window.PGRLibrarySearch ? (name, book) => leave(() => PGRLibrarySearch.openPerson({...ctx, book: book || ctx.book}, name)) : null, tools: tools(),
          openSearch: ctx.onSearch ? () => leave(ctx.onSearch) : null, language: home?.language,
          // The search and what it lists speak the language of the story, not that of the interface.
          openMarks: ctx.setReadConfirmed && window.PGRLibrarySearch ? () => leave(() => PGRLibrarySearch.openMarks({...ctx, lang: PGRHome.settings.lang})) : null,
          // The world timeline opens inside the directory. It has its own address, so it can be shared.
          onTimeline: open => { view = open ? 'timeline' : 'tree'; shell.dataset.view = view; home?.changed(view, undefined, 'tree'); },
        });
        activeTree.focus();
      }
      else if (view === 'section') filled=Promise.allSettled(drawSections()||[]);
      else if(view==='stage'){
        custom=true;
        window.PGRStageDirectory.mount({shell,ctx,book:selectedBook,state:stageState,stats,inStoryOrder,
          showList,
          switchBook:(id,variant,extras)=>{
            if(!books.has(id))return;
            home?.swap();selectedBook=books.get(id);stageState[id]={variant,extras};stageList=false;render(true);
          },
          // A neighbouring story opens in place of this map: back still leads to where this map was opened from.
          openBook:id=>{view=previous;showBook(books.get(id),id);},
          onPlay:(id,bookId=selectedBook.id,lineId)=>leave(()=>ctx.onJump(bookId,id,lineId))});
      }
      else if(view==='side-map'){
        custom=true;
        PGRGameSide.mountMap({shell,ctx,item:selectedSideItem,state:sideState,showBook,showLocations,focusStage:sideFocus?.stage,
          onPlay:(book,section)=>leave(()=>ctx.onJump(book,section)),back});
        sideFocus=null;
      }
      else if(view==='archive-chapter'){
        custom=true;
        PGRArchiveStage.mount({shell,ctx,book:selectedBook,places:stageState,back,home:()=>mode('tree'),
          openBook:id=>{
            if(!books.has(id) || !PGRArchiveStage.has(id))return;
            home?.swap();selectedBook=books.get(id);render(true);
          },
          onPlay:id=>leave(()=>ctx.onJump(selectedBook.id,id))});
      }
      else if(view==='roles' && window.PGRGameRoles && window.PGRPlotExhibitionData){
        custom=true;
        PGRGameRoles.mount({shell,ctx,state:roleState,stats,showBook,openSection:showBook,showLocations,showMap:openSideMap,back,characterId:selectedCharacter,
          onPlay:(book,section,reading)=>leave(()=>ctx.onJump(book,section,undefined,reading)),
          onRole:role=>{if(home){keep();home.changed('roles',undefined,previous,{role});nameBack();}}});
        selectedCharacter=undefined;
      }
      const opened=view==='side-map'?selectedSideItem?.book:
        ['stage','archive-chapter','section'].includes(view)&&!locations?selectedBook?.id:undefined;
      if(gate)gate.open=view==='stage'&&gate.book===selectedBook.id;
      if(!onTree)openMist(()=>mapReady(shell));
      if(home){
        const extra=view==='side-map'?{sideKey:String(selectedSideItem.book||selectedSideItem.storyId||selectedSideItem.id)}:
          view==='section'&&locations?{locations}:view==='roles'?{role:roleState.role??undefined}:{};
        home.changed(view,opened,view==='side-map'?sideOrigin:previous,extra);
        const {sideKey}=extra,id=opened,panel=shell.querySelector('.gd-panel');
        stow=onTree?()=>({tree:{selectedNodeId:treeState.selectedNodeId,slot:treeState.slot,drawerOpen:treeState.drawerOpen,wide:treeState.wide}}):
          sideKey?()=>({side:[sideKey,sideState.maps?.[sideKey]]}):
          view==='roles'?()=>({roles:{...roleState}}):
          panel?()=>({list:{top:panel.scrollTop,pressed}}):()=>({stage:[id,stageState[id]]});
      }
      if(!onTree)nameBack();
      const here=view==='section'&&(held||came)?listPlace(came,filled):null;
      held=null;pressed=here?.dataset.gd?spotOf(here):null;
      if(here){here.focus({preventScroll:true});return;}
      if (!custom && (focus || restoreFocus != null)) {
        shell.querySelector('h2')?.focus({preventScroll: true});
        if (view !== 'section') restoreFocus = null;
      }
    }
    // Back on a list: it stands where it stood, with the focus on what was pressed, or on the section the reader comes from.
    function listPlace(came,filled){
      const panel=shell.querySelector('.gd-panel'),{top=0,pressed}=held?.list||{};
      const of=node=>node?.dataset.gd==='section'&&node.dataset.gdSection===came?.section;
      const last=pressed&&spot(pressed);
      const node=came&&!of(last)?[...panel.querySelectorAll('[data-gd=section]')].find(of)||last:last;
      const stand=()=>{
        panel.scrollTop=top;
        if(!node||!panel.contains(node))return;
        const box=node.getBoundingClientRect(),view=panel.getBoundingClientRect();
        if(box.top<view.top||box.bottom>view.bottom)node.scrollIntoView({block:'center',behavior:'instant'});
      };
      stand();
      // The texts under the sections come a moment later and make the list longer. A reader who has moved is left alone.
      let moved=false;
      for(const type of ['wheel','pointerdown','keydown'])panel.addEventListener(type,()=>{moved=true;},{once:true,passive:true});
      filled.then(()=>{if(panel.isConnected&&!moved)stand();});
      return node||panel.querySelector('h2');
    }
    function drawSections() {
      if(locations){
        const panel=el('div','gd-panel');
        const header=el('div','gd-panel-title'), s=readingOf(ctx.positions,null,locations.entries);
        const firstBook=locations.entries[0]&&books.get(locations.entries[0].book);
        const coverSrc=locations.cover||(firstBook&&covers([firstBook]).get(firstBook.id));
        const cover=coverSrc&&'url("'+coverSrc+'")';
        if(cover){header.style.setProperty('--gd-cover',cover);shell.style.setProperty('--gd-cover',cover);}
        else shell.style.removeProperty('--gd-cover');
        if(locations.sub)header.append(el('p','',siteText(locations.sub)));
        const heading=el('h2','',siteText(locations.name));heading.tabIndex=-1;header.append(heading);
        const progress=el('div','gd-section-progress');
        progress.append(el('span','',s.complete?'已读完':s.read?'读了一部分':'未开始'));
        header.append(progress);
        const list=el('div','gd-section-list');
        for(const item of locations.entries){
          const b=books.get(item.book), ch=b?.chapters.find(c=>c.id===item.section);
          if(!ch)continue;
          const label=(ctx.lang==='zh' && item.title) || ch.regionalNames?.[ctx.lang] || siteText(item.title || ch.title);
          const select=action(label,'section',()=>leave(()=>ctx.onJump(b.id,ch.id)));
          select.dataset.gdSection=ch.id;
          if(!locations.sub)select.append(el('small','',title(b,ctx.lang)+'　›'));
          list.append(select);
        }
        panel.append(header,list);shell.append(panel);return;
      }
      const book = selectedBook, s = stats(book);
      const panel = el('div', 'gd-panel');
      const {header,progress,cover} = chapterHead({ctx,book});
      if (cover) shell.style.setProperty('--gd-cover', cover); else shell.style.removeProperty('--gd-cover');
      if(ctx.setReadConfirmed){
        const mark=action(s.confirmed?'撤销已读标记':'标记整章已读','mark-read',()=>{
          const read=!stats(book).confirmed;
          ctx.setReadConfirmed(book,read);
          render();shell.querySelector('[data-gd="mark-read"]')?.focus();
          window.PGRNotice?.show('《'+title(book,ctx.lang)+'》'+(read?'记为读过。':'不再算读过。'),{undo(){
            ctx.setReadConfirmed(book,!read);document.dispatchEvent(new CustomEvent('pgr-read-marks'));
          }});
        });
        mark.setAttribute('aria-pressed',String(s.confirmed));
        progress.append(mark);
      }
      panel.append(header);
      const {list,texts}=sectionList({ctx,book,openOrigin,enter:id=>leave(()=>ctx.onJump(book.id,id))});
      panel.append(list); shell.append(panel);
      return texts;
    }
    const side=window.PGRSideExhibitionData;
    const savedSide=home?.sideKey&&[...(side?.groups||[]).flatMap(g=>g.items),
      ...Object.values(side?.trustMaps||{}),...Object.values(side?.bookMaps||{})]
      .find(item=>item?.stageMap&&String(item.book||item.storyId||item.id)===home.sideKey);
    if(savedSide){
      view=home.from||'tree';openSideMap(savedSide);
    }else if(home?.view==='section'&&(home.locations||books.has(home.book))){
      previous=home.from||'tree';view='section';
      locations=home.locations;selectedBook=books.get(home.book);
      stageList=!locations&&!!window.PGRStageDirectory?.has(home.book);
      render();
    }else if(home?.book&&books.has(home.book)&&!home.start?.book){
      view=home.from||'tree';
      showBook(books.get(home.book),home.book);
    }else{
      if(home?.view)view=home.view;
      render();
    }
  }
  // 小节列表上面那块：章节图、章名、读到哪。地图页和小说里的“本章目录”用同一份。
  function chapterHead({ctx,book}){
    const header = el('div', 'gd-panel-title'), s = readingOf(ctx.positions, book);
    const image = (window.PGRGameDirectoryData || []).flatMap(m => m.cards).find(c => c.book === book.id);
    const src = image ? imageUrl(image.art) : covers([book]).get(book.id), cover = src && 'url("' + src + '")';
    if (cover) header.style.setProperty('--gd-cover', cover);
    header.append(el('p', '', siteText(book.category || '自有作品')));
    const name = el('h2', '', title(book, ctx.lang)); name.tabIndex = -1; header.append(name);
    const progress=el('div','gd-section-progress');
    progress.append(el('span','',s.complete?'已读完':s.read?'读了一部分':'未开始'));
    header.append(progress);
    return {header,progress,cover};
  }
  // 一章的小节列表：说明、战前战后并一行、读到哪、地图入口。地图页和小说里的“本章目录”用同一份。
  // openOrigin 只有目录里能用（要切到那张地图），不给就不出“原关卡”。texts 是还在取的说明。
  // parts：“· 1”“· 2”这样分成两段的，也和战前战后一样并成一行。
  function sectionList({ctx,book,enter,openOrigin,hereName='上次读到这里',parts=false}){
    const list = el('div', 'gd-section-list'), texts=[];let pair=null;
    const stageTexts=window.PGRSectionDescriptions.forBook(book);
    const tail=parts?/^(.+?)\s*[・·•]\s*(战前|战后|1|2)$/:/^(.+?)\s*[・·•]\s*(战前|战后)$/;
    const opens=half=>half?.[2]==='战前'||half?.[2]==='1',ends=half=>half?.[2]==='战后'||half?.[2]==='2';
    const partName=half=>half[2]==='1'?'第 1 段':half[2]==='2'?'第 2 段':siteText(half[2]);
    for (const ch of book.chapters) {
      const b = action('', 'section', () => enter(ch.id));
      const copy=el('span','gd-section-copy');
      copy.append(el('span','gd-section-name',title(ch,ctx.lang)));
      b.append(copy);
      // 战前战后并成一行：名字和说明只写一次，两个按键各自还是原来那一节。
      const half=tail.exec(ch.title);
      const second=ends(half)&&pair?.name===half[1];
      if(second){copy.replaceChildren(el('span','gd-section-name',partName(half)));b.classList.add('gd-half');}
      if(book.pgr&&!second)texts.push(window.PGRSectionDescriptions.show(copy,{book,sections:[ch],lang:ctx.lang,stages:stageTexts.get(ch.id)||[]}));
      b.dataset.gdSection = ch.id;
      if (book.id === ctx.book?.id && ch.id === ctx.chapter?.id) b.setAttribute('aria-current', 'page');
      const ended=ctx.positions?.[JSON.stringify([book.id,ch.id])]?.readToEnd;
      const seen=visited(ctx.positions, book, ch),here=b.hasAttribute('aria-current');
      b.dataset.read=here?'here':ended?'end':seen?'seen':'no';
      b.append(el('small','gd-mark',here?hereName:ended?'读完了':seen?'看过一点':''));
      if(second){pair.row.append(b);pair=null;continue;}
      const routes=openOrigin&&window.PGRSideExhibitionData?.supplementalRoutes?.[book.id]?.[ch.id];
      const paired=opens(half)&&tail.exec(book.chapters[book.chapters.indexOf(ch)+1]?.title||'');
      const joins=ends(paired)&&paired[1]===half[1];
      pair=null;
      if(!routes?.length&&!joins){list.append(b);continue;}
      const row=el('div',joins?'gd-origin-row gd-pair':'gd-origin-row');row.append(b);
      if(joins){
        copy.querySelector('.gd-section-name').replaceChildren(half[2]==='1'?title(ch,ctx.lang).replace(/\s*[・·•]\s*1$/,''):siteText(half[1]),el('i','gd-part',partName(half)));
        pair={name:half[1],row};
        if(!routes?.length){list.append(row);continue;}
      }
      for(const [index,route] of routes.entries()){
        const origin=action(routes.length===1?'原关卡':'原关卡 · '+route.stage,'origin-stage',()=>openOrigin(route,ch.id,index));
        origin.dataset.originSection=ch.id;row.append(origin);
      }
      list.append(row);
    }
    // 地图上有的地方写在那一节下面。战前战后并成一行时共用一条。
    for(const ch of book.chapters){
      const places=placesIn(ch);if(!places.length)continue;
      const own=list.querySelector('[data-gd-section="'+CSS.escape(ch.id)+'"]'),row=own.closest('.gd-origin-row')||own;
      let line=row.nextElementSibling;
      if(!line?.matches('.gd-places')){line=el('p','gd-places');line.append(icon('compass',18),el('span','','在地图上看'));row.after(line);}
      for(const place of places){
        const link=el('a','',siteText(place.name));link.href=place.href;link.target='_blank';link.rel='noopener noreferrer';
        link.setAttribute('aria-label','在世界地图上看'+siteText(place.name));line.append(link);
      }
    }
    return {list,texts};
  }
  // The picture each book has in the 3D directory.
  function covers(books) {
    const nodes = books.map(book => ({bookId: book.id, title: book.title, shortTitle: book.title}));
    attachGameCovers(nodes, imageUrl);
    return new Map(nodes.map(node => [node.bookId, node.coverUrl]));
  }
  const cross = ({ctx, ...step}) => crossDirectory({...step, ctx, imageUrl, stats: (book, entries) => readingOf(ctx.positions, book, entries)});
  // The directory's reading order as a list, for the reading guide. `at` is where a chapter begins, if this library holds it.
  const order = ctx => {
    const {regions, extraRegions} = buildLifeTreeModel(ctx.books, (book, entries) => readingOf(ctx.positions, book, entries));
    return [...regions, ...extraRegions].map(region => ({name: `${region.cycleLabel} · ${region.name}`, chapters: region.nodes.map(node => ({title: node.code ? `${node.code} ${node.title}` : node.title,
      name: node.shortTitle, kind: siteText(node.sub || node.kind), read: node.status === 'complete', at: node.book ? [node.book.id, node.book.chapters[0]?.id] : node.entries?.length ? [node.entries[0].book, node.entries[0].section] : null}))}));
  };
  // What the search takes from the directory: its icons, the pictures of people and the chapters in reading order.
  const find = {icon, faceOf: name => faceOf(name, imageUrl), forcesOf, findChapters, chapters(ctx) {
    const {allNodes, extras} = buildLifeTreeModel(ctx.books, (book, entries) => readingOf(ctx.positions, book, entries)), nodes = [...allNodes, ...extras];
    attachGameCovers(nodes, imageUrl);
    return nodes;
  }};
  window.PGRGameDirectory = {open, covers, cross, order, find, placesIn, chapterHead, sectionList};
})();
