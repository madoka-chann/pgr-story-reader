// node scripts/test-story-find.cjs
// The new search (story-find.mjs and the files it brings): typing, arrow keys, conditions, what was read, the lines, a place, list and
// pictures, the way into the story and back to the same spot, a phone, and every way that used to lead to the old page of a person.
// PGR_TEST_ONLY=find,places,read,people,reading,follow,marks,phone,narrow runs a part.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
let url,browser;

async function visit({width=1440,height=810,touch=false}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text().slice(0,300));});
  const press=async node=>touch?node.tap():node.click();
  const open=async address=>{
    await p.goto(url+address+(address.includes('?')?'&':'?')+new URLSearchParams({ui:'b1'}));
    await p.locator(address==='/'?'.lt-root':'.sr-page').waitFor();
    if(address!=='/')await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');
  };
  // The first `n` main chapters are read, the last one of them only to its third section.
  const seed=n=>p.evaluate(n=>{
    const pos=PGRHome.positions,history=[];
    for(let i=0;i<n;i++){
      const book=PGRCatalog.books.find(b=>b.id==='pgr-'+(1000+i)),done=book.chapters.slice(0,i===n-1?3:undefined);
      for(const c of done)pos[JSON.stringify([book.id,c.id])]={line:'',choices:{},readToEnd:true};
      pos[JSON.stringify([book.id])]={chapter:done.at(-1).id};
      history.unshift({chapter:book.id.slice(4),scene:String(done.at(-1).movie).toLowerCase(),label:'',quote:'记下的一句'+i,index:0,read:'novel'});
    }
    localStorage.setItem('pgr:story:v1:history',JSON.stringify(history));
  },n);
  const shown=async page=>{await p.locator(`.sfd[open]${page?`[data-page=${page}]`:''}`).waitFor();};
  const gone=()=>p.locator('.sfd').waitFor({state:'detached'});
  // The list of people has come when there are faces.
  const start=async()=>{if(touch)await p.locator('.lt-search-open').tap();else await p.keyboard.press('/');await shown();};
  // Results are drawn a moment after the last key.
  const say=async words=>{await p.locator('.sfd-input').fill(words);await p.waitForTimeout(200);};
  const part=name=>p.locator(`.sfd-part[data-part=${name}]`);
  const tab=async id=>{await press(p.locator(`.sfd-tabs [data-id=${id}]`));};
  // 条件和“读过的”都在“筛选”里。打开，做完收起来。
  const inside=async run=>{const sheet=p.locator('.sfd-sheet');if(await sheet.isHidden())await press(p.locator('.sfd-filter'));await sheet.waitFor();const back=await run();if(await sheet.isVisible()){await p.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});}return back;};
  const only=()=>inside(()=>press(p.locator('.sfd-read'))),reset=()=>inside(()=>press(p.locator('.sfd-reset')));
  const cond=(key,label)=>inside(async()=>{await press(p.locator(`.sfd-cond[data-key=${key}] [data-slot=select-trigger]`));await press(p.locator('[data-slot=select-content][data-open] [data-slot=select-item]').getByText(label,{exact:true}));await p.waitForFunction(()=>!document.querySelector('[data-slot=select-content][data-open]')&&!document.activeElement.closest('.sfd-cond'));});
  const person=async name=>{await say(name);const node=p.locator(`.sfd-item[data-key="p:${name}"]`);await node.waitFor();await press(node);await shown('line');await p.locator('.sfd-line').first().waitFor();};
  const read=()=>p.waitForFunction(()=>{const meter=document.querySelector('.sfd-meter');return meter?.hidden;});
  const active=()=>p.evaluate(()=>{const node=document.querySelector('.sfd-on');return node&&{key:node.dataset.key,top:Math.round(node.getBoundingClientRect().top),id:node.id,said:document.querySelector('.sfd-input').getAttribute('aria-activedescendant')};});
  const story=async(line,mode)=>{
    await gone();await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');
    if(line)await p.locator(`[data-reading-line="${line}"]`).first().waitFor();
    if(mode)assert.equal(await p.evaluate(()=>PGRHome.settings.mode==='theater'?'immersive':'novel'),mode);
  };
  const back=async()=>{if(touch)await p.goBack();else await p.locator('.pgr-back:visible').first().click();await shown();};
  // The same line is chosen again, where it stood.
  const same=async kept=>p.waitForFunction(({key,top})=>{const node=document.querySelector('.sfd-on');return node?.dataset.key===key&&Math.abs(node.getBoundingClientRect().top-top)<=4;},kept).catch(async()=>assert.fail(`expected ${JSON.stringify(kept)}, found ${JSON.stringify(await active())}`));
  const close=async()=>{const old=await p.locator('.cr-detail:visible').count();await context.close();assert.deepEqual(errors,[]);assert.equal(old,0,'the old page of a person');};
  return {p,open,seed,shown,gone,start,say,part,tab,cond,person,read,active,story,back,same,press,inside,only,reset,close};
}
const blurred=node=>getComputedStyle(node).filter.includes('blur');

