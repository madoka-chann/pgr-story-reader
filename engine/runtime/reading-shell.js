"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  const looks={primary:["default","default"],"selection-btn":["default","sm"],"character-link":["link","xs"],star:["ghost","icon-sm"],reveal:["ghost","xs"],"split-handle":["ghost","icon-xs"],"width-handle":["ghost","icon-xs"]};
  function button(text, fn, cls) { const [variant,size]=looks[cls]||["outline","default"]; return PGRUI.button(text,fn,{cls:cls||"",variant,size}); }
  function option(select, value, title) { select.add(new Option(title,value)); }
  const content=window.ReaderContent, language=code=>window.PGRCatalog?.languageNames?.[code]||content.languages[code]||code;
  const defaults={
    mode:window.PGRCatalog?"theater":"text", lang:"zh", second:window.PGRCatalog?"":"en",
    layout:"auto", showTranslation:true, speakerAvatars:true, showLineNumbers:false, showStepLineNumbers:false, tapScene:true,
    design:"raven", dark:false, font:"serif", size:19, leading:1.7, width:1080, split:48, wheel:false, lookup:true
  };
  const embedded=JSON.parse($("published-library")?.textContent||"null");
  const edition=embedded?.edition||"";
  const storageKey="folio-reader-state-v1"+edition;
  const initialPage=document.documentElement.dataset.portable?"<!doctype html>"+document.documentElement.outerHTML:"";
  const state={settings:{...defaults},library:[],pos:{},favorites:[],current:"",session:""};
  let db=null, book, chapter, visible=[], cursor=0, lastToast, selectionButton, dialogOrigin, persistTimer;
  let revealed=new Set(), focused=false, rendering=false, scrollTick=0, pendingLine=null;
  const paper=$("reading"), dialog=$("dialog");
  const idFor=(...a)=>JSON.stringify(a);
  function notify(t){PGRUI.toast(t,{id:"reader-notice"});}
  function persist(){if(book&&chapter)PGRHome.progress(book,chapter,visible[cursor]?.id,state.settings);try{localStorage.setItem(storageKey,JSON.stringify({settings:state.settings,pos:state.pos,favorites:state.favorites,current:state.current}));}catch{notify("浏览器未能保存阅读记录，请导出备份。");}}
  function readState(){try{const obj=JSON.parse(localStorage.getItem(storageKey)||"null"); if(obj&&typeof obj==="object") {state.settings={...defaults,...obj.settings};delete state.settings.theme;state.pos=obj.pos||{};state.favorites=Array.isArray(obj.favorites)?obj.favorites:[];state.current=obj.current||"";}}catch{}}
  async function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open("folio-reader-books-v1"+edition,1);r.onupgradeneeded=()=>r.result.createObjectStore("books",{keyPath:"id"});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
  async function allBooks(){return new Promise((resolve,reject)=>{const r=db.transaction("books").objectStore("books").getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
  async function writeBooks(books){if(!db)throw Error("此浏览器没有可用的作品存储。请在正常浏览窗口打开后再导入。");return new Promise((resolve,reject)=>{const tx=db.transaction("books","readwrite");tx.oncomplete=resolve;tx.onabort=()=>reject(new Error("保存失败，可能是浏览器空间不足。原书仍然保留。"));for(const b of books)tx.objectStore("books").put(b);});}
  function openDialog(title,readingSettings=false){
    window.PGRReaderRail?.enter(title);
    window.ReaderStage?.pauseForDialog?.();
    if(!readingSettings)PGRReadingSettings.setOpen(dialog,false);
    dialog.classList.remove("quick-word");
    if(!dialog.open){dialogOrigin=document.activeElement;dialog.showModal();}
    $("dialogTitle").textContent=title;
    $("dialogBody").replaceChildren();
    dialog.scrollTop=0;
    return $("dialogBody");
  }
  function progress(){
    window.PGRReaderRail?.position({
      lines:visible,index:cursor,settings:state.settings,
      title:chapter?PGRLocal.title(chapter,PGRText.lang):"",
      openDialog,closeDialog,setIndex
    });
  }
  function favoriteChange(){persist();window.ReaderFavoriteSync?.changed();}
  function closeDialog(){if(dialog.open)dialog.close();}
  $("dialogClose").onclick=closeDialog;
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    const wasSettings=dialog.classList.contains("pgr-reading-settings");
    PGRReadingSettings.setOpen(dialog,false);
    if(dialogOrigin?.isConnected&&dialogOrigin.getClientRects().length)dialogOrigin.focus({preventScroll:true});
    else if(wasSettings){
      const fallback=document.querySelector(".ss-panel:not([hidden]) .ss-reading")||document.querySelector(".ss-trigger");
      (fallback?.getClientRects().length?fallback:document.querySelector(".pgr-stage-menu"))?.focus({preventScroll:true});
    }
  });
  dialog.addEventListener("click",ev=>{if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeDialog();}});
  function here(){const key=idFor(book.id,chapter.id);return state.pos[key]||=( {line:"",choices:{}} );}
  function choiceFor(line){const p=here().choices[line.id];return line.choices?.find(c=>c.id===p)?.id||line.choices?.[0]?.id;}
  function visibleLines(){if(chapter.movie&&chapter._scene)return PGRBattleReader.append(PGRIntegration.enrich(chapter._scene,here().choices,state.settings.lang,state.settings.commanderGender),chapter.movie,here().choices,state.settings.lang);const enabled=new Map();return chapter.lines.filter(l=>{if(l.when && enabled.get(l.when.line)!==l.when.option)return false;if(l.choices?.length)enabled.set(l.id,choiceFor(l));return true;});}
  function revealPath(line){if(line.battle){if(line.battleGroup)here().choices[line.battleChoice]=line.battleGroup;return;}if(chapter.movie){const r=PGRStoryGraph.routeTo(PGRIntegration.playbackScene(chapter._scene),line.id,here().choices,{gender:state.settings.commanderGender});if(r)here().choices=r.selections;else notify("当前可达分支中未找到这一句。");return;}const map=new Map(chapter.lines.map(l=>[l.id,l]));let parent=line;while(parent?.when){here().choices[parent.when.line]=parent.when.option;parent=map.get(parent.when.line);}}
  let navigation=0;async function go(bid,cid,lid,reading){const turn=++navigation;const nextBook=state.library.find(b=>b.id===bid);if(!nextBook)return;const remembered=state.pos[idFor(bid)]?.chapter;
    const nextChapter=nextBook.chapters.find(c=>c.id===(cid||remembered))||nextBook.chapters[0];
    if(nextChapter.movie && (!nextChapter._scene || PGRText.lacks(nextChapter._scene))){try{const sc=await PGRHome.scene(nextChapter.movie);if(turn!==navigation)return;Object.defineProperty(nextChapter,"_scene",{value:sc,configurable:true,enumerable:false});nextChapter.lines=PGRBattleReader.append(PGRIntegration.playbackScene(sc).lines,nextChapter.movie,{},state.settings.lang,true);}catch(e){if(turn!==navigation)return;notify(e.message);if(!book)document.title="无法读取剧情文件"+" · 战双剧情文库";return;}}
    const switched=book!==nextBook||chapter!==nextChapter;
    const requestedMode=reading?.mode==="text"?"illustrated":reading?.mode;
    const switchingMode=["illustrated","theater"].includes(requestedMode)&&requestedMode!==state.settings.mode;
    if(switchingMode)state.settings.mode=requestedMode;
    if(reading?.language&&(nextChapter.languages||nextBook.languages).includes(reading.language)){
      state.settings.lang=reading.language;state.settings.wantedLang=reading.language;
    }
    if(switched||switchingMode){window.ReaderStage.stop();revealed.clear();}book=nextBook;chapter=nextChapter;state.current=book.id;state.pos[idFor(bid)]={...state.pos[idFor(bid)],chapter:chapter.id};

    // A named target beats manual resume. Continuous listening starts at the next section's first cue.
    if(reading?.start){here().line="";delete here().offset;}
    const bookmarkId=reading?.pin || (!lid&&!reading?.start&&here().resumePin);
    const savedPin=bookmarkId && state.favorites.find(f=>f.id===bookmarkId && f.kind==="sentence" &&
      f.bookId===book.id && f.chapterId===chapter.id);
    if(savedPin && chapter.lines.some(l=>l.id===savedPin.lineId)){
      lid=savedPin.lineId;
      if(savedPin.choices){
        here().choices=Object.fromEntries(chapter.lines.filter(l=>l.choices?.some(c=>c.id===savedPin.choices[l.id]))
          .map(l=>[l.id,savedPin.choices[l.id]]));
      }
    }else if(!lid&&!reading?.start&&!here().line&&chapter.movie){
      const mark=PGRReader.resume(book.id,chapter.movie);
      if(mark && chapter.lines.some(l=>l.id==="a"+mark.node)){
        lid="a"+mark.node;
        reading={...reading,decisions:mark.decisions};
      }
    }
    if(lid&&reading?.decisions){
      const options=new Map(chapter.lines.filter(l=>l.choices).map(l=>[l.id,l.choices]));
      here().choices=Object.fromEntries(reading.decisions.flatMap(([action,answer])=>{
        const key="a"+action,choice=options.get(key)?.[answer];
        return choice?[[key,choice.id]]:[];
      }));
    }
    const target=chapter.lines.find(l=>l.id===lid);if(target){revealPath(target);here().line=target.id;delete here().offset;}
    visible=visibleLines();cursor=Math.max(0,visible.findIndex(l=>l.id===here().line));here().line=visible[cursor]?.id||"";
    // When resuming or linking directly to a later line, only commit the
    // decisions required to reach that line. Keep the next prompt unanswered.
    for(const line of visible.slice(0,cursor)){
      const answer=line.resolvedChoice??line.choices?.[0]?.id;
      if(answer!=null && !line.choices.some(c=>c.id===here().choices[line.id]))here().choices[line.id]=answer;
    }
    closeDialog();PGRHome.opened(book,chapter,here().line,state.settings);render();
    if(reading?.choiceId!=null && lid){
      const idx=cursor;
      requestAnimationFrame(()=>{
        if(turn!==navigation)return;
        const scope=state.settings.mode==="illustrated"?paper.querySelector('[data-stage-row="'+idx+'"]'):paper;
        const option=[...(scope?.querySelectorAll("[data-choice-id]")||[])].find(btn=>btn.dataset.choiceId===String(reading.choiceId));
        if(option)option.focus({preventScroll:true});
      });
    }
    if(state.settings.mode==="text"){if(lid||cursor>0||Number.isFinite(here().offset))scrollToLine(cursor,!!lid,lid?undefined:here().offset);else window.scrollTo(0,0);}else if(switched)window.scrollTo(0,0);persist();}
  function scrollToLine(index,highlight,offset){rendering=true;const node=paper.querySelector('[data-row="'+index+'"]');if(node){if(Number.isFinite(offset))window.scrollBy(0,node.getBoundingClientRect().top-offset*innerHeight);else node.scrollIntoView({block:"center"});if(highlight)node.classList.add("jump");pendingLine=node.getAttribute("data-row");here().offset=node.getBoundingClientRect().top/innerHeight;}requestAnimationFrame(()=>{requestAnimationFrame(()=>{rendering=false;});});}
  function recordEnding(){
    if(book?.pgr && visible.length && cursor===visible.length-1) here().readToEnd=true;
  }
  function setIndex(i){if(!visible.length)return;cursor=Math.max(0,Math.min(visible.length-1,i));here().line=visible[cursor].id;recordEnding();delete here().offset;persist();if(state.settings.mode!=="text")renderBody();}
  function choose(lid,oid){const old=visible[cursor]?.id;here().choices[lid]=oid;visible=visibleLines();cursor=visible.findIndex(l=>l.id===old);if(cursor<0)cursor=Math.max(0,visible.findIndex(l=>l.id===lid));here().line=visible[cursor].id;pendingLine=null;persist();renderBody();}
  function chapterLanguages(){
    if(!book){const current=PGRHome.selection();return current.chapter?.languages?.length?current.chapter.languages:current.book.languages;}
    return chapter?.languages?.length ? chapter.languages : book.languages;
  }
  function openStageLink(entry, params){
    const mode=params.get("mode");
    return go(entry.book,entry.chapter,entry.line,{mode:mode==="text"?"illustrated":mode,language:params.get("lang")});
  }
  function readLanguageLink(params){
    const lang=params.get("lang");
    if(lang&&(Object.hasOwn(content.languages,lang)||Object.hasOwn(window.PGRCatalog?.languageNames||{},lang))){
      state.settings.lang=state.settings.wantedLang=lang;
    }
  }
  function adjustLanguages(){
    const s=state.settings, available=chapterLanguages();
    // A chapter can temporarily lack a translation. Restore the preferred pair when it returns.
    s.wantedLang??=s.lang;
    s.wantedSecond??=s.second;
    s.lang=available.includes(s.wantedLang)?s.wantedLang:available[0];
    s.second=available.includes(s.wantedSecond)&&s.wantedSecond!==s.lang?s.wantedSecond:"";
  }
  function changeDesign(design){
    if(state.settings.design!==design)updateSettings({design});
  }
  function toggleDark(){updateSettings({dark:!state.settings.dark});}
  function applyStyle(){
    const s=state.settings;
    document.body.dataset.theme="pgr";
    if(window.PGRReaderRail)s.design=PGRReaderRail.applyDesign(s.design,changeDesign);
    document.body.dataset.pgrLineNumbers=s.showLineNumbers?"always":"hover";
    document.body.classList.toggle("dark",!!s.dark);
    window.PGRReaderRail?.appearance(!!s.dark,toggleDark);
    document.body.classList.toggle("focus",focused);
    const css=document.documentElement.style;css.setProperty("--size",s.size+"px");css.setProperty("--leading",s.leading);css.setProperty("--measure",s.width+"px");css.setProperty("--split",s.split+"%");
    css.setProperty("--font",({serif:'Georgia,"Songti SC",SimSun,serif',sans:'Inter,"Microsoft YaHei",sans-serif',system:"system-ui,sans-serif"})[s.font]||"serif");}
  function render(){
    if(state.settings.mode==="text")state.settings.mode="illustrated";
    adjustLanguages();applyStyle();
    const s=state.settings;
    if(chapter.movie)visible=visibleLines();
    renderBody();
    document.title=PGRLocal.title(chapter,PGRText.lang)+" · 战双剧情文库";
  }
  function adjacent(offset){const neighbor=book.chapters[book.chapters.indexOf(chapter)+offset];if(neighbor && (chapter.battleMovieStage || neighbor.battleMovieStage))return [book.id,neighbor.id];const p=PGRLocal.placement(chapter.movie);if(p){const entry=p.view.entries[p.index],target=p.view.entries[p.index+offset];return entry.order!=null && target?.order!=null?[target.book,target.chapter]:null;}const next=book.chapters[book.chapters.indexOf(chapter)+offset];if(next)return [book.id,next.id];if(!book.pgr)return null;const b=state.library[state.library.indexOf(book)+offset];return b?.category===book.category?[b.id,(offset>0?b.chapters[0]:b.chapters.at(-1)).id]:null}
  function chapterStep(o, start=false){
    if(o>0 && book?.pgr){
      recordEnding();
      const mode=state.settings.mode;
      if(mode==="text" || mode==="illustrated"){
        const transcript=mode==="illustrated" ? paper.querySelector(".rs-stage-transcript") : null;
        const field=mode==="text"?"data-row":"data-stage-row";
        const last=paper.querySelector("["+field+'="'+(visible.length-1)+'"]');
        const edge=last?.getBoundingClientRect().bottom;
        const viewport=transcript?.getBoundingClientRect();
        if(edge!=null && edge>=(viewport?.top??0) && edge<=Math.min(viewport?.bottom??innerHeight,innerHeight)+2)here().readToEnd=true;
      }
      persist();
    }
    const ref=adjacent(o);if(ref)go(...ref,undefined,{start})}
  function favId(kind,line,text){return idFor(book.id,chapter.id,line.id,kind,kind==="sentence"?"":text);}
  function addFavorite(kind,line,text,note){if(!line||!text)return;const id=favId(kind,line,text);if(!state.favorites.some(x=>x.id===id))state.favorites.unshift({id,kind,
      ...(kind==="sentence"?{choices:Object.fromEntries(visible.slice(0,visible.indexOf(line)+1)
        .filter(l=>l.choices?.some(c=>c.id===here().choices[l.id])).map(l=>[l.id,here().choices[l.id]]))}:{}),
      bookId:book.id,chapterId:chapter.id,lineId:line.id,text,note:note||"",speaker:line.speaker||""});favoriteChange();}
  function bookmarked(l){return state.favorites.some(x=>x.id===favId("sentence",l,""));}
  function bookmark(l){if(bookmarked(l)){state.favorites=state.favorites.filter(x=>x.id!==favId("sentence",l,""));favoriteChange();}else addFavorite("sentence",l,l.text.zh||l.choices?.find(c=>c.id===here().choices[l.id])?.label.zh||"剧情回应");renderBody();}
  function companion(){return {book,chapter,lang:state.settings.lang,go,openDialog,notify,bookmark,bookmarked,isWord:(w,l)=>state.favorites.some(f=>f.id===favId("word",l,w)),
    toggleWord:(w,note,l)=>{const id=favId("word",l,w);if(state.favorites.some(f=>f.id===id)){state.favorites=state.favorites.filter(f=>f.id!==id);favoriteChange();}else addFavorite("word",l,w,note);}};}
  function lookup(word,line,anchor=document.activeElement){if(word?.ja&&window.ReaderJapanese)return ReaderJapanese.word(companion(),word,line||visible[cursor],anchor);window.ReaderCompanion.word(companion(),word,line||visible[cursor],anchor);}
  async function person(name,line,tab){const b=book||PGRHome.selection().book;
    if(b.pgr && window.PGRPersonProfile){
      const details={book:b,chapter:chapter||PGRHome.selection().chapter,lang:state.settings.lang,books:state.library,go,openDialog};
      if(tab==="appearances")return PGRPersonProfile.search(details,line?.speakers?.zh||name);
      return PGRPersonProfile.open(details,name,line);
    }
    try{if(b.pgr)await Promise.all(b.chapters.map(async c=>{if(!c.lines.length)c.lines=(await PGRLocal.scene(c.movie)).lines}));if(book===b)window.ReaderCompanion.people(companion(),name,line,tab);}catch(e){notify(e.message)}}
  function picture(src,caption){window.ReaderCompanion.picture(companion(),src,caption);}
  function writeCell(node,text,lang){if(lang!=="en"||!PGRReadingSettings.lookup||!state.settings.lookup){node.append(document.createTextNode(text||"—"));return;}for(const part of (text||"—").split(/([A-Za-z]+(?:['’\-][A-Za-z]+)*)/g)){if(!part)continue;if(/^[A-Za-z]/.test(part)){const w=el("span","lookup",part);w.dataset.word=part;w.tabIndex=0;w.setAttribute("role","button");w.setAttribute("aria-label","查词 "+part);w.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();w.click();}};node.append(w);}else node.append(document.createTextNode(part));}}
  function cell(line,lang,cls){const node=el("div","cell "+cls);node.lang=lang;if(PGRNarration.isLine(line)){node.append(PGRNarration.label(el("small"),PGRNarration.name(lang)))}else if(line.speaker){const by=el("small");const personButton=button(line.speakers?.[lang]||line.speaker,()=>person(line.speaker,line),"character-link");
    if(book.pgr)window.PGRPersonProfile?.bind(personButton,line,{book,chapter,lang,books:state.library,go,openDialog});
    by.append(personButton);if(state.settings.speakerAvatars&&chapter.movie){const icon=PGRReaderControls.avatar(line);if(icon)by.prepend(icon)}node.append(by);}const item=PGRReaderControls.variant(line.text,lang);
    if(item){if(lang!==item.lang)node.append(el("small","pgr-source-lang",language(item.lang)+"原文"));
      if(item.lang==="ja"&&PGRReadingSettings.lookup&&state.settings.lookup&&window.ReaderJapanese)ReaderJapanese.decorate(node,item.value,{movie:chapter.movie,line,onLookup:PGRReadingSettings.lookup?lookup:null,onPerson:person});
      else writeCell(node,item.value,item.lang);}return node;}
  function dragHandle(name,key,min,max){const b=button(key==="split"?"↔":"⤢",()=>{});b.title=name+"；双击恢复默认";b.setAttribute("aria-label",b.title);b.classList.add(key==="split"?"split-handle":"width-handle");
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);e.preventDefault();const start=e.clientX,value=state.settings[key];const scale=key==="split"?100/paper.clientWidth:2;
      b.onpointermove=ev=>{state.settings[key]=Math.round(Math.max(min,Math.min(max,value+(ev.clientX-start)*scale)));PGRReadingLayout.preserve(applyStyle);};b.onpointerup=b.onpointercancel=()=>{b.onpointermove=null;persist();};};
    b.ondblclick=()=>{state.settings[key]=defaults[key];PGRReadingLayout.preserve(applyStyle);persist();};b.onkeydown=e=>{if(!["ArrowLeft","ArrowRight"].includes(e.key))return;e.preventDefault();state.settings[key]=Math.max(min,Math.min(max,state.settings[key]+(e.key==="ArrowLeft"?-1:1)*(key==="split"?1:20)));PGRReadingLayout.preserve(applyStyle);persist();};return b;}
  function renderBody(){const s=state.settings;if(!book)return;paper.dataset.readingChapter=JSON.stringify([book.id,chapter.id]);progress();
    if(chapter.stageVideo){
      PGRReader.close();
      const key=idFor(book.id,chapter.id), required=chapter.stageClips;
      window.ReaderStage.stop();window.PGRStageCinematics.page(paper,chapter,s.lang,id=>{
        const pos=state.pos[key], played=pos.watchedClips||=[];
        if(!played.includes(id))played.push(id);
        if((chapter.requiredClips || required).every(clip=>played.includes(clip)))pos.readToEnd=true;
        persist();
      },{clipIds:required,mode:s.mode,autoplay:!chapter.stageRecap,step:window.ReaderStage.isStep(),
        onContinue:adjacent(1)?()=>chapterStep(1):null});
      if(!chapter.stageRecap)window.PGRBattleReader.recordsForStage(paper,chapter.stageVideo,s.lang,s.showTranslation && s.second);return;
    }
    if(s.mode!=="text"){paper.className="stage-host";window.ReaderStage.render(paper,{
        favorites:()=>state.favorites.filter(f=>f.kind==="sentence"),
        resumePin(f){return state.pos[idFor(f.bookId,f.chapterId)]?.resumePin===f.id;},
        setResumePin(f){
          const p=state.pos[idFor(f.bookId,f.chapterId)]||={line:"",choices:{}};
          if(p.resumePin===f.id)delete p.resumePin;else p.resumePin=f.id;
          persist();renderBody();
        },
        listenNext:adjacent(1)?()=>chapterStep(1,true):null,
        removePin(id){
          for(const p of Object.values(state.pos))if(p?.resumePin===id)delete p.resumePin;
          state.favorites=state.favorites.filter(f=>f.id!==id);favoriteChange();renderBody();},
        leave(){
          if(!PGRHome.returnToHome())PGRHome.showHome("section",book.id);
        },
        tools:toolsPanel, notify,
        previous:adjacent(-1)?()=>chapterStep(-1):null,
        setMode(mode){
          if(!["illustrated","theater"].includes(mode)||s.mode===mode)return;
          window.ReaderStage.stop();paper.replaceChildren();s.mode=mode;persist();render();
        },
        restart(){here().choices={};visible=visibleLines();setIndex(0);},
        mode:s.mode,book,chapter,lines:visible,index:cursor,lang:s.lang,secondLang:s.second||null,onSettingsChange:updateSettings,settings:s,books:state.library,onIndex:setIndex,onVisibleEnding(){
      if(book?.pgr && !here().readToEnd){here().readToEnd=true;persist();}
    },onReadingPosition(i){if(!visible[i]||cursor===i)return;cursor=i;here().line=visible[i].id;recordEnding();delete here().offset;progress();clearTimeout(persistTimer);persistTimer=setTimeout(persist,120);},onChoice:choose,choices:here().choices,onBookmark:bookmark,onLookup:lookup,onPerson:person,onArt:picture,isBookmarked:bookmarked,go,openDialog,onNextChapter:adjacent(1)?()=>chapterStep(1):null});return;}
    window.ReaderStage.stop();const stacked=s.layout==="stack"||(s.layout==="auto"&&PGRReadingLayout.stacked(paper));const single=!s.second||!s.showTranslation;paper.className=single?"single":stacked?"stack":"parallel";
    const top=el("div","columns");top.append(el("span"));top.append(el("span",null,language(s.lang)+(stacked&&s.second&&s.showTranslation?"　/　"+language(s.second):"")));
    if(!single&&!stacked){const t=el("span");t.append(dragHandle("调整双栏比例","split",24,70),document.createTextNode(language(s.second)));top.append(t);}top.append(dragHandle("调整正文宽度","width",550,1600));
    const fragment=document.createDocumentFragment();fragment.append(top);
    visible.forEach((l,i)=>{const row=el("article","row");row.dataset.row=i;row.dataset.readingLine=l.id;row.append(el("span","num",String(i+1).padStart(2,"0")),cell(l,s.lang,"original"));
      if(s.second&&(s.showTranslation||revealed.has(l.id))){const t=cell(l,s.second,"translation");if(single){t.style.cssText="grid-column:2;grid-row:2;border:0;padding-left:0;color:var(--muted)";}row.append(t);}
      const saved=bookmarked(l);const star=button(saved?"★":"☆",()=>bookmark(l),"star");star.setAttribute("aria-label",(saved?"取消收藏":"收藏")+"第"+(i+1)+"句");star.setAttribute("aria-pressed",String(saved));row.append(PGRReaderInteractions.bookmarkIcon(star));
      if(s.second&&!s.showTranslation){row.append(button(revealed.has(l.id)?"收起译文":"查看译文",()=>{if(revealed.has(l.id))revealed.delete(l.id);else revealed.add(l.id);renderBody();},"reveal"));}
      if(l.choices?.length){if(!Object.values(l.text||{}).some(Boolean))row.classList.add("pgr-choice-row");const opts=el("div","options");opts.append(el("div","pgr-choices-title","回应选项"));opts.setAttribute("aria-label","回应选项");l.choices.forEach(c=>{const opt=button("",()=>choose(l.id,c.id));PGRReaderControls.optionButton(opt,c,l,{chapter,settings:s,lang:s.lang,secondLang:s.second,showSecond:s.showTranslation,onLookup:PGRReadingSettings.lookup?lookup:null});opt.setAttribute("aria-pressed",String(choiceFor(l)===c.id));opts.append(opt);});row.append(opts);}fragment.append(row);});
    paper.replaceChildren(fragment);}
  paper.addEventListener("click",e=>{if(state.settings.mode!=="text"||getSelection()?.toString().trim())return;const word=e.target.closest("[data-word]");if(word)lookup(word.dataset.word,visible[Number(word.closest("[data-row]").dataset.row)],word);else if(state.settings.second&&!state.settings.showTranslation){const row=e.target.closest("[data-row]");if(row&&!e.target.closest("button")&&e.target.closest(".cell")){const id=visible[Number(row.dataset.row)].id;if(revealed.has(id))revealed.delete(id);else revealed.add(id);renderBody();}}});
  function selectionChanged(){selectionButton?.remove();selectionButton=null;const selection=getSelection(),text=selection?.toString().trim();if(!text||!selection.anchorNode||!paper.contains(selection.anchorNode))return;
    const rowOf=n=>n?.parentElement?.closest("[data-row],[data-stage-row],[data-track-row]");const src=rowOf(selection.anchorNode);if(src!==rowOf(selection.focusNode))return;const line=src?visible[Number(src.dataset.row??src.dataset.stageRow??src.dataset.trackRow)]:visible[cursor];if(!line)return;selectionButton=button("收藏选中片段",()=>{addFavorite("phrase",line,text,Object.values(line.text).join("\n"));getSelection()?.removeAllRanges();notify("片段已收藏");selectionButton?.remove();},"selection-btn");selectionButton.onpointerdown=e=>e.preventDefault();document.body.append(selectionButton);}
  document.addEventListener("selectionchange",selectionChanged);
  for(const event of ["wheel","touchmove","pointerdown","keydown"])window.addEventListener(event,()=>{pendingLine=null;},{passive:true,capture:true});
  window.addEventListener("scroll",()=>{if(rendering||scrollTick||!book||state.settings.mode!=="text"||dialog.open)return;scrollTick=requestAnimationFrame(()=>{scrollTick=0;const rows=paper.querySelectorAll("[data-row]");if(!rows.length)return;
    if(pendingLine!==null){const r=rows[Number(pendingLine)]?.getBoundingClientRect();if(r&&r.top<innerHeight&&r.bottom>0)return;pendingLine=null;}
    const y=innerHeight*.30;let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].getBoundingClientRect().bottom<y)lo=mid+1;else hi=mid;}cursor=Math.min(lo,rows.length-1);
    if(book.pgr && visible.length && rows[rows.length-1].getBoundingClientRect().bottom<=innerHeight+2) here().readToEnd=true;
    here().line=visible[cursor]?.id;here().offset=rows[cursor].getBoundingClientRect().top/innerHeight;progress();clearTimeout(persistTimer);persistTimer=setTimeout(persist,120);});},{passive:true});
  window.addEventListener("pagehide",()=>{if(book)persist();});
  new ResizeObserver(()=>{
    const s=state.settings;
    if(book && s.mode==="text" && s.layout==="auto" && s.second && s.showTranslation &&
       paper.classList.contains("stack")!==PGRReadingLayout.stacked(paper)){
      PGRReadingLayout.preserve(renderBody);
    }
  }).observe(paper);
  function plainSelect(values,chosen){const s=el("pgr-select");for(const [v,label] of values)option(s,v,label);s.value=chosen;return s;}
  function field(label,node){const wrap=el("label","field",label);wrap.append(node);return wrap;}
  function updateSettings(changes,save=true){
    changes={...changes};
    const s=state.settings;
    const changed=Object.keys(changes).filter(key=>s[key]!==changes[key]);
    if(changed.length){
      Object.assign(s,changes);
      const translations=changed.includes("lang")||changed.includes("second");
      if(translations){
        s.wantedLang=s.lang;
        s.wantedSecond=s.second;
      }
      const routeChanged=["commanderGender","voiceLang","lang"].some(key=>changed.includes(key))&&chapter?.movie;
      if(routeChanged){
        const previous=visible[cursor]?.id;
        visible=visibleLines();
        const anchor=visible.findIndex(line=>line.id===previous);
        cursor=anchor>=0?anchor:Math.max(0,Math.min(cursor,visible.length-1));
        here().line=visible[cursor]?.id||"";
      }
      const rebuild=routeChanged||changed.some(key=>["layout","showTranslation","lookup"].includes(key))
        || (s.mode!=="theater"&&changed.includes("speakerAvatars"))
        || (s.mode==="theater"&&changed.some(key=>key==="size"||key==="wheel"||key==="showStepLineNumbers"));
      const apply=()=>{
        if(translations&&book)render();
        else {
          applyStyle();
          if(rebuild)renderBody();
        }
      };
      if(window.PGRReadingLayout)PGRReadingLayout.preserve(apply);
      else apply();
    }
    // A slider commit persists the last preview even if the value hasn't changed.
    if(save)persist();
  }
  function setFocus(on){
    if(focused===on)return;
    const apply=()=>{
      focused=on;
      document.body.classList.toggle("focus",on);
      window.PGRReaderControls?.focusChanged(on);
    };
    if(window.PGRReadingLayout)PGRReadingLayout.preserve(apply);else apply();
  }
  window.PGRReaderFocus = () => setFocus(!focused);
  function settings(fromDirectory=false){
    const body=openDialog("阅读设置",true);
    PGRReadingSettings.open(body,{
      values:state.settings, defaults, languages:chapterLanguages().map(code=>[code,language(code)]),
      designPicker:window.PGRReaderRail?.designPicker,
      commanderRoute:!!(book||PGRHome.selection().book)?.pgr,
      returnToDirectory:fromDirectory?()=>toolsPanel("directory"):null,
      update:updateSettings
    });
  }
  function saveFile(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=el("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  const mimeMap={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif",avif:"image/avif",wav:"audio/wav",mp3:"audio/mpeg",ogg:"audio/ogg",opus:"audio/opus",ogv:"video/ogg",m4a:"audio/mp4",aac:"audio/aac",flac:"audio/flac",mp4:"video/mp4",webm:"video/webm"};
  function dataUrl(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error("无法读取素材："+file.name));const mime=mimeMap[file.name.split(".").pop().toLowerCase()]||file.type;r.readAsDataURL(file.slice(0,file.size,mime));});}
  function cleanPath(path){const parts=[];for(const p of path.replaceAll("\\","/").split("/")){if(p==="."||!p)continue;if(p===".."){if(!parts.length)throw Error("素材路径超出了作品文件夹。");parts.pop();}else parts.push(p);}return parts.join("/");}
  async function resolveFiles(b,files,manifest){const lookup=new Map(files.map(f=>[cleanPath(f.webkitRelativePath||f.name),f]));const cache=new Map();const base=manifest?.webkitRelativePath?.split("/").slice(0,-1).join("/")||"";
    const paths=new Set([...content.mediaSlots(b).map(slot=>slot.obj[slot.key]),...Object.values(b.mediaFallbacks||{})]),rewrite=new Map();
    for(const p of paths){if(!p||/^(data:|https?:)/i.test(p))continue;
      const path=cleanPath([base,p].filter(Boolean).join("/")),f=lookup.get(path);if(!f)throw Error("找不到素材「"+p+"」。请用“导入作品文件夹”同时选择 book.json 和它引用的素材。");
      if(!cache.has(path))cache.set(path,await dataUrl(f));rewrite.set(p,cache.get(path));}
    return content.validate(content.remapMedia(b,rewrite));}
  async function installBook(b){const idx=state.library.findIndex(x=>x.id===b.id);await writeBooks([b]);if(idx<0)state.library.push(b);else state.library[idx]=b;go(b.id,null);notify("已导入《"+b.title+"》");}
  function importPanel(){const body=openDialog("导入自己的作品"),form=el("div","fields"),status=el("div","err");status.setAttribute("role","status");body.append(form);
    form.append(el("p","help","文章可以直接粘贴。有图片、声音或分支的作品，可将书稿和素材放在同一文件夹导入。作品保存在当前浏览器。"));
    const title=PGRUI.input({placeholder:"作品名称"});const lang=plainSelect(Object.entries(content.languages),"zh"),second=plainSelect([["","单语"],...Object.entries(content.languages)],"");
    const text=PGRUI.textarea({rows:6});text.placeholder="# 第一章\n潮水涨了。 || The tide rose.\n灯还亮着。 || The light was still on.";
    async function take(fn){status.className="help";status.textContent="正在读取…";try{const b=await fn();if(state.library.some(x=>x.id===b.id)){status.replaceChildren(document.createTextNode("文库已有相同 ID 的作品。 "),button("用新版更新《"+b.title+"》",async()=>{try{await installBook(b);}catch(e){status.textContent=e.message;}}));return;}await installBook(b);}catch(e){status.className="err";status.textContent=e.message||"导入失败。";}}
    const fields=el("div","inline");fields.append(field("正文语言",lang),field("对照语言",second));
    const txtOptions=()=>({title:title.value.trim()||"未命名作品",lang:lang.value,secondLang:second.value||undefined});
    form.append(field("书名",title),fields,field("粘贴正文",text),el("p","help","以 # 开头的行作为章名，每个非空正文行是一句。双语用 || 或 Tab 分隔，先选好两种语言。"),button("导入这篇正文",()=>take(()=>content.fromText(text.value,txtOptions())),"primary"));
    const file=el("input");file.type="file";file.hidden=true;file.accept=".json,.txt,.md";file.setAttribute("aria-label","导入作品文件");file.onchange=()=>{const f=file.files[0];if(!f)return;take(async()=>{const raw=await f.text();return f.name.toLowerCase().endsWith(".json")?resolveFiles(content.validate(raw),[],f):content.fromText(raw,{...txtOptions(),title:title.value.trim()||f.name.replace(/\.[^.]+$/,"")});});};
    const folder=el("input");folder.type="file";folder.hidden=true;folder.multiple=true;folder.setAttribute("webkitdirectory","");folder.setAttribute("aria-label","导入作品文件夹");folder.onchange=()=>{const files=Array.from(folder.files);if(!files.length)return;take(async()=>{const manifests=files.filter(f=>f.name.toLowerCase()==="book.json");if(manifests.length!==1)throw Error("文件夹内需要恰好一份名为 book.json 的作品清单。");const f=manifests[0];return resolveFiles(content.validate(await f.text()),files,f);});};
    const pick=(input,text,icon)=>{const w=el("div","inline");w.append(PGRUI.button(text,()=>input.click(),{icon}),input);return w;};
    form.append(field("导入文件（TXT、MD 文本或 JSON）",pick(file,"选择文件","file-text")),field("导入作品文件夹（book.json 和本地图片、音视频）",pick(folder,"选择文件夹","folder-open")),status);
    const guide=el("div","fields"),details=PGRUI.details("制作带分支和媒体的作品",guide);
    guide.append(el("p","help","下载示例包并解压。修改 book.json 的书名、作品 id、正文和角色，用自己的素材替换 assets 内文件，再选择整个示例文件夹。choices 定义选项，when 决定哪些句子随选项出现。更新作品时保留原来的书、章和行 id。"));
    const dl=el("a",null,"下载示例作品包（书稿、立绘、图片、音视频）");dl.href=document.getElementById("starter-data")?.textContent||"starter.zip";dl.download="双页文库-示例作品.zip";PGRUI.asButton(dl,"link","default");guide.append(dl);form.append(details);}
  async function publishBook(){if(book.pgr){notify("游戏本地版已在此文件夹；复制整个文件夹即可转移，正文也可导出为 TXT / EPUB / PDF。");return}try{const selected=structuredClone(book);let html=initialPage||await PGRLocal.template();
    if(!html){if(location.protocol==="file:")throw Error("请打开同一文件夹的 portable.html 后导出，或通过本地 HTTP 服务打开 index.html。");const r=await fetch("portable.html");if(!r.ok)throw Error("无法读取离线阅读器模板。");html=await r.text();}
    const template=new DOMParser().parseFromString(html,"text/html");const builtin=JSON.parse(template.getElementById("bundled-media")?.textContent||"{}");
    content.remapMedia(selected,new Map(Object.entries(builtin)));
    template.getElementById("published-library").textContent=JSON.stringify({edition:"-"+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,"0")).join(""),books:[selected]}).replaceAll("<","\\u003c");
    template.title=selected.title+" · 双页文库";saveFile(selected.title.replace(/[\\/:*?"<>|]/g,"_")+".html","<!doctype html>\n"+template.documentElement.outerHTML,"text/html;charset=utf-8");notify("已导出作品网站");}catch(e){notify(e.message||"导出失败");}}
  function backup(){saveFile("双页文库-备份.json",JSON.stringify({format:"folio-backup-1",edition:"pgr-local",stageAchievements:window.PGRStageAchievements?.exportRecords(state.pos),books:state.library.filter(b=>!b.pgr),favorites:state.favorites,pos:state.pos,current:state.current,settings:state.settings}),"application/json");}
  async function importBackup(file){if(!file)return;try{const data=JSON.parse(await file.text());if(data.format!=="folio-backup-1"||!Array.isArray(data.books)||(!data.books.length&&data.edition!=="pgr-local")||!Array.isArray(data.favorites))throw Error("请选择本阅读器导出的备份 JSON。");
    const incoming=data.books.map(content.validate),mergedBooks=new Map(state.library.map(x=>[x.id,x]));for(const b of incoming)mergedBooks.set(b.id,b);
    const kept=new Map(state.favorites.map(x=>[x.id,x]));for(const f of data.favorites){if(!f||!["sentence","word","phrase"].includes(f.kind)||typeof f.text!=="string"||typeof f.id!=="string")throw Error("备份中的收藏记录无效。");kept.set(f.id,f);}
    const positions={...state.pos};for(const [k,v] of Object.entries(data.pos||{})){if(!v||typeof v!=="object")continue;if(typeof v.chapter==="string")positions[k]={chapter:v.chapter,...(v.readConfirmed===true || positions[k]?.readConfirmed===true?{readConfirmed:true}:{})};else if(typeof v.line==="string")positions[k]={line:v.line,...(v.readToEnd===true || positions[k]?.readToEnd===true?{readToEnd:true}:{}),...(Number.isFinite(v.offset)?{offset:v.offset}:{}),choices:Object.fromEntries(Object.entries(v.choices||{}).filter(([a,b])=>typeof b==="string"&&!["__proto__","constructor","prototype"].includes(a)))};}
    if(incoming.length)await writeBooks(incoming);state.library=[...mergedBooks.values()];state.pos=positions;if(data.stageAchievements)window.PGRStageAchievements?.importRecords(data.stageAchievements,state.pos);state.favorites=[...kept.values()];favoriteChange();if(data.settings){for(const k of Object.keys(defaults))if(typeof data.settings[k]===typeof defaults[k])state.settings[k]=data.settings[k];}go(mergedBooks.has(data.current)?data.current:(incoming[0]?.id||state.library[0].id));notify("备份已合并到文库");}catch(e){notify(e.message||"恢复失败。");}}
  async function toolsPanel(kind,restore=false){const ctx={positions:state.pos,setReadConfirmed(b,value){const pos=state.pos[idFor(b.id)]||={chapter:""};if(value)pos.readConfirmed=true;else delete pos.readConfirmed;persist();},onFavorites:()=>toolsPanel("favorites"),onSearch:()=>toolsPanel("search"),onStoryGuide:()=>PGRStoryGuide.open(ctx),books:state.library,book,chapter,lang:state.settings.lang,secondLang:state.settings.second||null,favorites:state.favorites,onJump:(bid,cid,lid,reading)=>go(bid,cid,lid,
      reading || (lid && (kind==="search"||kind==="favorites")?{mode:"illustrated"}:undefined)),
    onUnfavorite:id=>{state.favorites=state.favorites.filter(f=>f.id!==id);favoriteChange();renderBody();},
    onMergeFavorites:items=>{const known=new Map(state.favorites.map(f=>[f.id,f])),before=known.size;for(const f of items){if(!f||!["sentence","word","phrase"].includes(f.kind)||!["bookId","chapterId","lineId","text"].every(k=>typeof f[k]==="string"))throw Error("收藏记录格式无效。");const id=idFor(f.bookId,f.chapterId,f.lineId,f.kind,f.kind==="sentence"?"":f.text);if(!known.has(id))known.set(id,{id,bookId:f.bookId,chapterId:f.chapterId,lineId:f.lineId,kind:f.kind,text:f.text,note:String(f.note||""),speaker:String(f.speaker||"")});}state.favorites=[...known.values()];favoriteChange();renderBody();return known.size-before;},onPerson:person,onSettings:()=>settings(true),onImport:window.PGRLocal.visitor?null:importPanel,onPublishBook:publishBook,onExportBackup:backup,onImportBackup:importBackup,openDialog,closeDialog,notify};
    PGRHome.context(ctx,kind);
    if(kind==="home")return PGRLocal.directory(ctx);
    if(kind==="directory"){if(PGRHome.returnToHome())return;return PGRLocal.directory(ctx);}if(kind==="search")return PGRLocal.search(ctx,restore);if(kind==="report")return PGRLocal.report(ctx);
    if(kind==="download"&&book.pgr){const selected=book;const queue=[...book.chapters];try{await Promise.all(Array.from({length:5},async()=>{while(queue.length){const c=queue.shift();if(c.movie){const scene=await PGRLocal.scene(c.movie);c.lines=scene.lines;}}}));if(book!==selected)return;}catch(e){notify(e.message);return}}
    window.ReaderTools.open(kind,ctx);}
  document.addEventListener("keydown",e=>{if(!book||e.defaultPrevented||!document.getElementById("story-reader").hidden)return;if(e.key==="Escape"&&focused&&!dialog.open){e.preventDefault();setFocus(false);return;}if(dialog.open||e.altKey||e.ctrlKey||e.metaKey||/^(input|select|textarea)$/i.test(e.target.tagName))return;if(e.key==="/"){e.preventDefault();toolsPanel("search");}if(e.key==="?"){e.preventDefault();settings();}});
  async function init(){await PGRLocal.catalogReady();readState();
    await PGRText.start(state.settings,window.PGRCatalog);Object.assign(state.settings,{
      mode:state.settings.mode==="illustrated"?"illustrated":"theater"});
    applyStyle();window.ReaderFavoriteSync?.configure({edition,getFavorites:()=>state.favorites,apply:values=>{state.favorites=values;persist();if(book)renderBody();},onBackup:()=>{const d=document.querySelector("details.rt-backup");if(d){d.open=true;d.scrollIntoView({block:"center"});}}});let stored=[];try{db=await database();stored=window.PGRLocal.visitor?[]:await allBooks();}catch{notify("浏览器存储不可用，本次可阅读内置作品。");}const builtins=window.PGRCatalog?[...(window.PGRStageCinematics?.attach(PGRCatalog.books) || PGRCatalog.books),...(window.ReaderInstalledBooks||[]).map(content.validate)]:(embedded?.books?.length?embedded.books.map(content.validate):[content.sample]);const map=new Map(builtins.map(b=>[b.id,b]));for(const b of stored)map.set(b.id,b);
    const localMedia=new Map(Object.entries(JSON.parse($("bundled-media")?.textContent||"{}")));if(localMedia.size)for(const b of map.values())content.remapMedia(b,localMedia);
    state.library=[...map.values()];
    await PGRHome.start({state,persist,go,toolsPanel,readLanguageLink,openStageLink,closeDialog,notify,cancelNavigation(){navigation++},
      reset(){
        navigation++;
        PGRReader.close();if(book)window.ReaderStage.stop();
        book=chapter=null;visible=[];cursor=0;paper.replaceChildren();delete paper.dataset.readingChapter;
        if(focused)setFocus(false);
      }
    });}
  init().catch(e=>{PGRHome.error();document.title="阅读器无法打开"+" · 战双剧情文库";notify(e.message||"阅读器无法打开");});
})();
