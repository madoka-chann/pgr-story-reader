// node scripts/test-line-voice.cjs
// 小说里的“听这句”：打开后点哪句念哪句；正文没有底色；工具栏出来、收起和播放前后，正文一行都不动；不点就不下载语音。
// PGR_TEST_SHOTS=文件夹 时顺便存图。
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
let url,browser;
const SOUND=/\/(voice\d*|voices|audio|media|music)\/|\.(bin|wav|mp3|ogg|opus|m4a|caf)(\?|$)/;
const SCREENS=[{name:'desktop',width:1440,height:810},{name:'phone',width:390,height:844,touch:true},{name:'phone-flat',width:844,height:390,touch:true},{name:'phone-small',width:568,height:320,touch:true}];

async function run({name,width,height,touch=false}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[],got=[],waits=[];
  await plain(p);p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  p.on('response',r=>{const path=new URL(r.url()).pathname;if(!SOUND.test(path)||/\/art\/media\/.*\.(webp|png|jpe?g|avif)$/.test(path))return;waits.push(r.body().then(b=>got.push([path,b.length]),()=>got.push([path,0])));});
  // 早先开着“随文场景”的读者。
  await p.addInitScript(()=>{localStorage.setItem('pgr:story:v1:type:1044',JSON.stringify({size:18,paper:'night',day:'rice',look:'text',art:false,mini:true}));localStorage.setItem('pgr:story:v1:mix','{"narration":false}');});
  await p.goto(url+'/movie/ZX07125EA?mode=novel');await p.locator('.sr-line-voice button').waitFor();
  assert.equal(await p.locator('.sr-book-mini').count(),0);
  await p.evaluate(()=>document.fonts.ready);
  const shot=async id=>{if(process.env.PGR_TEST_SHOTS)await p.screenshot({path:process.env.PGR_TEST_SHOTS+'/'+name+'-'+id+'.png'});};
  const area=p.locator('.sr-book-scroll'),keys=p.locator('.sr-line-voice button'),clean=()=>p.locator('.sr-page').getAttribute('data-clean');
  // 从头读到尾，一句都不点。
  await area.evaluate(async box=>{for(let i=0;i<400&&box.scrollTop+box.clientHeight<box.scrollHeight-2;i++){box.scrollBy(0,box.clientHeight*.8);await new Promise(done=>setTimeout(done,40));}});
  await p.waitForTimeout(5000);await Promise.all(waits);
  assert.deepEqual(got,[],name+' 没点就下载了语音');
  // 每一行字的位置。
  const lines=()=>area.evaluate(box=>{const out=[];for(const text of box.querySelectorAll('[data-row] > p')){const range=document.createRange();range.selectNodeContents(text);for(const r of range.getClientRects())out.push([r.x,r.y,r.width,r.height].map(n=>Math.round(n*100)/100).join());}return out.join(';');});
  const bare=()=>area.evaluate(box=>[...box.querySelectorAll('[data-row] > p')].every(e=>{const s=getComputedStyle(e);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.outlineStyle==='none';}));
  // 屏幕中间的一句有语音的话；没有语音的找指挥官的。
  const pick=async back=>{
    await area.evaluate((box,back)=>{const all=[...box.querySelectorAll('[data-row] > p')].filter(e=>e.querySelector('b')&&!/^(指挥官|我)/.test(e.innerText)),e=all[Math.floor(all.length*back)];e.scrollIntoView({block:'center'});},back);
    await p.waitForTimeout(300);
    return area.evaluate(box=>{const v=box.getBoundingClientRect(),mid=v.top+v.height*.5,all=[...box.querySelectorAll('[data-row] > p')].filter(e=>e.querySelector('b')&&!/^指挥官/.test(e.innerText));
      const e=all.sort((a,b)=>Math.abs(a.getBoundingClientRect().top-mid)-Math.abs(b.getBoundingClientRect().top-mid))[0],r=[...e.getClientRects()][0];return {x:r.x+Math.min(60,r.width/2),y:r.y+12,who:e.querySelector('b').innerText};});
  };
  const press=at=>touch?p.touchscreen.tap(at.x,at.y):p.mouse.click(at.x,at.y);
  const at=await pick(.4),still=await lines();assert.ok(await bare(),'正文有底色');
  // 逐帧看：行的位置、字色和底色都不变。
  await area.evaluate(box=>{window.__seen=new Set();const row=box.querySelector('[data-row][aria-current] > p');(function look(){const r=row.getBoundingClientRect(),s=getComputedStyle(row);window.__seen.add([r.x,r.y,r.height,box.clientHeight,box.scrollTop,s.color,s.backgroundColor,s.opacity].join());requestAnimationFrame(look);})();});
  await shot('shown');
  const hit=()=>touch?keys.tap():keys.click(),state=want=>p.waitForFunction(want=>document.querySelector('.sr-line-voice button').dataset.state===want,want);
  const kept=async why=>{assert.equal(await clean(),'false',why+'：工具栏收了');assert.equal(await lines(),still,why+'：正文动了');assert.ok(await bare(),why+'：有底色');assert.deepEqual(await keys.boundingBox(),box,why+'：键动了');};
  // 关着：单击正文只管工具栏。
  await press(at);await p.waitForTimeout(500);assert.equal(await clean(),'true');assert.equal(await lines(),still,'收起工具栏时正文动了');assert.equal(await keys.isVisible(),false);assert.equal(await p.locator('.pgr-notice').count(),0,'收起工具栏时不弹提示');await shot('hidden');
  await press(at);await p.waitForTimeout(500);assert.equal(await clean(),'false');
  const box=await keys.boundingBox(),bar=await p.locator('.sr-book-controls').boundingBox(),dock=await p.locator('.sr-book-controls .sr-listen').boundingBox();
  await kept('叫出工具栏');assert.equal(await keys.getAttribute('aria-pressed'),'false');
  assert.ok(box.height>=43.9&&box.width>=44,'太小');assert.ok(box.y+box.height<=bar.y+1||box.x+box.width<=dock.x,'盖住了底栏的键 '+JSON.stringify([box,dock]));
  // 按 H 也能收起、叫出来，一样不弹提示。
  await p.keyboard.press('h');assert.equal(await clean(),'true');await p.waitForTimeout(300);assert.equal(await p.locator('.pgr-notice').count(),0);await p.keyboard.press('h');assert.equal(await clean(),'false');
  // 打开以后，点哪句念哪句，工具栏不收；光打开不下载。
  await hit();assert.equal(await keys.getAttribute('aria-pressed'),'true');await p.waitForTimeout(400);await kept('打开');await Promise.all(waits);assert.deepEqual(got,[],'光打开就下载了语音');
  await press(at);await state('playing');await kept('播放');await shot('playing');
  await p.waitForTimeout(1500);await Promise.all(waits);const spent=got.map(([path,size])=>[path.split('/').slice(-2).join('/'),size]);
  assert.equal(spent.length,1,'点一句只该下一份 '+JSON.stringify(spent));
  // 接着点旁边另一句，照样念。
  const next=await area.evaluate((box,y)=>{const all=[...box.querySelectorAll('[data-row] > p')].filter(e=>e.querySelector('b')&&!/^指挥官/.test(e.innerText)&&e.getBoundingClientRect().top>y+30),r=all[0].getClientRects()[0];return {x:r.x+20,y:r.y+12,h:innerHeight};},at.y);
  if(next.y<next.h-130){await press(next);await p.waitForTimeout(600);await state('playing');await kept('连着点');}
  // 不出声的轻轻说一声。这一节每句都有语音，所以先关掉旁白，再点旁白。
  await area.evaluate(box=>[...box.querySelectorAll('[data-row] > p')].find(e=>!e.querySelector('b')&&!e.matches('.sr-book-note')).click());
  await p.locator('.pgr-notices',{hasText:'这句不出声'}).waitFor();await kept('不出声的');
  await press(at);await p.waitForTimeout(500);
  // 键盘：回车念正在读的那句。
  if(!touch){await area.focus();await p.keyboard.press('Escape');assert.equal(await keys.getAttribute('aria-pressed'),'false','Esc 关掉');await keys.focus();await p.keyboard.press('Enter');assert.equal(await keys.getAttribute('aria-pressed'),'true');await area.focus();await p.keyboard.press('Enter');await p.waitForFunction(()=>/playing|loading/.test(document.querySelector('.sr-line-voice button').dataset.state)||!!document.querySelector('.pgr-notices')?.innerText.includes('没有语音'));}
  await hit();assert.equal(await keys.getAttribute('data-state'),null,'关掉就停');await kept('关掉');
  await press(at);await p.waitForTimeout(400);assert.equal(await clean(),'true','关掉以后，单击又管工具栏');await press(at);await p.waitForTimeout(400);
  assert.equal(await lines(),still);assert.equal(await p.evaluate(()=>window.__seen.size),1,'有闪动');
  // 刷新以后是关着的。
  await hit();await p.reload();await keys.waitFor();assert.equal(await keys.getAttribute('aria-pressed'),'false');await pick(.4);
  // 选字不碰工具栏。
  if(!touch){const at=await pick(.4);await p.mouse.move(at.x,at.y);await p.mouse.down();await p.mouse.move(at.x+120,at.y,{steps:4});await p.mouse.up();await p.waitForTimeout(300);assert.equal(await clean(),'false');assert.ok(await p.evaluate(()=>!!getSelection().toString()));await p.keyboard.press('Escape');}
  // 一边画一边字照旧：有底色，没有“听这句”。
  await p.locator('.sr-gear').click();await p.locator('.so-tabs').getByRole('button',{name:'画面',exact:true}).click();assert.equal(await p.getByRole('switch',{name:'随文场景'}).count(),0);
  await shot('options');await p.locator('.so-pick').getByRole('button',{name:'沉浸',exact:true}).click();assert.equal('mini' in await p.evaluate(()=>JSON.parse(localStorage.getItem('pgr:story:v1:type:1044'))),false);
  await p.keyboard.press('Escape');await p.locator('.sr-paper[data-look=picture]').waitFor();assert.equal(await bare(),false);assert.equal(await keys.count(),0);
  assert.deepEqual(errors,[]);await context.close();
  console.log('ok',name,'整节没点：0；点一句：',spent.map(([file,size])=>file+' '+Math.round(size/1024)+' KB').join());
}