async function find(){
  const v=await visit(),{p}=v;await v.open('/');
  await p.locator('.lt-search-open').click();await v.shown('idle');
  assert(await p.evaluate(()=>document.activeElement.matches('.sfd-input')),'the box has the focus');
  // --- Before anything is typed: people and places, as a list or as pictures ---
  await p.waitForFunction(()=>document.querySelectorAll('.sfd-person').length===10);const order=()=>p.locator('.sfd-item').evaluateAll(list=>list.map(node=>node.dataset.key)),before=await order();
  await p.locator('.sfd-looks [data-id=cards]').click();await p.locator('.sfd[data-look=cards]').waitFor();assert.deepEqual(await order(),before,'the same results in the same order');
  // Somebody without a portrait stands on the card as large as the others, in the drawing's own proportions.
  await v.say('露西亚');await p.waitForFunction(()=>document.querySelector('.sfd-person[data-key="p:露西亚战损"] .sfd-face:not(.sfd-small) .sfd-figure'));
  const cards=await p.evaluate(()=>['露西亚','露西亚战损'].map(name=>{const card=document.querySelector(`.sfd-person[data-key="p:${name}"]`),img=card.querySelector('img');return {size:[card.offsetWidth,card.offsetHeight],stretch:img.offsetWidth/img.offsetHeight/(img.matches('.sfd-figure')?img.naturalWidth/img.naturalHeight:396/552),covers:img.offsetWidth>=card.offsetWidth-1&&img.offsetHeight>=card.offsetHeight-1};}));
  assert.deepEqual(cards[1].size,cards[0].size);assert(cards.every(card=>Math.abs(card.stretch-1)<.02&&card.covers),JSON.stringify(cards));
  await v.say('灰鸦小队');await v.read();await p.keyboard.press('ArrowDown');const picked=await v.active();
  await p.locator('.sfd-part[data-part=line] .sfd-card .sfd-pic img').first().waitFor({state:'attached'});
  await p.locator('.sfd-looks [data-id=list]').click();await p.waitForFunction(key=>document.querySelector('.sfd-on')?.dataset.key===key,picked.key);
  await p.locator('.sfd-input').fill('');
  // --- One word brings places, people and lines together, and what the reader has not reached stays covered ---
  await v.say('空中花园');
  await v.part('place').waitFor();await v.part('person').waitFor();await v.part('line').locator('.sfd-secret').first().waitFor();
  await v.read();
  assert(await v.part('line').locator('mark').count(),'the words are marked');
  assert(await v.part('line').locator('.sfd-group').first().locator('.sfd-line').evaluateAll(list=>list.every(node=>node.querySelector('mark'))),'also in lines with “……”');
  for(const filter of await v.part('line').locator('.sfd-secret:not(:hover) .sfd-text').evaluateAll(list=>list.slice(0,2).map(node=>getComputedStyle(node).filter)))assert.match(filter,/blur/);
  // A later word replaces the one that is still being read.
  await p.locator('.sfd-input').fill('我');await p.waitForTimeout(300);await v.say('灰鸦小队');await v.read();
  assert((await v.part('line').locator('mark').allInnerTexts()).every(text=>text==='灰鸦小队'));
  // --- Down to a line. The keyboard uncovers it, Enter moves on to its key “小说”, and that one goes there. The line itself never does. Back is the same search at the same line ---
  await v.tab('line');await v.shown('line');await v.read();
  await p.locator('.sfd-talk .sfd-say').first().waitFor();
  for(let i=0;i<6;i++)await p.keyboard.press('ArrowDown');
  const kept=await v.active();assert.match(kept.key,/^l:/);assert.equal(kept.id,kept.said);
  assert.equal(await p.locator('.sfd-on .sfd-text').evaluate(node=>{for(const running of node.getAnimations())running.finish();return getComputedStyle(node).filter;}),'none');
  const stays=async()=>{await p.waitForTimeout(250);assert(await p.locator('.sfd-box').isVisible());assert.equal((await v.active()).key,kept.key);};
  await p.locator('.sfd-on').click();await p.locator('.sfd-on').click();await stays();await p.locator('.sfd-input').focus();
  // Up and down goes on from the line, also when a key beside it was reached.
  const onNovel=()=>p.evaluate(()=>document.activeElement.innerText.trim()==='小说'&&document.activeElement.closest('.sfd-row').contains(document.querySelector('.sfd-on')));
  await p.keyboard.press('Enter');assert(await onNovel());await stays();await p.keyboard.press('ArrowDown');assert.notEqual((await v.active()).key,kept.key);await p.keyboard.press('ArrowUp');await stays();
  await p.keyboard.press('Enter');assert(await onNovel());Object.assign(kept,await v.active());await p.keyboard.press('Enter');await v.story(kept.key.split('/')[1].split('#')[0],'novel');
  await v.back();assert.equal(await p.locator('.sfd-input').inputValue(),'灰鸦小队');await v.same(kept);
  // --- Conditions of the lines: where from, which story, who. They are counted and cleared at once ---
  await v.cond('source','旁白');await v.read();assert.equal(await p.locator('.sfd-line .sfd-speaker').count(),0,'only narration');
  await v.cond('scope','主线');await v.read();assert.match(await p.locator('.sfd-reset').textContent(),/2 个条件/);
  await v.reset();await v.read();assert.equal(await p.locator('.sfd-reset').count(),0);
  await v.cond('who','里');await p.locator('.sfd-line').first().waitFor();assert.match(await p.locator('.sfd-chip').innerText(),/里/);assert.equal(await p.locator('.sfd-input').inputValue(),'灰鸦小队');
  // Escape takes one step back at a time and closes at last.
  await p.keyboard.press('Escape');assert.equal(await p.locator('.sfd-chip').count(),0);assert.equal(await p.locator('.sfd-input').inputValue(),'灰鸦小队');
  for(let i=0;i<4&&await p.locator('.sfd').count();i++)await p.keyboard.press('Escape');
  await v.gone();assert(await p.locator('.lt-root').isVisible());
  // The last word is offered again, and can be forgotten.
  await v.start();
  assert.equal(await v.part('recent').locator('.sfd-word').first().innerText(),'灰鸦小队');
  await v.part('recent').getByRole('button',{name:'清除'}).click();assert.equal(await v.part('recent').count(),0);
  // --- A person becomes a tag, and their lines are the same page ---
  await v.say('露娜');await p.waitForFunction(()=>document.querySelector('.sfd-on')?.dataset.key==='p:露娜');await p.keyboard.press('Enter');
  await v.shown('line');await p.locator('.sfd-line').first().waitFor();
  assert(await p.locator('.sfd-line.sfd-secret .sfd-text').first().evaluate(blurred));
  // Another chapter, from the title of this one.
  await p.locator('.sfd-jump').first().click();
  const chapter=p.locator('.sfd-tree .sfd-chap').nth(2),name=await chapter.locator('span').first().innerText();await chapter.locator('button').first().click();
  await p.waitForFunction(name=>document.querySelector('.sfd-leaf h4')?.innerText===name,name);assert.equal(await p.locator('.sfd-index').count(),0);
  await p.locator('.sfd-jump').first().click();
  const section=p.locator('.sfd-chap-secs button').nth(1),at=await section.getAttribute('data-key');await section.click();await p.waitForFunction(at=>document.querySelector('.sfd-sec:not([hidden])')?.dataset.sec===at,at);
  // What is said before and after a line comes in where it stands, and leaves the line where it was.
  await p.locator('.sfd-line').nth(1).hover();await p.waitForTimeout(150);assert.equal(await p.locator('.sfd-tools').count(),0,'the keys wait for a press, passing over a line is not enough');
  await p.keyboard.press('ArrowDown');const line=await v.active(),count=()=>p.locator('.sfd-near').count();
  await p.keyboard.press('ArrowRight');await p.waitForFunction(()=>document.querySelector('.sfd-near'));await p.waitForTimeout(200);
  assert.equal((await v.active()).key,line.key);assert(Math.abs((await v.active()).top-line.top)<=4,'the line stays where it is');
  const few=await count(),more=p.locator('.sfd-gap').first();if(await more.count()){await more.click();await p.waitForFunction(few=>document.querySelectorAll('.sfd-near').length>few,few);}
  // Each line opens in both ways of reading.
  await p.locator('.sfd-on').hover();await p.locator('.sfd-tools').getByRole('button',{name:'沉浸式'}).click();await v.story(null,'immersive');
  await v.back();await p.waitForFunction(key=>[...document.querySelectorAll('.sfd-line')].some(node=>node.dataset.key===key),line.key);assert(await count(),'the neighbouring lines are still open');
  // Lines about the person instead of by them.
  await v.cond('source','别人提到');await p.waitForFunction(()=>document.querySelector('.sfd-line')&&[...document.querySelectorAll('.sfd-line mark')].some(node=>/露娜/.test(node.innerText)));
  await v.cond('source','旁白提到');await p.locator('.sfd-line').first().waitFor();
  // Their files, their scenes, and their story in order.
  await v.tab('file');await p.locator('.sfd-detail').getByText('人物档案').first().waitFor();
  await v.tab('scene');await v.part('scene').locator('.sfd-scene').first().waitFor();assert.equal(await v.part('place').count(),0,'nothing read, so nobody was seen anywhere');
  assert.match(await v.part('scene').locator('.sfd-scene').first().innerText(),/还没读到/);
  await v.tab('thread');await p.locator('.sfd .sf-chapters li').first().waitFor();
  await p.keyboard.press('Escape');assert.equal(await p.locator('.sfd-input').inputValue(),'露娜');await v.shown('results');
  // --- A chapter is found in the directory itself ---
  await v.say('歧海循光');await p.waitForFunction(()=>/^n:/.test(document.querySelector('.sfd-on')?.dataset.key));await p.keyboard.press('Enter');await v.gone();
  await p.waitForFunction(()=>/歧海循光/.test(document.querySelector('.lt-head h3')?.innerText));
  await v.close();
}

