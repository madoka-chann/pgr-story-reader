import { FOLLOWED } from './story-finder-lists.mjs';

const FINDER = STORY_FINDER;
(() => {
  'use strict';
  const casefold = text => String(text || '').normalize('NFKC').toLocaleLowerCase();
  const load = key => PGRLocal.load('ls/'+key,'library-search/'+key+'.js');
  // The scene index and the reading lists of single people are fetched when a reader first asks for them.
  const finder=()=>import(FINDER);
  const follows=name=>FOLLOWED.includes(name);
  // The person whose story the reader is following. Search offers the way back to that list until it is dismissed.
  const FOLLOWING='pgr-following-person';
  const following=()=>{try{const name=localStorage.getItem(FOLLOWING);return follows(name)?name:'';}catch{return '';}};
  const follow=name=>{try{if(name)localStorage.setItem(FOLLOWING,name);else localStorage.removeItem(FOLLOWING);}catch{/* the list stays reachable from the person's page */}};
  // Movie id (or a key for a section without one) to every [book, chapter] that shows it.
  const sectionKey=(book,chapter)=>chapter.movie||'custom:'+JSON.stringify([book.id,chapter.id]);
  function locate(books){
    const map=new Map();
    for(const book of books)for(const chapter of book.chapters){
      const id=sectionKey(book,chapter);
      if(!map.has(id))map.set(id,[]);
      map.get(id).push([book,chapter]);
    }
    return map;
  }
  // For a page that wants to offer the followed person's next chapter: {name, next:{id,name}, enter()}, or null when nobody is
  // followed or nothing is left. A reader context fits; `onJump(book, chapter, line, reading)` opens a section, as `go` does.
  async function nextFollowed({books,chapter,lang='zh',onJump}){
    const name=following();
    if(!name)return null;
    const {threadOf}=await finder(),locations=locate(books);
    const {next,enter}=threadOf(name,{books,resolve:id=>locations.get(id)?.[0],section:chapter,positions:window.PGRHome.positions,lang,
      onJump:(book,section,reading)=>onJump(book,section,undefined,reading)});
    return next?{name,next:{id:next.id,name:next.name},enter:()=>enter(next)}:null;
  }
  // [language, text] of the first of these texts that holds the words.
  function textMatches(values,query,lang) {
    if(!values)return;
    if(lang!=='*'){
      // A line without this language is shown in Chinese, so it is found by its Chinese words.
      const code=values[lang]?lang:'zh',value=values[code];
      if(value && casefold(value).includes(query))return [code,value];
      return;
    }
    for(const code of Object.keys(values)){
      const value=values[code];
      if(value && casefold(value).includes(query))return [code,value];
    }
  }
  // Sections without a script of their own carry their lines with them.
  function customOf(books){
    const custom=new Map();
    for(const b of books)for(const c of b.chapters)if(!c.movie)custom.set(sectionKey(b,c),c);
    return custom;
  }
  // Everybody who speaks: [name, {language:[names]}, {section:[lines, first line]}].
  async function peopleOf(custom){
    const records=new Map();
    for(const [key,aliases,places] of await load('people'))records.set(key,[key,{...aliases},{...places}]);
    for(const [id,c] of custom)for(const l of c.lines||[])if(l.speaker && Object.keys(l.text||{}).length){
      const key=l.speaker;const r=records.get(key)||[key,{},{}];records.set(key,r);
      for(const [lang,name] of Object.entries(l.speakers||{zh:key})){
        if(!r[1][lang])r[1][lang]=[];
        if(!r[1][lang].includes(name))r[1][lang]=[...r[1][lang],name];
      }
      const info=r[2][id]||[0,l.id];info[0]++;r[2][id]=info;
    }
    const lang=window.PGRHome.settings.lang;
    if(lang!=='zh')for(const [key,names] of records.values()){const name=PGRText.called(key,lang);if(name!==key)names[lang]=[name,...names[lang]||[]];}
    return [...records.values()];
  }
  // [person, sections, lines, rank] of everybody whose name holds `q`, the best match first.
  function rankPeople(persons,q,resolve){
    const found=[];
    for(const p of persons){
      const primary=[p[0],...Object.values(p[1]).map(names=>names[0])].map(casefold);
      let rank=0;
      if(q&&!primary.includes(q)){
        if(primary.some(name=>name.startsWith(q)))rank=1;
        else if(primary.some(name=>name.includes(q)))rank=2;
        else if(Object.values(p[1]).some(names=>names.slice(1).some(name=>casefold(name).includes(q))))rank=3;
        else continue;
      }
      const places=Object.entries(p[2]).filter(([id])=>resolve(id));
      if(!places.length&&!q)continue;
      found.push([p,places.length,places.reduce((n,e)=>n+e[1][0],0),rank]);
    }
    if(q)found.sort((a,b)=>a[3]-b[3]||b[1]-a[1]);
    return found;
  }
  // Reads the lines of the library in reading order, one part after another, and calls `hit` for each one that holds `q`.
  // `alive` ends it early. `from` goes on behind the parts that `done` has counted.
  async function scanBody({custom,resolve,q,lang,from=0,alive,progress,done,hit}){
    const scan=(pair,rows)=>{
      for(const [lid,speakers,fields,type] of rows)for(let i=0;i<fields.length;i++){
        const match=textMatches(fields[i],q,lang);
        if(!match)continue;
        // People are told apart by their Chinese names. The page shows the name of the language.
        const [code,text]=match,speaker=speakers.zh||Object.values(speakers).find(Boolean)||'';
        const option=type===302 || i>0;
        const narration=!option && (type!=null || !pair[1].movie || PGRNarration.isLabel(speaker)) &&
          PGRNarration.isLine({speaker,speakers,text:fields[i]},type);
        hit({pair,lid,text,code,speaker,option,narration});
        break;
      }
    };
    if(!from)for(const [id,c] of custom){const pair=resolve(id);if(pair)scan(pair,(c.lines||[]).map(l=>[l.id,l.speakers||{zh:l.speaker},[l.text,...(l.choices||[]).map(o=>o.label)],l.actionType]));}
    const meta=await load('index');
    for(let i=from;i<meta.groups.length;i++){
      if(!alive())return false;
      const [key,ids]=meta.groups[i];
      if(ids.some(resolve)){
        progress?.(i+1,meta.groups.length);
        const chunk=await (lang==='zh'||lang==='*'?load(key):PGRText.part(lang,'search/'+key));
        // Even a search cancelled during decompression must release its full shard.
        PGRLocal.evict?.('ls/'+key);
        if(!alive())return false;
        for(const [id,rows] of chunk){const pair=resolve(id);if(pair)scan(pair,rows);}
      }
      done?.(i+1,meta.groups.length);
    }
    return alive();
  }
  // 搜索的界面在 story-find.mjs，这里是它和人物台词共用的几段，以及打开、返回和快捷键。
  const core={locate,customOf,peopleOf,rankPeople,scanBody,casefold,follows,following,follow};
  // `live`: the search on the page. `kept`: what the last one left. `trip`: the section it led to, and the one it was asked from.
  let live=null,kept=null,trip=null,asked=0;
  // `to`: {person}, {thread} or {marks:true} opens the search on that page.
  async function open(ctx,restore=false,to={}){
    if(live){live.show(to);return;}
    const turn=++asked,dialog=document.getElementById('dialog');
    const {mountFind}=await finder();
    if(turn!==asked)return;
    if(dialog?.open)dialog.close();
    window.ReaderStage?.pauseForDialog?.();
    live=mountFind({ctx,core,positions:ctx.positions||window.PGRHome.positions,state:restore&&kept||{},start:to,
      reading:document.body.dataset.pgrView==='reader',closed(state){live=null;kept=state;},left(to,from){trip={to,from};}});
  }
  // The way back from a sentence leads to the search it was found with, as long as the reader is still in that section.
  function endTrip(book,chapter){
    const {to,from}=trip||{};trip=null;
    return to?.book===book&&to.chapter===chapter?{from}:null;
  }
  const cameFrom=at=>trip?.from&&at?endTrip(at.bid,at.cid)?.from:null;
  const returning=at=>Boolean(trip&&!trip.from&&endTrip(at.book,at.section));
  // / and Ctrl+K open it on every page. This listener stands before those of the pages.
  window.addEventListener('keydown',event=>{
    // 样片写字的小框（.um-card）自己管按键；选定样片后和 ui-lab 一起删
    if(live&&!event.target.closest?.('.um-card')){live.key(event);return;}
    const quick=(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k';
    if(event.isComposing||event.altKey||!quick&&(event.key!=='/'||event.ctrlKey||event.metaKey)||
      event.target.closest?.('input,textarea,select,[contenteditable=true]')||document.querySelector('dialog[open],pgr-dialog[open]'))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat)window.PGRHome.search();
  },true);
  window.PGRLibrarySearch={cameFrom,returning,open,openPerson:(ctx,name)=>open(ctx,false,{person:name}),follows,openThread:(ctx,name)=>open(ctx,false,{thread:name}),openMarks:ctx=>open(ctx,false,{marks:true}),following:nextFollowed,get hasReturn(){return Boolean(kept);}};
})();
