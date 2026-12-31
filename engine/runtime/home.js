/* Site navigation is independent of the directory, and works without a server.
   File and static hosting use hashes. The JSON origin also serves clean URLs. */
(() => {
  'use strict';
  const root=document.getElementById('pgr-home');
  // On a phone the site runs in a frame, and the address and history are those of the page around it.
  const {page}=window.PGRScreen,{location,history}=page;
  const server=!!document.documentElement.dataset.api;
  const mainViews=new Set(['tree','roles','timeline']);
  const backTo=new Set(['stage','side-map','archive-chapter','section']);
  // The main-line map, the chapter list and the side exhibition became the 3D directory. Their links open the matching part of it.
  const formerViews={map:{},main:{wide:true},side:{realm:3},archive:{realm:3,wide:true},
    passage:{pass:true}};
  let app,home,lastURL='',dispose,reading,positionTimer,viewTimer,routeVersion=0;
  const sessionViews=new Map();
  const savedChapters=new Map();
  const key=(...values)=>JSON.stringify(values);
  function position(){
    const {state}=app;
    const last=state.library.find(b=>b.id===state.current);
    const chapter=last?.chapters.find(c=>c.id===state.pos[key(last.id)]?.chapter);
    const valid=!!(chapter&&state.pos[key(last.id,chapter.id)]?.line);
    const book=valid?last:state.library.find(b=>b.pgr&&b.chapters?.length)||state.library[0];
    const section=valid?chapter:book?.chapters[0];
    return {book,chapter:section,valid};
  }
  function address(data){
    const params=new URLSearchParams();
    let path='/';
    if(data.kind==='reader'){
      if(data.movie){
        if(server)path='movie/'+encodeURIComponent(data.movie);
        else params.set('movie',data.movie);
      }else if(data.stage)params.set('stage',data.stage);
      else {params.set('read',data.bid);params.set('chapter',data.cid)}
      if(data.line)params.set('line',data.line);
      if(data.mode)params.set('mode',data.mode);
      if(data.lang)params.set('lang',data.lang);
      if(data.second)params.set('second',data.second);
    }else if(data.book){
      if(server)path='book/'+encodeURIComponent(data.book);
      else params.set('book',data.book);
      if(data.view==='section')params.set('view','section');
    }else if(data.view!=='tree'){
      params.set('view',data.view);
      if(data.role)params.set('role',data.role);
    }
    if(server)return new URL(path+(params.size?'?'+params:''),document.baseURI).href;
    return location.href.split('#')[0]+(params.size?'#'+params:'');
  }
  function write(data,replace=false,force=false){
    const url=address(data);
    if(!force&&url===location.href&&history.state?.pgr?.kind===data.kind)return;
    try{
      history[replace?'replaceState':'pushState']({pgr:data},'',url);
      lastURL=location.href;
    }catch{
      // Sandboxed file viewers may deny History API writes. Keep reading in place.
    }
  }
  let pendingRead;
  function clearLoading(){
    if(!pendingRead)return;
    clearTimeout(pendingRead.timer);
    pendingRead.panel.removeAttribute('aria-busy');
    pendingRead.status.remove();
    pendingRead=null;
  }
  async function scene(id){
    const panel=home&&root.querySelector('.gd-shell');
    if(!panel)return PGRLocal.scene(id);
    clearLoading();
    const status=document.createElement('p');
    status.className='pgr-home-status';
    status.setAttribute('role','status');
    status.textContent='正在载入剧情…';
    const timer=setTimeout(()=>{
      panel.setAttribute('aria-busy','true');
      root.append(status);
    },280);
    const operation=pendingRead={panel,status,timer};
    try{return await PGRLocal.scene(id)}
    finally{if(pendingRead===operation)clearLoading()}
  }
  // A story and the stage it was opened from are one place to the reader: going in, the stage grows into the story's
  // picture; coming back, the picture shrinks into the stage. Without such a pair the pages cross-fade.
  const soon=(work,ms)=>Promise.race([work,new Promise(done=>setTimeout(done,ms))]);
  let trips=0,arrived;
  // The large picture on the reading page, if there is one now: the stage of the immersive mode or an illustration.
  function largePicture(){
    const large=node=>{
      const r=node.getBoundingClientRect();
      const w=Math.min(r.right,innerWidth)-Math.max(r.left,0),h=Math.min(r.bottom,innerHeight)-Math.max(r.top,0);
      return w>0&&h>0&&w*h>innerWidth*innerHeight*.2&&(node.naturalWidth||node.videoWidth)>=640&&
        node.checkVisibility({opacityProperty:true,visibilityProperty:true});
    };
    const stage=document.querySelector('.rs-stage-art');
    if(stage)return [...stage.querySelectorAll('img,video')].some(large)?stage:null;
    return [...document.querySelectorAll('.sr-book img')].find(large)||null;
  }
  // `change` turns the page and returns what the picture becomes there.
  function travel(from,change){
    const call=(node,name)=>{if(node)node.style.viewTransitionName=name;};
    call(from,'pgr-picture');
    let to;
    const trip=document.startViewTransition(async()=>{
      const next=await change();
      call(from,'');
      if(from&&next){to=next;call(to,'pgr-picture');}
    });
    trip.ready.catch(()=>{}); // skipped, as in a hidden tab: the page has changed all the same
    trip.finished.catch(()=>{}).then(()=>call(to,''));
    return trip.updateCallbackDone;
  }
  // From a stage on a map into its story.
  async function enter(node,bid,cid,run){
    const trip=++trips,movie=app.state.library.find(b=>b.id===bid)?.chapters.find(c=>c.id===cid)?.movie;
    if(!home||!document.startViewTransition)return run();
    // The page stands still during the change, so the scene is read before it. What goes wrong here is reported by run().
    try{if(movie)await scene(movie)}catch{return trip===trips&&run()}
    if(trip!==trips)return;
    await travel(node?.isConnected?node:null,async()=>{
      const open=new Promise(done=>{arrived=done});
      run();
      await soon(open,1500);
      return document.querySelector('.rs-stage-art');
    });
  }
  // Back from a story to the map it was opened from.
  async function comeBack(show){
    const turn=async()=>{
      await show();
      if(!home?.landing)return null;
      const node=await soon(home.landing,700);
      await soon(Promise.allSettled([...root.querySelectorAll('img')].map(i=>i.decode())),300);
      return node;
    };
    if(document.startViewTransition)return travel(largePicture(),turn);
    await turn();
    root.animate({opacity:[0,1]},{duration:240,easing:'ease-out'});
  }
  function resetRoot(){
    clearLoading();
    if(dispose){dispose();dispose=null}
    root.replaceChildren();
    return root;
  }
  function message(text,retry){
    const status=document.createElement('p');
    status.setAttribute('role',retry?'alert':'status');
    status.textContent=text;
    resetRoot().append(status);
    if(retry){
      root.append(PGRUI.button('重新载入',retry,{size:'sm'}));
      root.querySelector('button')?.focus({preventScroll:true});
    }
  }
  function error(){
    PGRScreen.landscape(false);
    root.hidden=false;
    document.body.dataset.pgrView='loading';
    message('暂时无法打开文库，请检查网络或本地文件。',()=>location.reload());
  }
  function remember(ui){
    if(!home?.ready||lastURL!==location.href)return;
    home.ui=ui;
    const entry=history.state?.pgr;
    if(entry?.kind!=='home')return;
    clearTimeout(viewTimer);
    viewTimer=setTimeout(()=>{
      if(home?.ui===ui&&lastURL===location.href)write({...entry,ui},true,true);
    },150);
  }
  // A look back at an earlier sentence must not move the reader's place. Until they go somewhere else, the section they
  // look at keeps its old line and answers and the book they came from stays the last one read, also in every save.
  let glance;
  function settle(pos,opened){
    const {to,section,book}=glance;
    const put=(at,old,fields)=>{
      const now={...pos[at]};
      for(const field of fields)if(old&&field in old)now[field]=old[field];else delete now[field];
      // A place that was not there before stays only for what the reader left in it, such as a resume mark.
      if(!Object.keys(now).length)delete pos[at];
      else pos[at]=old||at===key(to.book)?now:{line:'',choices:{},...now};
    };
    put(key(to.book,to.chapter),section,['line','choices','offset']);
    if(opened!==to.book)put(key(to.book),book,['chapter']);
    return pos;
  }
  function beginGlance({from,to}){
    endGlance();
    const {state}=app;
    glance={from,to,current:state.current,section:structuredClone(state.pos[key(to.book,to.chapter)]),book:structuredClone(state.pos[key(to.book)])};
    Object.defineProperty(state.pos,'toJSON',{configurable:true,value:()=>settle({...state.pos})});
    return glance;
  }
  function endGlance(opened){
    if(!glance)return;
    const {pos}=app.state;
    delete pos.toJSON;settle(pos,opened);
    glance=null;
  }
  const looksAt=(book,chapter)=>glance?.to.book===book&&glance.to.chapter===chapter;
  async function lookBack(from,to){
    // The way back leads to where the reader is, which may be further on than the sentence with the hint.
    const mine=beginGlance({from:{...from,line:app.state.pos[key(from.book,from.chapter)]?.line||from.line},to});
    await app.go(to.book,to.chapter,to.line);
    // The earlier section could not be loaded.
    if(glance===mine&&!(reading?.bid===to.book&&reading.cid===to.chapter))endGlance();
  }
  const lookedFrom=({book,chapter})=>looksAt(book,chapter)?glance.from:undefined;
  function changed(view,book,from,extra={}){
    if(!home)return;
    const initial=!home.ready,{rising}=home;
    home.rising=false;
    if(!initial&&home.view===view&&home.book===book&&home.role===extra.role)return;
    trips++;
    clearTimeout(viewTimer);
    if(!initial){
      clearLoading();app.cancelNavigation();
      if(home.ui&&lastURL===location.href)write({...history.state?.pgr,ui:home.ui},true,true);
    }
    // Going up and changing the story of a map take the place of the page they leave, so no way back leads there again.
    const depth=home.depth+Number(!initial&&!rising);
    // `behind` is the page one step back in the history, which is where the way back leads.
    const data={kind:'home',view,book,from,depth,...extra,role:extra.role,behind:initial||rising?home.behind:home.view,
      treeDepth:view==='tree'?depth:home.treeDepth,ui:initial?home.ui:undefined};
    const shown=book&&app.state.library.find(b=>b.id===book),title=shown&&PGRLocal.title(shown,PGRText.lang);
    document.title=title?title+' · 战双剧情文库':'战双剧情文库 · 剧情目录';
    Object.assign(home,data,{ready:true});
    write(data,initial||rising);
  }
  function context(ctx,kind){
    if(!home)return;
    const current=position();
    ctx.book=current.book;ctx.chapter=current.chapter;ctx.onHome=app.closeDialog;
    if(kind!=='home')return;
    // The pages of the directory speak the language of the interface; reading and searching that of the story.
    ctx.lang=PGRText.lang;
    const local=home;
    ctx.home={
      view:local.view,book:local.book,from:local.from,history:sessionViews,ui:local.ui,
      locations:local.locations,sideKey:local.sideKey,role:local.role,loaded:local.loaded,start:local.start,remember,
      // The section the reader has just left, for the first page shown after it; `land` takes the stage it belongs to.
      came:()=>local.ready?null:local.came,
      land(stage){local.landing=stage},
      toTree(){
        const count=local.depth-local.treeDepth;
        if(!Number.isInteger(count)||count<=0||count>=history.length)return false;
        history.go(-count);
        return true;
      },
      // What the page of languages in the directory reads and changes. The reading page has its own way (updateSettings).
      language:{settings:app.state.settings,chapter:{},notify:app.notify,onSettingsChange(next){
        Object.assign(app.state.settings,next,{wantedLang:next.lang,wantedSecond:next.second});app.persist();
      }},
      container:resetRoot,changed,attach(fn){dispose=fn},
      resume:current.valid,resumeBook:current.valid?current.book.id:null,
      title:[current.book,current.chapter].map(entry=>entry&&PGRLocal.title(entry,PGRText.lang)).filter(Boolean).join(' · '),
      read:()=>ctx.onJump(current.book.id,current.chapter.id),
      // The page the way back leads to, if the reader came here from one.
      behind:()=>local.depth&&history.length>1?local.behind||local.from||'tree':null,
      // The next page takes the place of this one: the other story of the same map, or a turn of the archive's pages, is no step of its own.
      swap(){local.rising=true;},
      // Without such a page the caller goes up to the page above this one, and that takes this one's place.
      back(){
        if(!local.depth||history.length<2){local.rising=true;return false;}
        history.back();return true;
      }
    };
    // Only a directory opened as the actual page receives ctx.home.
    // Secondary tools keep the page mounted behind their normal dialogs.
  }
  function returnToHome(){
    if(home){app.closeDialog();return true}
    // Back from a sentence that was found from another section: to that section, with the search as it was.
    const from=window.PGRLibrarySearch?.cameFrom(reading);
    if(from){app.go(from.book,from.chapter,from.line,{mode:from.mode}).then(()=>search(true));return true}
    if(!reading?.fromHome||history.length<2)return false;
    history.back();return true;
  }
  // `loaded`: the browser has just opened this address, so nobody comes back to it.
  function showHome(view='tree',book,previous,{early=false,role,loaded=false}={}){
    routeVersion++;trips++;
    clearTimeout(positionTimer);clearTimeout(viewTimer);
    PGRScreen.landscape(false);
    endGlance();
    const came=!home&&reading?.cid?{book:reading.bid,section:reading.cid}:null;
    app.closeDialog();
    app.reset();
    reading=null;
    const depth=previous?.kind==='home'?previous.depth||0:0;
    const saved=previous?.kind==='home'?previous:{};
    const list=view==='section'&&(book||saved.locations);
    // `cover`: the directory with this chapter in front, as the world map links to it (world-map.mjs).
    const former=view==='cover'?{book,map:parse().get('map')}:formerViews[view];
    home={view:mainViews.has(view)||list?view:'tree',book,from:formerViews[saved.from]?'tree':saved.from,depth,ready:false,
      treeDepth:saved.treeDepth,ui:saved.ui,start:view==='main'&&early?{code:'02'}:former,
      locations:list?saved.locations:null,sideKey:saved.sideKey,role,behind:saved.behind,came,loaded};
    document.body.dataset.pgrView='home';
    root.hidden=false;
    document.title='战双剧情文库 · 剧情目录';
    const shown=app.toolsPanel('home');
    if(came&&window.PGRLibrarySearch?.returning(came))shown.then(()=>search(true));
    return shown;
  }
  const search=(again=false)=>app.toolsPanel('search',again);
  // The reading page calls this when its story has no page behind it, as after opening a link. It asks for the list of
  // sections. The reader gets what the directory opens for that chapter instead: its map, or the list where there is none.
  const leaveStory=(view,book)=>comeBack(()=>showHome(undefined,book));
  // From the last page of a cycle into the directory, where the reader draws time back. The page stays behind in the
  // history.
  function passage(){
    if(!app||!root)return false;
    try{history.pushState(null,'',address({kind:'home',view:'tree'}))}catch{return false}
    showHome('passage');
    return true;
  }
  // From the last page of a chapter to the next one, through the directory. `from` and `to` are book ids. `done` opens
  // the next chapter and returns its promise. It runs once. Where there is no directory to go through it runs at once,
  // and `announce` is called before it: then the reader names the chapter itself. A second call while the first is on
  // its way does nothing.
  async function crossChapter({from,to,done,announce}){
    if(!app||home||!window.PGRGameDirectory?.cross){announce?.();return done();}
    const movie=app.state.library.find(b=>b.id===to)?.chapters[0]?.movie;
    if(movie)PGRLocal.scene(movie).catch(()=>{});
    return PGRGameDirectory.cross({from,to,done,announce,tree:sessionViews.get('tree'),
      ctx:{books:app.state.library,positions:app.state.pos,lang:app.state.settings.lang}});
  }
  function parse(){
    const hash=new URLSearchParams(location.hash.slice(1));
    if(['movie','stage','read','book','view'].some(k=>hash.has(k)))return hash;
    const params=new URLSearchParams(location.search);
    if((params.get('section')==='story'||location.hash==='#story')){
      const scene=params.get('scene'),chapter=params.get('chapter'),mode=params.get('read');
      if(scene && /^[a-z0-9_-]{1,96}$/i.test(scene)){
        params.set('movie',scene);
        params.set('mode',mode==='novel'?'illustrated':'theater');
      }else if(chapter)params.set('book','pgr-'+chapter);
      else if(params.get('list')==='main')params.set('view','main');
      params.delete('read');
    }
    if(server){
      const match=/^\/(movie|book)\/([a-zA-Z0-9_-]+)$/.exec(location.pathname);
      if(match)params.set(match[1],match[2]);
    }
    return params;
  }
  async function route(loaded=false){
    lastURL=location.href;
    const params=parse(),movie=params.get('movie')?.toUpperCase();
    // PGRText.start has read the languages of the first link. Going back in the history does not change them again.
    params.delete('lang');params.delete('second');
    if(params.has('mode'))params.set('mode',['novel','illustrated','text'].includes(params.get('mode'))?'illustrated':'theater');
    const {state}=app;
    const previous=history.state?.pgr;
    const stage=window.PGRStageCinematics?.entry(params.get('stage'));
    const former=window.PGRStageCinematics?.formerSection(params.get('chapter'));
    if(former&&!former.mediaOnly){params.set('read',former.book);params.set('chapter',former.chapter);if(former.line)params.set('line',former.line)}
    const book=state.library.find(b=>movie?b.chapters.some(c=>c.movie?.toUpperCase()===movie):b.id===params.get('read'));
    const chapter=book?.chapters.find(c=>movie?c.movie?.toUpperCase()===movie:c.id===params.get('chapter'));
    if(!stage&&!chapter){
      const id=params.get('book');
      const exists=id&&state.library.some(b=>b.id===id);
      const show=()=>showHome(params.get('view'),exists?id:undefined,previous,{early:params.get('early')==='1',role:Number(params.get('role'))||undefined,loaded});
      if(reading&&!home&&backTo.has(previous?.view))await comeBack(show);
      else await show();
      if(movie||params.has('stage')||params.has('read')||id&&!exists)app.notify('没有找到该剧情，已打开目录。');
      return;
    }
    clearTimeout(positionTimer);clearTimeout(viewTimer);
    const version=++routeVersion;trips++;
    // Browser navigation should not insert an extra visit. This also covers an
    // older shared hash, a plain refresh, and forward after a return to the map.
    reading={routing:true,fromHome:previous?.kind==='reader'&&previous.fromHome,stage:params.get('stage')};
    app.readLanguageLink(params);
    // A refresh in the middle of a look back.
    if(previous?.glance&&previous.glance.to.chapter===chapter?.id)beginGlance(previous.glance);
    let targetLine=params.get('line');
    if(targetLine&&chapter?.movie&&window.PGRStoryGraph?.resolveLineId){
      try{targetLine=window.PGRStoryGraph.resolveLineId(await PGRLocal.scene(chapter.movie),targetLine)}catch{}
    }
    if(stage)await app.openStageLink(stage,params);
    else await app.go(book.id,chapter.id,targetLine,{mode:params.get('mode')});
    if(version!==routeVersion)return;
    if(reading?.routing){
      if(home){reading=null;write(home,true)}
      else error();
    }
  }
  function opened(book,chapter,line,settings){
    if(!app)return;
    if(looksAt(book.id,chapter.id))app.state.current=glance.current;
    else endGlance(book.id);
    byBookmark=visiting;
    const navigating=reading?.routing;
    const fromHome=navigating?!!reading.fromHome:!!home||!!reading?.fromHome;
    if(home||!root.hidden){
      clearTimeout(viewTimer);
      if(!navigating&&home?.ui&&lastURL===location.href)write({...history.state?.pgr,ui:home.ui},true,true);
      home=null;resetRoot();root.hidden=true;
    }
    document.body.dataset.pgrView='reader';
    if(settings.mode!=='theater')PGRScreen.landscape(false);
    arrived?.();
    clearTimeout(positionTimer);
    const stage=navigating?reading.stage:null;
    reading={kind:'reader',bid:book.id,cid:chapter.id,movie:chapter.movie,stage,
      line,lang:settings.lang,second:settings.second,mode:settings.mode,fromHome,glance:glance?{from:glance.from,to:glance.to}:undefined};
    write(reading,!!navigating||history.state?.pgr?.kind==='reader');
    // The chapter slot also references decoded nodes. Bound these references as
    // well as PGRLocal's cache, without modifying the source catalogue on disk.
    if(chapter._scene){
      savedChapters.delete(chapter);savedChapters.set(chapter,true);
      while(savedChapters.size>12){
        const old=savedChapters.keys().next().value;
        savedChapters.delete(old);
        delete old._scene;old.lines=[];
      }
    }
  }
  function progress(book,chapter,line,settings){
    if(!reading||reading.routing||home||reading.bid!==book?.id||reading.cid!==chapter?.id)return;
    if(reading.mode!==settings.mode&&settings.mode!=='theater')PGRScreen.landscape(false);
    if(reading.line===line&&reading.mode===settings.mode&&reading.lang===settings.lang&&reading.second===settings.second)return;
    Object.assign(reading,{line,mode:settings.mode,lang:settings.lang,second:settings.second});
    // Avoid a new history entry for each line, including fast illustrated scroll.
    clearTimeout(positionTimer);
    positionTimer=setTimeout(()=>{if(reading&&!reading.routing)write(reading,true)},80);
  }
  async function start(options){
    app=options;
    // Somebody who left off at a battle film, when those were sections of their own, goes on at the film in the text.
    for(const [place,at] of Object.entries(app.state.pos)){
      const film=window.PGRStageCinematics?.formerSection(at?.chapter);
      if(!film||film.mediaOnly||place!==key(film.book))continue;
      at.chapter=film.chapter;
      const there=app.state.pos[key(film.book,film.chapter)]||={line:'',choices:{}};
      if(film.line)there.line=film.line;
    }
    const change=()=>{if(lastURL!==location.href)route().catch(error)};
    document.addEventListener('keydown',event=>{
      if(!home||event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey||
         document.querySelector('#dialog[open]')||event.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
      if(event.key==='/'){event.preventDefault();app.toolsPanel('search')}
    });
    page.addEventListener('popstate',change);
    page.addEventListener('hashchange',change);
    return route(true);
  }
  // The directory's rule for a section that was read.
  function finished(book,section){
    const {pos}=app.state;
    return pos[key(book,section)]?.readToEnd===true||pos[key(book)]?.readConfirmed===true;
  }
  // Whether the way on into this section begins at its first sentence: it was read to its end, and no place to resume was set in it.
  function overAgain(book,section){
    const at=app.state.pos[key(book,section)];
    return at?.readToEnd===true&&!at.resumePin;
  }
  // Removing a bookmark also drops its resume mark. The returned function puts both back in place.
  function keepBookmark(item){
    const {state}=app,place=key(item.bookId,item.chapterId);
    const at=state.favorites.findIndex(f=>f.id===item.id),resume=state.pos[place]?.resumePin===item.id;
    return ()=>{
      if(!state.favorites.some(f=>f.id===item.id))state.favorites.splice(at,0,item);
      if(resume)state.pos[place].resumePin=item.id;
    };
  }
  // Opening a bookmark moves the reader and overwrites the line and answers kept for that section. The returned
  // function leads back to where the reader was, with those put back. Nothing is returned when nothing was lost.
  let visiting=false,byBookmark=false;
  async function visit({bookId,chapterId},go){
    const {pos,settings}=app.state,place=key(bookId,chapterId),kept=structuredClone(pos[place]);
    const from=!home&&reading&&{book:reading.bid,chapter:reading.cid,line:pos[key(reading.bid,reading.cid)]?.line||reading.line,mode:settings.mode};
    visiting=true;
    try{await go()}finally{visiting=false}
    if(home||reading?.bid!==bookId||reading.cid!==chapterId)return;
    const to=from||kept?.line&&{book:bookId,chapter:chapterId,line:kept.line,mode:settings.mode};
    if(!to||to.book===bookId&&to.chapter===chapterId&&to.line===pos[place]?.line)return;
    return {inReader:!!from,back(){
      const now=pos[place];
      if(now)for(const field of ['line','choices','offset'])if(kept&&field in kept)now[field]=kept[field];else delete now[field];
      if(now&&!Object.keys(now).length)delete pos[place];
      else if(now){now.line||='';now.choices||={}}
      return app.go(to.book,to.chapter,to.line,{mode:to.mode});
    }};
  }
  // Map any saved position pointing at an absorbed duplicate action ID to its surviving line ID.
  function normalizePosition(movie,scene){
    if(!app||!scene||!window.PGRStoryGraph?.resolveLineId)return;
    const id=String(movie||'').toUpperCase();
    for(const book of app.state.library||[]){
      for(const chapter of book.chapters||[]){
        if(chapter.movie?.toUpperCase()!==id)continue;
        const at=app.state.pos[key(book.id,chapter.id)];
        if(at?.line){
          const next=window.PGRStoryGraph.resolveLineId(scene,at.line,at.choices,{gender:app.state.settings?.commanderGender});
          if(next&&next!==at.line)at.line=next;
        }
      }
    }
  }
  window.PGRHome={start,search,visit,normalizePosition,get byBookmark(){return byBookmark},get favorites(){return app.state.favorites},enter,finished,overAgain,lookBack,lookedFrom,keepBookmark,showHome:leaveStory,passage,crossChapter,opened,progress,scene,context,returnToHome,error,selection:position,get positions(){return app.state.pos},get settings(){return app.state.settings}};
})();
