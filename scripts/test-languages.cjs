// node scripts/test-languages.cjs
// 五种语言：界面的字有没有漏译、占位对不对；译文和原文是不是同一句；换语言后还在原来那一句；长的字会不会挤出去。
// 要有外语剧情包（PGR_STORY_LANGUAGES）。PGR_TEST_ONLY=words,lines,leaks,place,first,fit 只跑一部分。
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const {tables,LANGS}=require('./interface-words.cjs');
const {interfaceKeys}=require('./interface-keys.cjs');
const HAN=/[\u3400-\u9fff]/;
let url,browser,release;

async function visit({width=1440,height=900,touch=false,ui='zh',story}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),errors=[];
  const p=await context.newPage();await plain(p);p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
  await p.addInitScript(([ui,story])=>{
    if(localStorage.getItem('test-languages'))return;
    localStorage.setItem('test-languages','1');localStorage.setItem('pgr-directory-greeted','1');
    if(ui!=='zh')localStorage.setItem('pgr-site-language',ui);
    if(story)localStorage.setItem('pgr-story-language-next',story);
  },[ui,story]);
  const open=async address=>{await p.goto(url+address);await p.waitForFunction(()=>document.querySelector('.sr-page[data-reading-line],#pgr-home:not([hidden]) .gd-shell'));await p.waitForTimeout(700);};
  return {p,open,close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
}

