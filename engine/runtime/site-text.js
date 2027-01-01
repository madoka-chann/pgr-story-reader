/* The languages of the site. Runs right after phone-screen.js and before every other program, so the words are there
   when the first of them is needed. The reader picks one first language for both of these (Language.tsx); they are
   kept apart because a reader may have chosen them apart before, and a link may bring only the story's:
     PGRText.lang     the interface. Changing it opens the page again at the same place.
     PGRText.story()  the text of the story: one language, or a second one beside it. Changes without a reload.
   scripts/site-text.cjs turns the Chinese strings of the programs into siteText("…"). The comment there says how to write such words. */
(() => {
  'use strict';
  const root=document.documentElement,data=root.dataset;
  // The names each language calls itself, and the tags that let browsers choose fonts and voices.
  const NAMES={zh:'简体中文',tw:'繁體中文',ja:'日本語',ko:'한국어',en:'English'};
  const TAGS={zh:'zh-CN',tw:'zh-Hant',ja:'ja',ko:'ko',en:'en'};
  const PLACES={zh:'zh-CN',tw:'zh-TW',ja:'ja-JP',ko:'ko-KR',en:'en-US'};
  const UI='pgr-site-language',api=data.api||'';
  const files=JSON.parse(data.texts||'{}'),available=(data.languages||'').split(' ').filter(lang=>NAMES[lang]);
  const known=lang=>lang==='zh'||available.includes(lang);
  const store={get(key){try{return localStorage.getItem(key)}catch{return null}},set(key,value){try{localStorage.setItem(key,value)}catch{/* for this visit only */}}};
  let page=window;
  try{page=window.PGRScreen?.page||window}catch{/* the site's own address will do */}
  // The directory tidies its address, so the language of the link that led here is kept for this tab until the reader chooses.
  const LINK='pgr-link-language',visit={get(){try{return sessionStorage.getItem(LINK)}catch{return null}},set(code){try{code?sessionStorage.setItem(LINK,code):sessionStorage.removeItem(LINK)}catch{/* for this page only */}}};
  const asked=new URLSearchParams(page.location.search).get('lang')||new URLSearchParams(page.location.hash.slice(1)).get('lang');
  if(asked)visit.set(known(asked)?asked:null);
  const link=asked||visit.get();
  const saved=store.get(UI),testing=saved==='test';
  /** The first language of the browser that the site has too. Chinese is told apart by its script: zh-HK reads tw, zh-Hans-HK zh. */
  function native(){
    // Search engines render the page with an English browser. What they list stays the Chinese title.
    if(/bot\b|crawler|spider/i.test(navigator.userAgent))return 'zh';
    for(const tag of navigator.languages||[])try{
      const {language,script}=new Intl.Locale(tag).maximize(),code=language==='zh'&&script==='Hant'?'tw':language;
      if(code==='zh'||files[code]&&available.includes(code))return code;
    }catch{/* not a language tag */}
    return 'zh';
  }
  // The story takes this language over from the interface. It stands until the reader chooses one for the story.
  const FOLLOW='pgr-story-language-next';
  // Decided once, on the first visit, and kept. Readers from before this was asked have something else of the site in
  // their storage, and stay with the Chinese they had.
  const FIRST='pgr-first-language';
  let own=store.get(FIRST),fresh=null;
  if(!saved&&!own){
    let been=false;
    try{been=Object.keys(localStorage).some(key=>/^(pgr[-:]|folio-|reader-)/.test(key))}catch{/* every visit is the first */}
    own=been?'zh':native();
    store.set(FIRST,own);
    if(own!=='zh')store.set(FOLLOW,fresh=own);
  }
  // Somebody who follows a link and has never chosen gets the interface in the language of the link, before that of the browser.
  const lang=testing?'en':files[saved]||saved==='zh'?saved:link==='zh'||files[link]&&available.includes(link)?link:files[own]?own:'zh';
  const plurals=new Intl.PluralRules(PLACES[lang]);
  const books=new Map(); // language → what the game itself calls people, chapters and sections
  let words=null;
  const missing=new Set(),said=new Set();

  /** {0} is a value. {0|chapter|chapters} picks the word that goes with the number. */
  function fill(text,values){
    return text.replace(/\{(\d)(?:\|([^{}|]*)\|([^{}|]*))?\}/g,(all,at,one,many)=>{
      const value=values[at];
      if(one===undefined)return value===undefined?all:String(value);
      return plurals.select(Number(String(value).replace(/[^\d.]/g,'')))==='one'?one:many;
    });
  }
  // Names from the game's own tables often come in parts: "主线·1·涂鸦艺术", "通关普通剧情1-2". They are answered part by
  // part, with the numbers left out: "通关普通剧情{0}-{1}".
  const HAN=/[\u3400-\u9fff]/,GAP=/(\s*[·：|　_\/（）]\s*|:\s+|\s+-\s+)/,CODE=/^([A-Z]{0,3}\d[\d-]*[A-Z]?\s*)(.+)$/,MARKS={'：':': ','（':' (','）':')'},answers=new Map();
  function look(key){
    const names=books.get(lang),whole=words?.[key]??names?.titles[key]??names?.names[key]??names?.texts?.[key];
    if(whole!==undefined||!/\d/.test(key))return whole;
    const numbers=[],found=words?.[key.replace(/\d+/g,number=>'{'+(numbers.push(number)-1)+'}')];
    return found&&fill(found,numbers);
  }
  function answer(key){
    if(answers.has(key))return answers.get(key);
    let found=look(key);
    if(found===undefined&&key.length<60&&!key.includes('{')){
      const parts=key.split(GAP).map(part=>HAN.test(part)?look(part)??(CODE.test(part)?part.replace(CODE,(all,number,rest)=>{const name=look(rest);return name===undefined?all:number+(lang==='en'&&!/\s$/.test(number)?' ':'')+name;}):undefined):(lang==='en'||lang==='ko')&&MARKS[part.trim()]||part);
      if(parts.length>1||CODE.test(key))if(parts.every(part=>part!==undefined)&&(lang!=='en'||!parts.some(part=>HAN.test(part))))found=parts.join('');
    }
    if(books.has(lang))answers.set(key,found);
    return found;
  }
  function siteText(key,...values){
    if(typeof key!=='string'||!key)return key;
    // What follows ## only tells two uses of one word apart: "书签##一页" is the page, "书签" the button that adds one.
    let text=key.split('##')[0];
    // The language "test" exists for scripts/test-languages.cjs: whatever still reads Chinese on a page was never looked up.
    if(testing)text=text.replace(/[\u3400-\u9fff、，。：；！？（）《》“”]/g,'¤');
    else if(lang!=='zh'){
      const found=answer(key);
      if(found!==undefined)text=found;
      else if(lang==='en'&&HAN.test(key))missing.add(key);
    }
    if(values.length)text=fill(text,values);
    if(text!==key&&text.length>12)said.add(text);
    return text;
  }
  const PGRText=window.PGRText={
    lang,available,names:NAMES,tags:TAGS,locale:PLACES[lang],testing,missing,
    /** Every language of the interface, the present one first in none of them: the order never changes. */
    choices:['zh',...Object.keys(NAMES).filter(code=>files[code])],
    words(table){
      words=table;
      // iOS “添加到主屏幕”优先读这个 meta，译表载入后立即同步成当前语言。
      const appTitle=document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if(appTitle&&HAN.test(appTitle.content))appTitle.content=siteText(appTitle.content);
    },
    dictionary(table){books.set(table.lang,table);return table;},
    /** A calendar day in words. Not left to the browser: some phones answer "2026 M12 27". */
    date(day,year=true){
      const y=day.getFullYear(),m=day.getMonth()+1,d=day.getDate();
      if(lang==='en')return 'January February March April May June July August September October November December'.split(' ')[m-1]+' '+d+(year?', '+y:'');
      const [a,b,c]=lang==='ko'?['\uB144 ','\uC6D4 ','\uC77C']:['\u5E74','\u6708','\u65E5'];
      return (year?y+a:'')+m+b+d+c;
    },
    /** What the game calls this person or title in a language of the story. */
    called(text,code){
      if(code==='zh'||!text)return text;
      const table=books.get(code);
      return table?.names[text]??table?.titles[text]??text;
    },
    sectionName(book,section,code){return books.get(code)?.sections[book]?.[section];},
    bookName(book,code){return books.get(code)?.books[book];},
    translated(movie,code){return code==='zh'||!books.get(code)?.untranslated.includes(movie);},
    /** Texts of the game that exist in Chinese only stay Chinese and say so. */
    original(node){
      const text=node.textContent;
      if(lang==='zh'||testing||!HAN.test(text)||answer(text)!==undefined||said.has(text))return node;
      node.lang=TAGS.zh;node.dataset.only=siteText('仅有简体中文');
      return node;
    },
    /** Lists and dates the way the language writes them. */
    list:items=>items.join(({zh:'、',tw:'、',ja:'、'})[lang]||', '),
    /** Fades the page out, for a change of language that opens it again. False while it is already going. */
    async cover(){
      if(veil)return false;
      // The colour of the novel's paper. Everything else on this site is dark.
      const paper=document.querySelector('.sr-paper'),ink=paper&&getComputedStyle(paper).backgroundColor;
      drape(ink&&!/^rgba\(.*, 0\)$/.test(ink)?ink:'#0b1016','0');
      getComputedStyle(veil).opacity; // the fade needs a start that was already drawn
      await fade('1');
      return true;
    },
    async uncover(){
      const gone=veil;
      if(!gone)return;
      gone.style.pointerEvents='none';
      await fade('0');
      gone.remove();if(veil===gone)veil=null;
    },
    choose(next){
      if(next===lang||next!=='zh'&&!files[next])return;
      // The story follows the interface as long as nobody told them apart.
      if(settings&&settings.lang===lang)store.set(FOLLOW,next);
      store.set(UI,next);visit.set(null);
      // The address may still name the languages from before, and they would win over what was just chosen.
      const at=new URL(page.location.href);
      at.searchParams.delete('lang');at.searchParams.delete('second');
      try{page.history.replaceState(page.history.state,'',at.href);}catch{/* a sandboxed file viewer */}
      PGRText.beforeLeave?.();
      if(veil)try{sessionStorage.setItem(VEIL,veil.style.backgroundColor)}catch{/* the new page just appears */}
      window.location.reload();
    }
  };
  // A new first language opens the page again. One plain sheet hides that: it fades in over the old page, the new page
  // starts under the same sheet, and it fades out once there is something to read.
  const VEIL='pgr-language-veil';
  let veil=null;
  function drape(ink,opacity='1'){
    veil=document.createElement('div');veil.popover='manual';veil.className='pgr-language-veil';veil.setAttribute('aria-hidden','true');
    veil.style.cssText='position:fixed;inset:0;z-index:2147483647;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;transition:opacity var(--u-show,.24s) ease';
    veil.style.backgroundColor=ink;veil.style.opacity=opacity;
    root.append(veil);veil.showPopover?.(); // above open dialogs too, where the browser can
  }
  const pause=ms=>new Promise(done=>setTimeout(done,ms));
  function fade(to){
    veil.style.opacity=to;
    // A page in the background draws no frames, so the end of the fade is not waited for longer than this.
    return Promise.race([Promise.allSettled(veil.getAnimations().map(run=>run.finished)),pause(700)]);
  }
  async function arrive(){
    const late=performance.now()+8000,raised=new Set();
    const shown=()=>document.querySelector('.sr-page[data-reading-line],#pgr-home:not([hidden]) .gd-shell,#pgr-home [role=alert]');
    // The strip with the languages opens again by itself, and what opens last lies on top.
    const watch=new MutationObserver(()=>{
      for(const dialog of document.querySelectorAll('dialog[open]'))if(!raised.has(dialog)){raised.add(dialog);veil?.hidePopover?.();veil?.showPopover?.();}
    });
    watch.observe(root,{subtree:true,childList:true,attributeFilter:['open']});
    while(!shown()&&performance.now()<late)await pause(30);
    await Promise.race([document.fonts.ready,pause(800)]);
    await pause(200); // the first pictures
    watch.disconnect();
    await PGRText.uncover();
  }
  try{const ink=sessionStorage.getItem(VEIL);if(ink){sessionStorage.removeItem(VEIL);drape(ink);arrive();}}catch{/* the page just appears */}
  window.siteText=siteText;
  // 各处建元素、建键都用这一份。raw 照写，text 先按界面语言换字。
  const dom=say=>{
    const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=say(text);return node};
    return {el,button(text,cls,run){const node=el('button',cls,text);node.type='button';node.onclick=run||null;return node}};
  };
  window.PGRDom={raw:dom(text=>text),text:dom(siteText)};
  root.lang=TAGS[lang];
  const appManifest=document.querySelector('link[rel="manifest"]');
  if(appManifest)appManifest.setAttribute('href','/app.webmanifest?lang='+lang);
  // Every page asks for these two Chinese fonts by name. In another language the same names stand for its own font, so
  // characters that China, Japan and Korea write differently come out right without a second list in every style sheet.
  const FONTS={
    tw:[['PingFangTC-Regular','PingFang TC Regular','Microsoft JhengHei','Noto Sans CJK TC'],['PingFangTC-Semibold','PingFang TC Semibold','Microsoft JhengHei Bold','Noto Sans CJK TC Bold']],
    ja:[['HiraginoSans-W4','Hiragino Sans W4','Yu Gothic Medium','YuGothic-Medium','Noto Sans CJK JP'],['HiraginoSans-W6','Hiragino Sans W6','Yu Gothic Bold','YuGothic-Bold','Noto Sans CJK JP Bold']],
    ko:[['AppleSDGothicNeo-Regular','Apple SD Gothic Neo Regular','Malgun Gothic','Noto Sans CJK KR'],['AppleSDGothicNeo-Bold','Apple SD Gothic Neo Bold','Malgun Gothic Bold','Noto Sans CJK KR Bold']]
  }[lang];
  if(FONTS&&window.FontFace)for(const family of ['PingFang SC','Microsoft YaHei','Microsoft YaHei UI'])FONTS.forEach((names,bold)=>
    document.fonts.add(new FontFace(family,names.map(name=>'local("'+name+'")').join(','),{weight:bold?'600 900':'100 500'})));
  if(lang!=='zh'){
    // The words that stand in the page itself (src/index.html) are changed while it is being read.
    const say=element=>{
      for(const name of ['aria-label','title'])if(element.hasAttribute(name)&&HAN.test(element.getAttribute(name)))element.setAttribute(name,siteText(element.getAttribute(name)));
      for(const node of element.childNodes)if(node.nodeType===3&&HAN.test(node.data))node.data=siteText(node.data.trim());
    };
    const first=new MutationObserver(changes=>{
      for(const {target} of changes)if(target.nodeType===1&&target!==document.head){say(target);for(const child of target.children)say(child);}
    });
    first.observe(root,{childList:true,subtree:true});
    addEventListener('DOMContentLoaded',()=>{first.disconnect();document.querySelectorAll('body>*:not(#story-reader),.shell *').forEach(say);},{once:true});
    // Blocking on purpose: nothing may be drawn in Chinese first and change afterwards.
    document.write('<script src="'+files[lang]+'"><\/script>');
    if(available.includes(lang))document.write('<script src="'+api+'languages/'+lang+'/names.js"><\/script>');
  }

  /* ---- The text of the story ---- */
  let settings=null;
  const tasks=new Map();
  async function part(code,key){
    const answer=await fetch(api+'languages/'+code+'/'+key,{signal:AbortSignal.timeout?.(20000)});
    if(!answer.ok||answer.status===204)throw Error('HTTP '+answer.status);
    return answer.json();
  }
  function once(key,run){
    if(!tasks.has(key))tasks.set(key,run().catch(error=>{tasks.delete(key);throw error;}));
    return tasks.get(key);
  }
  const ready=code=>code==='zh'||books.has(code)?Promise.resolve(books.get(code)):once('names/'+code,()=>part(code,'names').then(PGRText.dictionary));
  const merged=new WeakMap();
  /** Adds the official text to the lines of a section. They are found by the number of the action, never by their place. */
  function add(scene,code,text){
    for(const line of scene.lines){
      const mine=text.lines[line.id];
      if(!mine)continue;
      if(mine[0]&&line.text)line.text[code]=mine[0];
      if(mine[1]>=0&&line.speakers)line.speakers[code]=text.speakers[mine[1]];
      if(mine[2])for(const choice of line.choices||[])if(mine[2][choice.id])choice.label[code]=mine[2][choice.id];
    }
    for(const node of scene.nodes||[])if(text.theme?.[node.id])(node.regionalTheme||={})[code]=text.theme[node.id];
  }
  async function withText(scene,codes=chosen()){
    const have=merged.get(scene)||new Set();merged.set(scene,have);
    await Promise.all(codes.filter(code=>code!=='zh'&&!have.has(code)).map(async code=>{
      const names=await ready(code);
      if(!names.untranslated.includes(scene.id))add(scene,code,await part(code,'story/'+encodeURIComponent(scene.id)));
      have.add(code);
    }));
    return scene;
  }
  const chosen=()=>settings?[settings.lang,settings.second].filter(Boolean):['zh'];
  Object.assign(PGRText,{
    ready,part,withText,
    /** A section opened earlier may still be without the language chosen since. */
    lacks:scene=>chosen().some(code=>code!=='zh'&&!merged.get(scene)?.has(code)),
    /** What the reader kept, checked against the languages that are here. Called once, before the first page. */
    async start(kept,catalog){
      settings=kept;
      const next=store.get(FOLLOW)??fresh;
      // A link in Chinese goes before the browser's language, but not before one the reader has chosen.
      const first=link&&(link!=='zh'||!saved)&&known(link)?link:next;
      if(first&&known(first)){kept.lang=first;if(kept.second===first)kept.second='';}
      if(!known(kept.lang))kept.lang='zh';
      if(!known(kept.second)||kept.second===kept.lang)kept.second='';
      kept.wantedLang=kept.lang;kept.wantedSecond=kept.second||'';kept.showTranslation=true;
      const second=new URLSearchParams(page.location.search).get('second');
      if(second&&known(second)&&second!==kept.lang)kept.second=kept.wantedSecond=second;
      const languages=['zh',...available];
      for(const book of catalog?.books||[]){book.languages=languages;for(const section of book.chapters)section.languages=languages;}
      try{await Promise.all([lang,...chosen()].filter(known).map(ready));}
      catch{PGRText.failed=chosen();kept.lang=kept.wantedLang='zh';kept.second=kept.wantedSecond='';}
      PGRText.name(catalog);
    },
    /** Puts the official titles beside the Chinese ones. */
    name(catalog){
      // Scripts without a home are filed as the numbers of the first and the last: 「HG16104BA — HG16802BA」. Everywhere they
      // go by the name they have in the directory (EXTRA_REGIONS in life-tree-data.mjs counts them the same way).
      const scripts=(catalog?.books||[]).filter(book=>/^[\dA-Z]+ — [\dA-Z]+$|^未编目剧本/.test(book.title));
      scripts.forEach((book,n)=>{const name='未编目 '+String(n+1).padStart(2,'0');(book.regionalNames||={})[lang]=lang==='zh'?name:answer(name)??name;});
      for(const [code,table] of books)for(const book of catalog?.books||[]){
        const names=table.sections[book.id]||{};
        // A title nobody translated as a whole is still made of words that have a translation: 「27-28　葬碑于火 · 战斗影像」.
        const call=(entry,name)=>{if(name||=entry.regionalNames?.[code]??(code===lang&&entry.title&&answer(entry.title)))(entry.regionalNames||={})[code]=name;};
        call(book,table.books[book.id]);
        for(const section of book.chapters)call(section,names[section.id]);
      }
    },
    /** Loads everything a change needs, then hands it to the page in one step, so the reader stays at the same line. */
    async story({lang:first=settings.lang,second=settings.second},scene,apply){
      if(!known(first))first='zh';
      if(!known(second)||second===first)second='';
      await Promise.all([first,second].filter(Boolean).map(ready));
      if(scene)await withText(scene,[first,second].filter(Boolean));
      PGRText.name(window.PGRCatalog);
      try{localStorage.removeItem(FOLLOW)}catch{/* */}
      visit.set(null);
      apply({lang:first,second,showTranslation:true});
    }
  });
})();
