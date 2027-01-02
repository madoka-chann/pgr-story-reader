// node scripts/test-life-tree.cjs [evidence directory]
// Browser checks for the 3D story directory. Only a loopback server is used; touch is simulated by the browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,devices}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const release=process.env.PGR_TEST_RELEASE?path.resolve(process.env.PGR_TEST_RELEASE):resolveRelease();
const out=path.resolve(process.argv[2]||'reports/life-tree');
fs.mkdirSync(out,{recursive:true});
let url,browser;

// `app`: the browser's own window for an installed site, as from the home screen. With isMobile the page would open outside it.
const apps=new Set();
async function visit(name,{width=1344,height=756,touch=false,allow=[],app=false,...options}={}){
  const how={viewport:{width,height},isMobile:touch&&!app,hasTouch:touch,...options},context=app?await chromium.launchPersistentContext('',{channel:'msedge',args:['--app='+url+'/app.webmanifest'],...how}):await browser.newContext(how),p=app?context.pages()[0]||await context.waitForEvent('page'):await context.newPage(),errors=[];
  if(app)apps.add(context);
  await plain(p);
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  // `app` opens the manifest first, a bare file for which Edge asks for /favicon.ico. The pages of the site name their own icon.
  p.on('console',m=>{if(m.type()==='error'&&!(app&&m.location().url===url+'/favicon.ico')&&!allow.some(x=>m.text().includes(x)))errors.push(m.text().slice(0,260)+' '+m.location().url)});
  p.on('response',r=>{if(r.status()>=400&&!allow.some(x=>r.url().includes(x)))errors.push(r.status()+' '+r.url())});
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url+'/'))errors.push('Offsite: '+r.url())});
  p.finish=async()=>{await p.screenshot({path:path.join(out,name+'.png')});await context.close();assert.deepEqual(errors,[],name)};
  return p;
}
async function openTree(p){
  await p.goto(url+'/');
  await p.locator('.lt-root').waitFor();
}
// The reader stores its state once a section has been opened. Main chapters up to this one are then read to the end.
async function readUpTo(p,last){
  await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books);await p.goto(url+'/movie/'+await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1001').chapters[0].movie)+'?mode=novel');
  await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));await p.goto(url+'/?view=roles');await p.waitForFunction(()=>window.PGRCatalog?.books);
  await p.evaluate(last=>{const key=Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1')),state=JSON.parse(localStorage.getItem(key));const books=PGRStageCinematics.attach(PGRCatalog.books);state.pos={...state.pos};
    for(let i=0;i<=last;i++)for(const c of books.find(b=>b.id==='pgr-'+(1000+i)).chapters)if(!c.stageMediaOnly)state.pos[JSON.stringify(['pgr-'+(1000+i),c.id])]={line:'',choices:{},readToEnd:true};localStorage.setItem(key,JSON.stringify(state))},last);
  await openTree(p);
}
const title=p=>p.locator('.lt-head h3').innerText();
const titled=(p,pattern)=>p.waitForFunction(([source])=>new RegExp(source).test(document.querySelector('.lt-head h3')?.innerText),[pattern.source]);
// The way into a chapter is its own cover, in front.
const goIn=p=>p.locator('.lt-current').click();
async function find(p,text){
  await p.locator('.lt-search-open').click();
  await p.locator('.sfd-input').fill(text);
  await p.locator('.sfd-item[data-key^="n:"]').filter({hasText:text}).first().click();
  await p.locator('.sfd').waitFor({state:'detached'});
}
// Notes on the chapter stay closed until the reader asks for them.
async function notes(p){if(await p.locator('.lt-info').getAttribute('aria-expanded')==='false')await p.locator('.lt-info').click();await p.locator('.lt-drawer:not(.lt-closed)').waitFor()}
// The current card settles before its position is read.
async function settled(p,selector='.lt-current'){
  await p.waitForFunction(s=>{const b=document.querySelector(s)?.getBoundingClientRect(),k=b&&[b.x,b.y,b.width].map(Math.round).join();const same=k&&window.__k===k;window.__n=same?(window.__n||0)+1:0;window.__k=k;return window.__n>8},selector,{polling:50});
  return p.locator(selector).first().boundingBox();
}

async function desktop(){
  const p=await visit('desktop');
  await openTree(p);
  assert.equal(await p.locator('meta[name=darkreader-lock]').count(),1,'a dark-mode extension leaves the page alone');
  // On a window larger than 1920 by 1080 the directory still reaches every edge.
  const before=p.viewportSize();await p.setViewportSize({width:2560,height:1440});
  assert.deepEqual(await p.locator('.lt-stage').evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[0,0,2560,1440],'the directory fills a large window');
  await p.setViewportSize(before);
  await p.locator('.lt-root:not(.lt-flat)').waitFor();
  await find(p,'刻命螺旋');
  assert.match(await title(p),/21 刻命螺旋/);
  const box=await settled(p);
  // Neighbouring chapters of every kind stay visible on both sides of the current one.
  for(const name of ['未语庭言','临渊择途'])assert(await p.locator('.lt-card:not([hidden])',{hasText:name}).count(),name+' visible');
  assert.equal(await p.locator('.lt-card').count(),111,'every chapter of the cycle has a card');

  // The picture is the page: notes are closed, and the chapter in front takes a real share of it.
  assert.equal(await p.locator('.lt-drawer').isVisible(),false,'notes start closed');
  assert(box.width>1344*.3,'current card is '+Math.round(box.width)+'px wide');
  // A drag moves along the line, stays where it is let go and must not open a chapter.
  await settled(p);await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.mouse.move(box.x+box.width/2-260,box.y+box.height/2,{steps:8});await p.waitForTimeout(120);await p.mouse.up();
  await p.locator('.lt-root[data-scene]').waitFor();
  assert(await p.locator('.lt-root').isVisible(),'drag keeps the directory open');
  await p.waitForTimeout(900);const left=await p.locator('.lt-meter i').evaluate(i=>i.style.width);await p.waitForTimeout(900);assert.equal(await p.locator('.lt-meter i').evaluate(i=>i.style.width),left,'the line stays where it is let go');

  // The overview lays the cycle out in rows. No card covers another one's title.
  await find(p,'刻命螺旋');await notes(p);await p.locator('.lt-overview').click();await p.locator('.lt-root.lt-far').waitFor();await settled(p);
  assert.equal(await p.locator('.lt-info').isVisible(),false,'the overview has no notes button');assert.equal(await p.locator('.lt-info').getAttribute('aria-expanded'),'false','and puts the notes away');await p.locator('.lt-stage').focus();await p.keyboard.press('i');assert.equal(await p.locator('.lt-info').getAttribute('aria-expanded'),'false');
  assert(await p.locator('.lt-card:not([hidden])').count()>20,'many chapters in view');
  const covered=await p.evaluate(()=>[...document.querySelectorAll('.lt-card:not([hidden]) .lt-card-name')].filter(b=>{const r=b.getBoundingClientRect(),card=b.closest('.lt-card'),top=document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).find(e=>e.closest('.lt-card'));return top&&top.closest('.lt-card')!==card}).map(b=>b.textContent));
  assert.deepEqual(covered,[],'covered chapter names');
  // It reads like a page: from left to right, then down, under a heading for each region.
  const read=await p.evaluate(()=>[...document.querySelectorAll('.lt-card:not([hidden])')].map(e=>{const r=e.getBoundingClientRect();return {id:e.dataset.node,x:r.x+r.width/2,y:r.y+r.height/2}}));
  for(let i=1;i<read.length;i++)assert(read[i].y>read[i-1].y+40||read[i].x>read[i-1].x+40,'order at '+read[i].id);
  assert.match(await p.locator('.lt-group:not([hidden])').first().innerText(),/命途[\s\S]*0 \/ 11 已读/);
  await p.mouse.wheel(0,4000);await p.locator('.lt-card:not([hidden])',{hasText:'锈夜逐光'}).waitFor();
  await p.waitForTimeout(900);await p.locator('.lt-card',{hasText:'锈夜逐光'}).click();
  await p.locator('.lt-root:not(.lt-far)').waitFor();await titled(p,/^33/);
  // The track jumps through the same order.
  await p.locator('.lt-slider').fill('0');await titled(p,/序章/);

  // Cycles never share the stage.
  await p.locator('.lt-cycle',{hasText:'二周目'}).click();
  assert.equal(await p.locator('.lt-root').getAttribute('data-cycle'),'2');
  const codes=await p.locator('.lt-card b').allInnerTexts();
  assert(codes.length&&codes.every(code=>/^E/.test(code)||Number(code)>=34),'only cycle 2 chapters: '+codes);
  await p.locator('.lt-cycle',{hasText:'一周目'}).click();
  await p.locator('.lt-region',{hasText:'感染'}).click();
  assert.match(await p.locator('.lt-place').innerText(),/感染/);

  // Search: people, no result, Escape.
  await p.locator('.lt-search-open').click();
  await p.locator('.sfd-input').fill('不存在的章节');
  await p.locator('.sfd').getByText(/没有[^。]*不存在的章节/).first().waitFor();
  await p.locator('.sfd-top .sfd-close').click();await p.locator('.sfd').waitFor({state:'detached'});
  assert(await p.locator('.lt-root').isVisible());

  // A chapter number finds that chapter first, and focus follows to its card.
  await p.locator('.lt-search-open').click();await p.locator('.sfd[open]').waitFor();await p.keyboard.type('21');await p.waitForFunction(()=>/^n:/.test(document.querySelector('.sfd-on')?.dataset.key));await p.keyboard.press('Enter');await p.locator('.sfd').waitFor({state:'detached'});
  assert.match(await title(p),/^21/);assert.equal(await p.evaluate(()=>document.activeElement.className.includes('lt-current')),true,'focus follows search');
  assert.equal(await p.locator('.lt-walk:visible').count(),0,'scrolling leads on, without buttons');

  // A press that ends over the buttons must not leave the scene stuck to the pointer.
  await p.evaluate(()=>{const s=document.querySelector('.lt-stage'),fire=(t,type,x,buttons)=>t.dispatchEvent(new PointerEvent(type,{pointerId:77,pointerType:'mouse',clientX:x,clientY:400,buttons,bubbles:true}));fire(s,'pointerdown',700,1);fire(document.querySelector('.lt-foot'),'pointerup',703,0);fire(s,'pointermove',300,0)});
  assert.equal(await p.locator('.lt-dragging').count(),0,'released press is forgotten');

  // Guide: Escape closes the guide only.
  await p.locator('.lt-guide-open').click();
  await p.screenshot({path:path.join(out,'guide.png')});
  await p.keyboard.press('Escape');
  await p.locator('.lt-tour').waitFor({state:'detached'});
  assert(await p.locator('.lt-root').isVisible(),'directory survives Escape in the guide');

  // Notes open beside the picture, make room for themselves, and close by button, key and Escape.
  await settled(p);const wide=(await p.locator('.lt-current').boundingBox());await notes(p);const beside=await settled(p),panel=await p.locator('.lt-drawer').boundingBox();
  assert(beside.x+beside.width<panel.x,'the card moves out from under the notes');assert(beside.x+beside.width/2<wide.x+wide.width/2-60);
  assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.lt-drawer')),true,'focus enters the notes');
  await p.keyboard.press('Escape');assert.equal(await p.locator('.lt-info').getAttribute('aria-expanded'),'false');assert.equal(await p.evaluate(()=>document.activeElement.className.includes('lt-info')),true,'focus returns to the button');
  await p.locator('.lt-stage').focus();await p.keyboard.press('i');assert.equal(await p.locator('.lt-drawer').evaluate(e=>e.inert),false);await p.locator('.lt-close').click();
  assert.equal(await p.locator('.lt-drawer').evaluate(e=>e.inert),true,'closed notes take no focus');assert.equal(await p.locator('.lt-foot button:visible',{hasText:/进入章节|继续阅读/}).count(),0,'no button beside the cover leads in');

  // Enter a chapter, come back, and find the same selection.
  // It opens at once, also when earlier chapters are unread.
  await find(p,'刻命螺旋');await goIn(p);await p.locator('.lt-root').waitFor({state:'detached'});assert.equal(await p.locator('dialog[open]').count(),0,'nothing asks first');
  await p.keyboard.press('Escape');
  await p.locator('.lt-root').waitFor();
  assert.match(await title(p),/21 刻命螺旋/,'selection restored');
  assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.lt-root')),true,'focus returns to the directory');
  // Everything else the library offers sits behind one button.
  await p.locator('.lt-menu-open').click();const offered=await p.locator('.lt-menu-item').evaluateAll(list=>list.map(b=>b.dataset.gd));
  for(const id of ['resume','favorites','roles','marks'])assert(offered.includes(id),id+' in the menu');
  for(const id of ['scenes','guide','videos','battle-records','search'])assert(!offered.includes(id),id+' stays out of the menu');
  await p.keyboard.press('Escape');await p.locator('.lt-menu').waitFor({state:'detached'});assert.equal(await p.evaluate(()=>document.activeElement.className.includes('lt-menu-open')),true,'focus returns to the menu button');
  await p.locator('.lt-menu-open').click();await p.locator('.lt-menu-item[data-gd=roles]').click();await p.locator('.gd-shell[data-view=roles]').waitFor();
  assert.equal(await p.locator('.gd-nav').count(),0,'the bottom navigation is gone');
  await p.finish();
}

// Every chapter in reading order, across both cycles, by button and by key. Chapters the library lacks are kept.
async function walk(){
  const p=await visit('walk');
  await openTree(p);await p.locator('.lt-stage').focus();await p.keyboard.press('Home');
  await p.locator('.lt-cycle',{hasText:'一周目'}).click();await p.locator('.lt-stage').focus();await p.keyboard.press('Home');
  const {LIFE_TREE_REGIONS}=await import('../engine/runtime/life-tree-data.mjs'),expected=LIFE_TREE_REGIONS.flatMap(r=>r.chapters.map((c,i)=>r.id+'-'+(i+1)));
  assert.equal(expected.length,154);
  // Between the first and the second cycle lies the way back in time: the button plays it, a key goes along it press by
  // press. Each chapter's card has a moment to arrive in front.
  // After the last chapter comes one more picture, so only two steps in a row without another chapter are the end.
  const steps=(how)=>p.evaluate(async how=>{const seen=[],id=()=>document.querySelector('.lt-current').dataset.node,frame=()=>new Promise(requestAnimationFrame),onWay=()=>'pass' in document.querySelector('.lt-root').dataset;
    const until=async(done,why,press)=>{for(const end=performance.now()+30000;!done();await frame()){if(performance.now()>end)throw Error(why+' '+id());press?.()}};
    const step=()=>{if(how==='button')document.querySelector('[data-step="1"]').click();else document.querySelector('.lt-stage').dispatchEvent(new KeyboardEvent('keydown',{key:how,bubbles:true,cancelable:true}))};seen.push(id());
    let stayed=0;for(let i=0;i<200;i++){const old=id();if(how==='button'&&document.querySelector('[data-step="1"]').disabled)break;step();await frame();
      if(onWay())await until(()=>!onWay(),'still on the way',how==='button'?null:step);
      if(id()===old){if(++stayed>1)break;continue}stayed=0;await until(()=>!document.querySelector('.lt-current').hidden,'hidden');seen.push(id())}return seen},how);
  assert.deepEqual(await steps('button'),expected,'next button');
  assert.deepEqual(await steps('ArrowLeft'),[...expected].reverse(),'left key');
  assert.deepEqual(await steps('ArrowRight'),expected,'right key');
  // The stories outside the order form a line of their own, and every book of the library is on one of the three.
  await p.locator('.lt-cycle',{hasText:'番外'}).click();await p.locator('.lt-stage').focus();await p.keyboard.press('Home');
  const more=await steps('ArrowRight');assert.equal(new Set(more).size,173);assert(more.every(id=>!expected.includes(id)));
  await p.finish();
}