// 收起工具栏以后换节：逐帧看，一直收着；工具栏开着的照样开着。
async function turn({name,width,height,touch=false}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  const at=id=>p.waitForFunction(id=>location.pathname.endsWith(id)&&!!document.querySelector('.sr-page .sr-book [data-row]'),id),clean=()=>p.locator('.sr-page').getAttribute('data-clean');
  const press=async()=>{const r=await p.locator('.sr-book [data-row] > p').first().boundingBox();await (touch?p.touchscreen.tap(r.x+20,r.y+10):p.mouse.click(r.x+20,r.y+10));await p.waitForTimeout(200);};
  const end=()=>p.locator('.sr-book-scroll').evaluate(async box=>{for(let i=0;i<400&&box.scrollTop+box.clientHeight<box.scrollHeight-2;i++){box.scrollBy(0,box.clientHeight*2);await new Promise(done=>setTimeout(done,15));}});
  const next=async()=>{const key=p.locator('.sr-next');await key.waitFor();await (touch?key.tap():key.click());};
  await p.goto(url+'/movie/ZX02301BA?mode=novel');await at('ZX02301BA');
  await end();await next();await at('ZX02302BA');assert.equal(await clean(),'false','本来开着的还开着');
  await press();assert.equal(await clean(),'true');
  await p.evaluate(()=>{window.__clean=new Set();(function look(){const page=document.querySelector('.sr-page');if(page)window.__clean.add(page.dataset.clean);requestAnimationFrame(look);})();});
  await end();await p.waitForTimeout(500);assert.equal(await clean(),'true','滚到节末自己出来了');
  const from=await p.evaluate(()=>location.pathname);await next();await p.waitForFunction(from=>location.pathname!==from&&!!document.querySelector('.sr-page .sr-book [data-row]'),from);await p.waitForTimeout(600);
  assert.deepEqual(await p.evaluate(()=>[...window.__clean]),['true'],'换节时工具栏出来过');
  await press();assert.equal(await clean(),'false','换节后点正文照样叫出来');
  assert.deepEqual(errors,[]);await context.close();console.log('ok 换节',name);
}

(async()=>{
  const active=await openRelease(process.env.PGR_TEST_RELEASE||resolveRelease(),await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio']});
  try{await Promise.all([...SCREENS.map(screen=>[run,screen]),...SCREENS.slice(0,2).map(screen=>[turn,screen])].map(([check,screen])=>check(screen).catch(e=>{process.exitCode=1;console.error('FAIL',check.name,screen.name,String(e.message||e).slice(0,900),String(e.stack).match(/test-line-voice\.cjs:\d+/g)?.slice(0,3).join(' '));})));}
  finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