// A place: its picture stands there once, and one line leads through the chapters.
async function places(){
  const v=await visit(),{p}=v;await v.open('/');await v.seed(14);await v.start();
  await v.say('机体适配室');await p.waitForFunction(()=>document.querySelector('.sfd-on')?.dataset.key==='w:机体适配室');await p.keyboard.press('Enter');await v.shown('place');
  const moment=p.locator('.sfd-moment');await moment.first().waitFor();
  await p.waitForFunction(()=>document.querySelector('.sfd-moment .sfd-text')?.textContent.length>4);
  assert.equal(await p.locator('.sfd-scroll .sfd-pic').count(),1,'one picture');assert.match(await p.locator('.sfd-about').innerText(),/背景在机体适配室的画面/);
  const gap=p.locator('.sfd-skip').first();assert.match(await gap.innerText(),/还有 \d+ 处没读到/);await gap.click();await p.locator('.sfd-skipped .sfd-unread').first().waitFor();
  const heads=await p.locator('.sfd-stop h4').allInnerTexts();assert(heads.length);assert.equal(new Set(heads).size,heads.length,'one dot for a chapter');
  // An unread moment is a chapter and a number, never a name of somebody.
  assert((await p.locator('.sfd-unread').allInnerTexts()).every(text=>/^第 \d+ 节$/.test(text.trim())));
  // Pressing a face leaves the moments with that person; pressing it again brings the others back.
  const all=await moment.count(),face=p.locator('.sfd-who').last(),name=await face.locator('b').innerText();await face.click();
  await p.locator('.sfd-who[aria-pressed=true]').waitFor();assert.equal(await p.locator('.sfd-who[aria-pressed=true] b').innerText(),name);assert(await moment.count()<=all);assert.equal(await p.locator('.sfd-unread').count(),0);
  assert.match(await p.locator('.sfd-about').innerText(),new RegExp(`^${name}在这里出场的画面`));
  await p.locator('.sfd-who[aria-pressed=true]').click();await p.waitForFunction(()=>!document.querySelector('.sfd-who[aria-pressed=true]'));
  // Into the scene and back to the same row.
  await p.keyboard.press('ArrowDown');const kept=await v.active();await p.keyboard.press('Enter');await v.story(null,'immersive');await v.back();await v.shown('place');await v.same(kept);
  await v.close();
}