// No book of the library may be out of reach, and every one has its place in the world's timeline.
async function reach(){
  const p=await visit('reach');await openTree(p);
  const books=await p.evaluate(()=>PGRCatalog.books.map(b=>({id:b.id,title:b.title,category:b.category,chapters:b.chapters.map(c=>({id:c.id,title:c.title,movie:c.movie}))})));
  const data=await p.evaluate(()=>({map:window.PGRGameDirectoryData,side:window.PGRSideExhibitionData,plot:window.PGRPlotExhibitionData,stage:window.PGRStageDirectoryData}));
  globalThis.window={PGRGameDirectoryData:data.map,PGRSideExhibitionData:data.side,PGRPlotExhibitionData:data.plot,PGRStageDirectoryData:data.stage};
  const {buildLifeTreeModel}=await import('../engine/runtime/life-tree-data.mjs'),{EVENTS,ERAS}=await import('../engine/runtime/life-tree-timeline.mjs');
  const {allNodes,extras}=buildLifeTreeModel(books,()=>({read:0,percent:0,total:1})),nodes=[...allNodes,...extras];delete globalThis.window;
  const held=new Set(nodes.flatMap(n=>[...n.bookIds,...n.attached.map(a=>a.book.id)]));
  assert.deepEqual(books.filter(b=>!held.has(b.id)).map(b=>b.id+' '+b.title),[],'books out of reach');
  assert.deepEqual(nodes.filter(n=>!n.available).map(n=>n.title),[],'chapters without a story');
  const find=ref=>nodes.filter(n=>[n.code,n.shortTitle,n.bookId].includes(ref)),placed=new Map();
  assert.equal(new Set(EVENTS.map(e=>e.id)).size,EVENTS.length);
  for(const e of EVENTS){assert.equal(Boolean(e.who),!e.now.length&&!['city19','s-kowloon'].includes(e.id),e.id+' names its people');assert(ERAS.some(era=>era.id===e.era),e.id);assert(['text','guess'].includes(e.basis),e.id);assert(e.now.length+e.from.length,e.id+' names its source');
    for(const ref of [...e.now,...e.from])assert.equal(find(ref).length,1,e.id+' '+ref);
    for(const ref of e.now){const n=find(ref)[0];assert(!placed.has(n),n.title+' happens once');placed.set(n,e)}
    if(e.twin)assert.equal(EVENTS.find(t=>t.id===e.twin)?.twin,e.id,e.id+' and its counterpart')}
  assert.deepEqual(nodes.filter(n=>!placed.has(n)).map(n=>n.title),[],'chapters without a place in time');
  console.log('  ',books.length,'books,',nodes.length,'chapters,',EVENTS.length,'events');
  await p.finish();
}

// The people of a chapter: playable ones as the client's table names them, everyone else by the guide. All lead somewhere.
async function people(){
  const p=await visit('people');await openTree(p);await find(p,'永久列车');await notes(p);
  const wanted=await p.evaluate(()=>{const card=PGRGameDirectoryData.flatMap(m=>m.cards).find(c=>/永久列车/.test(c.title));return PGRPlotExhibitionData.preCast[card.id].map(String)});
  const shown=await p.locator('.lt-person').evaluateAll(list=>list.map(b=>b.dataset.person));
  assert(wanted.length&&wanted.every(id=>shown.includes(id)),'the same people as in the prompt');assert(shown.includes('欧石兰'));assert.equal(new Set(shown).size,shown.length,'nobody twice');
  await p.waitForFunction(()=>[...document.querySelectorAll('.lt-face img')].every(i=>i.complete&&i.naturalWidth));
  // A playable character opens on the very frame. Going back leads to the chapter with its notes open.
  const id=wanted[1];await p.locator('.lt-person[data-person="'+id+'"]').click();await p.locator('.gd-shell[data-view=roles]').waitFor();
  assert.equal(await p.locator('[data-gr-character][aria-current=true]').getAttribute('data-gr-character'),id);
  await p.locator('.gd-back').first().click();await p.locator('.lt-drawer:not(.lt-closed)').waitFor();assert.match(await title(p),/永久列车/);
  // Anybody else opens their file and lines over the directory.
  await p.locator('.lt-person[data-person=欧石兰]').click();await p.locator('.sfd[data-page=line]').waitFor();assert.match(await p.locator('.sfd-chip').innerText(),/欧石兰/);
  await p.screenshot({path:path.join(out,'person.png')});await p.keyboard.press('Escape');await p.locator('.sfd').waitFor({state:'detached'});assert(await p.locator('.lt-root').isVisible());
  // Every chapter of the order names someone, and no name is a note to the editors.
  const books=await p.evaluate(()=>PGRCatalog.books.map(b=>({id:b.id,title:b.title,category:b.category,chapters:b.chapters.map(c=>({id:c.id,title:c.title,movie:c.movie}))})));
  globalThis.window=await p.evaluate(()=>Object.fromEntries(['PGRGameDirectoryData','PGRSideExhibitionData','PGRPlotExhibitionData','PGRStageDirectoryData','PGRProfiles','PGRAvatars'].map(k=>[k,window[k]])));
  const {buildLifeTreeModel}=await import('../engine/runtime/life-tree-data.mjs'),{peopleOf}=await import('../engine/runtime/life-tree-people.mjs');
  const {allNodes,extras}=buildLifeTreeModel(books,()=>({read:0,percent:0,total:1})),all=[...allNodes,...extras].map(n=>{const list=peopleOf(n,x=>x);return [n.extra?'番外':n.cycleLabel,n.title,list.map(i=>[i.name,i.trade].filter(Boolean).join('·')),list.filter(i=>i.image).length]});delete globalThis.window;
  fs.writeFileSync(path.join(out,'people.json'),JSON.stringify(all));
  assert.equal(all.length,239);assert.deepEqual(all.filter(([,,list])=>/施工中/.test(list.join())),[]);
  const bare=all.filter(([cycle,,list])=>cycle!=='番外'&&!list.length).map(x=>x[1]);assert.deepEqual(bare,[],'chapters without people');
  console.log('  ',all.filter(x=>x[2].length).length,'chapters name',all.reduce((n,x)=>n+x[2].length,0),'people,',all.reduce((n,x)=>n+x[3],0),'with a portrait');
  await p.finish();
}

// Every cover is shown whole: the card has the shape of its picture. Portraits are the exception: a band of 16:9 from a picture that keeps its own 396:552.
async function covers(){
  const p=await visit('covers',{height:900});await openTree(p);let count=0;
  for(const cycle of ['一周目','二周目','番外']){
    await p.locator('.lt-cycle',{hasText:cycle}).click();
    const bad=await p.evaluate(async()=>{const cards=[...document.querySelectorAll('.lt-card')],out=[];
      // Pictures load when their card comes into view. Here all of them are asked for at once.
      for(const card of cards)for(const img of card.querySelectorAll('.lt-card-art img'))if(!img.src&&img.dataset.src)img.src=img.dataset.src;
      const end=Date.now()+9000;while(Date.now()<end&&cards.some(c=>[...c.querySelectorAll('.lt-card-art img')].some(i=>!i.complete)))await new Promise(r=>setTimeout(r,60));
      await new Promise(r=>setTimeout(r,150));
      for(const card of cards){const img=card.querySelector('.lt-torn')||card.querySelector('.lt-card-art img');if(!img?.naturalWidth){out.push(card.dataset.node+' no picture');continue}
        if(card.classList.contains('lt-portrait')){card.hidden=false;const art=card.querySelector('.lt-card-art'),own=img.offsetWidth/img.offsetHeight,shape=art.offsetWidth/art.offsetHeight;if(Math.abs(own-396/552)>.02||Math.abs(shape-16/9)>.03||Math.abs(img.offsetWidth-art.offsetWidth)>1)out.push(card.dataset.node+' portrait '+own+' '+shape);continue}
        const shape=Number(getComputedStyle(card).getPropertyValue('--ratio')),own=img.naturalWidth/img.naturalHeight;if(Math.abs(shape-own)>.02||getComputedStyle(img).objectFit!=='contain')out.push(card.dataset.node+' '+shape+' '+own)}
      return {out,count:cards.length}});
    assert.deepEqual(bad.out,[],cycle);count+=bad.count;
  }
  assert.equal(count,327);await p.finish();
}

// Addresses of the two former boards open the matching part of the directory.
async function links(){
  const p=await visit('links');
  for(const [query,check] of [['',{cycle:'1'}],['?view=map',{cycle:'1'}],['?view=main',{wide:'true'}],['?view=main&early=1',{title:/^02/}],['?view=side',{cycle:'3'}],['?view=archive',{cycle:'3',wide:'true'}],['?view=tree',{}],['?view=timeline',{era:true}],['?view=roles',{shell:'roles'}]]){
    await p.goto(url+'/'+query);
    if(check.shell){await p.locator('.gd-shell[data-view='+check.shell+']').waitFor();continue}
    await p.locator('.lt-root').waitFor();
    if(check.cycle)assert.equal(await p.locator('.lt-root').getAttribute('data-cycle'),check.cycle,query);
    if(check.wide)assert.equal(await p.locator('.lt-root').getAttribute('data-wide'),check.wide,query);
    if(check.title)assert.match(await title(p),check.title,query);
    assert.equal(await p.locator('.lt-era').count(),check.era?1:0,query);
  }
  await p.finish();
}

// Between the directory and the world map. The map itself is another site, so a small page on another address stands in for it.
async function worldMap(){
  const map='https://gray-raven-fan-club.github.io/pgr-story-map/',link=(id,at)=>url+'/book/'+id+'?view=cover'+(at==null?'':'&map='+encodeURIComponent(at)),back=p=>p.locator('.lt-map-back');
  const stand=async context=>context.route(map+'**',r=>r.fulfill({contentType:'text/html',body:'<title>map</title><a target="_blank" rel="opener" href="'+link('pgr-1021','map/#in-kowloon')+'">read</a>'}));
  // The cover, not the chapter's map. A hidden story stands with the chapter it belongs to.
  const p=await visit('world-map');
  await p.goto(link('pgr-1021'));await titled(p,/^21 刻命螺旋/);assert.equal(await back(p).count(),0,'nobody came from the map');
  await p.goto(link('pgr-1003','map/#in-kowloon'));await titled(p,/^03/);
  assert.equal(await back(p).getAttribute('href'),map+'map/#in-kowloon');assert.equal(new URL(p.url()).search,'','the address is that of the directory');
  // It lasts through a chapter's own map and a refresh.
  await goIn(p);await p.locator('.gd-shell[data-view=stage]').waitFor();await p.keyboard.press('Escape');await back(p).waitFor();await titled(p,/^03/);await p.reload();await back(p).waitFor();
  // An address cannot lead anywhere else.
  for(const bad of ['https://example.com/','//example.com/x','javascript:alert(1)','../../other/','']){await p.goto(link('pgr-1003',bad));await back(p).waitFor();assert.equal(await back(p).getAttribute('href'),map,bad)}
  // From the notes to the chapter's route on the map. What the map does not have has no such row.
  await notes(p);assert.equal(await p.locator('.lt-on-map').getAttribute('href'),map+'map/#book-pgr-1003');
  await p.goto(link('pgr-30100'));await titled(p,/往何处逃离/);await notes(p);assert.equal(await p.locator('.lt-on-map').count(),0,'no route for a side story');
  await p.finish();
  // The reader's own map is still in its tab. Going back closes this one and leaves the map as it was.
  const q=await visit('world-map-tab'),context=q.context();await stand(context);await q.goto(map+'map/#in-kowloon');await q.evaluate(()=>{window.__mine=true});
  let [story]=await Promise.all([context.waitForEvent('page'),q.locator('a').click()]);await titled(story,/^21/);
  await Promise.all([story.waitForEvent('close'),back(story).click()]);assert.equal(await q.evaluate(()=>window.__mine),true,'the map was not loaded again');
  // After that tab has been closed the button opens the same place again.
  [story]=await Promise.all([context.waitForEvent('page'),q.locator('a').click()]);await titled(story,/^21/);await q.close();await back(story).click();await story.waitForURL(map+'map/#in-kowloon');await context.close();
  // On phones it fits beside the others, and the site is in a frame there.
  for(const width of [360,390]){
    const m=await visit('world-map-phone-'+width,{width,height:800,touch:true,deviceScaleFactor:2});await m.goto(link('pgr-1021','map/#in-kowloon'));await back(m).waitFor();await settled(m);
    const boxes=await m.locator('.lt-map-back,.lt-cycles,.lt-tools > :not(.lt-map-open,.lt-guide-open,.lt-about-open,.lt-speak-open)').evaluateAll(all=>all.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.height]}));
    for(let i=0;i<boxes.length;i++){assert(boxes[i][0]>=0&&boxes[i][1]<=width&&boxes[i][2]>=44,width+' '+JSON.stringify(boxes));if(i)assert(boxes[i][0]>=boxes[i-1][1]+3,width+' overlap '+JSON.stringify(boxes))}
    await m.finish();
  }
}

// Every place, person and event that both sites have leads to its own page of the map. The rest shows nothing.
async function mapWays(){
  const map='https://gray-raven-fan-club.github.io/pgr-story-map/map/#',both=require('../engine/runtime/world-map-places.json'),hrefs=l=>l.evaluateAll(all=>all.map(a=>[a.textContent,a.href,a.target]));
  const p=await visit('map-ways'),context=p.context();await context.route(map.split('map/#')[0]+'**',r=>r.fulfill({contentType:'text/html',body:'<title>map</title>'}));
  await p.goto(url+'/book/pgr-1017?view=cover');await titled(p,/^17/);
  const wanted=await p.evaluate(sections=>{const books=PGRCatalog.books,all=books.flatMap(b=>b.chapters).map(c=>c.movie?.toUpperCase());return {lost:Object.keys(sections).filter(m=>!all.includes(m)),here:books.find(b=>b.id==='pgr-1017').chapters.flatMap(c=>sections[c.movie?.toUpperCase()]||[])}},both.sections);
  assert.deepEqual(wanted.lost,[],'every section the map names is in the directory');assert(wanted.here.length>3);
  const links=wanted.here.map(([id,name])=>[name,map+id,'_blank']);
  await notes(p);assert.deepEqual(await hrefs(p.locator('.lt-spot')),links);
  // In the list each place stands under its own section, also where two parts share a row.
  await p.goto(url+'/book/pgr-1017');await p.locator('.gd-tools [data-gd=stage-list]').click();await p.locator('.gd-places').first().waitFor();assert.deepEqual((await hrefs(p.locator('.gd-places a'))).sort(),[...links].sort());
  assert.match(await p.locator('.gd-places',{hasText:'043号城市'}).evaluate(e=>e.previousElementSibling.textContent),/17-1/);
  // From the text and back: the same page, still at the same sentence, and so after a refresh.
  await p.goto(url+'/movie/ZX02301BA?mode=novel');await p.locator('.sr-page').waitFor();const here=()=>p.evaluate(()=>[...document.querySelectorAll('[data-row]')].find(e=>e.getBoundingClientRect().bottom>120)?.dataset.row);
  await p.locator('[data-row]').first().waitFor();await p.mouse.move(600,400);await p.mouse.wheel(0,1500);await p.waitForTimeout(1500);const at=await here();assert(+at>5,'read on for a while: '+at);
  const [tab]=await Promise.all([context.waitForEvent('page'),p.locator('.sr-book-controls .sr-map[aria-label="地图：043号城市"]').click()]);await tab.waitForURL(map+wanted.here[0][0]);await tab.close();
  assert.equal(await here(),at);
  await p.reload();await p.locator('[data-row]').first().waitFor();await p.waitForFunction(at=>{const row=document.querySelector('[data-row="'+at+'"]')?.getBoundingClientRect();return row&&row.bottom>0&&row.top<innerHeight},at);
  await p.finish();
}

