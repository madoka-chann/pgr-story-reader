// node scripts/test-person-thread.cjs [输出目录]
// 角色页里“在主线和活动里”的那条线。只用本机服务。PGR_TEST_ONLY=chapters,page,phones 只跑一部分。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const out=path.resolve(process.argv[2]||'reports/person-thread');
const LUCIA=1,LUNA=18,YATA=33;
let url,browser,THREADS,saved;

// `read`: a reader who has finished everything before chapter 19 and stopped in its seventh section.
async function visit({width=1280,height=720,touch=false,read=false}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  await p.addInitScript(store=>{try{if(sessionStorage.getItem('set'))return;sessionStorage.setItem('set','1');for(const [k,v] of store)localStorage.setItem(k,v);}catch{/* no storage here */}},read?saved:[]);
  return {p,
    role:async id=>{await p.goto(`${url}/?view=roles&role=${id}`);await p.locator('.gr-detail').waitFor();},
    tree:async()=>{await p.locator('.lt-root .lt-card').first().waitFor({state:'attached'});},
    title:()=>p.locator('.lt-head h3').innerText(),
    line:()=>p.locator('.pt-track li').evaluateAll(all=>all.map(li=>({id:li.dataset.chapter,state:li.dataset.state,to:li.classList.contains('pt-to')}))),
    shot:name=>p.screenshot({path:path.join(out,name+'.png')}),
    close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
}
// The section being read, as [book, movie].
const reading=async p=>{await p.waitForFunction(()=>document.body.dataset.pgrView==='reader'&&/^\/movie\//.test(location.pathname));const movie=await p.evaluate(()=>location.pathname.split('/')[2]);return p.evaluate(movie=>[PGRCatalog.books.find(b=>b.chapters.some(c=>c.movie===movie)).id,movie],movie);};
const first=(p,book)=>p.evaluate(book=>PGRCatalog.books.find(b=>b.id===book).chapters[0].movie,book);
async function makeReader(){
  const context=await browser.newContext(),p=await context.newPage();
  await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books&&window.PGRGameDirectory);
  const movie=await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1019').chapters[6].movie);
  await p.goto(url+'/movie/'+movie+'?mode=novel');await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));
  saved=await p.evaluate(()=>{
    const key=Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1')),state=JSON.parse(localStorage.getItem(key)),books=PGRCatalog.books,done=id=>c=>{state.pos[JSON.stringify([id,c.id])]={line:'',choices:{},readToEnd:true};};
    const order=PGRGameDirectory.find.chapters({books,positions:{}}).filter(n=>!n.extra);
    for(const n of order.slice(0,order.findIndex(n=>n.code==='19')))for(const id of [...n.bookIds,...n.attached.map(a=>a.book.id)])books.find(b=>b.id===id).chapters.forEach(done(id));
    books.find(b=>b.id==='pgr-1019').chapters.slice(0,6).forEach(done('pgr-1019'));
    return [[key,JSON.stringify(state)]];
  });
  await context.close();return movie;
}
const chosen=name=>THREADS[name].filter(([,main])=>main).map(([id])=>id);