// What was read: the key without words, with a person, and the conditions of chapters, people and places.
async function read(){
  const v=await visit(),{p}=v,key=p.locator('.sfd-read'),count=()=>p.locator('.sfd-item').count();await v.open('/');await v.seed(4);await v.start();
  await v.only();await v.part('last').locator('.sfd-last').first().waitFor();
  assert.match(await v.part('last').locator('.sfd-last').first().innerText(),/记下的一句3/,'the last one first, with its words');
  await v.person('露西亚');await p.locator('.sfd-line').first().waitFor();const secret=()=>p.locator('.sfd-line.sfd-secret').count();
  await v.only();await p.waitForFunction(()=>document.querySelector('.sfd-read').getAttribute('aria-pressed')==='true'&&document.querySelector('.sfd-line'));
  await p.locator('.sfd-scroll').evaluate(node=>{node.scrollTop=node.scrollHeight;});await p.waitForTimeout(400);assert.equal(await secret(),0,'only what was read');
  await v.reset();assert.equal(await key.getAttribute('aria-pressed'),'false');
  // Taking the tag off goes back to where the person was chosen, among what was read.
  await p.locator('.sfd-chip').click();assert.equal(await key.getAttribute('aria-pressed'),'true');await v.say('');
  await v.tab('chapter');await v.cond('done','读到一半');await p.waitForFunction(()=>document.querySelectorAll('.sfd-chapter').length===1);
  await v.cond('done','读完');assert.equal(await count(),3);await v.cond('type','支线');assert.equal(await count(),0);assert.equal(await p.locator('.sfd-used').innerText(),'3');await v.reset();assert(await count()>20);
  await v.tab('person');await p.locator('.sfd-person').first().waitFor();const everybody=await p.locator('.sfd-person').count();
  assert.equal(await key.textContent(),'遇到过的');await v.only();const met=await p.locator('.sfd-person').count();assert(met>2&&met<everybody);
  const names=await p.locator('.sfd-person').allInnerTexts();await v.cond('sort','按名字排');assert.notDeepEqual(await p.locator('.sfd-person').allInnerTexts(),names);
  // 人物按类别、阵营和出场的剧情挑，能一起用
  await v.reset();await v.cond('force','升格者');const risen=await p.locator('.sfd-person').allInnerTexts();assert(risen.includes('露娜')&&!risen.includes('里')&&risen.length<everybody,String(risen));
  await v.cond('cast','剧情人物');assert.equal(await p.locator('.sfd-person').count(),0,'阵营只有可操作角色有');await v.reset();await v.cond('cast','剧情人物');assert(!(await p.locator('.sfd-person').allInnerTexts()).includes('露西亚'));await v.reset();await v.only();
  await v.tab('place');assert.equal(await key.textContent(),'去过的');const been=await p.locator('.sfd-rows-place .sfd-item').count();await v.only();assert(been>0&&been<await p.locator('.sfd-rows-place .sfd-item').count());
  // Going on from what was read last.
  await v.tab('all');await v.only();await v.part('last').locator('.sfd-last').first().click();await v.story(null);assert.equal(await p.evaluate(()=>PGRHome.positions['["pgr-1003"]'].chapter),await p.evaluate(()=>PGRCatalog.books.find(b=>b.id==='pgr-1003').chapters[2].id));
  await v.close();
}

// Every way that led to the old page of a person leads to the new page now.
async function people(){
  const v=await visit(),{p}=v,here=async name=>{await v.shown('line');await p.locator('.sfd-line').first().waitFor();assert.match(await p.locator('.sfd-chip').innerText(),new RegExp(name));assert.equal(await p.locator('.cr-detail,.ls-search').count(),0);await p.keyboard.press('Escape');await v.gone();};
  await v.open('/');
  // The people of a chapter, in the directory.
  await p.locator('.lt-search-open').click();await v.shown();await v.say('永久列车');await p.waitForFunction(()=>/^n:/.test(document.querySelector('.sfd-on')?.dataset.key));await p.keyboard.press('Enter');await v.gone();
  if(!await p.locator('.lt-person[data-person=欧石兰]').isVisible())await p.locator('.lt-info').first().click();
  await p.locator('.lt-person[data-person=欧石兰]').click();await here('欧石兰');assert(await p.locator('.lt-root').isVisible(),'one step back is the directory');
  await p.evaluate(()=>{PGRLibrarySearch.openPerson({books:PGRCatalog.books,book:PGRCatalog.books[0],lang:'zh',onJump(){}},'露娜');});await here('露娜');
  await p.evaluate(()=>{PGRLibrarySearch.openThread({books:PGRCatalog.books,book:PGRCatalog.books[0],lang:'zh',onJump(){}},'露娜');});await v.shown('thread');await p.locator('.sf-chapters li').first().waitFor();await p.keyboard.press('Escape');await v.gone();
  // The card of somebody on the stage.
  await v.open('/movie/ZX00101BA?mode=immersive');await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
  await p.evaluate(()=>{const book=PGRCatalog.books.find(b=>b.chapters.some(c=>c.movie==='ZX00101BA')),chapter=book.chapters.find(c=>c.movie==='ZX00101BA');PGRPersonProfile.search({book,chapter,lang:'zh',go(){}},'露西亚');});await here('露西亚');
  await v.close();
}

