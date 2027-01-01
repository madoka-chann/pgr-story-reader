/* Offline library: scripts, unlike fetch(file:), work directly from a local folder. */
(() => {
  'use strict';
  const tasks = new Map(), cache = new Map();
  const visitor=document.documentElement.dataset.visitor==='true'||(/^https?:$/.test(location.protocol)&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname));
  if(visitor)document.querySelectorAll('[data-action="import"]').forEach(b=>b.remove());
  let searchToken = 0, lastQuery = '', lastScope = 'all';
  const api=document.documentElement.dataset.api;
  const assetTasks=new Map();
  async function request(endpoint){
    const near=document.documentElement.dataset.edge;
    const response=await fetch(near?near+endpoint+'.js':api+endpoint,{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(20000):undefined});
    if(!response.ok)throw Error('HTTP '+response.status);
    return response.json();
  }
  // Reader defaults are chosen before init(). The server delivers the same
  // catalogue as JSON, and does not expose the script-based local scene loader.
  if(api)window.PGRCatalog??={};
  // 保留原始发布清单和书签；只调整阅读器内的分章顺序。
  const interludes=['HG17101BA','HG17102BA','HG17103BA','HG17104BA','HG17105EA','HG17106BA'];
  function organizeArchive(catalog){
    const group=catalog.books.find(b=>b.id==='native-drama-unplaced');
    if(!group)return false;
    const entries=new Map(group.chapters.map(c=>[c.movie,c]));
    const extra=entries.get('ZX07211BB');
    const main=catalog.books.find(b=>b.id==='pgr-1045');
    const at=main?.chapters.findIndex(c=>c.movie==='ZX07211BA')??-1;
    if(at<0||!extra||group.chapters.length!==7||!interludes.every(id=>entries.has(id)))return false;
    group.title='卡俄斯 · 回顾';
    group.category='角色剧情（整理）';
    group.chapters=interludes.map((id,i)=>({...entries.get(id),title:'卡俄斯 · 回顾 '+(i+1)}));
    main.chapters.splice(at+1,0,{...extra,title:'45-11 · 补充片段'});
    return true;
  }
  async function catalogReady(){
    if(!window.PGRCatalog?.books && api){
      const data=await request('catalog');
      if(!Array.isArray(data?.books)||!data.books.length)throw Error('目录数据不完整');
      window.PGRCatalog=data;
    }
    if(window.PGRCatalog?.books)organizeArchive(window.PGRCatalog);
  }
  function movieAssets(files=document.documentElement.dataset.movieAssets){
    const urls=(files||'').split(' ').filter(Boolean);
    return Promise.all(urls.map(url=>{
      if(!assetTasks.has(url))assetTasks.set(url,new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=url;
        script.onload=()=>{script.remove();resolve()};
        script.onerror=()=>{script.remove();assetTasks.delete(url);reject(Error('阅读资源载入失败'))};
        document.head.append(script);
      }));
      return assetTasks.get(url);
    }));
  }
  // The lists of every picture and sound weigh 1.5 MB. A section comes with the few entries it uses; the whole lists
  // are the fallback, and what the search and the scene finder still ask for.
  const whole=()=>Boolean(window.PGRArt?.stats&&window.PGRAudio?.version);
  async function sceneAssets(id){
    const part=document.documentElement.dataset.sceneAssets;
    if(!part||whole())return movieAssets();
    let data;
    try{data=await request(part+encodeURIComponent(id));if(!data?.art?.assets||!data.audio?.cues)throw Error('Incomplete asset list')}
    catch{return movieAssets()}
    for(const [key,pack] of Object.entries(data.voices||{}))((window.PGRSceneVoices??={})[key]??={})[pack.scene]=pack;
    if(whole())return;
    const {art,audio}=data,oldArt=window.PGRArt,oldAudio=window.PGRAudio,roles={...oldArt?.roles};
    // A role known by name only never replaces one that came with its pictures.
    for(const [key,role] of Object.entries(art.roles))if(role.body||!roles[key])roles[key]=role;
    window.PGRArt={assets:{...oldArt?.assets,...art.assets},roles};
    window.PGRAudio={cues:{...oldAudio?.cues,...audio.cues},voices:{...oldAudio?.voices,...audio.voices}};
  }
  function load(key, url) {
    if(cache.has(key)){
      const value=cache.get(key);cache.delete(key);cache.set(key,value);
      if(key.startsWith('s/'))window.PGRHome?.normalizePosition?.(key.slice(2),value);
      return Promise.resolve(value);
    }
    if(tasks.has(key))return tasks.get(key).promise;
    let ready, fail;
    const promise=new Promise((ok,no)=>{ready=ok;fail=no});
    tasks.set(key,{promise,ready,fail});
    if(api&&key.startsWith('s/')){
      const id=key.slice(2);
      Promise.all([request('movies/'+encodeURIComponent(id)),sceneAssets(id)]).then(async ([data])=>{
        if(data?.id!==id||!Array.isArray(data?.nodes)||!Array.isArray(data?.lines))throw Error('剧情数据不完整');
        const special=document.documentElement.dataset.specialAssets;
        if(special&&window.PGRStorySpecial?.needs(data))await movieAssets(special);
        save(key,data);
      }).catch(()=>{tasks.delete(key);fail(Error('未能载入剧情 '+id+'，请检查网络后重试。'))});
      return promise;
    }
    const script=document.createElement('script');script.src=url;
    script.onerror=()=>{tasks.delete(key);fail(Error('无法打开本地文件：'+url));script.remove()};
    script.onload=()=>script.remove();document.head.append(script);return promise;
  }
  function decodeBase64(encoded) {
    if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(encoded);
    const raw=atob(encoded),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
  }
  function save(key,json){
    const task=tasks.get(key);
    if(key.startsWith('s/') && Array.isArray(json.lines)){
      for(const action of json.nodes || []) {
        if(Number.isInteger(action.line) && json.lines[action.line])
          json.lines[action.line].actionType=action.type;
      }
      window.PGRHome?.normalizePosition?.(key.slice(2),json);
    }
    cache.set(key,json);tasks.delete(key);task?.ready(json);
    const prefix=key.startsWith('s/')?'s/':key.slice(0,3),limit=prefix==='s/'?12:prefix==='jd/'?8:prefix==='jt/'?6:0;
    if(limit){const keys=[...cache.keys()].filter(k=>k.startsWith(prefix));for(const old of keys.slice(0,Math.max(0,keys.length-limit)))cache.delete(old)}
  }
  async function register(key, encoded) {
    const task=tasks.get(key);
    try {
      const bytes=decodeBase64(encoded);
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const json=await new Response(stream).json();
      save(key,json);
    } catch(e){tasks.delete(key);task?.fail(e)}
  }
  const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
  // Actions are shadcn/ui buttons (window.PGRUI); entries and hits stay native content rows.
  const btn=(s,f,o={})=>PGRUI.button(s,f,{size:'sm',...o});
  const row=(s,f)=>{const e=n('button',s);e.type='button';e.onclick=f;return e};
  const catalog=()=>window.PGRCatalog;
  const title=(entry,lang)=>entry.regionalNames?.[lang]||entry.title;
  let preferredView;
  let viewsByMovie;
  function placement(movie) {
    if(!movie)return null;
    if(!viewsByMovie){
      viewsByMovie=new Map();
      for(const view of catalog().placementViews||[]){
        for(const [index,ref] of view.entries.entries()){
          if(!viewsByMovie.has(ref.movie))viewsByMovie.set(ref.movie,[]);
          viewsByMovie.get(ref.movie).push({view,index});
        }
      }
    }
    const options=viewsByMovie.get(movie);
    return options?.find(p=>p.view===preferredView)||options?.[0];
  }
  // Split catalogues load on demand. Readers with embedded or already loaded
  // data continue to open the directory synchronously.
  let directoryTask;
  function loadDirectory(src) {
    if (directoryTask) return directoryTask;
    directoryTask = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => {
        script.remove();
        if (window.PGRSideExhibitionData && window.PGRArchiveStageData) resolve();
        else reject(new Error('目录数据不完整'));
      };
      script.onerror = () => {script.remove(); reject(new Error('目录数据暂时无法加载'));};
      document.head.append(script);
    }).catch(error => { directoryTask = null; throw error; });
    return directoryTask;
  }
  function directory(ctx) {
    const src = document.documentElement.dataset.directorySrc;
    if (src && (ctx.home||ctx.book?.pgr) && !(window.PGRSideExhibitionData && window.PGRArchiveStageData)) {
      const box = ctx.home?.container() || ctx.openDialog('剧情目录'), status = n('p','正在载入剧情目录…');
      status.setAttribute('role','status');
      box.append(status);
      const active = () => status.isConnected && (ctx.home || document.getElementById('dialog').open);
      return loadDirectory(src).then(() => {
        if (active()) directory(ctx);
      }, error => {
        if (!active()) return;
        status.textContent = error.message;
        box.append(btn('重新载入', () => directory(ctx)),btn('打开列表目录', () => classicDirectory({...ctx,home:null})));
      });
    }
    if((ctx.home||ctx.book?.pgr) && window.PGRGameDirectory && window.PGRGameDirectoryData)return PGRGameDirectory.open(ctx,classicDirectory);
    return classicDirectory(ctx);
  }
  function classicDirectory(ctx) {
    const box=ctx.openDialog('战双 · 剧情目录'), books=ctx.books;
    const tip=n('p','按游戏「剧情回顾」顺序排列。点击章节展开，选择一节开始阅读。','pg-muted');
    const nav=n('div',null,'pg-actions');
    if(window.PGRGameDirectory&&window.PGRGameDirectoryData)nav.append(btn('游戏式目录',ctx.onHome||(()=>PGRGameDirectory.open(ctx,classicDirectory))));
    if(window.PGRStoryGuide)nav.append(btn('剧情导读',()=>PGRStoryGuide.open(ctx)));
    if(window.PGRStageCinematics?.hasStages())nav.append(btn('影像回顾',()=>PGRStageCinematics.archive(ctx.lang)));
    if(window.PGRBattleReader?.hasRecords())nav.append(btn('战斗台词',()=>PGRBattleReader.archive(ctx)));
    nav.append(btn('回到当前章节',()=>ctx.onJump(ctx.book.id,ctx.chapter.id)),btn('收录与时间线',()=>report(ctx)),btn('阅读设置',ctx.onSettings));if(!visitor)nav.append(btn('导入自己的作品',ctx.onImport));
    const filter=PGRUI.input({type:'search',placeholder:'查找章节、关卡名或脚本编号',label:'查找章节、关卡名或脚本编号'});
    const list=n('div',null,'pg-directory');box.append(nav,tip,filter,list);

    // Supplemental views keep the saved book and chapter IDs as their jump targets.
    const bookById=new Map(books.map(b=>[b.id,b]));
    const identified=new Set();
    const groups=new Map();
    function addGroup(name,view){
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(view);
    }
    for(const view of catalog().placementViews||[]){
      const entries=[];
      for(const ref of view.entries){
        const b=bookById.get(ref.book),ch=b?.chapters.find(c=>c.id===ref.chapter);
        if(ch){identified.add(ch.movie);entries.push({b,ch,title:ref.title});}
      }
      if(entries.length)addGroup(view.group,{title:view.title,entries,source:view});
    }
    for(const b of books){
      const entries=b.chapters.filter(c=>b.category!=='未编目脚本'||!identified.has(c.movie))
        .map(ch=>({b,ch,title:window.PGRLocal.title(ch,ctx.lang)}));
      if(entries.length)addGroup(b.category||'我的作品',{title:window.PGRLocal.title(b,ctx.lang),entries,regionalNames:b.regionalNames});
    }
    // Keep the main story and the archive groups first.
    const names=[...new Set([...books.map(b=>b.category||'我的作品'),...groups.keys()])];
    function draw(){
      list.replaceChildren();const q=filter.value.trim().toLowerCase();
      for(const group of names){
        const gd=n('details'),title=n('summary');gd.append(title);
        let matched=0,active=false;
        for(const view of groups.get(group)||[]){
          const broad=!q||[group,view.title,...Object.values(view.regionalNames||{})].join(' ').toLowerCase().includes(q);
          const entries=view.entries.filter(({ch,title})=>broad||[title,ch.movie,...Object.values(ch.regionalNames||{})].join(' ').toLowerCase().includes(q));
          if(!entries.length)continue;
          const current=entries.some(({b,ch})=>b===ctx.book&&ch===ctx.chapter);
          const bd=n('details');bd.append(n('summary',view.title+'　·　'+entries.length+' 节'));
          function show(){if(bd.childElementCount>1)return;const items=n('div',null,'pg-entries');
            for(const {b,ch,title} of entries){
              const item=row(title,()=>{preferredView=view.source;ctx.onJump(b.id,ch.id);});if(ch.movie)item.title=ch.movie;
              if(b===ctx.book&&ch===ctx.chapter)item.setAttribute('aria-current','page');items.append(item);
            }
            bd.append(items);
          }
          bd.ontoggle=()=>{if(bd.open)show();};bd.open=current||Boolean(q);if(bd.open)show();
          gd.append(bd);matched+=entries.length;active||=current;
        }
        if(!matched)continue;title.textContent=group+'　·　'+matched+' 节';gd.open=active||Boolean(q);list.append(gd);
      }
      if(!list.childElementCount)list.append(n('p','没有匹配的章节。'));
    }filter.oninput=draw;draw();
  }
  function report(ctx) {
    const s=catalog().stats,box=ctx.openDialog('收录与时间线');box.append(btn('返回剧情目录',()=>directory(ctx),{variant:'ghost',icon:'arrow-left'}));
    box.append(n('p','目录按游戏回顾表的分组、章、节和脚本顺序排列。同一脚本被多处引用时，目录保留入口，收录总数只计一次。'));
    const totals=n('dl',null,'pg-totals');
    for(const [label,value] of [['独立脚本',s.scripts],['有回顾条目的脚本',s.indexed],['可读记录（含分支）',s.lines],['原始动作',s.nodes]]){
      const metric=n('div');
      metric.append(n('dt',label),n('dd',value.toLocaleString()));
      totals.append(metric);
    }
    box.append(totals);
    const supplement=s.supplementalPlacements;
    if(supplement)box.append(n('p','回顾和关卡表之外的 '+supplement.archiveAndStageUnplaced+' 个脚本中，其他游戏配置可定位 '+supplement.identified+' 个，仍待定位 '+supplement.remaining+' 个。'));
    const table=n('table',null,'pg-coverage');
    const head=table.createTHead().insertRow(),body=table.createTBody();
    for(const title of ['分组','章节','脚本入口','独立脚本']){
      const th=n('th',title);th.scope='col';head.append(th);
    }
    for(const g of s.groups){
      const tr=body.insertRow(),name=n('th',g.name==='未编目脚本'&&supplement?'补录脚本（含已定位）':g.name);
      name.scope='row';tr.append(name);
      for(const value of [g.books,g.entries,g.unique])tr.append(n('td',value.toLocaleString()));
    }
    box.append(table);
    box.append(n('p','演出时间以当前分支中的动作顺序、脚本延迟和可用素材时长为准。台词由翻页或选择推进，分支不相加；没有把这些动作的时长之和当作通关时间或故事年代。'));
    const dates=catalog().dates||[];if(dates.length){const panel=PGRUI.details('按原表解锁日期查看（'+dates.length+' 条）'),body=panel.querySelector('[data-slot=collapsible-content]');panel.ontoggle=()=>{if(!panel.open||body.childElementCount)return;const list=n('ol');for(const [date,bid,eid,bt,title] of dates){const b=ctx.books.find(b=>b.id===bid),ch=b?.chapters.find(c=>c.id.startsWith(eid+'-'));const li=n('li');li.append(ch?row(date+'　'+bt+' / '+title,()=>ctx.onJump(b.id,ch.id)):n('span',date+'　'+bt+' / '+title));list.append(li)}body.append(list)};box.append(n('p','下面是回顾条目的解锁日期。没有日期的条目保留在游戏目录中，不替它们补日期。'),panel);}
    if(!visitor){
      const a=n('a','查看本版素材、配音与演出核查');a.href='coverage.html';a.target='_blank';box.append(a);
    }
  }
  // A translation that cannot be fetched must not keep anybody from reading: the original is shown, and said to be one.
  const scene=id=>load('s/'+id,'scenes/'+id+'.js').then(data=>PGRText.withText(data).catch(()=>{PGRNotice.show('译文没有载入，先显示简体中文原文。');return data;}));
  async function search(ctx){
    const box=ctx.openDialog('搜索全文'), query=PGRUI.input({type:'search',placeholder:'输入台词、说话人、章节名或编号',label:'搜索全文',value:lastQuery});
    const scope=PGRUI.select([['all','全库'],['group','当前分组'],['book','当前章']],lastScope,null,{label:'范围',size:'default'});
    const status=n('p',null,'pg-muted'), rows=n('div',null,'pg-results');const form=n('form',null,'pg-actions');form.append(query,scope,btn('搜索',null,{variant:'default',size:'default',icon:'search',type:'submit'}));form.onsubmit=e=>{e.preventDefault();run()};box.append(form,status,rows);
    async function run(){
      const token=++searchToken,q=query.value.trim().toLowerCase();lastQuery=query.value;lastScope=scope.value;rows.replaceChildren();
      if(!q){status.textContent='输入关键词开始搜索，结果可跳回原句。';return}
      const allowed=b=>scope.value==='all'||(scope.value==='group'?b.category===ctx.book.category:b===ctx.book);
      const hits=[];let total=0;
      const hit=(b,c,lid,txt)=>{total++;if(hits.length<120)hits.push(row(b.title+' › '+c.title+'｜'+txt,()=>ctx.onJump(b.id,c.id,lid)))};
      const lookup=new Map();for(const b of ctx.books.filter(allowed))for(const c of b.chapters){
        if(c.movie&&!lookup.has(c.movie))lookup.set(c.movie,[b,c]);
        if([b.title,c.title,c.movie||'',...Object.values(b.regionalNames||{}),...Object.values(c.regionalNames||{})].join(' ').toLowerCase().includes(q))hit(b,c,null,'章节');
        if(!c.movie)for(const l of c.lines||[]){const v=[l.speaker,...Object.values(l.text||{})].filter(Boolean).join(' ');if(v.toLowerCase().includes(q))hit(b,c,l.id,v)}
      }
      for(const k of catalog().search){if(!k.ids.some(id=>lookup.has(id)))continue;
        if(token!==searchToken||!box.isConnected||!box.closest('#dialog,dialog')?.open)return;status.textContent='正在查找全文… '+total+' 条匹配';
        let chunk;try{chunk=await load('q/'+k.file,'search/'+k.file+'.js')}catch(e){status.textContent=e.message;return}
        if(token!==searchToken)return;
        for(const [id,entries] of chunk){const pair=lookup.get(id);if(!pair)continue;for(const [lid,v] of entries)if(v.toLowerCase().includes(q))hit(...pair,lid,v)}
        cache.delete('q/'+k.file);
      }if(token!==searchToken)return;status.textContent=total+' 条匹配'+(total>120?'，先显示前 120 条。请缩小关键词或范围。':'');rows.replaceChildren(...hits);
    }scope.onchange=run;query.focus();if(lastQuery)run();else status.textContent='输入关键词开始搜索。';
  }
  // Portraits and covers come with the directory's own data, which a page opened from a link has not fetched.
  const directoryData=()=>{const src=document.documentElement.dataset.directorySrc;return src&&!(window.PGRSideExhibitionData&&window.PGRArchiveStageData)?loadDirectory(src):Promise.resolve();};
  // Fetch a section the reader is likely to open next, with the first pictures it shows.
  const warmed=new Set();
  async function warm(id){
    if(!api||!id||warmed.has(id)||navigator.connection?.saveData)return;
    warmed.add(id);
    try{
      const data=await load('s/'+id,'scenes/'+id+'.js'),found=new Set();
      (function walk(value){
        if(found.size>=3)return;
        if(value&&typeof value==='object')Object.values(value).forEach(walk);
        else if(typeof value==='string'){const file=window.PGRArt?.assets?.[value.replaceAll('\\','/').trim().toLowerCase()]?.file;if(file&&found.size<3)found.add(file)}
      })(data.nodes);
      for(const file of found){const image=new Image();image.fetchPriority='low';image.src='art/'+file}
    }catch{warmed.delete(id)}
  }
  // The worker keeps the site for the next visit. It waits until this visit has what it needs.
  const worker=document.documentElement.dataset.worker;
  if(worker&&'serviceWorker' in navigator&&window===parent)addEventListener('load',()=>setTimeout(()=>
    navigator.serviceWorker.register(worker,{updateViaCache:'none'}).catch(()=>{}),4000),{once:true});
  window.PGRLocal={warm,catalogReady,directoryData,movieAssets,scene,placement,register,load,decodeBase64,evict:key=>cache.delete(key),directory,search:(ctx,restore)=>window.PGRLibrarySearch?PGRLibrarySearch.open(ctx,restore):search(ctx),report,title,visitor,template:()=>load('template','tools/portable-template.js'),get hasSearch(){return window.PGRLibrarySearch?.hasReturn??Boolean(lastQuery)}};
})();
