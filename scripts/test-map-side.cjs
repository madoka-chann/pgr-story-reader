// node scripts/test-map-side.cjs : the event, interlude and character maps drawn from the client's screens (side-original.js),
// and what is left without them. PGR_TEST_ONLY=places,phones,... runs a part.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const {resolveRelease}=require('./release.cjs');
const release=process.env.PGR_TEST_RELEASE?path.resolve(process.env.PGR_TEST_RELEASE):resolveRelease();
let url,browser,index,list;

async function page({width=1920,height=1080,touch=false,without=false,read=null}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url+'/'))errors.push('Offsite: '+r.url())});
  if(without)await context.route('**/api/v1/stage-map-assets/**',r=>r.fulfill({status:204}));
  // 目录摆好时会记一次自己在哪，等它记完再改，不然后面写进去的地图会被它盖掉
  await p.goto(url+'/');await p.locator('.gd-shell .lt-root,.gd-shell .gd-top').first().waitFor();
  if(read)await p.evaluate(async links=>{
    const edition=/id="published-library"[^>]*>\s*(\{[^<]*\})/.exec(await(await fetch('/')).text())?.[1];
    localStorage.setItem('folio-reader-state-v1'+(edition?JSON.parse(edition).edition||'':''),JSON.stringify({pos:Object.fromEntries(links.map(l=>[JSON.stringify([l.book,l.section]),{line:'',choices:{},readToEnd:true}]))}));
  },read);
  p.finish=async()=>{await context.close();assert.deepEqual(errors,[])};
  return p;
}
// Opened through the saved state of the directory, as the way back does.
async function show(p,m){
  await p.evaluate(k=>history.replaceState({pgr:{kind:'home',view:'side-map',from:'tree',depth:0,sideKey:k}},'','/'),m.owner);
  await p.reload();await p.locator('.gs-native-map').waitFor();
  const pick=p.locator('.gs-map-header select');
  if(await pick.count()&&await pick.inputValue()!==String(m.id))await pick.selectOption(String(m.id));
  await p.waitForFunction(([ids,original])=>{const l=[...document.querySelectorAll(original?'.go-stage':'.gs-map-board [data-stage]')];return ids.every(id=>l.some(n=>n.dataset.stage===id))},[m.stages.map(s=>String(s.id)),index?!!index.maps[m.key]&&!m.without:false]);
}
const look=p=>p.evaluate(()=>{const v=document.querySelector('.gs-map-scroll'),q=v.getBoundingClientRect();return {
  x:v.scrollLeft,y:v.scrollTop,left:q.left,top:q.top,w:v.clientWidth,h:v.clientHeight,right:v.scrollWidth-v.clientWidth,down:v.scrollHeight-v.clientHeight,
  u:parseFloat(document.querySelector('.gs-original').style.getPropertyValue('--so-u')),
  nodes:[...document.querySelectorAll('.go-stage')].map(n=>{const r=n.getBoundingClientRect();return {id:n.dataset.stage,x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,label:n.getAttribute('aria-label'),parts:n.querySelectorAll('.so-part').length,caption:n.querySelector('.go-name')?.textContent}})}});
const near=(a,b,what,by=1.5)=>assert(Math.abs(a-b)<=by,what+': '+a+' is not '+b);
const own=async m=>(await fetch(url+'/api/v1/stage-map-assets/'+index.maps[m.key])).json();
const one=(screen,id)=>list.find(m=>m.key.startsWith(screen)&&(id===undefined||m.id===id));