// From a page of the story: the scopes, the keys of the page underneath, and the way back to where the reader was.
async function reading(){
  const v=await visit(),{p}=v;await v.open('/movie/ZX00505BA?mode=novel');
  const at=new URL(p.url());
  await p.keyboard.press('Control+k');await v.shown();
  await v.say('我们');await v.cond('scope','本章');await v.read();
  assert.equal(await p.locator('.sfd-group').count(),1);
  await v.tab('line');await v.shown('line');await p.locator('.sfd-line').first().waitFor();await v.read();await p.locator('.sfd-on').waitFor();await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');
  assert.equal(new URL(p.url()).pathname,at.pathname,'the page underneath does not move');
  const kept=await v.active();await p.keyboard.press('Enter');await p.keyboard.press('Enter');await v.story(kept.key.split('/')[1].split('#')[0]);
  await v.back();await p.waitForFunction(path=>location.pathname===path,at.pathname);
  assert.equal(await p.locator('.sfd-input').inputValue(),'我们');assert.match(await p.locator('.sfd-cond[data-key=scope]').textContent(),/本章/);
  await p.locator('.sfd-top .sfd-close').click();await v.gone();
  await p.getByRole('button',{name:'查找',exact:true}).click();await v.shown();await p.locator('.sfd-top .sfd-close').click();await v.gone();
  await v.close();
}

// Following one person from the middle: the next main chapter is offered, here and to other pages, until the reader lets go.
async function follow(){
  const v=await visit(),{p}=v;await v.open('/');await v.start();
  const chapter=id=>p.locator(`.sfd .sf-chapter[data-chapter="${id}"]`),again=async()=>{await v.start();await p.getByRole('button',{name:'接着读露娜的故事',exact:true}).click();await v.shown('thread');};
  await v.person('露娜');await v.tab('thread');await chapter('pgr-1013').waitFor();
  assert.equal(await chapter('pgr-1003').count(),0);assert.equal(await p.evaluate(()=>PGRLibrarySearch.following({books:PGRCatalog.books})),null);
  await p.getByRole('button',{name:/^也显示路过的/}).click();assert.match(await chapter('pgr-1003').innerText(),/路过/);
  await chapter('pgr-1013').focus();await p.keyboard.press('Enter');await v.story(null);assert.equal(await p.evaluate(()=>PGRHome.selection().book.id),'pgr-1013');
  // In the middle of a chapter: go on with it, or the next one, or the start.
  await again();await chapter('pgr-1013').waitFor();
  assert.deepEqual((await p.locator('.sf-lead button').allInnerTexts()).map(text=>text.replace(/《.*/,'')),['继续当前这章','下一章','从头开始']);
  assert.match(await chapter('pgr-1013').innerText(),/当前这章 · 读到一半/);assert.equal(await p.locator('.sf-chapter[aria-current=true]').count(),1);
  await p.goto(url+'/book/pgr-1013?view=section');await p.getByRole('button',{name:'标记整章已读',exact:true}).click();
  await again();assert.match(await chapter('pgr-1013').innerText(),/读过/);
  const next=p.getByRole('button',{name:'下一章《露娜·银冕：虚妄的曙光》',exact:true});await next.waitFor();
  // The same chapter for any other page that offers to go on.
  assert.deepEqual(await p.evaluate(async()=>{const jumps=[],offer=await PGRLibrarySearch.following({books:PGRCatalog.books,onJump:(...place)=>jumps.push(place)});offer.enter();return [offer.name,offer.next,jumps[0][0]];}),['露娜',{id:'pgr-31701',name:'露娜·银冕：虚妄的曙光'},'pgr-31701']);
  await next.press('Enter');await v.story(null);assert.equal(await p.evaluate(()=>PGRHome.selection().book.id),'pgr-31701');
  await v.start();await p.getByRole('button',{name:'不再跟读',exact:true}).click();assert.equal(await p.getByRole('button',{name:'接着读露娜的故事',exact:true}).count(),0);
  await v.close();
}