// 界面上的每一句，四种语言都有译文；占位的数目一样；英文和韩文里没有剩下的汉字。
async function words(){
  const keys=await interfaceKeys(release),all=tables(),wrong=[];
  // 人名、章节名用语言包里的官方名字。
  const names=Object.fromEntries(await Promise.all(LANGS.map(async lang=>[lang,await (await fetch(url+'/api/v1/languages/'+lang+'/names')).json()])));
  const holes=text=>[...new Set(text.match(/\{\d/g)||[])].sort().join();
  for(const lang of LANGS){
    const table=all[lang];
    if(!table){wrong.push(lang+'：没有译文');continue;}
    for(const [key,at] of keys)if(!(table[key]??names[lang].titles[key]??names[lang].names[key])?.trim())wrong.push(`${lang} 没有译文：${key}（${at[0]}）`);
    for(const [key,text] of Object.entries(table)){
      if(holes(key)!==holes(text))wrong.push(`${lang} 占位不一样：${key} → ${text}`);
      if((lang==='en'||lang==='ko')&&HAN.test(text.replace(/@\S+/g,'')))wrong.push(`${lang} 还有汉字：${key} → ${text}`);
    }
  }
  assert.equal(wrong.length,0,wrong.length+' 处\n'+wrong.slice(0,40).join('\n'));
}
// 译文按动作编号跟原文对上，不看先后。从全部小节里隔着抽。
async function lines(){
  const v=await visit();await v.open('/');
  const wrong=await v.p.evaluate(async langs=>{
    const movies=PGRCatalog.books.flatMap(book=>book.chapters.map(c=>c.movie)).filter(Boolean),wrong=[];let seen=0;
    const some=movies.filter((_,i)=>i%80===7);
    await Promise.all(langs.map(async lang=>{
      await PGRText.ready(lang);
      for(const movie of some.filter(m=>PGRText.translated(m,lang))){
        const [scene,text]=await Promise.all([PGRLocal.scene(movie),PGRText.part(lang,'story/'+movie)]);
        const mine=new Map(scene.lines.map(l=>[String(l.id),l]));seen++;
        for(const [id,row] of Object.entries(text.lines)){
          const line=mine.get(id);
          if(!line){wrong.push(lang+' '+movie+' 没有这一句 '+id);continue;}
          if(row[1]>=0&&!text.speakers[row[1]])wrong.push(lang+' '+movie+' '+id+' 没有说话人');
          for(const choice of Object.keys(row[2]||{}))if(!(line.choices||[]).some(c=>String(c.id)===choice))wrong.push(lang+' '+movie+' '+id+' 没有这个选项 '+choice);
        }
      }
    }));
    if(seen<100)wrong.push('只查到 '+seen+' 节');
    return wrong;
  },LANGS);
  // 章节名和小节名：官方译名，没有就按段拼。英文界面里不该还有整句中文的。
  await v.close();const w=await visit({ui:'en'});await w.open('/');
  // 新章节的译名在 private/text/names.json，不在仓库里；没有就不比。
  if(!require('./own-text.cjs').own('names.json'))console.log('没有 names.json，章节译名没比');
  else wrong.push(...await w.p.evaluate(()=>PGRCatalog.books.flatMap(book=>[book,...book.chapters]).filter(entry=>/[\u3400-\u9fff]/.test(entry.regionalNames?.en||entry.title)).map(entry=>'没有英文名：'+entry.title)));
  assert.deepEqual(wrong.slice(0,20),[]);await w.close();
}

/** 没有正式书名的残片，原名是首尾两节的编号。目录里叫“未编目 15”，“继续阅读”和阅读页也要这样叫。 */
async function scripts(){
  for(const [ui,name] of [['zh','未编目 15'],['tw','未編目 15'],['ja','未分類 15'],['ko','미분류 15'],['en','Uncataloged 15']]){
    const v=await visit({ui}),{p}=v;await v.open('/movie/HG16104BA?mode=novel');await p.locator('.sr-page[data-mode=novel]').waitFor();
    assert((await p.locator('.sr-part small').innerText()).includes(name),ui+' 阅读页');
    await v.open('/');await p.locator('.lt-menu-open').click();const note=await p.locator('.lt-menu [data-gd=resume] small').innerText();
    assert(note.startsWith(name+' · '),ui+' '+note);
    const [own,shown]=await p.evaluate(()=>[PGRCatalog.books.filter(b=>/^[\dA-Z]+ — [\dA-Z]+$/.test(b.title)).map(b=>[b.id,PGRLocal.title(b,PGRText.lang)]),PGRCatalog.books.filter(b=>/^[\dA-Z]+ — /.test(PGRLocal.title(b,PGRText.lang))).length]);
    assert.equal(own.length,16);assert.equal(shown,0,ui);
    await v.close();
  }
}

// 界面语言设成“test”时，查过表的字都变成 ¤。还看得见的汉字就是没有接上的。
const visible=()=>{
  const out=new Set(),H=/[\u3400-\u9fff]/,own=new Set(Object.values(PGRText.names));
  const skip=e=>e.closest('[class^="ul-"],[class^="ub-"],[class^="um-"],[id^=ui-lab],script,style,noscript,[lang|=zh]:not(html),[lang=ja],[lang=ko]');
  const add=(text,e)=>{text=text.trim();if(H.test(text)&&!own.has(text)&&!skip(e)&&e.checkVisibility({visibilityProperty:true}))out.add(text.slice(0,50)+'  <'+(String(e.className?.baseVal??e.className).split(' ')[0]||e.tagName)+'>');};
  const texts=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(texts.nextNode())add(texts.currentNode.data,texts.currentNode.parentElement);
  for(const e of document.body.querySelectorAll('*'))for(const name of ['aria-label','title','placeholder','alt'])if(e.hasAttribute(name))add(e.getAttribute(name),e);
  add(document.title,document.body);
  return [...out];
};
async function leaks(){
  const wrong=[];
  const see=async(v,name)=>{for(const text of await v.p.evaluate(visible))wrong.push(name+'：'+text);};
  const run=async job=>{const v=await visit({ui:'test',story:'en'});await job(v);await v.close();};
  await Promise.all([
    run(async v=>{for(const address of ['/','/?view=main','/?view=roles','/?view=timeline','/book/pgr-1001','/book/pgr-1040','/book/pgr-15004','/book/pgr-6003']){await v.open(address);await v.p.waitForTimeout(1200);await see(v,address);}}),
    run(async v=>{
      await v.open('/movie/ZX00101BA?line=a12&mode=novel');await see(v,'小说');
      await v.p.locator('.sr-gear').click();await v.p.locator('.so').waitFor();
      const tabs=v.p.locator('.so-tabs button');for(let i=0;i<await tabs.count();i++){await tabs.nth(i).click();await v.p.waitForTimeout(200);await see(v,'阅读选项'+(i+1));}
      await v.open('/movie/ZX00101BA?line=a5&mode=immersive');await see(v,'沉浸式');
      await v.p.keyboard.press('r');await v.p.waitForTimeout(500);await see(v,'回顾');
    }),
    run(async v=>{
      await v.open('/');await v.p.keyboard.press('/');await v.p.waitForTimeout(1000);await see(v,'搜索');
      for(const word of ['Lucia','Virus']){await v.p.keyboard.type(word);await v.p.waitForTimeout(1800);await see(v,'搜索 '+word);await v.p.keyboard.press('Control+a');}
    })
  ]);
  const found=[...new Set(wrong)];
  assert.equal(found.length,0,found.length+' 处\n'+found.slice(0,40).join('\n'));
}

// 换第一语言（正文和界面一起）、开关第二语言，都停在同一句，书签也还在。
async function place(){
  await Promise.all([['novel','a12'],['immersive','a12']].map(async([mode,line])=>{
    const v=await visit(),p=v.p,at=()=>p.evaluate(()=>document.querySelector('.sr-page').dataset.readingLine);
    await v.open('/movie/ZX00101BA?line='+line+'&mode='+mode);
    const start=await at();
    const kept=()=>p.evaluate(()=>PGRHome.favorites.map(f=>[f.id,f.bookId,f.chapterId,f.lineId??f.line]));
    await p.keyboard.press('b');if(mode==='novel')await p.keyboard.press('Enter');
    await p.waitForFunction(()=>PGRHome.favorites.length===1);const pins=await kept();
    const pick=async(row,name)=>{
      if(!await p.locator('.so').isVisible())await p.locator(['设置','設定','설정'].map(t=>'.vn-client-actions button[title="'+t+'"]:visible').join()+',.sr-gear:visible').first().press('Enter');
      await p.locator('.so').waitFor();
      await p.locator('.so-tabs button').nth(1).click();
      await p.locator('.so-language .so-row').nth(row).getByRole('button',{name,exact:true}).click();
    };
    const shown=()=>p.evaluate(()=>document.body.innerText);
    const speaks=()=>p.evaluate(()=>[document.documentElement.lang,PGRText.lang,PGRHome.settings.lang,PGRHome.settings.second]);
    // 第一语言：正文和界面一起换，页面重开一次。
    const first=async name=>{
      await Promise.all([p.waitForNavigation({waitUntil:'commit'}),pick(0,name)]);
      // 新页面先盖着同一张幕，露出来以后幕要撤干净。
      await p.locator('.pgr-language-veil').waitFor({state:'attached'});await p.locator('.sr-page[data-reading-line="'+start+'"]').waitFor();
      await p.locator('.pgr-language-veil').waitFor({state:'detached'});
    };
    await first('日本語');await p.waitForFunction(()=>/[ぁ-ん]/.test(document.body.innerText));
    assert.deepEqual(await speaks(),['ja','ja','ja',''],mode+' 换成日文');
    await pick(1,'English');await p.waitForFunction(()=>new URL(location.href).searchParams.get('second')==='en');
    assert.equal(await at(),start,mode+' 开双语');assert(/[ぁ-ん]/.test(await shown())&&/[a-z]{2,} [a-z]{2,}/.test(await shown()));
    await first('한국어');
    assert.deepEqual(await speaks(),['ko','ko','ko','en'],mode+' 换成韩文');
    // 第一语言选成第二语言那一种，两个对调。
    await first('English');
    assert.deepEqual(await speaks(),['en','en','en','ko'],mode+' 对调');
    assert.deepEqual(await kept(),pins,mode+' 书签');
    await v.close();
  }));
  // 以前分开选过的读者：打开时第一语言显示正文的，界面不动；自己点了才一起换。
  const old=await visit({story:'ja'});await old.open('/movie/ZX00101BA?line=a12&mode=novel');
  const apart=()=>old.p.evaluate(()=>[PGRText.lang,PGRHome.settings.lang]),language=async()=>{await old.p.locator('.sr-gear:visible').first().click();await old.p.locator('.so-tabs button').nth(1).click();await old.p.locator('.so-language').waitFor();};
  await language();
  const chosen=old.p.locator('.so-language .so-row').nth(0).locator('[aria-pressed=true]');
  assert.equal(await chosen.innerText(),'日本語');assert.deepEqual(await apart(),['zh','ja']);
  await Promise.all([old.p.waitForNavigation(),chosen.click()]);await old.p.locator('.sr-page[data-reading-line]').waitFor();
  assert.deepEqual(await apart(),['ja','ja'],'点了正文那种语言');await old.close();
  // 带语言的旧链接照样能开；不认识的语言按中文读。
  const v=await visit();await v.open('/movie/ZX00101BA?line=a12&mode=novel&lang=ja&second=en');
  assert.deepEqual(await v.p.evaluate(()=>[PGRHome.settings.lang,PGRHome.settings.second]),['ja','en']);await v.close();
  // 从世界地图带着语言来的：地址收干净以后，刷新还是那种语言；自己选过就听自己的。
  const m=await visit();await m.open('/book/pgr-1021?view=cover&lang=en&map='+encodeURIComponent('en/map/#in-kowloon'));
  const now=()=>m.p.evaluate(()=>[location.search,PGRText.lang,PGRHome.settings.lang]);
  assert.deepEqual(await now(),['','en','en']);await m.p.reload();await m.p.waitForFunction(()=>document.querySelector('.gd-shell')&&window.PGRHome?.settings);
  assert.deepEqual(await now(),['','en','en'],'刷新以后');
  await Promise.all([m.p.waitForNavigation(),m.p.evaluate(()=>PGRText.choose('zh'))]);await m.p.waitForFunction(()=>document.querySelector('.gd-shell')&&window.PGRHome?.settings);
  assert.deepEqual(await now(),['','zh','zh'],'自己选了中文');await m.close();
  const w=await visit();await w.open('/movie/ZX00101BA?line=a12&mode=novel&lang=xx');
  assert.equal(await w.p.evaluate(()=>PGRHome.settings.lang),'zh');await w.close();
}

// 第一次来的人按浏览器的语言；选过的、以前来过的、链接带着语言的，都在它前面。
async function first(){
  const come=async(languages,{keys={},address='/',agent}={})=>{
    const context=await browser.newContext({userAgent:agent}),p=await context.newPage(),errors=[];await plain(p);p.setDefaultTimeout(15000);
    p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
    // plain 会先记下“看过教程”，那样就不算第一次来了。
    await p.addInitScript(([languages,keys])=>{
      Object.defineProperty(navigator,'languages',{configurable:true,get:()=>languages});
      if(sessionStorage.getItem('test-came'))return;
      sessionStorage.setItem('test-came','1');localStorage.clear();for(const [key,value] of Object.entries(keys))localStorage.setItem(key,value);
    },[languages,keys]);
    // 从头到尾画出来过的标题和语言，查有没有先闪一下简中。
    await p.addInitScript(()=>{window.drawn=new Set();const look=()=>{if(document.body?.innerText.trim())drawn.add(document.documentElement.lang);requestAnimationFrame(look);};requestAnimationFrame(look);});
    const open=async to=>{await p.goto(url+to);await p.waitForFunction(()=>document.querySelector('.sr-page[data-reading-line],#pgr-home:not([hidden]) .gd-shell')&&window.PGRHome?.settings);};
    const now=()=>p.evaluate(()=>[PGRText.lang,PGRHome.settings.lang,PGRHome.settings.second]);
    await open(address);
    return {p,open,now,close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
  };
  const cases=[
    [['zh-TW','en'],'tw'],[['zh-HK'],'tw'],[['zh-Hant'],'tw'],[['zh-MO'],'tw'],[['zh-CN','en'],'zh'],[['zh-Hans-HK','zh-HK'],'zh'],[['zh'],'zh'],
    [['ja-JP','en-US'],'ja'],[['ko'],'ko'],[['en-GB'],'en'],[['fr-FR','fr'],'zh'],[['fr-FR','en-US'],'en'],[[],'zh'],
    [['en-US'],'zh',{agent:'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'}],
    // 以前来过、没选过语言的，照旧简中；选过的听自己的。
    [['en-US'],'zh',{keys:{'pgr-directory-greeted':'1'}}],[['ja'],'zh',{keys:{'folio-reader-state-v1pgr-local':'{}'}}],
    [['en-US'],'ko',{keys:{'pgr-site-language':'ko','pgr-story-language-next':'ko'}}],[['en-US'],'zh',{keys:{'pgr-site-language':'zh'}}],
    // 链接带的语言在浏览器前面。
    [['en-US'],'ja',{address:'/?lang=ja'}],[['en-US'],'zh',{address:'/movie/ZX00101BA?line=a12&mode=novel&lang=zh'}],[['ko'],'ko',{address:'/?lang=xx'}]
  ];
  const appNames={zh:'战双阅读器',tw:'戰雙閱讀器',ja:'パニグレリーダー',ko:'퍼니싱 리더',en:'PGR Reader'};
  await Promise.all([0,1,2].map(async()=>{for(let one;one=cases.shift();){
    const [languages,want,how]=one,v=await come(languages,how);
    assert.deepEqual(await v.now(),[want,want,''],JSON.stringify(one));
    assert.deepEqual(await v.p.evaluate(()=>[...drawn]),[await v.p.evaluate(()=>PGRText.tags[PGRText.lang])],'先画了别的语言 '+JSON.stringify(one));
    assert.deepEqual(await v.p.evaluate(()=>[document.querySelector('link[rel="manifest"]')?.getAttribute('href'),document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content]),['/app.webmanifest?lang='+want,appNames[want]],'应用名没跟语言走 '+JSON.stringify(one));
    await v.close();
  }}));
  // 第二次来还是那种，进正文也是；浏览器换了语言也不跟着变。
  const v=await come(['ja']);await v.open('/movie/ZX00101BA?line=a12&mode=novel');
  assert.deepEqual(await v.now(),['ja','ja','']);assert(/[ぁ-ん]/.test(await v.p.locator('.sr-page').innerText()),'正文是日文');
  await v.p.addInitScript(()=>Object.defineProperty(navigator,'languages',{get:()=>['en']}));await v.open('/');
  assert.deepEqual(await v.now(),['ja','ja',''],'第二次来');
  // 自己选了中文以后，再来也是中文。
  await Promise.all([v.p.waitForNavigation(),v.p.evaluate(()=>PGRText.choose('zh'))]);await v.open('/');
  assert.deepEqual(await v.now(),['zh','zh',''],'自己选了中文');await v.close();
}

// 按键里的字不出按键，按键不出屏幕，手机横屏的双语对白不出屏幕。
const crowded=()=>{
  const out=[],name=e=>(String(e.className).split(' ')[0]||e.tagName)+' “'+(e.innerText||e.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,24)+'”';
  const lab=e=>e.closest('[class^="ul-"],[class^="ub-"],[class^="um-"],[id^=ui-lab]');
  // 能滚的一条里，靠边的本来就只露一半。
  const rolls=e=>{for(let a=e.parentElement;a;a=a.parentElement){const s=getComputedStyle(a);if(/auto|scroll/.test(s.overflowX+s.overflowY)&&(a.scrollWidth>a.clientWidth+2||a.scrollHeight>a.clientHeight+2)||a.matches('.lt-stage,.lt-rail,.lt-plate-wrap'))return true;}return false;};
  // 沉浸式盖住整个画面，下面的旧页面看不到，不量。
  const covered=document.querySelector('#story-reader .sr-page[data-mode=immersive]')?.checkVisibility(),under=e=>covered&&!e.closest('#story-reader')&&!!e.closest('.shell');
  for(const e of document.querySelectorAll('button,a,[role=button],[role=tab],h1,h2,.so-label,.sr-dialogue,.sr-line')){
    if(under(e)||lab(e)||!e.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;
    const r=e.getBoundingClientRect();
    if(!r.width||!r.height||r.right<0||r.left>innerWidth||r.bottom<0||r.top>innerHeight)continue;
    if(/^(BUTTON|A)$/.test(e.tagName)&&getComputedStyle(e).transform==='none'){
      const texts=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let wide=0;
      while(texts.nextNode()){
        const node=texts.currentNode;if(!node.data.trim()||!node.parentElement.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;
        // 写不下时用省略号的、滚着看的，不算出格。
        let cut=false;for(let a=node.parentElement;a;a=a===e?null:a.parentElement){const s=getComputedStyle(a);if(s.textOverflow==='ellipsis'||s.webkitLineClamp!=='none'||s.fontSize==='0px'||s.position==='absolute')cut=true;}
        if(cut)continue;
        const range=document.createRange();range.selectNodeContents(node);const t=range.getBoundingClientRect();
        if(t.width)wide=Math.max(wide,t.right-r.right,r.left-t.left);
        // 地方不够时一个字一行，也算挤坏了。
        const style=getComputedStyle(node.parentElement);
        if(range.getClientRects().length>2&&t.width<parseFloat(style.fontSize)*2.2&&style.writingMode==='horizontal-tb')out.push('字挤成一竖条 '+name(e));
      }
      if(wide>3)out.push(name(e)+' 字比按键宽 '+Math.round(wide));
    }
    if((r.left<-2||r.right>innerWidth+2)&&!rolls(e))out.push(name(e)+' 出屏幕 '+Math.round(r.left)+'…'+Math.round(r.right));
  }
  return [...new Set(out)];
};
async function fit(){
  const sizes=[['电脑',{}],['手机竖',{width:390,height:844,touch:true}],['手机横',{width:844,height:390,touch:true}]];
  // 中文先量一遍，它本来就有的不算。
  const wrong=[],tight=[],before=new Set(),jobs=['zh',...LANGS].flatMap(ui=>sizes.map(size=>[ui,...size]));
  const one=async([ui,name,size])=>{
    const v=await visit({...size,ui,story:ui}),see=async where=>{for(const text of await v.p.evaluate(crowded)){
      const same=[name,where,text.split(' ')[0]].join();
      if(ui==='zh')before.add(same);else wrong.push([same,`${ui} ${name} ${where}：${text}`]);
    }};
    for(const address of ['/','/?view=timeline','/?view=roles','/book/pgr-1001','/book/pgr-15004']){await v.open(address);await see(address);}
    await v.open('/movie/ZX00101BA?line=a12&mode=novel');await see('小说');
    await v.p.locator('.sr-gear').click();await v.p.locator('.so').waitFor();
    const tabs=v.p.locator('.so-tabs button');for(let i=0;i<await tabs.count();i++){await tabs.nth(i).click();await v.p.waitForTimeout(150);
      // 换一类时几个分类键要滑一小会儿，停稳了再量。
      await v.p.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect?.target?.closest?.('.so-tabs')));await see('阅读选项'+(i+1));
      // 选中的那一格写着字，只占一行，整排不出格。
      const bad=await tabs.nth(i).evaluate(e=>{const t=e.querySelector('span'),r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(t);const q=range.getBoundingClientRect();
        return q.height>30?'折行':q.top>=r.bottom?'只剩图标':q.right>r.right+1?'字出格':e.parentElement.scrollWidth>e.parentElement.clientWidth?'整排出格':'';});
      if(bad)tight.push(`${ui} ${name} 阅读选项${i+1}：${bad}`);}
    // 选中一句话出来的小条：按键装得下字，都在小条里，手指点得到。
    await v.p.keyboard.press('Escape');await v.p.locator('.so').waitFor({state:'detached'});
    await v.p.locator('.sr-book [aria-current=true] > p').first().evaluate((n,touch)=>{
      for(const type of ['pointerdown',touch?'pointercancel':'pointerup'])n.dispatchEvent(new PointerEvent(type,{pointerType:touch?'touch':'mouse',bubbles:true}));
      const text=document.createTreeWalker(n,NodeFilter.SHOW_TEXT).nextNode();getSelection().setBaseAndExtent(text,0,text,text.length);
    },!!size.touch);
    await v.p.locator('.sr-mark-bar').waitFor();await v.p.waitForTimeout(150);
    for(const text of await v.p.locator('.sr-mark-bar').evaluate(bar=>{const out=[],b=bar.getBoundingClientRect();
      if(b.left<0||b.right>innerWidth||b.height>innerHeight/3)out.push('小条太大');
      for(const e of bar.querySelectorAll('button')){const r=e.getBoundingClientRect();if(e.scrollWidth>e.clientWidth||r.left<b.left||r.right>b.right||r.height<44)out.push('按键装不下 '+e.innerText);}
      return out;}))tight.push(`${ui} ${name} 选中一句：${text}`);
    await v.open('/movie/ZX00101BA?line=a12&mode=immersive&lang='+ui+(ui==='zh'?'':'&second=zh'));await v.p.waitForTimeout(400);await see('双语沉浸式');
    await v.close();
  };
  // 同时开三页，多了会让用户的电脑卡。
  await Promise.all([0,1,2].map(async()=>{for(let job;job=jobs.shift();)await one(job);}));
  const fresh=wrong.filter(([same])=>!before.has(same)).map(([,text])=>text);
  fresh.push(...tight);
  assert.equal(fresh.length,0,fresh.length+' 处\n'+fresh.slice(0,60).join('\n'));
}

(async()=>{
  release=resolveRelease();
  const only=process.env.PGR_TEST_ONLY?.split(','),all={words,lines,leaks,place,first,fit,scripts};
  const active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(done=>server.listen(0,'127.0.0.1',done));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio']});
  try{
    const packs=(await (await fetch(url+'/api/v1/languages/ja/names')).text()).length>0;
    for(const [name,run] of Object.entries(all)){
      if(only&&!only.includes(name))continue;
      if(!packs){console.log('没有外语剧情包（PGR_STORY_LANGUAGES），跳过 '+name);continue;}
      const from=Date.now();
      try{await run();console.log(name,'通过',((Date.now()-from)/1000).toFixed(0)+' 秒');}
      catch(error){console.error(name,'没有通过：',error.message);process.exitCode=1;}
    }
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