// On every map: each stage stands where the client puts it on a 1920×1080 screen, every picture is there, and no stage has
// the mark of one that is done.
async function places(){
  assert.deepEqual(Object.keys(index.maps).filter(k=>!list.some(m=>m.key===k)),[],'every map that was drawn can be opened');
  const queue=list.filter(m=>index.maps[m.key]),wrong=[];
  await Promise.all([0,1,2,3].map(async()=>{
    const p=await page();
    for(let m;(m=queue.shift());)try{
      const data=await own(m);await show(p,m);
      assert(await p.locator('.gs-original img').evaluateAll(l=>Promise.all(l.map(i=>i.decode().then(()=>true,()=>false)))).then(r=>r.every(Boolean)),'every part has its picture');
      const v=await look(p);near(v.u,1,'scale',.001);assert.equal(v.nodes.length,m.stages.length);
      for(const n of v.nodes){
        const s=data.stages[n.id];
        // The client's area for the hidden story of an interlude covers the stage beside it; it is pressed on its record instead.
        const over=/^UiPrequelMain/.test(m.key)&&s.hit[2]>400;
        const box=over?s.parts.filter(q=>q.image&&!q.on).map(q=>q.rect).sort((a,b)=>b[2]*b[3]-a[2]*a[3])[0]:s.hit,[x,y]=[s.at[0]+box[0],s.at[1]+box[1]];
        const at=data.view==='strip'?[v.left+x-v.x,540-y]:data.view==='drag'?[v.w/2+x+Math.max(0,data.size[0]-v.w)/2-v.x,540-y+Math.max(0,data.size[1]-v.h)/2-v.y]:[960+x,540-y];
        near(n.x,at[0],n.id+' x');near(n.y,at[1],n.id+' y');near(n.w,box[2],n.id+' width');near(n.h,box[3],n.id+' height');
        assert.equal(n.label,m.stages.find(t=>String(t.id)===n.id).title);
        assert.equal(n.parts,s.parts.filter(q=>!q.on).length,n.id+' parts');
        assert(!n.caption||n.caption===n.label);
      }
      if(data.view==='strip')near(v.w+v.right,Math.max(v.w,data.width),'end of the map',2);
    }catch(e){wrong.push(m.key+': '+e.message.split('\n')[0])}
    await p.finish().catch(e=>wrong.push(e.message));
  }));
  assert.deepEqual(wrong,[]);
}
// Read to the end, a stage says so and carries the client's mark; its neighbour does not.
async function ticks(){
  await Promise.all([['UiFavorabilityStory'],['UiPrequelMain'],['UiFubenChristmasMainLineChapter',23],['UiFubenChristmasMainLineChapter',4],['UiFubenExploreLevel'],['UiGachaLuciaStageLine',60]].map(async([screen,id])=>{
    const m=one(screen,id),first=m.stages.find(s=>s.links?.length),data=await own(m),p=await page({read:first.links});await show(p,m);
    const got=(await look(p)).nodes;
    for(const n of got){
      const done=m.stages.find(s=>String(s.id)===n.id).links?.every(l=>first.links.some(f=>f.book===l.book&&f.section===l.section))&&m.stages.find(s=>String(s.id)===n.id).links.length>0;
      assert.equal(n.label.endsWith('，已读完'),Boolean(done),m.key+' '+n.label);
      assert.equal(n.parts,data.stages[n.id].parts.filter(q=>q.on===undefined||Boolean(q.on)===Boolean(done)).length,m.key+' '+n.id);
    }
    if(!/Favorability/.test(m.key))assert(data.stages[first.id].parts.some(q=>q.on===1),m.key+' has a mark');
    await p.finish();
  }));
}
// Pressing a stage opens its card or its story; the way back leads to the same place on the map.
async function chosen(){
  const p=await page(),m=one('UiFubenChristmasMainLineChapter',23);await show(p,m);
  await p.locator('.go-stage').nth(1).click();const card=p.locator('.gs-native-detail,.gs-map-detail');await card.waitFor();
  await p.keyboard.press('Escape');await card.waitFor({state:'detached'});
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.go-stage')].indexOf(document.activeElement)),1,'the focus is back on the stage');
  // A drag of the mouse moves the map and presses nothing.
  const before=await look(p);assert(before.right>300);
  await p.mouse.move(900,800);await p.mouse.down();await p.mouse.move(500,800,{steps:6});await p.mouse.up();
  near((await look(p)).x-before.x,400,'the map follows the mouse',3);assert.equal(await card.count(),0);
  await p.finish();
}
// The site's own controls stay over the map, and nothing of the client's rewards came with it.
async function controls(){
  await Promise.all([one('UiFavorabilityStory'),one('UiGachaLuciaStageLine',60),one('UiFubenExploreLevel'),one('UiCharacterTowerFetter'),one('UiFubenChristmasMainLineChapter',23)].map(async m=>{
    const p=await page();await show(p,m);
    assert(!/通关数量|剩余|任务数|探索率/.test(await p.locator('.gs-native-map').innerText()),m.key);
    for(const b of await p.locator('.gd-top button:visible').all())await b.click({trial:true});
    await p.finish();
  }));
}
// On a phone: nothing outside the screen, every stage within reach and large enough.
async function phones(){
  const some=['UiFavorabilityStory','UiPrequelMain','UiFubenExploreLevel','UiAssignStage','UiCharacterTowerPlot','UiCharacterTowerFetter','UiPartnerTeachingChapter','UiCerberusGameChapter','UiLottoCibeizhe','UiGachaSelenaStageLine'].map(s=>one(s)).filter(Boolean).concat(one('UiFubenChristmasMainLineChapter',23)),wrong=[];
  assert(some.length>=10);
  await Promise.all([[844,390],[390,844]].map(async([width,height])=>{
    const p=await page({width,height,touch:true});
    for(const m of some)try{
      await show(p,m);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'does not overflow');
      const boxes=await p.locator('.gd-top button:visible,.gs-map-header :is(button,select):visible').evaluateAll(l=>l.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,b.textContent.slice(0,12)]}));
      for(const [l,t,r,b,text] of boxes)assert(l>=-1&&t>=-1&&r<=width+1&&b<=height+1,text+' is on the screen');
      for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert(Math.min(a[2],b[2])-Math.max(a[0],b[0])<=1||Math.min(a[3],b[3])-Math.max(a[1],b[1])<=1,a[4]+' lies on '+b[4]);}
      const v=await look(p);assert(v.nodes.some(n=>n.x>0&&n.x<width&&n.y>0&&n.y<height),'opens on a stage');
      for(const n of v.nodes){
        assert(n.x+v.x>=0&&n.x+v.x<=v.right+width&&n.y+v.y>=0&&n.y+v.y<=v.down+height,n.label+' can be reached');
        assert(Math.max(n.w,n.h)>=(height>width?40:24),n.label+' can be pressed: '+Math.round(n.w)+'×'+Math.round(n.h));
      }
    }catch(e){wrong.push(m.key+' '+width+'×'+height+': '+e.message.split('\n')[0])}
    await p.finish();
  }));
  assert.deepEqual(wrong,[]);
}
// Without the client's data the earlier drawing stands in, with every stage.
async function fallback(){
  const p=await page({without:true});
  for(const m of [one('UiFavorabilityStory'),one('UiPrequelMain'),one('UiFubenChristmasMainLineChapter',23)].filter(Boolean)){
    await show(p,{...m,without:true});assert.equal(await p.locator('.gs-original').count(),0);
    assert.equal(await p.locator('.gs-map-board [data-stage]').count(),m.stages.length,m.key);
  }
  await p.finish();
}
// On a phone a card can be read and pressed, and its close button closes it instead of what lies behind.
async function cards(){
  const kinds=['UiPrequelMain','UiFavorabilityStory','UiCharacterTowerPlot','UiFubenChristmasMainLineChapter','UiGachaLuciaStageLine'].map(s=>one(s)).filter(Boolean);assert(kinds.length>=4);
  await Promise.all([[390,844],[844,390]].map(async([width,height])=>{
    const p=await page({width,height,touch:true});
    for(const m of kinds)for(const count of [1,2]){
      await show(p,m);const stage=m.stages.find(s=>s.links?.length===count);if(!stage)continue;
      const name=m.key+' '+width+'×'+height+' '+stage.title;await p.locator('.go-stage[data-stage="'+stage.id+'"]').evaluate(n=>n.click());
      const card=p.locator('.gs-native-detail');await card.waitFor();await p.waitForTimeout(200);
      const seen=await card.evaluate(n=>({buttons:[...n.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height,top:b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),text:b.textContent};}),
        words:[...n.querySelectorAll('.gs-detail-text')].filter(t=>t.checkVisibility()).map(t=>({part:t.dataset.part,size:t.getBoundingClientRect().height&&parseFloat(getComputedStyle(t).fontSize)}))}));
      assert.equal(seen.buttons.length,count+1,name);
      for(const b of seen.buttons)assert(b.w>=44&&b.h>=44&&b.top,name+' '+b.text+' '+JSON.stringify(b));
      assert(seen.words.some(t=>t.part==='title'),name+' title');for(const t of seen.words)assert(t.size>=16,name+' '+t.part+' '+t.size);
      const at=p.url();await p.locator('[data-side=map-close]').tap();await card.waitFor({state:'detached'});assert.equal(p.url(),at);assert.equal(await p.locator('.gs-original').count(),1,name+' still on the map');
    }
    await p.finish();
  }));
}
// The frame of a stage lies around its own picture: on no other stage, and each stage is pressed in the middle of its frame.
async function framed(){
  const kinds=['UiPrequelMain','UiFavorabilityStory','UiCharacterTowerPlot','UiCharacterTowerFetter','UiCerberusGameChapter','UiAssignStage','UiFubenChristmasMainLineChapter','UiGachaLamiyaStageLine'].map(s=>one(s));assert(kinds.every(Boolean));
  await Promise.all([{width:1280,height:800},{width:390,height:844,touch:true}].map(async size=>{
    const p=await page(size);
    for(const m of kinds){
      await show(p,m);await p.locator('.gs-original img').evaluateAll(l=>Promise.all(l.map(i=>i.decode().catch(()=>{}))));
      const {out:rings,slid}=await p.evaluate(async()=>{
        const l=[...document.querySelectorAll('.go-stage')],out=[];
        for(const n of l){
          n.scrollIntoView({inline:'center',block:'center'});n.setAttribute('aria-current','location');n.focus({preventScroll:true});const ring=n.querySelector('.go-ring');
          for(let i=0;i<100&&!ring.style.inset;i++)await new Promise(r=>setTimeout(r,20));
          const v=document.querySelector('.gs-map-scroll'),box=e=>{const r=e.getBoundingClientRect();return [r.left+v.scrollLeft,r.top+v.scrollTop,r.right+v.scrollLeft,r.bottom+v.scrollTop];},r=ring.getBoundingClientRect();
          out.push({id:n.dataset.stage,seen:getComputedStyle(ring).visibility,ring:box(ring),button:box(n),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.go-stage')?.dataset.stage});
          n.removeAttribute('aria-current');
        }
        // What a map keeps out of sight must not let the page itself slide away: nobody could push it back.
        let slid;for(let e=document.querySelector('.go-stage').parentElement;e;e=e.parentElement)if(!e.matches('.gs-map-scroll')&&(e.scrollLeft||e.scrollTop))slid=e.className+' '+e.scrollLeft+','+e.scrollTop;
        return {out,slid};
      });
      assert.equal(slid,undefined,m.key+' '+size.width+' slides away as a whole');
      const area=b=>Math.max(0,b[2]-b[0])*Math.max(0,b[3]-b[1]),common=(a,b)=>area([Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])]);
      for(const a of rings){
        const name=m.key+' '+size.width+' '+a.id;assert.equal(a.seen,'visible',name);assert.equal(a.hit,a.id,name+' is pressed where its frame is');
        assert(area(a.ring)>200&&common(a.ring,a.button)>area(a.ring)*.99,name+' '+a.ring);
        for(const b of rings)if(b!==a)assert(common(a.ring,b.ring)<area(b.ring)*.02,name+' reaches over '+b.id);
      }
    }
    await p.finish();
  }));
}
// An interlude goes on where it was left, though the client lists its hidden story first. The keyboard follows the row.
async function goesOn(){
  const m=one('UiPrequelMain'),row=async p=>(await look(p)).nodes.map(n=>n.id);
  const p=await page({width:390,height:844,touch:true});await show(p,m);const ids=await row(p);
  assert.notEqual(ids[0],String(m.stages[0].id),'the hidden story is not the first');
  const told=ids.slice(0,3).flatMap(id=>m.stages.find(s=>String(s.id)===id).links);await p.finish();
  const q=await page({width:390,height:844,touch:true,read:told});await show(q,m);
  const next=(await look(q)).nodes.find(n=>n.id===ids[3]);assert(next.x>0&&next.x<390,'the fourth stage is in sight: '+next.x);await q.finish();
}
// Out of a story and back: the same place on the map, with the stage marked and the focus on it.
async function comesBack(){
  for(const [m,at] of [[one('UiFubenChristmasMainLineChapter'),4],[one('UiCharacterTowerPlot'),2]]){
    const p=await page({width:1280,height:800});await show(p,m);const node=p.locator('.go-stage').nth(at),id=await node.getAttribute('data-stage');
    await node.focus();await node.scrollIntoViewIfNeeded();const left=(await look(p)).x;await p.keyboard.press('Enter');await p.locator('.gs-native-detail [data-side=map-read]').first().click();
    await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');await p.locator('.sr-page').waitFor();await p.goBack();
    const back=p.locator('.go-stage[aria-current]');await back.waitFor();await p.waitForTimeout(700);
    assert.equal(await back.getAttribute('data-stage'),id,m.key);near((await look(p)).x,left,m.key+' stays',2);
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.stage),id);await p.finish();
  }
}