// What the reader read elsewhere: the page for it, the strip above the results, the key beside a covered line, and taking it back.
async function marks(){
  // 能撤销的提示条 8 秒就走，电脑忙时来不及点。这里让它留久一点，只有专门试它自己走的那一段用原来的时间。
  // 能撤销的提示在测试里留久一点，免得电脑慢时先走掉。
  const calm=async size=>{const v=await visit(size);await v.p.addInitScript(()=>{let notice;Object.defineProperty(window,'PGRNotice',{get:()=>notice,set(own){notice={...own,show:(text,how={})=>own.show(text,(how.undo||how.more)&&!window.noticeLeaves?{...how,ms:80000}:how)};}});});return v;};
  const open=async p=>{await p.locator('.sfd-filter').click();await p.locator('.sfd-marks-key').click();},tile=(p,name)=>p.locator('.sfd-tile').filter({hasText:name}),undo=p=>p.locator('.pgr-notice:not([data-leaving],[data-limited])').getByRole('button',{name:'撤销'});
  const marked=p=>p.evaluate(()=>Object.entries(PGRHome.positions).filter(([,at])=>at.readConfirmed).map(([key])=>JSON.parse(key)[0]).sort());
  const rest=p=>p.evaluate(()=>JSON.stringify(Object.entries(PGRHome.positions).filter(([key])=>JSON.parse(key).length===2)));
  const covered=async(v,want)=>{await v.say('空中花园');await v.p.waitForFunction(want=>document.querySelector('.sfd-line')&&Boolean(document.querySelector('.sfd-line.sfd-secret'))===want,want);};
  await Promise.all([
    (async()=>{
      const v=await calm(),{p}=v;await v.open('/');await v.start();await p.locator('.sfd-strip-ask').waitFor();
      const main=await p.evaluate(()=>PGRGameDirectory.find.chapters({books:PGRCatalog.books,positions:{}}).filter(node=>node.isMain).flatMap(node=>node.bookIds));
      await covered(v,true);await v.say('');await open(p);await v.shown('marks');await p.getByRole('button',{name:'主线读到某一章'}).click();await tile(p,'永久列车').click();
      const upTo=main.slice(0,main.indexOf('pgr-1010')+1).sort();assert.deepEqual(await marked(p),upTo,'that chapter and those before it, no side stories');
      assert.equal(await p.locator('.sfd-tile[aria-pressed=true]').count(),upTo.length);
      // One more chapter further on offers those between. Both can be taken back at once.
      await tile(p,'终焉福音').click();assert.equal((await marked(p)).length,upTo.length+1);assert.equal(await p.locator('.pgr-notice:not([data-leaving])').count(),1,'one notice at a time');
      await p.getByRole('button',{name:'前面的主线也读过'}).click();assert.equal((await marked(p)).length,upTo.length+3);
      await undo(p).click();await p.waitForFunction(n=>document.querySelectorAll('.sfd-tile[aria-pressed=true]').length===n,upTo.length);assert.deepEqual(await marked(p),upTo);
      await p.keyboard.press('Escape');await v.shown('idle');assert.equal(await p.locator('.sfd-strip-ask').count(),0,'whoever marked something is not told again');
      await v.only();await v.part('chapter').locator('.sfd-chapter').first().waitFor();await v.only();
      // The directory behind is drawn anew, and the chapter chosen in the search is found in it.
      await v.say('永久列车');await p.waitForFunction(()=>/^n:/.test(document.querySelector('.sfd-on')?.dataset.key));await p.keyboard.press('Enter');await v.gone();
      await p.waitForFunction(()=>/永久列车/.test(document.querySelector('.lt-root')?.innerText)&&/已读完/.test(document.querySelector('.lt-root').textContent));
      await p.goto(url);await p.locator('.lt-root').waitFor();assert.deepEqual(await marked(p),upTo,'kept');await v.close();
    })(),
    (async()=>{
      // Everything, and back. What was read here and where the reader stands do not change.
      const v=await calm(),{p}=v;await v.open('/');await v.seed(3);const before=await rest(p);await v.start();await v.shown('idle');assert.equal(await p.locator('.sfd-strip-ask').count(),0,'a reader the site knows is not told');
      await open(p);await v.shown('marks');assert(await tile(p,'序章').isDisabled(),'read here to the end');
      await p.getByRole('button',{name:'全部读完了'}).click();assert.equal((await marked(p)).length,await p.evaluate(()=>PGRCatalog.books.length));assert.equal(await p.locator('.sfd :is(.sfd-tile,.sfd-mark)[aria-pressed=false]').count(),0);
      await p.locator('.sfd-marks-back').click();await covered(v,false);
      await v.say('');await open(p);await p.getByRole('button',{name:'清掉我标的'}).click();assert.deepEqual(await marked(p),[]);assert.equal(await rest(p),before);await p.locator('.sfd-marks-back').click();await covered(v,true);
      // Taken back after the search was closed: the directory behind knows as well.
      await v.say('');await open(p);await tile(p,'永久列车').click();assert.equal((await marked(p)).length,1);await p.locator('.sfd-top .sfd-close').click();await v.gone();await undo(p).click();assert.deepEqual(await marked(p),[]);
      // The key in the list of sections says the same and is taken back the same way.
      await p.goto(url+'/book/pgr-1010?view=section');await p.getByRole('button',{name:'标记整章已读'}).click();assert.deepEqual(await marked(p),['pgr-1010']);await undo(p).click();await p.getByRole('button',{name:'标记整章已读'}).waitFor();assert.deepEqual(await marked(p),[]);await v.close();
    })(),
    (async()=>{
      // The strip leads to the page and back to the same results. Put away, it stays away.
      const v=await calm(),{p}=v;await v.open('/');await v.start();await v.say('空中花园');await v.shown('results');
      await p.locator('.sfd-strip-ask .sfd-key').click();await v.shown('marks');await p.locator('.sfd-mark').first().click();assert.equal((await marked(p)).length,1);
      await p.keyboard.press('Control+z');assert.deepEqual(await marked(p),[],'also with the keyboard');
      await p.keyboard.press('Escape');await v.shown('results');assert.equal(await p.locator('.sfd-input').inputValue(),'空中花园','back at the same results');assert.equal(await p.locator('.sfd-strip-ask').count(),0);
      await p.evaluate(()=>localStorage.removeItem('pgr-find-reads'));await p.goto(url);await p.locator('.lt-root').waitFor();await v.start();await p.locator('.sfd-strip-ask .sfd-close').click();assert.equal(await p.locator('.sfd-strip-ask').count(),0);
      await p.reload();await p.locator('.lt-root').waitFor();await v.start();await v.shown('idle');assert.equal(await p.locator('.sfd-strip-ask').count(),0);await v.close();
    })(),
    (async()=>{
      // Beside a covered line, also while the strip is there. The notice goes by itself, and then nothing can be taken back.
      const v=await calm(),{p}=v;await v.open('/');await v.start();await covered(v,true);await p.locator('.sfd-strip-ask').waitFor();
      const line=p.locator('.sfd-line.sfd-secret').first(),key=await line.getAttribute('data-key'),mark=async()=>{await line.click();await p.mouse.move(5,5);await p.locator('.sfd-tools').getByRole('button',{name:'设为已读'}).click();
        await p.waitForFunction(key=>{const node=[...document.querySelectorAll('.sfd-line')].find(node=>node.dataset.key===key);return node&&!node.classList.contains('sfd-secret');},key);assert.equal((await marked(p)).length,1);};
      await mark();
      // With the keyboard: past the last key of the search, and the page underneath hears nothing of it.
      await p.locator('.sfd-input').focus();await p.keyboard.press('Shift+Tab');await p.waitForFunction(()=>document.activeElement.matches('.pgr-notice-undo'));await p.keyboard.press('Enter');
      await p.waitForFunction(()=>document.querySelector('.sfd-line.sfd-secret'));assert.deepEqual(await marked(p),[]);await v.shown('results');
      await p.evaluate(()=>{window.noticeLeaves=true;});await mark();await p.mouse.move(5,5);const at=Date.now();await undo(p).waitFor({state:'detached'});assert(Date.now()-at>5000,'long enough to think again');await p.keyboard.press('Control+z');assert.equal((await marked(p)).length,1);await p.evaluate(()=>{window.noticeLeaves=false;});
      // The key stays when the line is no longer covered, and takes the mark off again. That can be taken back as well.
      await v.say('空中花园');await v.only();const same=p.locator('.sfd-line').first();await same.waitFor();await same.click();await p.locator('.sfd-tools').getByRole('button',{name:'设为未读'}).click();await p.waitForFunction(()=>!document.querySelector('.sfd-line'));assert.deepEqual(await marked(p),[]);
      await undo(p).click();await p.waitForFunction(()=>document.querySelector('.sfd-line'));assert.equal((await marked(p)).length,1);await v.close();
    })(),
  ]);
  // From the menu of the directory straight to the page, and back to the key of the menu, also when the directory was drawn anew.
  await Promise.all([[1280,720],[390,844],[844,390]].map(async([width,height])=>{
    const touch=height!==720,v=await calm({width,height,touch}),{p}=v,where=String(width),onMenu=()=>p.waitForFunction(()=>document.activeElement?.matches('.lt-menu-open')).catch(()=>assert.fail(where+': the focus is not on the menu key'));
    const enter=async()=>{await v.press(p.locator('.lt-menu-open'));assert.equal(await p.locator('.lt-menu [data-gd=scenes]').count(),0);await v.press(p.locator('.lt-menu [data-gd=marks]'));await v.shown('marks');await p.waitForFunction(()=>document.activeElement?.matches('.sfd h2'));};
    await v.open('/');await enter();assert.equal(await p.locator('.sfd-marks-back').innerText(),'返回目录');await p.waitForTimeout(800);assert(await p.evaluate(()=>document.activeElement.matches('.sfd h2')),'and stays there when the names have come');
    await v.press(p.locator('.sfd-marks-back'));await v.gone();await onMenu();
    await enter();await v.press(tile(p,'永久列车'));assert.deepEqual(await marked(p),['pgr-1010']);await p.keyboard.press('Escape');await v.gone();await onMenu();
    await v.start();await v.shown('idle');assert.equal(await p.locator('.sfd-strip-ask').count(),0);await v.close();
  }));
  await Promise.all([[390,844],[844,390]].map(async([width,height])=>{
    const v=await calm({width,height,touch:true}),{p}=v;await v.open('/');await v.start();await p.locator('.sfd-strip-ask').waitFor();
    const fit=async()=>assert.deepEqual(await p.evaluate(()=>({low:[...document.querySelectorAll('.sfd button,.pgr-notice button')].filter(node=>node.checkVisibility()&&node.getBoundingClientRect().height<43.5).map(node=>node.className+' '+node.innerText),out:[...document.querySelectorAll('.pgr-notice')].some(node=>{const r=node.getBoundingClientRect();return r.left<0||r.right>innerWidth||r.bottom>innerHeight;}),wide:document.querySelector('.sfd-scroll').scrollWidth>document.querySelector('.sfd-scroll').clientWidth})),{low:[],out:false,wide:false},String(width));
    await fit();await p.locator('.sfd-strip-ask .sfd-key').tap();await v.shown('marks');await fit();await p.locator('.sfd-tile').nth(5).tap();await p.locator('.pgr-notice-more').waitFor();await p.waitForTimeout(300);await fit();
    // 提示条贴着底边，两边一样宽（横过来时左边一栏是分类，在右边那块的正中；竖着时底下是搜索框，在它上面）；从小说页打开搜索时也一样，不用替盖住的工具栏让位置。
    for(const library of ['','novel']){await p.evaluate(name=>{document.body.dataset.library=name;},library);const at=await p.locator('.pgr-notice').last().evaluate(node=>{const r=node.getBoundingClientRect();const side=innerWidth>innerHeight?document.querySelector('.sfd-scroll').getBoundingClientRect().left:0;return [r.left-side-(innerWidth-r.right),innerHeight-r.bottom,r.width/innerWidth];});assert(Math.abs(at[0])<1&&at[1]<=(width<height?70:24)&&(width<height?at[2]>.9:at[2]<.8),`${width} ${library} ${at}`);}
    await p.evaluate(()=>{delete document.body.dataset.library;});await undo(p).tap();await p.waitForFunction(()=>!document.querySelector('.sfd-tile[aria-pressed=true]'));await p.locator('.sfd-marks-back').tap();await v.shown('idle');await v.close();
  }));
}