// A hidden story is reached on the map of its chapter, so the directory has no button for it. Scripts without a map stay in the notes.
async function hiddenStories(){
  const p=await visit('hidden-stories');await openTree(p);await find(p,'九龙环城');await settled(p);
  assert.equal(await p.locator('.lt-foot button:visible',{hasText:/隐藏剧情|附加剧情/}).count(),0);
  await goIn(p);const group=p.locator('.sd-group[data-kind=hidden]');await group.waitFor({state:'attached'});
  // The map as in the game shows the route in front, and opens the others on a press.
  const route=p.locator('.sd-original .sd-group[aria-pressed=true]');if(await route.count())await route.click();
  await group.waitFor();await group.click();
  await p.waitForFunction(()=>/2012/.test(location.href)||document.querySelector('.sd-group[data-kind=hidden]')?.matches('[aria-pressed=true],[aria-current=true],.on,.is-on,[data-active]'));
  await p.finish();
  const q=await visit('recovered');await openTree(q);await find(q,'寄渊残响');await notes(q);await q.locator('.lt-row[data-book=stg-231]').click();await q.locator('.lt-root').waitFor({state:'hidden'});
  await q.finish();
}
// Its styles are chosen in the bar. Where the bar is narrow they open from one button.
async function styled(p,id){const open=p.locator('.lt-era-styles-open');if(await open.isVisible())await open.click();await p.locator('.lt-era-style[data-style='+id+']').click();await p.locator('.lt-era-'+id).waitFor()}
// The world timeline as a list: nothing unread is told, chapters and events lead to each other, and both cycles line up.
async function timeline(){
  // Somebody who has read up to chapter 02 sees the time of that and, for the rest, only how much there is.
  const fresh=await visit('timeline-fresh',{width:390,height:844,touch:true,deviceScaleFactor:2});await readUpTo(fresh,2);await fresh.locator('.lt-era-open').click();await fresh.locator('.lt-era').waitFor();await styled(fresh,'list');
  assert.deepEqual(await fresh.locator('.lt-era-item:visible').evaluateAll(l=>l.map(i=>i.dataset.event)),['city15']);const city=fresh.locator('[data-event=city15]');assert.match(await city.innerText(),/约 2189 年/);
  assert.doesNotMatch(await city.innerText(),/机械先哲/,'chapter 03 is still unread');assert.equal(await fresh.locator('.lt-era-map').count(),0,'the map tells the whole event, so it waits too');assert.deepEqual((await fresh.locator('.lt-era-gap').allInnerTexts()).map(t=>+t.match(/\d+/)[0]),[50,91]);
  const y=async()=>Math.round((await city.boundingBox()).y),from=await y();assert(from<600,'the page opens at what was read last');
  assert(await fresh.evaluate(()=>[...document.querySelectorAll('.lt-era-head h3')].find(h=>h.checkVisibility()).getBoundingClientRect().top>document.querySelector('.lt-era-index').getBoundingClientRect().bottom),'under the whole name of its age');
  await fresh.locator('.lt-era-all').click();assert(Math.abs(await y()-from)<30,'showing everything keeps the place');await fresh.locator('.lt-era-all').click();assert(Math.abs(await y()-from)<30);
  assert.doesNotMatch(await fresh.locator('.lt-era').innerText(),/重置|塔|红潮|周目|降临|22\d\d/,'nothing of the later story');
  assert.match(await fresh.locator('.lt-era-all').innerText(),/显示未读内容\s+会看到全部剧透/,'said before the tap, on a phone too');
  await fresh.locator('.lt-era .lt-search-open').click();const search=fresh.locator('.lt-era input[type=search]');await search.fill('红潮');assert.equal(await fresh.locator('.lt-era .lt-result').count(),0,'the search does not tell what is unread');
  await search.fill('机械先哲');assert.equal(await fresh.locator('.lt-era .lt-result').count(),0);await search.fill('苦刑');assert.equal(await fresh.locator('.lt-era .lt-result').innerText(),'015 号城市与升格者\n灰鸦启程');await fresh.locator('.lt-era .lt-result').click();
  await city.locator('.lt-era-ask').click();assert.match(await city.innerText(),/机械先哲/);
  await fresh.locator('.lt-era-bar button').first().click();await find(fresh,'烬海异途');await notes(fresh);assert.deepEqual(await fresh.locator('.lt-when span').allInnerTexts(),['读完后显示时间']);
  await fresh.finish();
  const p=await visit('timeline');await openTree(p);await p.locator('.lt-era-open').click();await styled(p,'list');await p.keyboard.press('Escape');await p.locator('.lt-era').waitFor({state:'detached'});await find(p,'九龙环城');
  await notes(p);await p.locator('.lt-when').first().click();await p.locator('.lt-era').waitFor();assert.match(p.url(),/view=timeline/);
  const siege=p.locator('[data-event=siege]');await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>document.activeElement.dataset.event),'siege','the chapter leads to its moment');
  assert.doesNotMatch(await siege.innerText(),/2190|环城之战/,'being led to an unread event does not tell it');assert.equal(await p.locator('.lt-era-item:visible').count(),1);
  await siege.locator('.lt-era-ask').click();assert.match(await siege.innerText(),/约 2190 年/);assert.match(await siege.innerText(),/九龙环城之战/,'asked for, so it is told');
  assert.equal(await p.locator('[data-event=outbreak]').innerText(),'','unread events keep their secret');
  await p.locator('.lt-era-all').click();assert.equal(await p.locator('.lt-era-ask').count(),0);assert.equal(await p.locator('.lt-era-item').count(),142);
  // The map has all but three of them.
  assert.equal(await p.locator('.lt-era-map').count(),139);assert.equal(await p.locator('[data-event=crimson] .lt-era-map').getAttribute('href'),'https://gray-raven-fan-club.github.io/pgr-story-map/map/#e-crimson');
  // Something remembered leads to its event, and Escape closes the search only.
  await p.locator('.lt-era .lt-search-open').click();await p.locator('.lt-era input[type=search]').fill('千子');{const found=await p.locator('.lt-era .lt-result span').allInnerTexts();assert(['海洋博物馆，红潮入海','再临海洋博物馆'].every(t=>found.includes(t)),found.join())}
  // The Enter that ends a word in an input method is not yet an answer. Safari tells it by 229 alone.
  for(const how of [{isComposing:true},{keyCode:229}])await p.locator('.lt-era input[type=search]').evaluate((input,how)=>{input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...how}))},how);
  assert.equal(await p.locator('.lt-era .lt-search').count(),1,'the search stays while a word is being typed');
  await p.keyboard.press('Escape');await p.locator('.lt-era .lt-search').waitFor({state:'detached'});assert(await p.locator('.lt-era').isVisible());
  await p.keyboard.press('Enter');await p.locator('.lt-era input[type=search]').fill('第一次红潮');await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.dataset.event),'crimson');
  // Counterparts stand on one line, and one leads to the other.
  const rows=await p.locator('.lt-era-both').evaluateAll(list=>list.map(r=>[...r.querySelectorAll('.lt-era-item')].map(i=>i.dataset.event.slice(0,1)).join('')));assert(rows.length===8&&rows.every(r=>r==='fs'),rows.join());
  await p.locator('[data-event=f-museum] .lt-era-twin').click();await p.waitForTimeout(300);assert.equal(await p.evaluate(()=>document.activeElement.dataset.event),'s-museum');
  await p.screenshot({path:path.join(out,'timeline-branches.png')});
  await p.locator('.lt-era-bar button').first().focus();const stops=[];for(let i=0;i<8;i++){stops.push(await p.evaluate(()=>document.activeElement.closest('.lt-era-bar,.lt-era-index')?.className));await p.keyboard.press('Tab')}assert.deepEqual(stops,[...Array(7).fill('lt-era-bar'),'lt-era-index'],'the bar comes before the page');
  for(const era of ['low','gold','fall','immune','counter','raven','tide','first','second','beyond','days']){await p.locator('.lt-era-index [data-era='+era+']').click();await p.waitForFunction(e=>document.querySelector('.lt-era-index [aria-current]')?.dataset.era===e,era,{timeout:6000})}
  // An event leads to its chapter in the directory, and the timeline opens again where it was.
  const pearl=async()=>Math.round((await p.locator('[data-event=s-pearl]').boundingBox()).y);await p.locator('[data-event=s-pearl] .lt-era-when').scrollIntoViewIfNeeded();await p.waitForTimeout(200);const at=await pearl();
  await p.locator('[data-event=s-pearl] .lt-era-chapter').first().evaluate(b=>{b.closest('.lt-era-scroll').scrollBy(0,1);b.click()});await p.locator('.lt-era').waitFor({state:'detached'});assert.match(await title(p),/^ER16/);assert(!/view=timeline/.test(p.url()));
  await p.locator('.lt-era-open').click();await p.locator('.lt-era').waitFor();assert(Math.abs(await pearl()-at)<30,'the same place: '+at+' '+await pearl());await p.keyboard.press('Escape');await p.locator('.lt-era').waitFor({state:'detached'});assert(await p.locator('.lt-root').isVisible());
  await p.locator('.lt-era-open').click();await p.locator('[data-event=city15] .lt-era-play').first().click();await p.locator('.lt-root').waitFor({state:'detached'});
  await p.finish();
  const small=await visit('timeline-phone',{width:390,height:844,touch:true,deviceScaleFactor:2});await small.goto(url+'/?view=timeline');await small.locator('.lt-era').waitFor();await styled(small,'list');
  assert.equal(await small.evaluate(()=>{const s=document.querySelector('.lt-era-scroll');return s.scrollWidth<=s.clientWidth}),true,'no sideways scroll');
  await small.locator('.lt-era-all').click();await small.locator('.lt-era-tabs button',{hasText:'二周目'}).click();assert.equal(await small.locator('[data-event=f-tower]').isVisible(),false);assert.equal(await small.locator('[data-event=s-museum]').isVisible(),true);
  assert.deepEqual(await small.locator('.lt-era :is(button,a):visible').evaluateAll(l=>l.filter(b=>{const r=b.getBoundingClientRect();return r.width<44||r.height<44}).map(b=>b.className+' '+b.innerText)),[],'every button fits a finger');
  await small.locator('[data-event=s-museum] .lt-era-twin').click();await small.waitForTimeout(400);assert.equal(await small.locator('[data-event=f-museum]').isVisible(),true,'a counterpart opens its own branch');
  await small.finish();
}

// The four styles of the timeline: the reader's choice is kept, the place is shared, and none of them tells what is unread.
const STYLES=['dial','rulers','sheet','list'];
const eventNow=p=>p.evaluate(()=>{const style=document.querySelector('.lt-era').dataset.style;if(style!=='list')return document.querySelector({dial:'.ltd-pane:not([inert])',rulers:'.ltr-moment.ltr-on',sheet:'.lts-cell.lts-on'}[style])?.dataset.event;
  const index=document.querySelector('.lt-era-index'),bar=getComputedStyle(index).flexDirection==='row'?index:document.querySelector('.lt-era-bar'),edge=bar.getBoundingClientRect().bottom+48;
  return [...document.querySelectorAll('.lt-era-item')].filter(i=>i.getClientRects().length).map(i=>[Math.abs(i.getBoundingClientRect().top-edge),i.dataset.event]).sort((a,b)=>a[0]-b[0])[0]?.[1]});
async function standsAt(p,event,why){for(let i=0;i<60;i++){if(await p.locator('.lt-era').count()&&await eventNow(p)===event)return;await p.waitForTimeout(100)}assert.equal(await eventNow(p),event,why)}
async function seek(p,text){await p.locator('.lt-era .lt-search-open').click();await p.locator('.lt-era input[type=search]').fill(text);await p.keyboard.press('Enter')}
async function styles(){
  // Whoever has not chosen gets the dial. Up to chapter 02 nothing of the later story may stand anywhere, not even in a name for screen readers.
  const fresh=await visit('timeline-styles-fresh',{width:390,height:844,touch:true,deviceScaleFactor:2});await readUpTo(fresh,2);await fresh.locator('.lt-era-open').click();await fresh.locator('.lt-era-dial').waitFor();
  assert.match(await fresh.locator('.lt-era-styles-open').innerText(),/拨到那一刻/);assert.equal(await fresh.locator('.lt-era-styles').isVisible(),false);
  await fresh.locator('.lt-era-styles-open').click();assert.match(await fresh.locator('.lt-era-styles').evaluate(e=>getComputedStyle(e).backgroundColor),/^rgb\(/,'菜单的底不透明');assert.deepEqual(await fresh.locator('.lt-era-style span').allInnerTexts(),['拨到那一刻','两把尺','一页年历','列表']);await fresh.keyboard.press('Escape');assert.equal(await fresh.locator('.lt-era-styles').isVisible(),false,'Escape closes the choice');assert(await fresh.locator('.lt-era').isVisible(),'and only that');
  for(const id of STYLES){
    await styled(fresh,id);await standsAt(fresh,'city15',id+' opens at what was read last');
    const said=await fresh.evaluate(()=>[document.querySelector('.lt-era').innerText,...[...document.querySelectorAll('.lt-era [aria-label],.lt-era [title],.lt-era [aria-valuetext]')].filter(e=>e.checkVisibility()).flatMap(e=>['aria-label','title','aria-valuetext'].map(a=>e.getAttribute(a)||''))].join('\n'));
    assert.match(said,/约 2189 年/,id);assert.doesNotMatch(said,/机械先哲|重置|塔|红潮|周目|降临|22\d\d/,id+' tells nothing unread');
    await fresh.locator('.lt-era .lt-search-open').click();await fresh.locator('.lt-era input[type=search]').fill('红潮');assert.equal(await fresh.locator('.lt-era .lt-result').count(),0,id+' search');await fresh.keyboard.press('Escape');await fresh.locator('.lt-era .lt-search').waitFor({state:'detached'});
    if(id==='sheet')await fresh.locator('.lts-on').click();
    assert.deepEqual(await fresh.locator('.lt-era :is(button,a):visible').evaluateAll(l=>l.filter(b=>{const r=b.getBoundingClientRect();return r.width<43.5||r.height<43.5}).map(b=>b.className+' '+b.innerText)),[],id+': every button fits a finger');
    assert.equal(await fresh.evaluate(()=>document.querySelector('.lt-era-all').getBoundingClientRect().right<=innerWidth),true,'the bar has room for all of it');
  }
  await fresh.finish();
  // Nothing read: one line and the way in, without a word on how much there is.
  const none=await visit('timeline-styles-none');await none.goto(url+'/?view=timeline');for(const id of STYLES.slice(0,3)){await styled(none,id);assert.match(await none.locator('.lt-era-view').innerText(),/^读完一章[\s\S]*从序章读起$/)}await none.finish();

  const p=await visit('timeline-styles');await readUpTo(p,33);await p.locator('.lt-era-open').click();await p.locator('.lt-era-dial').waitFor();
  for(const [text,event] of [['格式塔计划','gestalt'],['会议室里醒来','s-wake'],['异聚塔降临','f-tower']]){await styled(p,'dial');await seek(p,text);await standsAt(p,event,'found');for(const id of ['rulers','sheet','list','rulers','dial']){await styled(p,id);await standsAt(p,event,id+' stays at the event')}}
  for(const id of STYLES){
    await styled(p,id);await seek(p,'异聚塔降临');await standsAt(p,'f-tower',id+' search');
    await p.locator('.lt-era-all').click();await standsAt(p,'f-tower',id+' shows everything in place');await p.locator('.lt-era-all').click();await standsAt(p,'f-tower',id+' hides it in place');
    // Into the text and back, out to the directory and back.
    await p.locator({dial:'.ltd-acts .lt-era-go',rulers:'.ltr-on .ltr-play',sheet:'.lts-body .lt-era-play',list:'[data-event=f-tower] .lt-era-play'}[id]).first().click();await p.locator('.lt-root').waitFor({state:'detached'});await p.goBack();await p.locator('.lt-era-'+id).waitFor();await standsAt(p,'f-tower',id+' after reading');
    await p.keyboard.press('Escape');await p.locator('.lt-era').waitFor({state:'detached'});
    // An unread chapter leads to its moment, which stays closed until the reader asks, in every style.
    await find(p,'35');await notes(p);await p.locator('.lt-when').first().click();await standsAt(p,'s-museum',id+' is led to an event');assert.doesNotMatch(await p.locator('.lt-era-view').innerText(),/再临海洋博物馆/);
    const next=STYLES[(STYLES.indexOf(id)+1)%4];await styled(p,next);await standsAt(p,'s-museum','still closed, still there');await styled(p,id);await standsAt(p,'s-museum','and back');
    // The next style starts without it.
    await p.reload();await p.locator('.lt-era-'+id).waitFor();
  }
  // Keys alone: try the styles, then walk. The other cycle is one key away on the dial and one button on the rulers.
  await p.locator('.lt-era-style[data-style=dial]').focus();await p.keyboard.press('Enter');await p.locator('.lt-era-dial').waitFor();assert.equal(await p.evaluate(()=>document.activeElement.dataset.style),'dial','keys go on trying');
  await standsAt(p,'f-rust');await p.keyboard.press('ArrowLeft');await standsAt(p,'f-thirty');await p.keyboard.press('ArrowDown');await p.waitForFunction(()=>document.querySelector('.ltd-pane:not([inert])')?.dataset.lane==='2');await p.keyboard.press('ArrowUp');await p.waitForFunction(()=>document.querySelector('.ltd-pane:not([inert])')?.dataset.lane==='1');
  await seek(p,'三十年后');await standsAt(p,'f-thirty');await styled(p,'rulers');await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowDown');await standsAt(p,'f-rust');await p.locator('.ltr-swap').focus();await p.keyboard.press('Enter');await standsAt(p,'s-wake','the other cycle');
  await styled(p,'sheet');await p.keyboard.press('Home');const first=await eventNow(p);await p.keyboard.press('ArrowRight');assert.notEqual(await eventNow(p),first);
  await p.finish();
}

// Reading runs on from the last section of a chapter into the next chapter of the order, and back.
async function reader(){
  const p=await visit('reader');
  await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books);
  const at=await p.evaluate(()=>{const c=id=>PGRCatalog.books.find(b=>b.id===id).chapters.map(x=>x.movie);return {one:c('pgr-1001'),red:c('pgr-30100'),feather:c('pgr-32601'),before:c('pgr-31601'),gospel:c('pgr-1013'),last:c('pgr-1044')}});
  const on=movie=>p.waitForURL(u=>u.pathname==='/movie/'+movie);
  const open=(movie,mode)=>p.goto(url+'/movie/'+movie+'?mode='+mode);
  await open(at.one.at(-1),'novel');await p.getByRole('button',{name:'下一节',exact:true}).click();await on(at.red[0]);
  await p.getByRole('button',{name:'上一节',exact:true}).click();await on(at.one.at(-1));
  // Inside a chapter nothing changes.
  await open(at.one[0],'novel');await p.getByRole('button',{name:'下一节',exact:true}).click();await on(at.one[1]);
  await open(at.before.at(-1),'novel');await p.getByRole('button',{name:'下一节',exact:true}).click();await on(at.feather[0]);
  await open(at.feather.at(-1),'theater');
  // The controls stay hidden while a scene opens. Then read every sentence to the end.
  await p.waitForTimeout(2500);
  for(let i=0;i<90&&!p.url().includes(at.gospel[0]);i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(180)}
  await on(at.gospel[0]);
  await open(at.gospel[0],'novel');await p.getByRole('button',{name:'上一节',exact:true}).click();await on(at.feather.at(-1));
  await p.finish();
}

