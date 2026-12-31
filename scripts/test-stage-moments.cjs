// node scripts/test-stage-moments.cjs [evidence directory]
// Browser checks for the pictures on ten chapter maps. Only a loopback server is used; touch is simulated by the browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const release=process.env.PGR_TEST_RELEASE?path.resolve(process.env.PGR_TEST_RELEASE):resolveRelease();
const out=path.resolve(process.argv[2]||'reports/stage-moments');
fs.mkdirSync(out,{recursive:true});
let url,browser;

// Stages that tell their story only in films. The page adds these sections itself, so the catalogue of the service lacks them.
const FILMS={45:['stage-video-10450128']};
// Opens the map of a chapter. `read` names how much of it has been read: none, all, or a number of sections.
async function map(name,code,{slow,read=0,width=1440,height=810,touch=false,script,...options}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,...options}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  p.on('console',m=>{if(m.type()==='error'&&!/favicon/.test(m.location().url))errors.push(m.text().slice(0,260))});
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url+'/'))errors.push('Offsite: '+r.url())});
  if(script)await p.addInitScript(script);
  if(slow)await p.route(slow,async route=>{await new Promise(done=>setTimeout(done,400));await route.continue()});
  if(read){
    await p.goto(url+'/api/v1/health');
    await p.evaluate(async([id,read,films])=>{
      const edition=/id="published-library"[^>]*>\s*(\{[^<]*\})/.exec(await(await fetch('/')).text())?.[1],book=(await(await fetch('/api/v1/catalog')).json()).books.find(b=>b.id===id),pos={};
      for(const ch of read==='all'?book.chapters:book.chapters.slice(0,read))pos[JSON.stringify([id,ch.id])]={line:'',choices:{},readToEnd:true};
      if(read==='all')for(const film of films)pos[JSON.stringify([id,film])]={line:'',choices:{},readToEnd:true};
      localStorage.setItem('folio-reader-state-v1'+(edition?JSON.parse(edition).edition||'':''),JSON.stringify({pos}));
    },['pgr-10'+code,read,FILMS[code]||[]]);
  }
  await p.goto(url+'/book/pgr-10'+code);await p.locator('.sd-node').first().waitFor();
  p.finish=async()=>{await p.screenshot({path:path.join(out,name+'.png')});await context.close();assert.deepEqual(errors,[],name)};
  return p;
}
const still=p=>p.waitForFunction(()=>document.querySelector('.sm-canvas')?.dataset.still==='true',null,{polling:60});
async function go(p,part){
  await p.evaluate(part=>{const r=document.querySelector('.sd-rail');r.scrollLeft=(r.scrollWidth-r.clientWidth)*part;},part);
  // Let the scroll event ask for its frame before the canvas is asked whether it rests.
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
}
const at=p=>p.locator('.sm-canvas').getAttribute('data-at').then(text=>text.split(',').map(Number));
// How much is painted in a part of the canvas (0 to 1).
const ink=(p,[x,y,w,h]=[0,0,1,1])=>p.evaluate(([x,y,w,h])=>{const c=document.querySelector('.sm-canvas'),W=Math.floor(c.width*w),H=Math.floor(c.height*h),d=c.getContext('2d').getImageData(Math.floor(c.width*x),Math.floor(c.height*y),W,H).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>12;return n/(W*H);},[x,y,w,h]);
// The largest change of any colour value since the last call. Reading a canvas twice may round by one, so 0 is not to be expected.
const change=p=>p.evaluate(()=>{const c=document.querySelector('.sm-canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,was=window.__pixels;window.__pixels=d;let most=0;if(was)for(let i=0;i<d.length;i++)most=Math.max(most,Math.abs(d[i]-was[i]));return most;});
// The picture never takes a press: a stage behind which it is drawn opens as before.
async function opens(p,index=0){
  const layer=p.locator('.sm-canvas');
  if(await layer.count())assert.deepEqual(await layer.first().evaluate(c=>[getComputedStyle(c).pointerEvents,c.getAttribute('aria-hidden')]),['none','true']);
  await p.locator('.sd-node').nth(index).click();await p.locator('.sd-detail').waitFor();
  assert((await p.locator('.sd-detail h3').innerText()).length>1);
  await p.keyboard.press('Escape');await p.locator('.sd-detail').waitFor({state:'detached'});
}

async function selves(){
  const p=await map('21',21);await still(p);const start=await ink(p);
  await go(p,.5);await still(p);const half=await ink(p);await opens(p,2);await go(p,1);await still(p);
  assert(start<half&&half<=await ink(p),'more of them further on');assert.equal((await at(p))[0],1);
  assert.notEqual(await p.locator('.sd-screen').evaluate(e=>e.style.getPropertyValue('--sm-echo')),'0.00px','the title is out of place');
  await p.finish();
  const q=await map('21-read',21,{read:'all'});await go(q,1);await still(q);
  assert.deepEqual(await at(q),[0,1],'one is left');assert.equal(await q.locator('.sd-screen').evaluate(e=>e.style.getPropertyValue('--sm-echo')),'0.00px');
  assert(await ink(q,[.405,.3,.06,.27])>.2,'he stands in the tower');assert.equal(await ink(q,[.6,0,.4,1]),0);
  await q.finish();
}
async function lines(){
  const p=await map('18',18);await still(p);
  for(const part of [0,.4,.8]){await go(p,part);assert(await ink(p,[0,.4,1,.5])>.01,'dead lines at '+part);assert.equal(await ink(p,[0,0,1,.15]),0,'nothing above the line');}
  await go(p,0);await opens(p,1);assert.equal(await p.locator('.sd-board a,.sd-board button:not(.sd-node)').count(),0,'they cannot be pressed');
  await p.finish();
}
async function endings(){
  const p=await map('33',33,{read:20});await go(p,1);assert.equal(await p.locator('.sm-branch').count(),0,'not before the chapter is read');await opens(p,32);await p.finish();
  const q=await map('33-read',33,{read:'all'});await go(q,.955);
  const all=q.locator('.sm-branch');assert.equal(await all.count(),4);
  const hit=await q.evaluate(()=>{const box=e=>e.getBoundingClientRect(),nodes=[...document.querySelectorAll('.sd-node')].map(box),names=[...document.querySelectorAll('.so-title')].map(box);return [...document.querySelectorAll('.sm-branch')].map(b=>{const r=box(b),s=getComputedStyle(b);return {small:r.height<44,over:names.some(n=>n.left<r.right&&n.right>r.left&&n.top-8<r.bottom&&n.bottom>r.top)||nodes.some(n=>n.left<r.right&&n.right>r.left&&n.top-20<r.bottom&&n.bottom>r.top),label:b.getAttribute('aria-label')};});});
  assert(hit.every(h=>!h.small&&!h.over&&/结局/.test(h.label)),JSON.stringify(hit));
  await opens(q,31);
  // Focus is visible, and Enter opens the very ending.
  const texts={明天:/数据实验记录/,高墙:/没有敌意/,守墓人:/这个选择/,湮灭:/不能停下/};
  await q.locator('.sd-node').last().focus();await q.keyboard.press('Tab');
  assert.equal(await q.evaluate(()=>document.activeElement.className),'sm-branch');assert.equal(await q.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle),'solid');
  await q.screenshot({path:path.join(out,'33-branches.png')});
  for(const [i,[name,text]] of Object.entries(texts).entries()){
    if(!i)await q.keyboard.press('Enter');else await all.nth(i).click();
    await q.waitForURL(u=>u.pathname.startsWith('/movie/'));
    await q.waitForFunction(source=>new RegExp(source).test(document.body.innerText),text.source);
    await q.goBack();await all.first().waitFor();await go(q,.955);
  }
  await q.finish();
}
async function senses(){
  const lost=p=>p.locator('.sd-layers').evaluate(e=>Number(e.style.getPropertyValue('--sm-lost')));
  const p=await map('42',42);await p.waitForFunction(()=>document.querySelector('.sm-senses'));const seen=[];
  for(const part of [0,.3,.6,1]){await go(p,part);seen.push(await lost(p));}
  assert.equal(seen[0],0);assert.equal(seen[3],1);assert(seen[0]<seen[1]&&seen[1]<seen[2]&&seen[2]<seen[3],'layer by layer: '+seen);
  assert.equal(await p.locator('.sd-board').evaluate(e=>getComputedStyle(e).filter),'none','the stages keep their colour');
  await opens(p,14);
  // Another part of the chapter starts again, and a chapter without a picture has none.
  await p.locator('.sd-group').nth(1).click();await p.waitForFunction(()=>document.querySelectorAll('.sd-node').length===11);assert.equal(await lost(p),0);
  await p.finish();
  const q=await map('42-read',42,{read:'all'});await go(q,1);assert.equal(await lost(q),0,'all colour is back');await q.finish();
}
async function stone(){
  const p=await map('45',45,{read:20});await go(p,1);assert.equal(await p.locator('.sm-canvas').count(),0,'only after everything');await opens(p,30);await p.finish();
  const q=await map('45-read',45,{read:'all'});await still(q);assert.equal(await ink(q),0,'nothing before the end');
  await go(q,1);await q.waitForTimeout(400);await change(q);await q.waitForTimeout(400);assert(await change(q)>30,'the fireflies rise slowly');
  assert(await ink(q,[.5,.5,.4,.45])>.9);await opens(q,30);await q.finish();
}
async function wall(){
  const p=await map('01','01');await still(p);assert.equal((await at(p))[0],1,'one stroke at the first stage');const one=await ink(p);
  await go(p,.5);await still(p);const some=(await at(p))[0];assert(some>4&&some<11);assert(await ink(p)>one*2);
  await go(p,1);await still(p);assert.equal((await at(p))[0],12);await go(p,0);await still(p);assert.equal((await at(p))[0],1);await opens(p,2);await p.finish();
  const q=await map('01-read','01',{read:'all'});await still(q);assert.equal((await at(q))[0],12,'finished for good');await q.finish();
}
async function sand(){
  const watch=()=>{window.__sand=[];new MutationObserver(list=>{for(const m of list)for(const [nodes,kind] of [[m.addedNodes,'on'],[m.removedNodes,'off']])for(const n of nodes)if(n.matches?.('.sm-sand'))window.__sand.push([kind,performance.now()]);}).observe(document,{childList:true,subtree:true});};
  const p=await map('11',11,{script:watch});await p.waitForFunction(()=>window.__sand.length===2);
  const [[,on],[,off]]=await p.evaluate(()=>window.__sand);assert(off-on<2600,'gone after '+Math.round(off-on)+'ms');
  await go(p,.6);await p.setViewportSize({width:1200,height:760});await opens(p,1);assert.equal(await p.evaluate(()=>window.__sand.length),2,'once for each entry');
  await p.finish();
  // The client's own map can arrive after the first drawing. The sand waits for it.
  const late=await map('11-late',11,{script:watch,slow:'**/stage-map-assets/maps.json'});await late.locator('.sd-original').waitFor();await late.waitForFunction(()=>window.__sand.length===2);await late.waitForTimeout(500);
  assert.equal(await late.evaluate(()=>window.__sand.length),2,'once when the map comes late');await late.finish();
  // Any press ends it, and the press still counts.
  const q=await map('11-skipped',11,{script:watch});await q.locator('.sm-sand').waitFor({state:'attached'});await q.locator('.sd-node').first().dispatchEvent('pointerdown');assert.equal(await q.locator('.sm-sand').count(),0);
  await opens(q);await q.finish();
  const r=await map('11-key',11,{script:watch});await r.locator('.sm-sand').waitFor({state:'attached'});await r.locator('.sd-rail').dispatchEvent('keydown',{key:'Shift'});assert.equal(await r.locator('.sm-sand').count(),0,'and so does any key');await r.finish();
}
async function sea(){
  const p=await map('15',15);await still(p);assert(await ink(p)>.99,'all of it is under water');await opens(p);
  await go(p,.5);await still(p);const half=await ink(p);await go(p,1);await still(p);const end=await ink(p);
  assert(half<.8&&half>end&&end<.35,'the water falls: '+[half,end]);assert.equal(await ink(p,[0,0,1,.6]),0,'the city is free');
  await p.finish();
}
async function flags(){
  const p=await map('27',27);await still(p);assert.equal(await ink(p),0);await go(p,.5);await still(p);assert.equal(await ink(p),0,'no flags before the talks');
  await go(p,1);await still(p);assert(await ink(p,[.65,.15,.22,.3])>.5,'one above the line');assert(await ink(p,[.28,.65,.22,.3])>.5,'one below it');
  const line=await p.locator('.sd-node').last().boundingBox();assert(await ink(p,[.7,line.y/810,.2,line.height/810])<.02,'the line itself is free');
  await opens(p,await p.locator('.sd-node').count()-1);await p.finish();
}
async function streets(){
  // The same piece of street moves less than the stages do.
  const p=await map('30',30);await still(p);
  const edge=()=>p.evaluate(()=>{const c=document.querySelector('.sm-canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let x=c.width-1;x>=0;x--)for(let y=0;y<c.height;y+=2)if(d[(y*c.width+x)*4+3]>200)return x;return -1;});
  const before=await edge();await p.evaluate(()=>{document.querySelector('.sd-rail').scrollLeft=100});await go(p,100/await p.evaluate(()=>{const r=document.querySelector('.sd-rail');return r.scrollWidth-r.clientWidth}));
  const moved=before-await edge();assert(moved>70&&moved<92,'moved '+moved+' of 100');
  await opens(p,1);await go(p,.9);assert(await ink(p)>.03);await p.finish();
}
// On a phone fewer things are drawn, on a canvas of at most 1.5 pixels per point.
async function phone(){
  const p=await map('phone-33',33,{read:'all',width:390,height:844,touch:true,deviceScaleFactor:3});await go(p,.95);
  assert.deepEqual(await p.evaluate(()=>{const c=document.querySelector('.sm-canvas');return [c.width,c.height]}),[585,1266]);
  assert((await p.locator('.sm-branch').evaluateAll(list=>list.map(b=>b.getBoundingClientRect().height))).every(h=>h>=44));await p.locator('.sd-node').nth(30).tap();await p.locator('.sd-detail').waitFor();await p.finish();
  const q=await map('phone-15',15,{width:390,height:844,touch:true,deviceScaleFactor:3});await still(q);await q.locator('.sd-node').first().tap();await q.locator('.sd-detail').waitFor();await q.finish();
}
// Once a picture rests, nothing in it moves on its own.
async function rest(){
  for(const [code,part,read] of [[21,.6],[45,1,'all'],[27,1],[15,.5]]){
    const p=await map('rest-'+code,code,{read});await go(p,part);await still(p);
    // A picture that is still loading is drawn once more when it is there.
    await p.waitForFunction(()=>{const i=document.querySelector('.sd-bg.sd-active');return !i||i.complete&&i.naturalWidth});await p.waitForTimeout(150);
    await change(p);await p.waitForTimeout(350);assert(await change(p)<=2,code+' rests');await p.finish();
  }
}
async function leaving(){
  // Nothing is drawn while nothing changes, and nothing is left once the map is gone.
  const p=await map('leaving',15,{script:()=>{const clear=CanvasRenderingContext2D.prototype.clearRect;window.__draws=0;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.className==='sm-canvas')window.__draws++;return clear.apply(this,a);};}});
  await go(p,.4);await still(p);const draws=await p.evaluate(()=>window.__draws);assert(draws>1);await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>window.__draws),draws,'at rest');
  await p.evaluate(()=>{window.__canvas=document.querySelector('.sm-canvas');document.querySelector('.sd-rail').scrollLeft+=300});
  await p.locator('[data-gd=stage-home]').click();await p.locator('.lt-root').waitFor();
  assert.equal(await p.locator('.sm-canvas,.sm-branch,.sm-senses').count(),0);await p.waitForFunction(()=>window.__canvas.width===1);
  const after=await p.evaluate(()=>window.__draws);await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>window.__draws),after);await p.finish();
  // A chapter outside the ten, and a browser without a canvas.
  const q=await map('other',20);assert.equal(await q.locator('[data-moment],.sm-canvas').count(),0);await opens(q);await q.finish();
  const none=()=>{HTMLCanvasElement.prototype.getContext=()=>null;};
  const r=await map('no-canvas',33,{read:'all',script:none});await go(r,.95);assert.equal(await r.locator('.sm-canvas').count(),0);assert.equal(await r.locator('.sm-branch').count(),4);await opens(r,30);await r.finish();
  const s=await map('no-canvas-11',11,{script:none});assert.equal(await s.locator('.sm-canvas').count(),0);await opens(s);await s.finish();
}

(async()=>{
  const active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
  const failed=[];
  try{
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[endings,rest,leaving,selves,stone,senses,flags,wall,sea,lines,sand,streets,phone].filter(run=>!only||only.includes(run.name));
    await Promise.all([0,1,2].map(async()=>{for(let run;(run=queue.shift());){const t=Date.now();try{await run();console.log('ok',run.name,Date.now()-t+'ms')}catch(e){failed.push(run.name);console.error('FAIL',run.name,e.message.slice(0,900),(e.stack.match(/test-stage-moments\.cjs:\d+/g)||[]).slice(0,3).join(' '))}}}));
  }finally{await browser.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));await active.close?.()}
  if(failed.length)process.exitCode=1;else console.log('Stage moments: PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