async function phone(){
  for(const [width,height] of [[390,844],[844,390]]){
    const v=await visit({width,height,touch:true}),{p}=v,where=String(width);await v.open('/');await v.seed(14);await v.start();
    // Whatever stands on the page is large enough for a finger and for the eye, and nothing runs out at the side.
    const fit=async()=>{
      const found=await p.evaluate(()=>{const seen=node=>node.checkVisibility()&&!node.closest('.sfd-live');return {
        low:[...document.querySelectorAll('.sfd button')].filter(seen).filter(node=>node.getBoundingClientRect().height<43.5).map(node=>node.className+' '+(node.innerText||node.title)),
        tiny:[...document.querySelectorAll('.sfd *')].filter(node=>seen(node)&&[...node.childNodes].some(child=>child.nodeType===3&&child.data.trim())&&parseFloat(getComputedStyle(node).fontSize)<13).map(node=>node.className+' '+node.innerText),
        wide:document.documentElement.scrollWidth>innerWidth||document.querySelector('.sfd-scroll').scrollWidth>document.querySelector('.sfd-scroll').clientWidth};});
      assert.deepEqual(found,{low:[],tiny:[],wide:false},where);
    };
    assert(!await p.evaluate(()=>document.activeElement.matches('input')),'the keyboard of the phone stays away');
    await p.waitForFunction(()=>document.querySelectorAll('.sfd-person').length>=8);await fit();
    await v.say('机体适配室');await p.locator('.sfd-rows-place .sfd-item').first().tap();await v.shown('place');await p.locator('.sfd-moment').first().waitFor();await fit();
    await p.locator('.sfd-chip').first().tap();
    await v.person('露西亚');await fit();
    // The first touch shows what can be done with a line, and what stands before and after it.
    const line=p.locator('.sfd-line').nth(3),id=(await line.getAttribute('data-key')).split('/')[1];await line.tap();await p.locator('.sfd-tools').waitFor();
    await line.tap();await line.tap();await p.waitForTimeout(250);assert(await p.locator('.sfd-tools').isVisible(),'a line never opens the story by itself');
    await p.locator('.sfd-tools').getByRole('button',{name:'前后文'}).tap();await p.locator('.sfd-near').first().waitFor();await fit();
    await p.locator('.sfd-tools').getByRole('button',{name:'小说'}).tap();await v.story(id,'novel');
    await v.back();await p.locator('.sfd-near').first().waitFor();await v.shown('line');
    await v.close();
  }
}