// Scrolling leads through chapters 20 to 23. The picture belongs to the place, rests where it is left and can be kept for later.
async function scenes(){
  const {advance,boardOf,lengthsOf,passAt,sceneAt}=await import('../engine/runtime/life-tree-scenes.mjs');
  // A short list with every place the storyboard hangs on.
  const node=(code,isMain=1,percent=0)=>({code,isMain,stats:{percent,complete:percent===100}}),line=[...Array.from({length:34},(_,i)=>String(i).padStart(2,'0')).flatMap(c=>c==='13'?[node('',0),node(c)]:c==='21'?[node('ER03',0),node(c),node('',0)]:c==='31'?[node('ER09',0),node(c),node('',0)]:[node(c)]),node('',0),node('',0)];
  const board=boardOf(line,1),lengths=lengthsOf(line,board),last=line.length-1,place=code=>line.findIndex(n=>n.code===code),chapters=[];let at=0,n=0;for(;at<last&&n<999;n++){at=advance(at,1,lengths);if(at%1===0)chapters.push(at)}
  assert.deepEqual(chapters,Array.from({length:last},(_,i)=>i+1),'whole notches meet every chapter');while(n-->0)at=advance(at,-1,lengths);assert(at<1e-9,'and lead back');
  assert.deepEqual(board.scenes.map(s=>line[s.from].code||'side'),['side','ER03','21','ER09','31','33'],'the six great scenes');
  const near=(a,b,why)=>{for(const k in a)for(const [x,y] of Array.isArray(a[k])?a[k].map((v,i)=>[v,b[k][i]]):[[a[k],b[k]]])if(typeof x==='number'&&k!=='years')assert(Math.abs(x-y)<(k==='top'||k==='mid'||k==='low'||k==='suncol'?9:/lamps/.test(k)?2:.12),why+' '+k+' '+x+' '+y)};
  for(let s=0;s<last;s+=.25)near(sceneAt(s,board),sceneAt(s+.004,board),'the picture never jumps, at '+s);
  const tower=code=>sceneAt(place(code),board);assert.equal(tower('10').red+tower('10').blue,0,'no tower before it rises');assert.equal(tower('21').red,1);assert(tower('23').blue>.9&&tower('23').red===0,'blue after chapter 21');assert(tower('33').dead>.5);
  assert.equal(sceneAt(3,null),null);assert.equal(boardOf([node('1')],1),null);assert.equal(passAt(0).dark,0);assert.equal(passAt(.5).dark,1);assert(passAt(.85).door>.5);
  const p=await visit('scenes');await openTree(p);await find(p,'刻命螺旋');await settled(p);
  const on=()=>p.locator('.lt-root[data-scene]').count(),meter=async()=>parseFloat(await p.locator('.lt-meter i').evaluate(i=>i.style.width)),notch=async(n,by=100)=>{for(let i=0;i<n;i++){await p.mouse.wheel(0,by);await p.waitForTimeout(60)}await p.waitForTimeout(900)};
  // What the middle of the picture is made of: red against blue.
  const tint=async()=>{const src='data:image/png;base64,'+(await p.locator('.lt-stage').screenshot()).toString('base64');return p.evaluate(async src=>{const i=new Image();i.src=src;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(i.width*.4,i.height*.1,i.width*.2,i.height*.5).data;let r=0,b=0;for(let k=0;k<d.length;k+=4){r+=d[k];b+=d[k+2]}return r/b},src)};
  const box=await p.locator('.lt-stage').boundingBox();await p.mouse.move(box.width*.5,box.height*.4);
  await notch(1);assert.equal(await on(),1);assert.match(await title(p),/^21/,'one notch is only a part of the way');const tenth=await meter();assert(tenth>8&&tenth<12,'a tenth: '+tenth);
  await notch(2);const red=await tint(),third=await meter();await p.waitForTimeout(1600);assert(Math.abs(await meter()-third)<.3,'it stays where it is left');assert.match(await title(p),/^21/);
  await p.screenshot({path:path.join(out,'scene-turning.png')});
  await notch(5);const blue=await tint();console.log('  red to blue, before',red.toFixed(2),'after',blue.toFixed(2));assert(red>1.5&&blue<1,'the tower turns from red to blue');
  await notch(2);assert.equal(await on(),0);assert.match(await title(p),/临渊择途/);await notch(7,-100);assert(Math.abs(await tint()-red)<red*.25,'the way back shows the same picture');
  await notch(3,-100);assert.match(await title(p),/^21/);assert.equal(await on(),0);await notch(5,-100);assert.equal(await on(),1);await p.screenshot({path:path.join(out,'scene-rising.png')});
  await p.finish();
}
// Rain moves over the sky, with the game's streak and without it.
async function rain(){
  const count=p=>p.evaluate(async()=>{const c=document.querySelector('.lt-stage canvas'),take=()=>new Promise(done=>requestAnimationFrame(()=>{const s=document.createElement('canvas');s.width=240;s.height=60;const g=s.getContext('2d');g.drawImage(c,0,0,c.width,c.height*.25,0,0,240,60);done(g.getImageData(0,0,240,60).data)})),a=await take();await new Promise(r=>setTimeout(r,250));const b=await take();let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i+2]-b[i+2])>6)n++;return n/(a.length/4)});
  for(const missing of [false,true]){
    const p=await visit(missing?'rain-without-streak':'rain'),asked=[];p.on('response',r=>{if(r.url().endsWith('/rain.webp'))asked.push(r.status())});
    if(missing)await p.route('**/rain.webp',route=>route.fulfill({status:204,body:''}));
    await openTree(p);await settled(p);await p.waitForTimeout(700);const dry=await count(p);
    await find(p,'烬海异途');await settled(p);await p.waitForTimeout(700);assert.deepEqual(asked,[missing?204:200]);
    const moved=await count(p);console.log('  rain'+(missing?' without its file':''),'moves',(moved*100).toFixed(1)+'% of the sky, dry air',(dry*100).toFixed(1)+'%');assert(moved>.05&&moved>dry*3,'the rain falls');
    await p.finish();
  }
}
// The way from the first cycle to the second follows wheel, finger and keys, rests where it is left and runs backwards.
async function passage(){
  const p=await visit('passage');await openTree(p);
  const at=async()=>parseFloat(await p.locator('.lt-meter i').evaluate(i=>i.style.width)),on=()=>p.locator('.lt-root[data-pass]').count(),cycle=()=>p.locator('.lt-root').getAttribute('data-cycle'),still_=async()=>{let a=-1,b=await at();while(Math.abs(a-b)>.05){await p.waitForTimeout(150);a=b;b=await at()}return b};
  await p.locator('.lt-stage').focus();await p.keyboard.press('End');await settled(p);const box=await p.locator('.lt-stage').boundingBox();await p.mouse.move(box.width*.45,box.height*.4);
  for(let i=0;i<3;i++){await p.mouse.wheel(0,100);await p.waitForTimeout(120)}
  assert.equal(await on(),1,'the wheel leads onto the way');const third=await still_();assert(third>17&&third<26,'three notches: '+third);await p.waitForTimeout(700);assert.equal(await at(),third,'it rests where it is left');
  assert.equal(await cycle(),'1');assert.equal(await p.locator('.lt-pass-year').evaluate(e=>e.style.opacity),'0','nothing is told before chapter 33 has been read');assert.doesNotMatch(await p.locator('.lt-dock').innerText(),/时间|番外/);
  await p.mouse.wheel(0,-100);assert((await still_())<third-5,'and runs backwards');
  for(let i=0;i<6;i++){await p.mouse.wheel(0,100);await p.waitForTimeout(100)}await still_();assert.equal(await cycle(),'2','the cycle changes on the way');assert.equal(await p.locator('.lt-card').count(),43);
  for(let i=0;i<8;i++){await p.mouse.wheel(0,100);await p.waitForTimeout(100)}await p.locator('.lt-root:not([data-pass])').waitFor();assert.match(await title(p),/歌咏者之舞/);
  // One drag goes back across the whole way and on into the chapters of the first cycle.
  const y=box.height*.4;await p.waitForTimeout(400);
  for(let i=0;i<3&&(await cycle()==='2'||await on());i++){await p.mouse.move(60,y);await p.mouse.down();for(let x=60;x<=1260;x+=60){await p.mouse.move(x,y);await p.waitForTimeout(24)}await p.waitForTimeout(500);await p.mouse.up();await p.waitForTimeout(300)}
  assert.equal(await cycle(),'1');assert.equal(await on(),0);assert.equal(await p.locator('.lt-cycle[aria-pressed=true]').innerText(),'一周目');
  // Keys step, the arrow button plays, the main button skips.
  await p.locator('.lt-stage').focus();await p.keyboard.press('End');await settled(p);await p.keyboard.press('ArrowRight');assert.equal(await on(),1);assert((await still_())<14);await p.keyboard.press('ArrowLeft');await p.locator('.lt-root:not([data-pass])').waitFor();assert.match(await title(p),/叛狱者诡梦/);
  await p.keyboard.press('ArrowRight');await p.locator('.lt-root[data-pass]').waitFor();await p.locator('[data-step="1"]').click();await p.waitForTimeout(900);assert.equal(await on(),1);await p.locator('.lt-root[data-cycle="2"]:not([data-pass])').waitFor({timeout:12000});
  await p.locator('.lt-stage').focus();await p.keyboard.press('ArrowLeft');await p.locator('.lt-root[data-pass]').waitFor();await p.locator('.lt-jump').click();await p.locator('.lt-root[data-cycle="2"]:not([data-pass])').waitFor({timeout:2000});
  await p.finish();
}
// Both ways of reading lead from chapter 33 onto it. There the reader may take the side stories first.
async function turning(){
  const p=await visit('turning',{width:390,height:844,touch:true,deviceScaleFactor:2});await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books);
  const movie=await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1033').chapters.at(-1).movie),last=await p.evaluate(async m=>PGRIntegration.playbackScene(await PGRLocal.scene(m)).lines.at(-1).id,movie),leave=async mode=>{await p.goto(url+'/movie/'+movie+'?mode='+mode+(mode==='novel'?'':'&line='+last));if(mode==='novel')await p.getByRole('button',{name:'下一节',exact:true}).click();else{await p.waitForTimeout(2500);for(let i=0;i<20&&!await p.locator('.sr-ending-next').count();i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(400)}await p.waitForTimeout(800);await p.locator('.sr-ending-next').click()}await p.locator('.lt-root[data-pass]').waitFor()};
  await leave('novel');await p.goBack();await p.waitForURL(u=>u.pathname==='/movie/'+movie);await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));await p.goto(url+'/?view=roles');
  await p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1')),state=JSON.parse(localStorage.getItem(key));state.pos={...state.pos,'["pgr-1033"]':{...state.pos['["pgr-1033"]'],readConfirmed:true}};localStorage.setItem(key,JSON.stringify(state))});
  await leave('theater');assert.match(await p.locator('.lt-head h3').innerText(),/时间倒流/);assert.equal(await p.locator('.lt-door').innerText(),'先读番外');assert.equal(await p.locator('.lt-jump').innerText(),'直接到二周目');
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.lt-dock button')].filter(b=>b.checkVisibility()).filter(b=>{const r=b.getBoundingClientRect();return r.width<40||r.height<40||r.right>innerWidth}).map(b=>b.className)),[],'buttons fit');
  const cdp=await p.context().newCDPSession(p),touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))}),meter=async()=>parseFloat(await p.locator('.lt-meter i').evaluate(i=>i.style.width));
  await p.waitForTimeout(500);const from=await meter();
  await touch('touchStart',[300,420]);for(let i=1;i<=12;i++){await touch('touchMove',[300-i*18,420]);await p.waitForTimeout(16)}await p.waitForTimeout(500);const held=await meter();assert(held>from+25,'the picture follows the finger: '+from+' '+held);
  for(let i=12;i>=1;i--){await touch('touchMove',[300-i*18,420]);await p.waitForTimeout(16)}await p.waitForTimeout(400);assert(Math.abs(await meter()-from)<6,'and goes back with it');await touch('touchEnd');
  await touch('touchStart',[200,560]);for(let i=1;i<=10;i++){await touch('touchMove',[200,560-i*30]);await p.waitForTimeout(16)}await p.waitForTimeout(150);await touch('touchEnd');await p.waitForTimeout(500);assert(await meter()>from+30,'an upward pull leads on too');assert.equal(await p.locator('.lt-info').getAttribute('aria-expanded'),'false');
  await p.locator('.lt-door:visible').count()&&await p.locator('.lt-door').click();if(await p.locator('.lt-root[data-pass]').count())await p.locator('.lt-jump').click();await p.locator('.lt-root:not([data-pass])').waitFor();
  await leave('novel');await p.locator('.lt-door').click();await p.locator('.lt-root:not([data-pass])').waitFor();assert.match(await title(p),/观测者俯瞰/);
  // The timeline shows it again.
  await p.goto(url+'/?view=timeline');await p.locator('.lt-era').waitFor();await styled(p,'list');await p.locator('[data-event=f-reset] .lt-era-replay').click();await p.locator('.lt-era').waitFor({state:'detached'});await p.locator('.lt-root[data-pass]').waitFor();await p.locator('.lt-root[data-cycle="2"]:not([data-pass])').waitFor({timeout:12000});
  await p.finish();
}

// Whoever has finished a chapter is led to the next one, not back into it nor to side stories left out before it. The
// reading guide lists the same order.
async function onward(){
  const p=await visit('onward');await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books);
  await p.goto(url+'/movie/'+await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1003').chapters.at(-1).movie)+'?mode=novel');await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));await p.goto(url+'/');await p.locator('.lt-current').waitFor();
  assert.match(await title(p),/终末展览/);assert.equal(await p.locator('.lt-current .lt-card-on').innerText(),'继续阅读','an unfinished chapter goes on');await settled(p);await goIn(p);await p.locator('.sr-page').waitFor();await p.goBack();await p.locator('.lt-current').waitFor();
  await p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1')),state=JSON.parse(localStorage.getItem(key));state.pos={...state.pos,...Object.fromEntries(['pgr-1000','pgr-1001','pgr-1002','pgr-1003'].map(id=>[JSON.stringify([id]),{...state.pos[JSON.stringify([id])],readConfirmed:true}]))};localStorage.setItem(key,JSON.stringify(state));sessionStorage.clear()});
  await p.goto(url+'/');await p.locator('.lt-current').waitFor();
  assert.match(await title(p),/遗忘黄沙/);assert.equal(await p.locator('.lt-upnext').innerText(),'下一章');assert.equal(await p.locator('.lt-card-on').count(),0);
  assert.match(await p.locator('.lt-lantern').getAttribute('aria-label'),/上次读到：.*终末展览/);
  await p.locator('.lt-search-open').click();await p.locator('.sfd').waitFor();await p.keyboard.press('Escape');await p.locator('.sfd').waitFor({state:'detached'});
  await p.locator('.lt-menu-open').click();assert.match(await p.locator('[data-gd=resume]').innerText(),/接着读下一章\s*04 遗忘黄沙/);
  // 导读用的阅读顺序：间章排在该读它的地方。菜单里不再有导读入口。
  assert.equal(await p.locator('[data-gd=guide]').count(),0);
  assert.deepEqual(await p.evaluate(()=>PGRGameDirectory.order({books:PGRCatalog.books,positions:{}})[0].chapters.map(chapter=>chapter.title)),['00 序章','01 涂鸦艺术','露西亚·红莲：往何处逃离','02 苦刑之旅','里·异火：四二一','03 终末展览']);
  await p.finish();
}