// 章节对不对。露娜照人工名单，八咫照立绘表重新数一遍，露西亚和露西亚（α）是两个人；目录里写明了人物的章节，那个人的线上都要有。
async function chapters(){
  const v=await visit();
  await v.role(LUNA);assert.deepEqual((await v.line()).map(c=>c.id),chosen('露娜'));
  const passing=v.p.locator('.pt-line button.pt-key').first();await passing.click();
  assert.deepEqual((await v.line()).map(c=>c.id),THREADS['露娜'].map(([id])=>id));
  await passing.click();assert.equal((await v.line()).length,chosen('露娜').length);
  await v.role(YATA);
  const counted=await v.p.evaluate(()=>{const seen=new Set(Object.values(PGRProfiles.roles).filter(r=>/^八[咫尺]/.test(r.name)).flatMap(r=>(r.appear||[]).map(([m])=>m)));
    return PGRGameDirectory.find.chapters({books:PGRCatalog.books,positions:{}}).filter(n=>!n.extra).flatMap(n=>n.bookIds).filter(id=>PGRCatalog.books.find(b=>b.id===id).chapters.filter(c=>seen.has(c.movie)).length>1);});
  const yata=await v.line();assert(counted.length>=2);
  assert.deepEqual(yata.filter(c=>c.state!=='unknown').map(c=>c.id),counted);
  // 客户端还没有第 45 章的出场记录：照实写，不当作没出场，也不能点。
  assert.deepEqual(yata.filter(c=>c.state==='unknown').map(c=>c.id),['pgr-1045']);
  assert.equal(await v.p.locator('[data-chapter="pgr-1045"] button').count(),0);
  await v.role(LUCIA);const lucia=(await v.line()).map(c=>c.id);
  for(const id of ['pgr-1000','pgr-1001','pgr-30100','pgr-1045'])assert(lucia.includes(id),id);
  // 她的鸦羽在立绘表里叫“冰露”，漏掉的话这几章就没有她。
  for(const id of ['pgr-1012','pgr-1019','pgr-1023'])assert(lucia.includes(id),id);
  // 地图按名字找人，露西亚（α）在那边叫阿尔法。每个人都有这个键。
  const way=()=>v.p.locator('.pt-map').getAttribute('href').then(decodeURIComponent);assert.match(await way(),/pgr-story-map\/map\/#who-露西亚$/);
  assert.deepEqual(await v.p.evaluate(people=>PGRPlotExhibitionData.roles.map(r=>r.name).filter(n=>!people[n]),require('../engine/runtime/world-map-places.json').people),[]);
  await v.role(4);assert.match(await way(),/#who-阿尔法$/);const alpha=(await v.line()).map(c=>c.id);assert(alpha.includes('pgr-15002'));assert.notDeepEqual(alpha,lucia);
  // 每个人都打得开，都有一章可以开始。
  const ids=await v.p.evaluate(()=>PGRPlotExhibitionData.roles.map(r=>r.id));assert.equal(ids.length,42);
  const named=await v.p.evaluate(()=>{const all=PGRGameDirectory.find.chapters({books:PGRCatalog.books,positions:{}}).filter(n=>!n.extra);return Object.fromEntries(PGRPlotExhibitionData.roles.map(r=>[r.id,all.filter(n=>n.charList.includes(r.name.replace('露西亚（α）','阿尔法'))).map(n=>[n.bookId||n.id,...n.attached.map(a=>a.book.id)])]));});
  await v.p.locator('.gd-top [data-gd=back]').click();
  for(const id of ids){
    await v.p.locator(`[data-gr-role="${id}"]`).click();await v.p.locator('.pt-to').waitFor();
    const line=(await v.line()).map(c=>c.id);assert(line.length>=2,`role ${id}`);assert.deepEqual(named[id].filter(of=>!of.some(book=>line.includes(book))),[],`role ${id}`);
    await v.p.locator('.gd-top [data-gd=back]').click();await v.p.locator('.gr-grid').waitFor();
  }
  await v.close();
}
// 没读过时从第一章开始，点哪章进哪章；读到一半时接着上次那一节；原来的角色剧情都在，也还能用。
async function page(movie){
  let v;
  for(const [role,book] of [[LUNA,'pgr-30100'],[LUCIA,'pgr-1000']]){
    v=await visit();await v.role(role);assert.match(await v.p.locator('.pt-go').innerText(),/从这一章开始读/);assert.deepEqual((await v.line()).filter(c=>c.to).map(c=>c.id),[book]);
    await v.p.locator('.pt-go').click();assert.deepEqual(await reading(v.p),[book,await first(v.p,book)]);
    await v.close();
  }
  v=await visit({read:true});await v.role(LUNA);
  assert.match(await v.p.locator('.pt-go').innerText(),/^接着读\s+19\s*空晓界限/);
  const line=await v.line();assert.deepEqual(line.filter(c=>c.to),[{id:'pgr-1019',state:'reading',to:true}]);
  assert(line.slice(0,line.findIndex(c=>c.to)).every(c=>c.state==='read'));assert(line.slice(line.findIndex(c=>c.to)+1).every(c=>c.state==='unread'));
  assert(new Set(await v.p.locator('.pt-track li:not(.pt-to) .pt-art').evaluateAll(all=>all.map(e=>Math.round(e.offsetHeight)))).size>3,'出场越多格子越高');
  await v.shot('desktop');
  await v.p.locator('.pt-go').click();assert.deepEqual(await reading(v.p),['pgr-1019',movie]);
  await v.p.goBack();await v.p.locator('.pt-page').waitFor();
  await v.p.locator('[data-chapter="pgr-1030"] button').click();assert.deepEqual(await reading(v.p),['pgr-1030',await first(v.p,'pgr-1030')]);
  await v.role(LUNA);await v.p.locator('.pt-to button').focus();await v.p.keyboard.press('ArrowRight');
  const after=await v.line(),here=after.findIndex(c=>c.to);assert.equal(after[here].id,'pgr-1030','刚打开的那章成了接着读的地方');
  assert.equal(await v.p.evaluate(()=>document.activeElement.closest('li').dataset.chapter),after[here+1].id);
  await v.p.keyboard.press('Enter');assert.deepEqual(await reading(v.p),[after[here+1].id,await first(v.p,after[here+1].id)]);
  // 原来的内容
  await v.role(LUNA);const stories=()=>v.p.locator('.gr-detail').evaluate(e=>[[...e.querySelectorAll('[data-gr-character]')].map(b=>b.dataset.grCharacter),[...e.querySelectorAll('[data-gr-story]')].map(b=>b.dataset.grStory+b.disabled),e.querySelectorAll('.gr-emblem').length]);
  const mine=await stories();
  await v.p.locator('[data-gr-character]').last().click();
  const chip=await v.p.locator('.gr-characters').boundingBox(),group=await v.p.locator('.gr-char-stories').last().boundingBox();assert(group.y>=chip.y+chip.height-2,'the chosen frame stands below the row of frames');
  await v.p.locator('.gr-story-button:enabled').first().click();await v.p.waitForFunction(()=>document.querySelector('.gd-shell')?.dataset.view!=='roles');
  await v.p.locator('.gd-top [data-gd=back]').click();await v.p.waitForFunction(()=>document.activeElement?.dataset.grStory);
  await v.close();
}
// 手机竖屏和横屏：不出界，按键够大。
async function phones(){
  for(const [width,height] of [[390,844],[844,390]]){
    const fits=async(v,selector)=>{
      const bad=await v.p.evaluate(([selector,width])=>[...document.querySelectorAll(selector)].filter(e=>e.checkVisibility()).map(e=>[e.className,e.getBoundingClientRect()]).filter(([,b])=>b.height<44||b.width<44||b.left<-1||b.right>width+1).map(([c,b])=>[c,Math.round(b.left),Math.round(b.right),Math.round(b.height)]),[selector,width]);
      assert.deepEqual(bad,[],`${width}x${height}`);
      assert(await v.p.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth));
    };
    let v=await visit({width,height,touch:true,read:true});await v.role(LUNA);
    await fits(v,'.pt-go,.pt-key');assert(await v.p.locator('.pt-cell').evaluateAll(all=>all.every(e=>e.getBoundingClientRect().height>=44&&e.getBoundingClientRect().width>=44)));
    assert(await v.p.locator('.pt-page').evaluate(e=>e.scrollWidth<=e.clientWidth),'the page itself does not slide sideways');
    const cell=await v.p.locator('.pt-to').boundingBox();assert(cell.x>=0&&cell.x+cell.width<=width&&cell.y+cell.height<=height,'the chapter to go on with is in view');
    assert(await v.p.locator('.pt-page').evaluate(e=>[...e.querySelectorAll('.pt-go small,.pt-name,.pt-here,.pt-key,.pt-name small')].every(t=>parseFloat(getComputedStyle(t).fontSize)>=14)));
    await v.shot(`phone-${width}`);await v.p.locator('.pt-go').tap();assert.equal((await reading(v.p))[0],'pgr-1019');await v.close();
    // 名字最长的一位
    v=await visit({width,height,touch:true});await v.role(4);await fits(v,'.pt-go,.pt-key');await v.shot(`long-${width}`);await v.close();
  }
}

(async()=>{
  fs.mkdirSync(out,{recursive:true});
  ({THREADS}=await import(pathToFileURL(path.join(__dirname,'../engine/runtime/story-finder-lists.mjs')).href));
  const release=process.env.PGR_TEST_RELEASE||resolveRelease(),active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge'});
  try{
    const movie=await makeReader(),only=process.env.PGR_TEST_ONLY?.split(','),queue=[chapters,page,phones].filter(run=>!only||only.includes(run.name));
    await Promise.all([1,2].map(async()=>{
      for(let run;run=queue.shift();)try{await run(movie);console.log('ok',run.name);}
      catch(e){process.exitCode=1;console.error('FAIL',run.name,String(e.message||e).split('\n').slice(0,12).join('\n'),String(e.stack).match(/test-person-thread\.cjs:\d+/g)?.slice(0,3).join(' '));}
    }));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