// 搜索里只能上下滑，不能横着滑（用户 2027-01-01 要求）。英文的键最长，窗口最窄时最容易撑宽。
async function narrow(){
  const v=await visit({width:939,height:720}),{p}=v;await p.addInitScript(()=>localStorage.setItem('pgr-site-language','en'));await v.open('/');await v.start();
  const wide=()=>p.evaluate(()=>[...document.querySelectorAll('.sfd *')].filter(n=>n.checkVisibility()&&/auto|scroll/.test(getComputedStyle(n).overflowY)&&n.scrollWidth>n.clientWidth).map(n=>n.className));
  const tab=id=>p.locator(`.sfd-tabs [data-id=${id}]`).click(),sizes=async run=>{for(const width of [939,870,720]){await p.setViewportSize({width,height:720});await p.waitForTimeout(250);await run(width);}await p.setViewportSize({width:939,height:720});await p.waitForTimeout(250);};
  for(const look of ['list','cards']){await p.locator(`.sfd-looks [data-id=${look}]`).click();for(const id of ['all','chapter','person','place']){await tab(id);await p.locator('.sfd-item').first().waitFor();await sizes(async width=>assert.deepEqual(await wide(),[],`${look} ${id} ${width}`));}}
  await p.locator('.sfd-looks [data-id=list]').click();await p.locator('.sfd-input').fill('露西亚');await tab('line');await p.locator('.sfd-say button.sfd-line').nth(3).waitFor();
  let under=0;await sizes(async width=>{for(const kind of ['.sfd-told','.sfd-say:not(.sfd-told)'])for(const line of (await p.locator(kind+' button.sfd-line').all()).slice(0,4)){
    await line.click();await p.locator('.sfd-tools').waitFor();await p.waitForTimeout(60);assert.deepEqual(await wide(),[],`${kind} ${width}`);
    const keys=await p.evaluate(()=>{const keys=document.querySelector('.sfd-tools'),a=keys.getBoundingClientRect(),box=document.querySelector('.sfd-box').getBoundingClientRect();return {out:a.left<box.left||a.right>box.right,under:keys.matches('.sfd-under')};});
    assert(!keys.out,`这排键伸到外面了 ${kind} ${width}`);under+=keys.under;
  }});
  assert(under>0,'放不下的排到了气泡下面');await v.close();
}

(async()=>{
  const release=process.env.PGR_TEST_RELEASE||resolveRelease(),active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio']});
  try{
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[find,places,read,people,reading,follow,marks,phone,narrow].filter(run=>!only||only.includes(run.name));
    await Promise.all([1,2].map(async()=>{
      for(let run;run=queue.shift();)try{await run();console.log('ok',run.name);}
      catch(e){process.exitCode=1;console.error('FAIL',run.name,String(e.message||e).slice(0,700),String(e.stack).match(/test-story-find\.cjs:\d+/g)?.slice(0,3).join(' '));}
    }));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