// What has been read lights the model, and every chapter's own colour keeps the main button legible.
async function light(){
  const p=await visit('light');await openTree(p);
  const tower=async()=>{await find(p,'刻命螺旋');await p.waitForTimeout(2600);const data=(await p.screenshot({clip:{x:480,y:0,width:380,height:180}})).toString('base64');return p.evaluate(async d=>{const i=new Image();i.src='data:image/png;base64,'+d;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const v=x.getImageData(0,0,c.width,c.height).data;let sum=0;for(let k=0;k<v.length;k+=4)sum+=v[k]+v[k+1]+v[k+2];return sum/v.length*4/3},data)};
  const unread=await tower();await p.screenshot({path:path.join(out,'light-unread.png')});
  // The reader stores its state once a section has been opened.
  await p.goto(url+'/movie/'+await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1001').chapters[0].movie)+'?mode=novel');await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));await p.goto(url+'/');await p.waitForFunction(()=>window.PGRCatalog?.books);
  await p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1')),state=JSON.parse(localStorage.getItem(key));state.pos={...state.pos,...Object.fromEntries(PGRCatalog.books.map(b=>[JSON.stringify([b.id]),{readConfirmed:true}]))};localStorage.setItem(key,JSON.stringify(state))});
  await openTree(p);const read=await tower();console.log('  tower brightness, unread',unread.toFixed(1),'read',read.toFixed(1));
  assert.match(await p.locator('.lt-progress').innerText(),/已读完/);assert.equal(await p.locator('.lt-upcoming').count(),0,'nothing is up next once everything is read');assert(read>unread*1.08,'read floors are lit');
  await p.locator('.lt-stage').focus();await p.keyboard.press('Home');
  const worst=await p.evaluate(async()=>{const lum=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);let low=[99,''];const seen=new Set();
    for(let i=0;i<153;i++){await new Promise(r=>setTimeout(r,45));const s=getComputedStyle(document.querySelector('.lt-root')).getPropertyValue('--lt-now');seen.add(s);if(/rgb/.test(s)){const a=lum(rgb(s)),t=lum([4,22,28]),k=(Math.max(a,t)+.05)/(Math.min(a,t)+.05);if(k<low[0])low=[k,document.querySelector('.lt-head h3').innerText]}document.querySelector('[data-step="1"]').click()}return {low,colours:seen.size}});
  console.log('  lowest label contrast',worst.low[0].toFixed(1),worst.low[1]+',',worst.colours,'colours');assert(worst.low[0]>=4.5);assert(worst.colours>60,'chapters have their own colours');
  await p.finish();
}

// Frame times while the line and the overview are moving.
async function smoothness(){
  const p=await visit('smoothness',{width:1440,height:900});
  await openTree(p);await find(p,'未语庭言');await settled(p);
  const measure=async(name,act)=>{await p.evaluate(()=>{window.__f=[];let last=performance.now();const tick=t=>{__f.push(t-last);last=t;window.__r=requestAnimationFrame(tick)};window.__r=requestAnimationFrame(tick)});await act();
    const f=await p.evaluate(()=>{cancelAnimationFrame(__r);return __f.slice(2).sort((a,b)=>a-b)});console.log('  '+name,f.length+' frames, median',f[f.length>>1].toFixed(1),'p95',f[Math.floor(f.length*.95)].toFixed(1)+'ms');assert(f[f.length>>1]<34,name+' median frame')};
  const box=await p.locator('.lt-stage').boundingBox(),x=box.width*.35,y=box.height*.5;await p.mouse.move(x,y);
  await measure('line, through both scenes',async()=>{for(let i=0;i<24;i++){await p.mouse.wheel(0,100);await p.waitForTimeout(80)}});
  await p.locator('.lt-overview').click();await p.locator('.lt-root.lt-far').waitFor();await p.mouse.move(x,y);
  await measure('overview',async()=>{for(let i=0;i<20;i++){await p.mouse.wheel(0,i<10?-90:90);await p.waitForTimeout(80)}});
  await p.locator('.lt-overview').click();await p.locator('.lt-stage').focus();await p.keyboard.press('End');await settled(p);await p.waitForTimeout(1500);await p.mouse.move(x,y);
  await measure('way',async()=>{for(let i=0;i<22;i++){await p.mouse.wheel(0,55);await p.waitForTimeout(110)}});
  await p.finish();
}

async function greeting(){
  for(const [name,size] of [['greeting',{}],['greeting-phone',{width:390,height:844,touch:true}],['greeting-landscape',{width:844,height:390,touch:true}]]){
    const p=await visit(name,size),first=p.locator('.lt-first'),view=p.viewportSize(),inside=async box=>{const b=await box.boundingBox();assert(b.x>=0&&b.y>=0&&b.x+b.width<=view.width&&b.y+b.height<=view.height,name+' '+JSON.stringify(b))};
    await openTree(p);await first.waitFor();assert.match(await first.innerText(),/本站目录默认就是最佳阅读顺序/);await inside(first);
    // It stays until it is answered, and then never comes back.
    await p.reload();await first.waitFor();await first.locator('.lt-first-guide').click();await p.locator('.lt-tour').waitFor();await inside(p.locator('.lt-tour-words'));await first.waitFor({state:'detached'});
    await p.keyboard.press('Escape');await p.locator('.lt-tour').waitFor({state:'detached'});await p.reload();await p.locator('.lt-current').waitFor();assert.equal(await first.count(),0,name);
    // What the reading options say about the site, on the same page of the directory. Copying is answered in front of it.
    const open=p.locator('.lt-about-open');if(await open.isVisible())await open.click();else{await p.locator('.lt-menu-open').click();await p.locator('[data-gd=about]').click()}
    await p.locator('.lt-about .so-go').first().waitFor();await inside(p.locator('.lt-page'));
    for(const text of ['项目组织、主站','后端协力','剧情协力','AI 配音、算力','731668751','1691914478','灰鸦同好会'])assert((await p.locator('.lt-about').innerText()).includes(text),text);
    const makers=p.locator('.lt-about .so-who b a');assert.deepEqual(await makers.evaluateAll(all=>all.map(a=>[a.innerText,a.href])),[['小圆','https://space.bilibili.com/156575782'],['鷺沢文香ABCみざわ','https://space.bilibili.com/602403']]);for(const maker of await makers.all())assert((await maker.boundingBox()).height>=44,name+' maker link is easy to hit');
    const station=p.locator('.lt-about .so-who li',{hasText:'感谢提供阅读顺序和各种帮助'}).locator('a');assert.equal(await station.innerText(),'阅读小站');assert.equal(await station.getAttribute('href'),'https://pgr-story-931206.bolt.host/');assert.equal(await p.locator('.lt-about .so-links .so-go').count(),5);assert.match(await p.locator('.lt-about .so-links a',{hasText:'Discord 群组'}).getAttribute('href'),/^https:\/\/discord\.gg\/\w+$/);const chat=p.locator('.lt-about .so-links a',{hasText:'atri828'});assert.match(await chat.getAttribute('href'),/^https:\/\/discord\.com\/users\/\d{17,20}$/);assert.match(await chat.innerText(),/atri828/);assert((await station.boundingBox()).height>=44,name+' station link is easy to hit');
    for(const go of await p.locator('.lt-about .so-go').all())assert(await go.evaluate(n=>n.scrollHeight<=n.clientHeight+1&&getComputedStyle(n).textDecorationLine==='none'),name+' whole');
    // The names stand under the bar with the ×, one row like the other.
    const shut=await p.locator('.lt-page .lt-close').boundingBox(),rows=await p.locator('.lt-about .so-who li').evaluateAll(list=>list.map(n=>{const b=n.getBoundingClientRect();return [b.left,b.right,b.top].map(Math.round)}));
    assert(rows.length>1&&rows.every(r=>r[0]===rows[0][0]&&r[1]===rows[0][1]&&r[2]>=shut.y+shut.height),name+' '+JSON.stringify(rows));
    if(!/phone/.test(name)){const last=await p.locator('.lt-about .so-go').last().boundingBox();assert(last.y+last.height<=view.height,'every way to reach us is in sight')}
    // The people who recorded the voices of the game open in the same page, and the way back leads to the button.
    const names=p.locator('.lt-about .so-who .so-cast-key'),cast=p.locator('.lt-about .so-cast');await names.scrollIntoViewIfNeeded();await inside(names);await names.click();await cast.waitFor();
    assert.match(await cast.innerText(),/AI 配音是合成的/);assert.equal(await cast.locator('tbody tr').count(),42);assert.match(await cast.locator('tbody tr',{hasText:'比安卡'}).innerText(),/云鹤追[^]*神明凌[^]*川澄绫子[^]*Skyler Davenport/);
    const part=cast.locator('details').first();assert(await part.locator('dl').isHidden());await part.locator('summary').click();assert.match(await part.innerText(),/愿你生于明日[^]*格兰杰\s*黄玮/);
    assert(await cast.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&[...n.querySelectorAll('button,summary,a')].every(k=>k.getBoundingClientRect().height>=44)),name+' names fit');
    await p.screenshot({path:path.join(out,name+'-cast.png')});await cast.locator('.so-cast-key').click();await names.waitFor();assert(await names.evaluate(n=>n===document.activeElement),name+' back to the button');
    await p.locator('.lt-about button.so-go').first().click();await p.locator('.pgr-notice',{hasText:'已复制'}).waitFor();assert(await p.evaluate(()=>document.querySelector('.pgr-notices').matches(':popover-open')),'the notice is in front of the page');
    await p.waitForTimeout(400);await p.screenshot({path:path.join(out,name+'-about.png')});await p.keyboard.press('Escape');await p.locator('.lt-page').waitFor({state:'detached'});
    // The languages open from the last button of the bar; giving it the focus must not push the directory aside.
    if(await p.locator('.lt-speak-open').isVisible())await p.locator('.lt-speak-open').click();else{await p.locator('.lt-menu-open').click();await p.locator('[data-gd=language]').click()}
    // A strip along the top, on an upright phone along the bottom. Another first language reloads the page and leaves it open.
    await p.locator('.lt-speak').waitFor();await p.waitForTimeout(400);
    const strip=async()=>{await p.locator('.lt-page').evaluate(n=>Promise.allSettled(n.getAnimations().map(run=>run.finished)));const b=await p.locator('.lt-page').boundingBox();assert.deepEqual([b.x,b.width,/phone/.test(name)?b.y+b.height:b.y].map(Math.round),[0,view.width,/phone/.test(name)?view.height:0],name+' strip');assert(b.height<view.height/2,name+' leaves the directory in sight');
      for(const k of await p.locator('.lt-page button').all()){const r=await k.boundingBox();assert(r.x>=0&&r.x+r.width<=view.width&&r.width>=44&&r.height>=38,name+' '+JSON.stringify(r))}};
    await strip();await p.locator('.lt-speak').getByRole('button',{name:'English'}).first().click();await p.waitForFunction(()=>document.documentElement.lang==='en');await p.locator('.lt-speak').waitFor();assert.equal(await p.locator('html').getAttribute('lang'),'en');await p.waitForTimeout(400);await strip();
    await p.locator('.lt-page .lt-close').click();await p.locator('.lt-page').waitFor({state:'detached'});await p.reload();await p.locator('.lt-current').waitFor();await p.waitForTimeout(300);assert.equal(await p.locator('.lt-page').count(),0,name+' stays closed');
    if(await p.locator('.lt-speak-open').isVisible())await p.locator('.lt-speak-open').click();else{await p.locator('.lt-menu-open').click();await p.locator('[data-gd=language]').click()}
    await p.locator('.lt-speak').waitFor();await p.keyboard.press('Escape');await p.locator('.lt-page').waitFor({state:'detached'});assert.equal(await p.locator('.lt-root').evaluate(e=>e.scrollLeft+e.scrollTop),0,name+' stays in place');await p.finish();
  }
  const p=await visit('greeting-enter');await openTree(p);await p.locator('.lt-first').waitFor();await goIn(p);await p.locator('.lt-root').waitFor({state:'detached'});await openTree(p);await p.locator('.lt-current').waitFor();assert.equal(await p.locator('.lt-first').count(),0,'going in answers it');await p.finish();
}
// The guide walks the real buttons of the directory. Phones and tablets by their own user agents, in a browser and opened
// from the home screen (`app`). It is the browser's simulation of them, not the devices.
const PHONES=[['iPhone SE'],...['tw','ja','ko','en'].map(lang=>['iPhone SE',{name:lang,lang}]),['iPhone 15',{app:true}],['iPhone 15 landscape',{app:true}],['Pixel 7',{app:true}],['Pixel 7 landscape'],['Galaxy S9+'],['iPhone 15',{name:'wechat',agent:' MicroMessenger/8.0.50'}],
  ['iPad Mini',{app:true}],['iPad Mini landscape'],['iPad Pro 11',{app:true}],['iPad Pro 11 landscape'],['Galaxy Tab S4',{app:true}],['Galaxy Tab S4 landscape']];