(async()=>{
  const active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
  const failed=[];
  try{
    const answer=await fetch(url+'/api/v1/stage-map-assets/side.json');index=answer.status===200?await answer.json():null;
    const p=await page();await p.waitForFunction(()=>window.PGRSideExhibitionData);
    list=await p.evaluate(()=>{
      const S=window.PGRSideExhibitionData,seen=new Map();
      for(const i of [...S.groups.flatMap(g=>g.items),...Object.values(S.trustMaps),...Object.values(S.bookMaps)])for(const v of i.stageMap?.variants||[]){
        const key=v.screen+'-'+v.id;if(v.screen&&v.presentation!=='source-list'&&!seen.has(key))seen.set(key,{key,id:v.id,owner:String(i.book||i.storyId||i.id),stages:v.stages.map(s=>({id:s.id,title:s.title,links:s.links}))});
      }
      return [...seen.values()];
    });
    await p.finish();
    if(!index)console.log('No client maps on this computer: only the fallback is checked.');
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=(index?[cards,framed,goesOn,comesBack,places,phones,ticks,chosen,controls,fallback]:[fallback]).filter(run=>!only||only.includes(run.name));
    await Promise.all([0,1].map(async()=>{for(let run;(run=queue.shift());){const t=Date.now();try{await run();console.log('ok',run.name,Date.now()-t+'ms')}catch(e){failed.push(run.name);console.error('FAIL',run.name,e.message.slice(0,2500),(e.stack.match(/test-map-side\.cjs:\d+/g)||[]).slice(0,3).join(' '))}}}));
  }finally{await browser.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));await active.close?.()}
  if(failed.length)process.exitCode=1;else console.log('Side maps: PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