// What each step lights up. The way to the guide itself, on a phone, is inside the menu.
const LIT=[['.lt-current .lt-card-art'],['.lt-cycles'],[],['.lt-current .lt-card-art','.lt-rail'],[],['.lt-menu-open'],['.lt-search-open'],['.lt-info','.lt-era-open']];
// 五种读法：一次放一种的短片，跟着语言和屏幕换，沉浸式横竖两段一起放；按名字换，按短片停和放，放完自己换下一种。没有那包素材时只有文字。
async function ways(p,label,lang){
  const names=p.locator('.lt-tour-mode'),film=p.locator('.lt-tour-clip video'),shapes=()=>film.evaluateAll(l=>l.map(v=>v.dataset.shape));assert.equal(await names.count(),5,label);
  const clips=await p.evaluate(()=>window.PGRGuideClips);
  if(!clips){assert(!await p.locator('.lt-tour-clip').isVisible(),label+' has words only');return}
  const upright=await p.evaluate(()=>innerWidth<=760&&innerHeight>innerWidth),one=upright?'phone':'wide';
  const plays=async id=>{await p.waitForFunction(id=>{const l=[...document.querySelectorAll('.lt-tour-clip video')];return l.length&&l.every(v=>v.dataset.clip===id&&v.currentTime>.1&&!v.paused)},id);assert(await film.evaluateAll((l,[mine,id])=>l.every(v=>v.getAttribute('src').endsWith(mine[v.dataset.shape][id])),[clips[lang],id]),label+' '+id+' in the language of the page')};
  await plays('stage');assert.deepEqual(await shapes(),['wide','phone'],label+' shows both ways to hold it');await names.nth(3).tap();await plays('chat');assert.deepEqual(await shapes(),[one],label);
  await p.locator('.lt-tour-clip').tap();assert(await film.evaluate(v=>v.paused),label+' stops');await p.locator('.lt-tour-clip').tap();await plays('chat');
  await film.evaluate(v=>{v.currentTime=v.duration-.2});await plays('listen');assert.equal(await p.locator('.lt-tour video').count(),1,label);
}
async function tour(device,{app=false,name=device.toLowerCase().replace(/\W+/g,'-'),agent='',lang='zh'}={}){
  const {viewport,screen,userAgent,deviceScaleFactor}=devices[device],p=await visit('tour-'+name,{...viewport,touch:true,screen:screen||viewport,userAgent:userAgent+agent,deviceScaleFactor:Math.min(2,deviceScaleFactor),app}),box=p.locator('.lt-tour');
  if(app&&/iP/.test(device))await p.addInitScript(()=>Object.defineProperty(Navigator.prototype,'standalone',{get:()=>true}));
  await p.goto(url+'/?lang='+lang);await p.locator('.lt-root').waitFor();await p.locator('.lt-first').waitFor();await settled(p);
  if(app)assert(await p.evaluate(()=>matchMedia('(display-mode:standalone)').matches),name+' runs as an app');
  await p.screenshot({path:path.join(out,'tour-'+name+'-first.png')});
  await p.locator('.lt-first-guide').tap();await box.waitFor();
  for(const [at,lit] of LIT.entries()){
    const label=name+' step '+(at+1);await p.waitForTimeout(350);
    const seen=await p.evaluate(lit=>{
      const r=n=>{const b=n.getBoundingClientRect();return {x:b.left,y:b.top,r:b.right,b:b.bottom}},tour=document.querySelector('.lt-tour');
      return {want:lit.map(s=>{const n=document.querySelector(s);return n&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden'?r(n):null}),holes:[...tour.querySelectorAll('.lt-tour-frame')].map(r),words:r(tour.querySelector('.lt-tour-words')),keys:[...tour.querySelectorAll('button')].map(r),view:[innerWidth,innerHeight],on:tour.contains(document.activeElement)}},lit);
    assert(seen.want.every(Boolean),label+' names something the reader can see: '+lit);assert.equal(seen.holes.length,lit.length,label);assert(seen.on,label+' keeps the focus');
    seen.want.forEach((w,i)=>{const h=seen.holes[i];for(const [side,sign] of [['x',-1],['y',-1],['r',1],['b',1]])assert(Math.abs(h[side]-Math.max(2,Math.min(w[side]+sign*6,(side==='x'||side==='r'?seen.view[0]:seen.view[1])-2)))<=2,label+' frames '+lit[i]+' '+JSON.stringify([w,h]))});
    for(const b of [seen.words,...seen.keys])assert(b.x>=0&&b.y>=0&&b.r<=seen.view[0]&&b.b<=seen.view[1],label+' fits '+JSON.stringify(b));
    for(const b of seen.keys)assert(b.r-b.x>=44&&b.b-b.y>=44,label+' is easy to hit');
    for(const h of seen.holes)assert(seen.words.r<=h.x||seen.words.x>=h.r||seen.words.b<=h.y||seen.words.y>=h.b,label+' does not cover what it shows');
    if(at===4)await ways(p,label,lang);
    await p.screenshot({path:path.join(out,'tour-'+name+'-'+(at+1)+'.png')});await p.locator('.lt-tour-next').tap();
  }
  await box.waitFor({state:'detached'});await p.reload();await p.locator('.lt-current').waitFor();assert.equal(await p.locator('.lt-first').count(),0,name+' is told once');
  // Again from the button, or from the menu where there is no room for it. Turning the device keeps the frame on the button.
  if(await p.locator('.lt-guide-open').isVisible())await p.locator('.lt-guide-open').tap();else{await p.locator('.lt-menu-open').tap();await p.locator('[data-gd=reading-guide]').tap()}
  await box.waitFor();await p.locator('.lt-tour-next').tap();await p.setViewportSize({width:viewport.height,height:viewport.width});await p.waitForFunction(()=>{const a=document.querySelector('.lt-tour-frame')?.getBoundingClientRect(),b=document.querySelector('.lt-cycles').getBoundingClientRect();return a&&Math.abs(a.left+a.right-b.left-b.right)+Math.abs(a.top+a.bottom-b.top-b.bottom)<=12}).catch(async()=>{throw Error(name+' does not follow a turn '+await p.evaluate(()=>JSON.stringify([document.querySelector('.lt-tour')?.innerText,...[...document.querySelectorAll('.lt-tour-frame,.lt-cycles,.lt-tour')].map(n=>{const b=n.getBoundingClientRect();return [n.getAttribute('class'),b.x,b.y,b.width,b.height].join(' ')}),innerWidth,innerHeight])))});
  await p.locator('.lt-tour-skip').tap();await box.waitFor({state:'detached'});
  // An app is not told how to become one. A phone held upright is no longer blocked in immersive mode.
  if(app){
    await p.setViewportSize(viewport);await p.goto(url+'/movie/ZX07125EA?line=a396&mode=theater');await p.locator('.sr-page[data-mode=immersive][data-reading-line=a396]').waitFor();
    await p.waitForTimeout(1500);assert.equal(await p.locator('.tt').count(),0,name+' is not blocked');assert.equal(await p.locator('.pgr-notice:not([data-leaving])',{hasText:/安装为应用|添加到桌面/}).count(),0,name+' is an app already');
  }
  await p.finish();
}
// “安装为应用” in the menu: the browser's own window when it offers one, or @khmyznikov/pwa-install dialog.
async function install(part){
  const SAFARI=devices['iPhone SE'].userAgent.replace(/Version\/[\d.]+/,'Version/26.0'),FIREFOX='Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',ANDROID='Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
  const item=p=>p.locator('.lt-menu [data-gd=install]'),menu=async p=>{await p.locator('.lt-menu-open').click();await p.locator('.lt-menu').waitFor()};
  const openDialog=p=>p.waitForFunction(()=>{const el=document.querySelector('pwa-install');return !!(el&&!el.isDialogHidden);});
  const closeDialog=p=>p.evaluate(()=>document.querySelector('pwa-install')?.hideDialog());
  const offer=p=>p.evaluate(()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.asked=(window.asked||0)+1};e.userChoice=Promise.resolve({outcome:'dismissed'});dispatchEvent(e)});
  const cases=part==='browsers'?[['desk',{}],['narrow',{width:500,height:900}],['tablet',{width:768,height:1024,touch:true,userAgent:ANDROID}]]:
    [part].flatMap(lang=>[['phone-'+lang,{width:320,height:568,touch:true,userAgent:SAFARI,lang}],['phone-wide-'+lang,{width:667,height:331,touch:true,userAgent:SAFARI,lang}],['desk-'+lang,{lang}]]);
  for(const [name,{lang='zh',...how}] of cases){
    const p=await visit('install-'+name,how),label='install '+name;await p.goto(url+'/?lang='+lang);await p.locator('.lt-current').waitFor();await menu(p);
    // On a computer the entry is always there. Without the browser's offer it says where the browser's own menu has it.
    if(!how.touch){await item(p).click();const say=p.locator('.pgr-notice:not([data-leaving])');await say.waitFor();const words=await say.innerText();if(lang==='zh')assert.match(words,/右上角的“(⋮|…)”[^]*安装为应用/);else assert(!/右上角的“/.test(words),label+' '+words);await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'install-'+name+'-where.png')});await offer(p);await menu(p);}
    await item(p).scrollIntoViewIfNeeded();await p.waitForTimeout(350);await p.screenshot({path:path.join(out,'install-'+name+'-menu.png')});
    const row=await item(p).evaluate(n=>{const b=n.getBoundingClientRect(),m=n.closest('.lt-menu'),k=m.getBoundingClientRect();return {tall:b.height,cut:n.scrollWidth>n.clientWidth+1||m.scrollWidth>m.clientWidth+1,squeezed:[...m.children].filter(k=>k.scrollHeight>k.clientHeight+1).map(k=>k.innerText),inside:b.left>=0&&b.right<=innerWidth&&b.top>=k.top-1&&b.bottom<=k.bottom+1,text:n.innerText}});
    assert(row.tall>=44&&!row.cut&&!row.squeezed.length&&row.inside,label+' '+JSON.stringify(row));if(lang==='zh')assert.match(row.text,/^安装为应用\s+添加到桌面，像 App 一样打开$/);else assert(!/安装为应用|添加到桌面/.test(row.text),label+' '+row.text);
    if(!how.touch){
      // The browser takes one answer for each offer, and the entry leaves with it.
      await item(p).click();await p.waitForFunction(()=>window.asked===1);assert.equal(await p.locator('pwa-install').count(),0,label);
      await menu(p);assert.equal(await item(p).count(),1,label+' after the answer');await p.finish();continue;
    }
    await item(p).click();await openDialog(p);await p.waitForTimeout(300);
    await p.screenshot({path:path.join(out,'install-'+name+'-steps.png')});
    const good=await p.evaluate(()=>document.querySelector('pwa-install')?.getAttribute('install-description')||'');
    if(lang==='zh')assert.match(good,/^还是这个网站，但能带给你全屏的体验。没有地址栏/);
    await closeDialog(p);assert(await p.locator('.lt-root').isVisible(),label);
    await p.finish();
  }
  if(part!=='browsers')return;
  const f=await visit('install-firefox',{userAgent:FIREFOX});await openTree(f);await menu(f);assert.equal(await item(f).count(),0,'nothing to offer');await f.keyboard.press('Escape');await offer(f);await menu(f);assert.equal(await item(f).count(),1);await f.finish();
  // 微信里提示用浏览器打开；安卓上只能放快捷方式的，不写全屏。
  const MOBILE='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36',PHONE={width:390,height:844,touch:true};
  const w=await visit('install-wechat',{...PHONE,userAgent:MOBILE+' MicroMessenger/8.0.50'});await openTree(w);await menu(w);await item(w).click();await openDialog(w);
  assert.equal(await w.evaluate(()=>document.querySelector('pwa-install')?.getAttribute('install-description')),'在浏览器里打开，才能全屏看、添加成 App。');await w.finish();
  for(const [brand,words] of [['',/^还是这个网站，但能带给你全屏的体验/],[' SamsungBrowser/25.0',/^还是这个网站，但能带给你全屏的体验/],[' EdgA/126.0',/^以后桌面上点一下/],[' XiaoMi/MiuiBrowser/18.0',/^以后桌面上点一下/],[' VivoBrowser/20.0',/^以后桌面上点一下/]]){
    const m=await visit('install-android',{...PHONE,userAgent:MOBILE.replace('Version/4.0 ','')+brand});await openTree(m);await menu(m);await item(m).click();await openDialog(m);assert.match(await m.evaluate(()=>document.querySelector('pwa-install')?.getAttribute('install-description')||''),words,brand);
    // No offer from the browser: the reasons and the steps are on one page, upright and sideways.
    for(const [width,height] of [[390,844],[844,390]]){await m.setViewportSize({width,height});const steps=m.locator('pwa-install .how-to-body').first();await m.waitForTimeout(width===390?2200:1000);const at=await steps.evaluate(e=>{const b=e.getBoundingClientRect(),text=e.parentNode.querySelector('.description'),why=text.getBoundingClientRect();return [/桌面/.test(text.textContent)&&b.height>60&&why.height>18&&why.bottom<=b.top+1,why.top>=0,b.bottom<=innerHeight+1]});await m.screenshot({path:path.join(out,'install-android-steps-'+width+'.png')});assert.deepEqual(at,[true,true,true],brand+' '+width);}
    // The tick closes it, and so does a tap beside it.
    await m.locator('pwa-install button.install:visible').click();assert.equal(await m.evaluate(()=>document.querySelector('pwa-install').isDialogHidden),true,brand);await menu(m);await item(m).click();await openDialog(m);
    await m.mouse.click(5,200);assert.equal(await m.evaluate(()=>document.querySelector('pwa-install').isDialogHidden),true,brand);
    await m.finish();
  }
  const a=await visit('install-app',{app:true});await openTree(a);await menu(a);assert.equal(await item(a).count(),0,'an app already');await a.finish();
}
const installs=['browsers','zh','tw','ja','ko','en'].map(part=>Object.defineProperty(()=>install(part),'name',{value:'install '+part}));
// One entry for each device, all run by the name `tour`.
const tours=PHONES.map(([device,how={}])=>Object.defineProperty(()=>tour(device,how),'name',{value:'tour '+(how.name||device)}));
async function station(){
  const HOME='https://pgr-story-931206.bolt.host/';
  const p=await visit('station',{allow:['_tip_','404 (Not Found)']}),sent=[];p.on('response',r=>{if(/\.js$/.test(new URL(r.url()).pathname))sent.push(r.text().catch(()=>''))});
  await openTree(p);
  const away=async link=>assert.deepEqual(await link.evaluate(a=>[a.href,a.target,a.rel]),[HOME,'_blank','noopener noreferrer']);
  // The guide is the site's own: nothing in it leads away.
  await p.locator('.lt-guide-open').click();assert.match(await p.locator('.lt-tour').innerText(),/最佳阅读顺序/);assert.equal(await p.locator('.lt-tour a').count(),0);await p.keyboard.press('Escape');await p.locator('.lt-tour').waitFor({state:'detached'});
  // One chapter that had tips, and one with films before and after it.
  for(const name of ['准星所向','终焉福音','序章']){
    await find(p,name);if(await p.locator('.lt-info').getAttribute('aria-expanded')!=='true')await notes(p);
    assert.equal(await p.locator('.lt-tips,.lt-video,.lt-has-tips').count(),0,name);
    assert.match(await p.locator('.lt-credit').innerText(),/战双帕弥什剧情小站.*冬凌寒冰雪.*感谢/s);await away(p.locator('.lt-credit a'));
    assert.doesNotMatch(await p.locator('.lt-drawer').innerText(),/阅读提示|可观看|查看配图/);
  }
  await p.screenshot({path:path.join(out,'station.png')});
  const code=(await Promise.all(sent)).join('\n');
  assert(code.length>1e5);for(const text of ['入坑阅读建议','BV1EJ411Q7h9'])assert(!code.includes(text),'not sent: '+text.slice(0,16));
  const picture='M_01_tip_1';assert.equal(await p.evaluate(n=>fetch('/api/v1/lifetree-assets/'+n+'.jpg').then(r=>r.status),picture).catch(()=>0),404);
  await p.finish();
  const q=await visit('station-phone',{width:390,height:844,touch:true});await openTree(q);await q.locator('.lt-menu-open').click();assert.equal(await q.locator('.lt-menu a').count(),0);
  assert((await q.locator('[data-gd=reading-guide]').boundingBox()).height>=44);await q.keyboard.press('Escape');await find(q,'准星所向');await notes(q);
  const link=q.locator('.lt-credit a');await link.scrollIntoViewIfNeeded();assert((await link.boundingBox()).height>=44);await q.screenshot({path:path.join(out,'station-phone.png')});await q.finish();
}


// `body:has(…) something` makes Chromium work out the styles of a large part of the page after every change anywhere in it.
// Seen from html, body or #pgr-home, what is inside says how it is with an attribute instead.
const heavy=p=>p.evaluate(()=>{
  const found=[],over=one=>{for(let i=0;(i=one.indexOf(':has(',i))>=0;){
    let from=i,deep=0,to=i+4;while(from&&(deep||!/[\s>+~,(]/.test(one[from-1]))){if(')]'.includes(one[from-1]))deep++;if('(['.includes(one[from-1]))deep--;from--}
    for(deep=0;to<one.length;to++){if(one[to]==='(')deep++;if(one[to]===')'&&!--deep)break}
    while(to+1<one.length&&!/[\s>+~,]/.test(one[to+1]))to++;
    if(/^(html|body|:root|#pgr-home)(?![\w-])/.test(one.slice(from,i))&&/^\s*[^\s,)]/.test(one.slice(to+1)))return true;i=to}return false};
  const walk=rules=>{for(const rule of rules){if(rule.selectorText&&over(rule.selectorText))found.push(rule.selectorText);if(rule.cssRules)walk(rule.cssRules)}};
  for(const sheet of document.styleSheets)walk(sheet.cssRules);return found});

async function phone(){
  const p=await visit('phone',{width:390,height:844,touch:true,deviceScaleFactor:2});
  await openTree(p);await find(p,'推想视限');await settled(p);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no sideways scroll');
  assert.deepEqual(await heavy(p),[],'no :has() on the page itself that styles something inside it');
  const small=await p.evaluate(()=>[...document.querySelectorAll('.lt-root button')].filter(b=>b.checkVisibility()&&!b.closest('.lt-cards,.lt-handle')&&!b.matches('.lt-handle')).filter(b=>{const r=b.getBoundingClientRect();return Math.min(r.width,r.height)<40}).map(b=>b.className));
  assert.deepEqual(small,[],'touch targets');
  // Pictures without words still have a name, and a long list of results leaves the field its height.
  await p.getByRole('button',{name:'总览',exact:true}).tap();await p.locator('.lt-root.lt-far').waitFor();await p.getByRole('button',{name:'近看',exact:true}).tap();await p.locator('.lt-root:not(.lt-far)').waitFor();
  await p.locator('.lt-search-open').tap();await p.locator('.sfd-input').fill('露西亚');await p.locator('.sfd-item').first().waitFor();await p.waitForTimeout(400);for(const part of ['.sfd-input','.sfd-item'])assert((await p.locator(part).first().boundingBox()).height>=40,part);
  await p.locator('.sfd-top .sfd-close').tap();await p.locator('.sfd').waitFor({state:'detached'});await settled(p);
  // The picture owns the screen and the way in sits where the thumb is.
  const go=await p.locator('.lt-info').boundingBox(),stage=await p.locator('.lt-stage').boundingBox();
  assert(go.y+go.height/2>844*.8,'the buttons are in the lowest fifth');const wide=await p.locator('.lt-overview').boundingBox(),title=await p.locator('.lt-head').boundingBox(),track=await p.locator('.lt-scrub').boundingBox();assert.deepEqual([go.y,go.width,go.height],[wide.y,wide.width,wide.height],'both buttons share a row');assert(wide.x+wide.width<=title.x&&title.x+title.width<=go.x,'one stands on each side of the title');assert(track.x<=wide.x&&track.x+track.width>=go.x+go.width,'the track keeps the full width');assert((await p.locator('.lt-dock').boundingBox()).height<stage.height*.3,'controls take under a third');
  assert((await settled(p)).width>390*.6,'the cover fills most of the width');
  const drawer=p.locator('.lt-drawer'),expanded=()=>p.locator('.lt-info').getAttribute('aria-expanded');
  assert.equal(await drawer.isVisible(),false);
  // Gestures: sideways is a chapter, up opens the notes, down puts them away, two fingers reach the overview.
  const cdp=await p.context().newCDPSession(p),touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  const swipe=async(x,y,dx,dy)=>{await touch('touchStart',[x,y]);for(let i=1;i<=6;i++)await touch('touchMove',[x+dx*i/6,y+dy*i/6]);await touch('touchEnd')};
  // The line follows the finger, a flick carries it on, and it stays where it is left.
  assert(!/\d/.test(await p.locator('.lt-place').innerText()),'the group is named without a count');
  const place=()=>p.evaluate(()=>[...document.querySelectorAll('.lt-card')].findIndex(c=>c.classList.contains('lt-current'))),start=await place(),head=await p.locator('.lt-head').boundingBox(),x=async()=>Math.round((await p.locator('.lt-current').boundingBox()).x);
  const home=await x();await touch('touchStart',[230,380]);for(let i=1;i<=5;i++){await touch('touchMove',[230-8*i,380]);await p.waitForTimeout(40)}await p.waitForTimeout(300);const held=await x();assert(held<home-15,'the card follows: '+home+' '+held);
  await touch('touchEnd');await p.waitForTimeout(1200);assert(Math.abs(await x()-held)<=3,'it stays where it is left: '+held+' '+await x());assert.equal(await place(),start);
  await p.locator('.lt-stage').focus();await p.keyboard.press('ArrowLeft');await p.waitForTimeout(700);assert.equal(await place(),start);assert(Math.abs(await x()-home)<=3,'a key brings the chapter back');
  for(let i=0;i<4&&await place()===start;i++){await swipe(260,380,-150,0);await p.waitForTimeout(500)}assert(await place()>start,'flick left');
  for(let i=0;i<4&&await place()!==start;i++){await swipe(120,380,150,0);await p.waitForTimeout(500)}assert(await place()<=start,'flick right');
  const before=await place();for(let i=0;i<4&&await place()===before;i++){await swipe(260,head.y+30,-150,4);await p.waitForTimeout(500)}assert(await place()>before,'flick on the title');
  const now=await place();await swipe(200,430,6,-120);await p.waitForTimeout(500);assert.equal(await expanded(),'true','swipe up');assert.equal(await place(),now,'an upward swipe keeps the chapter');
  const sheet=await drawer.boundingBox(),line=await p.locator('.lt-scrub').boundingBox();assert(sheet.y+sheet.height<=line.y+1,'the track stays free below the notes');
  await p.screenshot({path:path.join(out,'phone-notes.png')});
  await p.locator('.lt-stage').focus();await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowRight');assert(await place()>now,'the notes follow the chapter');assert.equal(await expanded(),'true');
  await swipe(150,sheet.y+30,0,120);await p.waitForTimeout(500);assert.equal(await expanded(),'false','pull down');
  await touch('touchStart',[60,380],[320,380]);for(let i=1;i<12;i++)await touch('touchMove',[60+i*10,380],[320-i*10,380]);await touch('touchEnd');
  await p.locator('.lt-root.lt-far').waitFor();
  await p.finish();
}

// The two coils of an upright phone. The workbench chooses one with data-coil on <html>; without it nothing changes.
async function coil(){
  const p=await visit('coil',{width:390,height:844,touch:true,deviceScaleFactor:2});await openTree(p);await p.locator('.lt-root:not(.lt-flat)').waitFor();await p.locator('.lt-first button').last().tap();await find(p,'视线囚笼');await settled(p);
  const seen=()=>p.evaluate(()=>{const cards=[...document.querySelectorAll('.lt-card')],now=cards.findIndex(c=>c.classList.contains('lt-current'));
    return cards.map((c,i)=>({ahead:i-now,node:c.dataset.node,shown:c.checkVisibility(),box:c.getBoundingClientRect()})).filter(c=>c.shown).map(({ahead,node,box})=>({ahead,node,x:box.x+box.width/2,y:box.y+box.height/2,w:box.width}))});
  const wear=kind=>p.evaluate(kind=>{if(kind)document.documentElement.dataset.coil=kind;else delete document.documentElement.dataset.coil},kind),home=await settled(p);
  assert((await seen()).every(c=>c.ahead<2),'the line as it is shows only the next cover');
  for(const kind of ['a','b']){
    // The page takes up another coil a few frames late, and only the change from none can be seen from here.
    await wear(null);await p.locator('.lt-root:not(.lt-coiled)').waitFor();await wear(kind);await p.locator('.lt-coiled').waitFor();const front=await settled(p),ahead=(await seen()).filter(c=>c.ahead>0);
    assert(Math.abs(front.width-home.width)<3&&Math.abs(front.y-home.y)<3,kind+': the cover in front stays where it was');
    assert(ahead.length>=6&&ahead.length<=9,kind+': the chapters ahead hang on the line, about one turn of it, '+ahead.length);
    // Both edges of the turn are in the picture, and the far side is drawn by the stage, behind the model.
    assert(Math.min(...ahead.map(c=>c.x))<195&&Math.max(...ahead.map(c=>c.x))<=390,kind+': the turn fits, '+ahead.map(c=>Math.round(c.x)));assert(ahead.at(-1).y<ahead[0].y,kind+': and climbs');
    const opened=await p.evaluate(()=>{const cards=[...document.querySelectorAll('.lt-card')],now=cards.findIndex(c=>c.classList.contains('lt-current'));return [1,2,3,4,5].map(d=>({open:Number(cards[now+d].style.getPropertyValue('--open')),far:cards[now+d].classList.contains('lt-behind')}))});
    assert(opened[0].open>.9&&opened[4].open<.05&&opened.every((c,i)=>!i||c.open<=opened[i-1].open),kind+': a stretch of the line opens into a cover, '+opened.map(c=>c.open));assert(opened.some(c=>c.far)&&!opened[0].far,kind+': the far side');
    const {COILS,coilAt}=await import('../engine/runtime/life-tree-camera.mjs'),near=[0,1,2,3,4,5,6,7,8].map(d=>coilAt(d,{radius:4.3,rise:1,coil:{...COILS[kind],high:3}}).reach);
    assert(near.every((r,i)=>!i||r<near[i-1]-.04)&&near[8]<1.8&&near[8]>1.3,kind+': every cover hangs nearer to the model, '+near.map(r=>r.toFixed(2)));
    // The first touch starts the music, and the notice about it lies over the timeline for a few seconds.
    await p.locator('.pgr-notice').waitFor({state:'detached'});
    const free=await p.evaluate(()=>['.lt-current','.lt-head h3','.lt-overview','.lt-info','.lt-slider','.lt-search-open','.lt-cycle'].filter(s=>{const e=document.querySelector(s),b=e.getBoundingClientRect(),at=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return !(at===e||e.contains(at)||at?.contains(e)&&!at.closest('.lt-cards'))}));
    assert.deepEqual(free,[],kind+': nothing hangs in front of the chapter, its title or the buttons');
    // A small cover leads to its own chapter, and the line goes there on its way instead of starting anew.
    const goal=ahead.find(c=>c.ahead>=3&&c.w>40&&c.x>40&&c.x<350),hit=await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('.lt-card')?.dataset.node,goal);assert(hit,kind+': a cover answers');
    await p.touchscreen.tap(goal.x,goal.y);await p.waitForFunction(id=>document.querySelector('.lt-current')?.dataset.node===id,hit);await settled(p);assert.equal(await p.locator('.lt-current').getAttribute('data-node'),hit);
    await p.screenshot({path:path.join(out,'coil-'+kind+'.png')});
    const at=()=>p.evaluate(()=>[...document.querySelectorAll('.lt-card')].findIndex(c=>c.classList.contains('lt-current'))),was=await at();await p.locator('.lt-stage').focus();await p.keyboard.press('ArrowRight');await p.waitForTimeout(700);assert.equal(await at(),was+1);
    const cdp=await p.context().newCDPSession(p),touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y])=>({x,y}))});
    for(let i=0;i<4&&await at()===was+1;i++){await touch('touchStart',[120,520]);for(let k=1;k<=6;k++)await touch('touchMove',[120+25*k,520]);await touch('touchEnd');await p.waitForTimeout(500)}assert(await at()<was+1,kind+': a flick goes back');
    // The search gives the cover the focus, which lifts it a little. The next round measures it at rest.
    await find(p,'视线囚笼');await settled(p);assert(await p.evaluate(()=>{const e=document.activeElement,on=e.classList.contains('lt-current');e.blur();return on}),kind+': the search leaves the focus on the chapter');await settled(p);
  }
  // The overview, the other cycles and a phone held sideways are what they were.
  await p.locator('.lt-overview').tap();await p.locator('.lt-far').waitFor();await p.waitForTimeout(800);assert.equal(await p.locator('.lt-tiny:not([hidden])').count(),0);await p.locator('.lt-overview').tap();await p.locator('.lt-root:not(.lt-far)').waitFor();
  await p.locator('.lt-cycle[data-cycle="3"]').tap();await settled(p);assert((await seen()).filter(c=>c.ahead>0).length>=6,'every cycle has it');
  await p.setViewportSize({width:740,height:360});await p.locator('.lt-root:not(.lt-coiled)').waitFor();await p.setViewportSize({width:390,height:844});await p.locator('.lt-coiled').waitFor();
  await wear(null);await p.locator('.lt-root:not(.lt-coiled)').waitFor();await p.finish();
}

async function gate(){
  const {lampsOf}=await import('../engine/runtime/life-tree-gate.mjs');
  const lamps=lampsOf(Array.from({length:23},(_,i)=>({read:i<2,high:i%3})));
  assert.equal(lamps.length,23);assert.equal(lamps.filter(l=>l[2]).length,2);assert(lamps.every(([a,h])=>Math.abs(a)<1.1&&h>-.1&&h<1.1),'every lamp hangs on the front');
  const p=await visit('gate');await openTree(p);await p.locator('.lt-root:not(.lt-flat)').waitFor();await find(p,'刻命螺旋');await settled(p);
  assert.equal(await p.evaluate(()=>PGRStageDirectory.entrancesOf('pgr-1021',{positions:{},books:PGRCatalog.books},()=>({complete:false})).length),23,'one lamp for every stage');
  // The place between two chapters is kept as well.
  const box=await p.locator('.lt-stage').boundingBox(),meter=()=>p.locator('.lt-meter i').evaluate(i=>i.style.width);await p.mouse.move(box.width*.5,box.height*.4);
  await p.mouse.wheel(0,100);await p.waitForTimeout(100);await p.mouse.wheel(0,100);await p.waitForTimeout(900);const place=await meter();assert.equal(await p.locator('.lt-root[data-scene]').count(),1);
  const clear=()=>p.waitForFunction(()=>!document.querySelector('.gd-mist'));
  await p.locator('.lt-stage').focus();await p.keyboard.press('Enter');await p.locator('.gd-mist').waitFor();await p.keyboard.press('Enter');await p.locator('.sd-node').first().waitFor();await clear();
  assert.equal(await p.locator('.sd-node').count(),23,'the map is the one it always was');assert.match(p.url(),/book\/pgr-1021/);
  // Escape closes a stage first, and only then leaves the map.
  await p.locator('.sd-node').first().click();await p.locator('.sd-detail-layer').waitFor();await p.keyboard.press('Escape');await p.locator('.sd-detail-layer').waitFor({state:'detached'});assert.equal(await p.locator('.gd-mist').count(),0);
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');await p.locator('.gd-mist').waitFor();await p.locator('.lt-root:not(.lt-flat):not(.lt-gate)').waitFor();await clear();await p.waitForTimeout(300);
  assert.match(await title(p),/^21/);assert.equal(await meter(),place,'back at the very place');assert.equal(await p.locator('.lt-root').getAttribute('inert'),null);
  // The browser's own buttons, and the way home from a section that was read on the way.
  await p.goForward();await p.locator('.sd-node').first().waitFor();await p.goBack();await p.locator('.lt-root').waitFor();await clear();assert.equal(await meter(),place);
  await p.locator('.lt-stage').focus();await p.keyboard.press('Enter');await p.locator('.sd-node').first().waitFor();await clear();await p.locator('[data-gd=stage-home]').click();await p.locator('.lt-root:not(.lt-gate)').waitFor();await clear();
  // Other chapters are entered as before.
  await find(p,'临渊择途');await settled(p);await goIn(p);await p.locator('.lt-root').waitFor({state:'detached'});assert.equal(await p.locator('.gd-mist').count(),0);
  await p.finish();
}
async function withoutWebGL(){
  const p=await visit('no-webgl');
  await p.addInitScript(()=>{const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return kind==='webgl2'?null:real.call(this,kind,...rest)}});
  await openTree(p);await find(p,'刻命螺旋');await settled(p);
  assert.equal(await p.locator('.lt-flat').count(),1);
  await p.keyboard.press('Tab');
  await goIn(p);await p.locator('.lt-root').waitFor({state:'detached'});
  await p.finish();
}

async function contextLoss(){
  const p=await visit('context-loss');
  await p.addInitScript(()=>{const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...args){const gl=real.apply(this,args);if(args[0]==='webgl2')window.treeGL=gl;return gl}});
  await openTree(p);await settled(p);
  await p.evaluate(()=>{window.lost=treeGL.getExtension('WEBGL_lose_context');lost.loseContext()});
  await p.locator('.lt-flat').waitFor();
  await p.evaluate(()=>lost.restoreContext());
  await p.locator('.lt-root:not(.lt-flat)').waitFor();await p.waitForTimeout(400);
  assert.equal(await p.locator('.lt-flat').count(),0,'the replaced canvas does not switch the new stage off');
  await p.finish();
}

// A window that opens and closes in steps, as inside an app: the 3D picture is stretched on the way and made anew once.
async function resized(){
  const p=await visit('resized',{width:390,height:760,touch:true,deviceScaleFactor:3});
  await p.addInitScript(()=>{window.made=[];for(const name of ['renderbufferStorageMultisample','texStorage2D']){const real=WebGL2RenderingContext.prototype[name];WebGL2RenderingContext.prototype[name]=function(...a){if(name==='texStorage2D'||a[1]>1)made.push([name,...a.slice(-2)]);return real.apply(this,a)}}});
  await openTree(p);await p.locator('.lt-root:not(.lt-flat)').waitFor();await settled(p);await p.waitForTimeout(1500);
  const full=await p.evaluate(()=>{const c=document.querySelector('.lt-canvas');return made.filter(m=>m[0][0]==='r'&&m[2]>=c.height-1).length});assert.equal(full,2,'one picture with four samples, its colour and its depth, not two');
  await p.evaluate(()=>{made.length=0;window.sizes=[];window.rests=0;let last;addEventListener('resize',()=>{const now=performance.now();if(now-last>150)window.rests++;last=now});new MutationObserver(()=>{const c=document.querySelector('.lt-canvas'),k=c.width+'x'+c.height;if(sizes.at(-1)!==k)sizes.push(k)}).observe(document.querySelector('.lt-canvas'),{attributes:true,attributeFilter:['width','height']})});
  for(let i=1;i<=12;i++)await p.setViewportSize({width:390-10*i,height:760-20*i});
  await p.waitForFunction(()=>{const c=document.querySelector('.lt-canvas'),r=c.getBoundingClientRect();return Math.abs(c.width/c.height-r.width/r.height)<.01&&r.width===270},null,{timeout:8000});
  // It is made anew when the window has rested for 200ms. On a busy computer that also happens between two steps, so those rests are counted.
  const {sizes,rests}=await p.evaluate(()=>({sizes:window.sizes,rests:window.rests}));assert(rests<10,'too busy to tell');assert(sizes.length<=3+rests,'the picture is not made anew at every step: '+sizes+', rests '+rests);
  await p.finish();
}

async function withoutModel(){
  const p=await visit('no-client-model',{allow:['lifetree-assets','404 (Not Found)']});
  await p.route('**/lifetree-assets/**',route=>route.fulfill({status:404,body:''}));
  await openTree(p);await find(p,'推想视限');await settled(p);
  assert.equal(await p.locator('.lt-flat').count(),0,'a built-in tree replaces the client model');
  await p.finish();
}

// A model and its pictures that break off on the way are asked for again, and the built-in tower never stands in for them.
async function brokenOff(){
  for(const touch of [false,true]){
    const p=await visit(touch?'broken-off-phone':'broken-off',{...(touch?{width:390,height:844,touch}:{}),allow:['lifetree-assets','ERR_FAILED','503 (']}),tries={},said=[];p.on('console',m=>said.push(m.text()));
    await p.route(/hetero-tower-v3|tower-v3-/,route=>{const name=route.request().url().split('/').pop(),n=tries[name]=(tries[name]||0)+1;return n===1?route.abort():n===2?route.fulfill({status:503,body:''}):route.continue()});
    const whole=p.waitForResponse(r=>/hetero-tower-v3/.test(r.url())&&r.status()===200);
    await openTree(p);await whole;await settled(p);await p.waitForTimeout(1000);
    assert.deepEqual(Object.values(tries),[3,3,3],JSON.stringify(tries));assert(!said.some(text=>text.includes('中央模型未载入')),said.join());
    await p.finish();
  }
}

// The first approach waits for a slow model, but never keeps the reader from a chapter.
async function arrival(){
  const p=await visit('arrival');await p.route('**/hetero-tower-v3*.glb',async route=>{await new Promise(r=>setTimeout(r,2500));await route.continue()});
  // Timed inside the page, so that a busy computer does not blur the result.
  await p.addInitScript(()=>{let since;const look=setInterval(()=>{if(!document.querySelector('.lt-root'))return;since??=performance.now();if(document.querySelector('.lt-card:not([hidden])')){window.__waited=performance.now()-since;clearInterval(look)}},10)});
  await openTree(p);await p.waitForFunction(()=>window.__waited);const waited=await p.evaluate(()=>window.__waited);assert(waited>700&&waited<2600,'the approach waits for the model: '+Math.round(waited));
  await p.locator('.lt-stage').focus();await p.keyboard.press('ArrowRight');await p.locator('.lt-current:not([hidden])').waitFor({timeout:900});
  const again=await visit('arrival-wait');await again.route('**/hetero-tower-v3*.glb',async route=>{await new Promise(r=>setTimeout(r,4000));await route.continue()});
  await openTree(again);await again.locator('.lt-current:not([hidden])').waitFor({timeout:2600});
  await again.waitForTimeout(2500);await p.finish();await again.finish();
}

// The story's own tree is drawn when its pack is there, and a broken pack leaves the line drawing.
async function storyTree(){
  const p=await visit('story-tree'),pack=p.waitForResponse(/story-tree-gold\.pack/);
  await openTree(p);await find(p,'流光抛诸寰宇');const file=await pack;assert.equal(file.status(),200,'the pack is served');assert((await file.body()).length>1e6);
  await settled(p);await p.waitForTimeout(1500);
  // Gold of the strands above the card, which neither the backdrop nor the line drawing has.
  const gold=await p.evaluate(async png=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);const d=x.getImageData(0,0,c.width,c.height*.4|0).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>120&&d[i]>d[i+2]*1.35&&d[i+1]>d[i+2])n++;return n/(d.length/4)},(await p.locator('.lt-stage').screenshot()).toString('base64'));
  assert(gold>.01,'gold strands are drawn: '+gold);
  await p.finish();
  const broken=await visit('story-tree-broken');await broken.route('**/story-tree-gold.pack',route=>route.fulfill({status:200,body:Buffer.from([4,0,0,0,123,125,32,32])}));
  await openTree(broken);await find(broken,'推想视限');await settled(broken);assert.equal(await broken.locator('.lt-flat').count(),0,'the line drawing takes over');
  await broken.finish();
}

// The lantern on the track: the way back to the place where the reader stopped.
async function lantern(){
  for(const touch of [false,true]){
    const p=await visit(touch?'lantern-phone':'lantern',touch?{width:390,height:844,touch,deviceScaleFactor:2}:{}),light=p.locator('.lt-lantern'),label=p.locator('.lt-lantern-name');await openTree(p);
    assert.equal(await light.count(),0,'a new reader has no place yet');
    await p.goto(url+'/movie/'+await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1005').chapters[1].movie)+'?mode=novel');await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));
    await openTree(p);await titled(p,/^05/);assert.equal(await light.getAttribute('aria-label'),'上次读到：05 破碎幻影');assert.equal(await light.isVisible(),false,'not while the reader is there');
    const away=async()=>{const b=p.locator('.lt-region').last();await (touch?b.tap():b.click());await p.waitForFunction(()=>!/^05/.test(document.querySelector('.lt-head h3').innerText));await light.waitFor()};
    const centre=()=>light.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]});
    await away();const [x,y]=await centre();
    if(touch){
      // A finger lands beside it and still arrives.
      await p.touchscreen.tap(x+12,y-14);await titled(p,/^05/);assert.equal(await light.isVisible(),false);
    }else{
      await p.mouse.move(x-3,y);assert.equal(await label.innerText(),'上次读到：05 破碎幻影');await p.mouse.move(x+60,y);assert.equal(await label.isVisible(),false);
      await p.mouse.click(x-3,y);await titled(p,/^05/);
      // A drag that starts on it moves the handle as usual.
      await away();await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+200,y,{steps:12});await p.mouse.up();await p.waitForTimeout(500);assert.doesNotMatch(await p.locator('.lt-head h3').innerText(),/^05/,'a drag ends where it is let go');
      await light.focus();assert.match(await label.innerText(),/上次读到/);await p.keyboard.press('Enter');await titled(p,/^05/);assert.equal(await light.isVisible(),false);assert(await p.locator('.lt-slider').evaluate(e=>e===document.activeElement),'the focus stays on the track');
    }
    await p.finish();
  }
  // A place near the end of the track stands under the buttons, and must not cover them.
  for(const options of [{},{width:844,height:390,touch:true}]){
    const p=await visit('lantern-late',options);await openTree(p);
    await p.goto(url+'/movie/'+await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1044').chapters[0].movie)+'?mode=novel');await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));
    await openTree(p);await p.locator('.lt-region').first().click();await p.locator('.lt-lantern').waitFor();await p.waitForTimeout(400);
    const [mark,button]=await p.evaluate(()=>{const e=document.querySelector('.lt-lantern'),r=e.getBoundingClientRect(),m=getComputedStyle(e,'::before'),b=document.querySelector('.lt-info').getBoundingClientRect();return [{x:r.x+r.width/2,top:r.bottom-parseFloat(m.bottom)-parseFloat(m.height)},{left:b.left,right:b.right,bottom:b.bottom}]});
    assert(mark.x+12<button.left||mark.x-12>button.right||mark.top>button.bottom,'the light covers the buttons: '+JSON.stringify({mark,button}));
    await p.finish();
  }
}
// A stage with nothing but films is one more section. Read past it, and the directory goes on to the next chapter.
async function films(){
  const p=await visit('films'),film=JSON.stringify(['pgr-1026','stage-video-10260125']);
  await readUpTo(p,26);await titled(p,/^26/);
  await p.goto(url+'/?read=pgr-1026&chapter=stage-video-10260125&mode=novel&lang=zh');await p.locator('.library-film video').first().waitFor();assert.equal(await p.locator('.library-film').count(),2);
  await p.locator('.library-film').last().scrollIntoViewIfNeeded();await p.mouse.wheel(0,4000);await p.waitForFunction(k=>{const s=JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('folio-reader-state-v1'))));return s.pos[k]?.readToEnd},film);
  await openTree(p);await p.waitForFunction(()=>document.querySelector('.lt-head h3')?.innerText&&!/^26/.test(document.querySelector('.lt-head h3').innerText));assert.equal(await p.locator('.lt-upnext').isVisible(),true,'the directory points to the next chapter');
  await p.finish();
}
// From the last page of a chapter through the directory into the next cover. The way goes by itself, and a press skips it.
async function crossing(){
  const touch={width:390,height:844,touch:true,deviceScaleFactor:2};
  for(const [name,mode,options] of [['novel','novel',{}],['theater','theater',{}],['phone','novel',touch]]){
    const p=await visit('crossing-'+name,options);await openTree(p);
    const [last,next]=await p.evaluate(()=>['pgr-1001','pgr-30100'].map((id,i)=>PGRCatalog.books.find(b=>b.id===id).chapters.at(i-1).movie)),on=movie=>p.waitForURL(u=>u.pathname==='/movie/'+movie);
    // From the closing page, by the button that names the next chapter.
    const turn=async to=>{await p.locator('.sr-mode').click();await p.locator('.sr-page[data-mode='+to+']').waitFor()};
    const close=async()=>{
      for(let i=0;i<60&&!await p.locator('.sr-ending').count();i++){const answer=p.locator('.sr-answers:not([data-answered]) .sr-answer').last();if(await answer.count())await answer.click();await p.waitForTimeout(150)}
      if(mode==='theater'){await turn('immersive');await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);for(let i=0;i<20&&!await p.locator('.sr-ending').count();i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(250)}}
      await p.locator('.sr-ending-next').scrollIntoViewIfNeeded();await p.waitForTimeout(700);assert.match(await p.locator('.sr-ending-next').innerText(),/^接着读：往何处逃离/)};
    const leave=()=>p.locator('.sr-ending-next').click(),over=p.locator('.lt-cross');
    // From the directory, which has shown by then that the device is quick enough for its picture.
    const enter=async()=>{await p.goto(url+'/movie/'+last+'?mode=novel');await p.locator('.sr-page').waitFor();await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('folio-reader-state-v1')));await p.waitForTimeout(400);
      await openTree(p);await titled(p,/^01/);await p.locator('.lt-root:not(.lt-flat)').waitFor();await goIn(p);await on(last);await p.locator('.sr-page').waitFor();await p.waitForTimeout(600)};
    await enter();
    if(options.touch){
      // A phone only tells the name. The directory still goes on to the new chapter.
      await p.evaluate(()=>{window.__over=false;new MutationObserver(()=>{if(document.querySelector('.lt-cross'))window.__over=true}).observe(document.body,{childList:true})});
      await close();await leave();await on(next);await p.locator('.sr-chapter-card').getByText('往何处逃离').waitFor();assert.equal(await p.evaluate(()=>__over),false);
      await p.goBack();await p.locator('.lt-root').waitFor();await titled(p,/往何处逃离/);await p.finish();continue;
    }
    // The finished chapter's lamp lights, then the next cover comes. Each picture has its name.
    await p.evaluate(()=>{window.__seen=[];new MutationObserver(()=>{if(document.querySelector('.sr-chapter-card'))window.__card=true;const c=document.querySelector('.lt-cross');if(!c)return;const now=(c.querySelector('.lt-tags')?.innerText.trim()||'')+' '+(c.querySelector('.lt-head h3')?.innerText||'')+(c.querySelector('.lt-kindled')?.offsetWidth>9?' lit':'');if(now.trim()&&__seen.at(-1)!==now)__seen.push(now)}).observe(document.body,{childList:true,subtree:true,attributes:true})});
    await close();const since=Date.now();await leave();await on(next);const took=Date.now()-since;await over.waitFor({state:'detached'});
    const seen=await p.evaluate(()=>__seen);console.log('  '+mode+' to the next chapter in',took+'ms:',seen.join(' > '));
    // A computer that is busy with other pages may take the plain way. The chapter is named once, by the one or the other.
    const card=await p.evaluate(()=>Boolean(window.__card));assert(took<6000);if(!card){assert.match(seen[0],/已读完 .*涂鸦艺术/);assert(seen.some(s=>/下一章 .*往何处逃离/.test(s)));assert(seen.some(s=>/ lit/.test(s)))}assert.equal(/往何处逃离/.test(seen.at(-1)||''),!card,'named once');
    assert.equal(await p.locator('canvas.lt-canvas').count(),0,'the picture is gone again');
    // The reader goes on by itself: its keys work, and nothing holds the story.
    await p.waitForFunction(()=>document.querySelector('.sr-page')?.dataset.paused!=='true');await p.keyboard.press('/');await p.locator('.sfd[open]').waitFor();await p.keyboard.press('Escape');await p.locator('.sfd').waitFor({state:'detached'});
    // The directory now opens at the new chapter.
    await p.goBack();await p.locator('.lt-root').waitFor();await titled(p,/往何处逃离/);
    // Any key skips it.
    await enter();await close();await leave();await over.waitFor();await p.waitForTimeout(450);await p.keyboard.press('Space');await p.waitForURL(u=>u.pathname==='/movie/'+next,{timeout:1500});await over.waitFor({state:'detached'});
    await p.waitForTimeout(400);assert.equal(new URL(p.url()).pathname,'/movie/'+next,'and nothing else');
    // Ten quick clicks lead one chapter on. The plain 下一节 of an unfinished chapter goes straight there.
    await enter();await close();const at=await p.locator('.sr-ending-next').boundingBox();for(let i=0;i<10;i++){await p.mouse.click(at.x+at.width/2,at.y+at.height/2);await p.waitForTimeout(70)}
    await on(next);await over.waitFor({state:'detached'});await p.waitForTimeout(900);assert.equal(new URL(p.url()).pathname,'/movie/'+next,'one chapter on');
    if(mode==='novel'){await enter();await p.evaluate(()=>{window.__over=false;new MutationObserver(()=>{if(document.querySelector('.lt-cross'))window.__over=true}).observe(document.body,{childList:true})});await p.getByRole('button',{name:'下一节',exact:true}).click();await on(next);assert.equal(await p.evaluate(()=>__over),false)}
    await p.finish();
  }
}
// The search of a phone covers the whole picture: nothing is drawn behind it, and the first frame after it is new.
async function behindSearch(){
  for(const [name,options] of [['phone',{width:390,height:844,touch:true}],['desk',{}]]){
    const p=await visit('behind-search-'+name,options);await p.addInitScript(()=>{window.__drawn=0;for(const k of ['drawArrays','drawElements']){const own=WebGL2RenderingContext.prototype[k];WebGL2RenderingContext.prototype[k]=function(...a){window.__drawn++;return own.apply(this,a)}}});
    await openTree(p);await p.locator('.lt-root:not(.lt-flat)').waitFor();await settled(p);const drawn=ms=>p.evaluate(ms=>new Promise(done=>{window.__drawn=0;setTimeout(()=>done(window.__drawn),ms)}),ms);
    assert(await drawn(700)>0,'the map is alive');await p.locator('.lt-search-open').click();await p.locator('.sfd-person').first().waitFor();
    if(name==='desk'){assert(await drawn(700)>0,'round a small window the map goes on');await p.finish();continue}
    // Pictures that still arrive are drawn once.
    let still=1;for(let i=0;i<12&&still;i++)still=await drawn(600);assert.equal(still,0,'nothing is drawn behind the search');
    // A ground that lets light through does not hide it.
    const glass=await p.addStyleTag({content:'.sfd-box{background:#0b0d10cc!important}'});assert(await drawn(700)>0,'behind glass the map goes on');await glass.evaluate(node=>node.remove());still=1;for(let i=0;i<6&&still;i++)still=await drawn(400);assert.equal(still,0,'and rests again');
    assert(await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>{window.__drawn=0;document.querySelector('.sfd .sfd-close').click();requestAnimationFrame(()=>done(window.__drawn))})))>0,'the first frame that shows is a new one');
    await p.locator('.sfd').waitFor({state:'detached'});assert(await drawn(500)>0);await p.finish();
  }
}
async function landscape(){
  const p=await visit('landscape',{width:844,height:390,touch:true,deviceScaleFactor:2});
  await openTree(p);await find(p,'刻命螺旋');await settled(p);
  const go=await p.locator('.lt-info').boundingBox(),wide=await p.locator('.lt-overview').boundingBox(),title=await p.locator('.lt-head h3').boundingBox(),card=await p.locator('.lt-current').boundingBox();
  assert(go.height<=46&&go.y===wide.y,'the buttons stay on one line');assert(wide.x+wide.width<=title.x&&title.x+title.width<=go.x&&Math.abs(title.x+title.width/2-422)<=2,'the title is centred between them');assert(card.y>50,'the card clears the bar');
  await p.finish();
}

(async()=>{
  const active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge'});
  const failed=[];
  try{
    // Independent pages; two at a time keeps software rendering responsive.
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[desktop,greeting,...installs,...tours,scenes,rain,gate,walk,reach,covers,people,links,worldMap,mapWays,hiddenStories,timeline,styles,reader,passage,turning,station,phone,coil,behindSearch,withoutWebGL,contextLoss,resized,withoutModel,brokenOff,storyTree,landscape,lantern,films,crossing,arrival,onward,light].filter(run=>!only||only.includes(run.name)||run.name.startsWith('install ')&&only.includes('install')||run.name.startsWith('tour ')&&only.includes('tour'));
    await Promise.all([0,1].map(async()=>{for(let run;(run=queue.shift());){const t=Date.now();try{await run();console.log('ok',run.name,Date.now()-t+'ms')}catch(e){failed.push(run.name);console.error('FAIL',run.name,e.message.slice(0,900),(e.stack.match(/test-life-tree\.cjs:\d+/g)||[]).slice(0,3).join(' '))}}}));
    // Alone, so other pages do not disturb the timing.
    if(!only||only.includes('smoothness'))try{await smoothness();console.log('ok smoothness')}catch(e){failed.push('smoothness');console.error('FAIL smoothness',e.message)}
  }finally{for(const context of apps)await context.close().catch(()=>{});await browser.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));await active.close?.()}
  if(failed.length)process.exitCode=1;else console.log('Life tree directory: PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
