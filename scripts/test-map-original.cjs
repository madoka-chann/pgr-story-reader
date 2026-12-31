// node scripts/test-map-original.cjs : the chapter maps drawn from the client's prefabs (stage-original.js), and what is left without them.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
const {resolveRelease}=require('./release.cjs');
const {root}=require('./stage-map-assets.cjs');
const release=process.env.PGR_TEST_RELEASE?path.resolve(process.env.PGR_TEST_RELEASE):resolveRelease();
let url,browser,maps;

async function open(id,{width=1920,height=1080,touch=false,without=false,read=false,path:at}={}){
  const context=await browser.newContext({locale:'zh-CN',viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url+'/'))errors.push('Offsite: '+r.url())});
  if(without)await context.route('**/api/v1/stage-map-assets/**',r=>r.fulfill({status:204}));
  if(read){
    await p.goto(url+'/api/v1/health');
    await p.evaluate(async([id,read])=>{
      const edition=/id="published-library"[^>]*>\s*(\{[^<]*\})/.exec(await(await fetch('/')).text())?.[1],book=(await(await fetch('/api/v1/catalog')).json()).books.find(b=>b.id===id),pos={};
      for(const ch of book.chapters)if(read===true||Number(ch.id.slice(3,6))<=read)pos[JSON.stringify([id,ch.id])]={line:'',choices:{},readToEnd:true};
      localStorage.setItem('folio-reader-state-v1'+(edition?JSON.parse(edition).edition||'':''),JSON.stringify({pos}));
    },['pgr-'+id,read]);
  }
  await p.goto(url+(at||'/book/pgr-'+id));await p.locator(without?'.sd-node':'.sd-original .so-tile').first().waitFor();
  p.finish=async()=>{await context.close();assert.deepEqual(errors,[],String(id))};
  return p;
}
const look=p=>p.evaluate(()=>{const r=document.querySelector('.sd-rail'),b=r.getBoundingClientRect();return {
  x:r.scrollLeft,y:r.scrollTop,w:r.clientWidth,h:r.clientHeight,right:r.scrollWidth-r.clientWidth,down:r.scrollHeight-r.clientHeight,rail:[b.left,b.top],
  u:parseFloat(getComputedStyle(document.querySelector('.sd-original')).getPropertyValue('--so-u')),
  nodes:[...document.querySelectorAll('.sd-node')].map(n=>{const q=n.getBoundingClientRect();return {id:n.dataset.sdStage,x:q.left+q.width/2,y:q.top+q.height/2,w:q.width,h:q.height,label:n.getAttribute('aria-label'),title:n.querySelector('.so-title')?.textContent}})}});
// The map glides to the stage that was chosen; on a busy computer that takes longer.
const still=p=>p.evaluate(()=>new Promise(done=>{const r=document.querySelector('.sd-rail');let x,since;(function look(now){if(r.scrollLeft!==x){x=r.scrollLeft;since=now;}if(now-since>400)done();else requestAnimationFrame(look)})(performance.now())}));
// The map of a main chapter; hidden routes have ids of their own.
const map=id=>maps.maps[Object.keys(maps.maps).find(k=>k.endsWith('-'+id))];
const near=(a,b,what,by=1.5)=>assert(Math.abs(a-b)<=by,what+': '+a+' is not '+b);

// On every map: each stage stands where the client puts it on a 1920×1080 screen, at the size of its own tile, with its number
// and every picture there, and the map ends where the client's does. How a tile looks is test-map-tiles.cjs.
async function places(){
  const sheet=path.join(root,'..','check','index.json'),reference=fs.existsSync(sheet)?JSON.parse(fs.readFileSync(sheet,'utf8')):null;
  const context=await browser.newContext({locale:'zh-CN',viewport:{width:1920,height:1080}}),q=await context.newPage();await q.goto(url+'/');await q.waitForFunction(()=>window.PGRStageDirectoryData);
  const where=await q.evaluate(()=>Object.entries(PGRStageDirectoryData).flatMap(([book,d])=>d.variants.map(v=>[(v.prefab+'-'+v.id).toLowerCase(),book,v.id,d.variants.length])));await q.close();
  const queue=Object.keys(maps.maps),wrong=[],shots=process.env.PGR_TEST_SHOTS;assert.deepEqual(queue.filter(k=>!where.some(w=>w[0]===k)),[]);
  await Promise.all([0,1,2].map(async()=>{
    const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>wrong.push(e.message));
    for(let key;(key=queue.shift());)try{
      const [,book,id]=where.find(w=>w[0]===key),own=maps.maps[key],extras=own.extras||[];
      await p.goto(url+'/book/'+book);const row=p.locator('.sd-group[data-variant-id="'+id+'"]');await row.waitFor({state:'attached'});
      if(await row.getAttribute('aria-pressed')!=='true')await row.evaluate(b=>b.click());
      await p.locator('.sd-original[data-prefab="'+key.slice(0,key.lastIndexOf('-'))+'" i] .so-tile').first().waitFor();
      assert(await p.locator('.sd-board img').evaluateAll(l=>Promise.all(l.map(i=>i.decode().then(()=>true,()=>i.src)))).then(r=>r.every(x=>x===true)),'every part has its picture');
      assert.equal(await p.locator('.sd-heading h2').textContent(),own.title);
      const v=await look(p);near(v.u,1,'scale',.001);assert.equal(v.nodes.length,Object.values(own.stages).filter(s=>!s.with).length+extras.length,'stages');
      const [left,up]=own.view==='drag'?[0,1].map(i=>own.drag.open[i]+own.drag.content[i]+[960,0][i]):[0,0];
      for(const n of v.nodes){
        const extra=extras.find(e=>e.id===+n.id),s=extra||own.stages[n.id],size=extra?.size||maps.tiles[s.tile]?.size||[n.w,n.h];
        near(n.x+v.x-(own.view==='drag'?v.x:0),left+s.at[0],n.id+' x');near(n.y,540-up-s.at[1],n.id+' y');near(n.w,size[0],n.id+' width');near(n.h,size[1],n.id+' height');
        if(s.tile)assert.equal(n.title,s.title.map(r=>r[0]).join(''));assert(n.label.length>2);
      }
      // Every line, arrow and word of the map where the prefab has it: the middle, the width and the height before any turning.
      const drawn=await p.locator('.sd-board .sd-map-part').evaluateAll(l=>l.map(n=>{const r=n.getBoundingClientRect(),q=document.querySelector('.sd-rail');return [r.left+r.width/2+q.scrollLeft,r.top+r.height/2,n.offsetWidth,n.offsetHeight];}));
      const ticks=await p.evaluate(([book,id])=>PGRStageDirectoryData[book].variants.find(v=>v.id===id).mapDecor?.filter(d=>d.showAfterPass&&/^CommonFubenEnd/.test(d.sprite)).map(d=>d.path)||[],[book,id]);
      const expected=reference?.pieces[key].filter(d=>!ticks.includes(d[0]))||(own.decor||[]).map(d=>['',...d.rect]);
      for(const [name,x,y,w,h] of expected){
        const at=[left+x+(own.view==='drag'?v.x:0),540-up-y,w,h],gap=Math.min(...drawn.map(d=>Math.max(...d.map((n,i)=>Math.abs(n-at[i])))));
        if(gap>2)wrong.push(key+': '+name+' '+at.map(Math.round)+' is '+Math.round(gap)+' off');
      }
      if(own.view==='strip')near(v.right+1920,Math.max(1920,own.end==='centre'?Math.max(...Object.values(own.stages).map(s=>s.at[0]))+960:own.width),'end of the map',2);
      if(shots)for(let i=0;i<=Math.min(3,Math.ceil(v.right/1920));i++){await p.evaluate(x=>{document.querySelector('.sd-rail').scrollLeft=x},v.x+i*1920);await p.waitForTimeout(200);await p.screenshot({path:path.join(shots,key+'~'+i+'.jpg'),type:'jpeg',quality:70});}
    }catch(e){wrong.push(key+': '+e.message.split('\n')[0])}
    await p.close();
  }));
  await context.close();assert.deepEqual(wrong,[]);
}
// In the other languages every name on a strip is one line that ends on its strip and before the next stage, on every map.
// On the card the longest names are whole in the place the client gives them, in one font.
async function names(){
  const wrong=[];let seen=0;
  await Promise.all(['en','ja','ko','tw'].map(async lang=>{
    const context=await browser.newContext({locale:'zh-CN',viewport:{width:1920,height:1080}}),p=await context.newPage();await plain(p);p.setDefaultTimeout(20000);
    await p.route(/\/map-[^/]+\.webp$/,r=>r.abort());await p.goto(url+'/book/pgr-1038?lang='+lang);await p.locator('.so-tile').first().waitFor();
    const got=await p.evaluate(()=>{
      const sheet=document.createElement('div'),wrong=[];let seen=0;sheet.className='sd-original';sheet.style.cssText='position:absolute;left:0;top:0;--so-u:1px';
      const shell=document.querySelector('.gd-shell');shell.append(sheet);
      const box=(e,text)=>{const r=document.createRange();r.selectNodeContents(e);return (text?r:e).getBoundingClientRect()};
      for(const [book,d] of Object.entries(PGRStageDirectoryData))for(const v of d.variants){
        const own=PGRStageOriginal.map(v);if(!own)continue;
        const tiles=v.stages.filter(s=>own.stages[s.id].tile&&!own.stages[s.id].with).map(s=>{const b=document.createElement('button'),[x,y]=own.stages[s.id].at;b.className='sd-node';const [w,h]=PGRStageOriginal.tile(b,own,s,{finished:false});b.style.cssText='left:'+x+'px;top:'+(2000-y)+'px;width:'+w+'px;height:'+h+'px';return b});
        sheet.replaceChildren(...tiles);
        for(const b of tiles){
          const name=b.querySelector('.so-strip .so-named');if(!name)continue;seen++;
          const t=box(name,true),bar=[...b.querySelectorAll('img')].map(i=>box(i)).filter(r=>Math.abs(r.top+r.height/2-t.top-t.height/2)<8&&r.height<40)[0],say=what=>wrong.push(book+' '+name.textContent+': '+what);
          if(t.height>32)say('lines');if(!bar||t.right>bar.right+1||t.left<bar.left-1)say('strip');
          for(const o of tiles){const r=box(o);if(o!==b&&r.left>box(b).left&&r.top-40<t.bottom&&r.bottom>t.top&&t.right>r.left)say('next stage');}
        }
      }
      sheet.remove();return {seen,wrong};
    });
    seen+=got.seen;wrong.push(...got.wrong.map(w=>lang+' '+w));
    // One stage of each kind of card, the one with the longest name.
    const cards=await p.evaluate(()=>{const by={};for(const [book,d] of Object.entries(PGRStageDirectoryData))for(const s of d.variants[0].stages){const k=PGRNativeStageDetail.viewName(d.system,s),n=siteText(s.name).length;if(k&&!(by[k]?.n>=n))by[k]={k,book,s:s.id,n};}return Object.values(by)});
    for(const c of cards)for(const [width,height] of [[1920,1080],[1024,768]]){
      await p.setViewportSize({width,height});await p.goto(url+'/book/'+c.book);
      const node=p.locator('.sd-node[data-sd-stage="'+c.s+'"]');await p.locator('.sd-node').first().waitFor();if(!await node.count())continue;
      await node.evaluate(n=>n.click());const h=p.locator('.sd-detail h3');await h.waitFor();await p.waitForTimeout(350);
      const r=await h.evaluate(h=>{const r=document.createRange(),c=getComputedStyle(h);r.selectNodeContents(h);const t=r.getBoundingClientRect(),b=h.getBoundingClientRect(),d=document.querySelector('.sd-detail .nd-body').getBoundingClientRect();return {in:t.width<=b.width+1&&t.top>b.top-12&&t.bottom<d.top+1,clip:c.overflowY,font:c.fontFamily,size:parseFloat(c.fontSize)}});
      if(!r.in||r.clip!=='visible'||/PGR/.test(r.font)||r.size<11)wrong.push([lang,width,c.k,c.s,JSON.stringify(r)].join(' '));
    }
    await context.close();
  }));
  assert.deepEqual(wrong,[]);assert(seen>1500,seen+' names');
}
// 40-21 has a small number over a large name. Read off the live client: both end 134.8 units right of the middle, 18 above it and 14 below.
// Achievement marks hang over the tile's top edge there, and in the lower left corner on every other battle.
async function lettering(){
  const p=await open(1040),[tile,...lines]=await p.locator('.sd-node[data-sd-stage="10390121"]').evaluate(n=>[n,...n.querySelectorAll('.so-title>span')].map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {x:r.left+r.width/2,right:r.right,y:r.top+(r.height-parseFloat(c.paddingBottom))/2,text:e.textContent,size:parseFloat(c.fontSize)}}));
  assert.deepEqual(lines.map(l=>[l.text,l.size]),[['40-21',20],['夙愿的回响',30]]);
  const spots=await p.locator('.sd-node').evaluateAll((l,files)=>l.flatMap(n=>{const r=n.getBoundingClientRect(),i=[...n.querySelectorAll('img')].find(i=>files.some(f=>i.src.endsWith(f)));if(!i)return [];const m=i.getBoundingClientRect();return [[n.dataset.sdStage,m.left+m.width/2-r.left-r.width/2,r.top+r.height/2-m.top-m.height/2]]}),[1,2,3].flatMap(k=>maps.medals[k]));
  assert(spots.length>1);for(const [id,x,y] of spots){const [wx,wy]=id==='10390121'?[84,91]:[-159,-49];near(x,wx,id+' mark x',2);near(y,wy,id+' mark y',2);}
  for(const l of lines)near(l.right-tile.x,134.8,l.text+' ends');near(tile.y-lines[0].y,18,'number',3);near(lines[1].y-tile.y,14,'name',3);
  await p.finish();
}
// Chapter 21: stages on one spot take turns as the story goes on, and the ones fought again stand beside the line.
async function turns(){
  const shown=p=>p.locator('.sd-node[data-sd-stages*=","]').evaluateAll(l=>l.map(n=>n.dataset.sdStage).join());
  const to=(p,id)=>p.evaluate(id=>{const r=document.querySelector('.sd-rail'),b=document.querySelector('.sd-node[data-sd-stages*="'+id+'"]').getBoundingClientRect();r.scrollLeft+=b.left+b.width/2-innerWidth/2},id);
  await Promise.all([[false,'10210114,10210116,10210118,10210120'],[113,'10210114,10210116,10210118,10210120'],[114,'10210214,10210116,10210118,10210120'],[true,'10210214,10210216,10210218,10210220']].map(async([read,want])=>{
    const p=await open(1021,{read});assert.equal(await shown(p),want,'read '+read);assert.equal(await p.locator('.so-again').count(),4);
    assert.equal(await p.locator('[data-sd-extra]:visible').count(),0,'every section has its place on the map');
    if(read===114){await to(p,10210214);await p.waitForFunction(()=>localStorage.getItem('pgr-map-animation:1021:10210114-10210214')==='1');await p.locator('.sd-native-before').waitFor({state:'detached'});}
    if(read===true){
      await to(p,10210117);await p.waitForFunction(()=>[...document.querySelectorAll('.so-spark canvas')].some(c=>c.width===720&&c.height===420));
      await p.locator('.so-again').nth(1).click();assert.equal(await p.locator('.sd-detail .sd-play').count(),2);assert.match(await p.locator('.sd-detail h3').textContent(),/碎片-02/);
      await p.keyboard.press('Escape');await p.locator('.sd-detail').waitFor({state:'detached'});
    }
    await p.finish();
  }));
}
// Stories the game's map has no stage for are listed beside it, a story in two parts on one row. What the client's stage table
// merely leaves out goes back to its stage: the second half of 25-6, 25-11 and 28-35, and the whole of 40-1.
async function extras(){
  await Promise.all([[1920,1080],[390,844],[844,390]].map(async([width,height])=>{
    const p=await open(1010,{width,height,touch:width<1000}),key=p.locator('[data-sd-extra]'),panel=p.locator('.sd-extras'),name='extras '+width+'×'+height;
    assert.equal((await key.textContent()).replace(/\s/g,''),'0%补充剧情');const k=await key.boundingBox();assert(k.width>=44&&k.height>=44,name+' key');
    await key.click();await panel.waitFor();await p.waitForTimeout(300);
    assert.deepEqual(await panel.locator('[data-gd-section]').evaluateAll(l=>l.map(b=>b.dataset.gdSection)),['101013-YR01101BA','101014-YR01102BA','101015-YR01103BA','101015-YR01103EA']);
    assert.equal(await panel.locator('.gd-pair').count(),1);assert.match(await panel.innerText(),/接在“10-12 在这之后”后面/);
    const box=await panel.boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,name+' on the screen');
    if(width>1000)assert(box.y>=k.y+k.height,name+' leaves its key free');
    for(const b of await panel.locator('button').all()){const r=await b.boundingBox();assert(r.width>=44&&r.height>=44,name+' '+await b.textContent());}
    await p.mouse.click(6,height>width?height*.3:height/2);await panel.waitFor({state:'detached'});assert.equal(await key.getAttribute('aria-pressed'),'false');
    // 和普通、隐藏剧情一样用：选中的只有一个，点别的就换过去，补充剧情的面板跟着收起。
    const chosen=()=>p.locator('.sd-group[aria-pressed=true] .sd-name').allTextContents(),group=name=>p.locator('.sd-group',{hasText:name});
    assert.deepEqual(await chosen(),['普通剧情'],name);await key.click();await panel.waitFor();assert.deepEqual(await chosen(),['补充剧情'],name);
    await group('普通剧情').click();await panel.waitFor({state:'detached'});assert.deepEqual(await chosen(),['普通剧情'],name);
    await key.click();await panel.waitFor();await group('隐藏剧情').click();await panel.waitFor({state:'detached'});await p.waitForFunction(()=>document.querySelector('.sd-group[aria-pressed=true] .sd-name')?.textContent==='隐藏剧情');
    assert.deepEqual(await p.locator('.sd-group .sd-name').allTextContents(),['普通剧情','补充剧情','隐藏剧情'],name);
    // 隐藏剧情是另一本书，“补充剧情”在那里也留着，点了直接换过去打开。
    await key.click();await panel.waitFor();assert.deepEqual(await chosen(),['补充剧情'],name);await group('隐藏剧情').click();await panel.waitFor({state:'detached'});await key.waitFor();
    await group('普通剧情').click();await p.waitForFunction(()=>document.querySelector('.sd-group[aria-pressed=true] .sd-name')?.textContent==='普通剧情');await key.waitFor();
    await key.click();await panel.waitFor();await p.keyboard.press('Escape');await panel.waitFor({state:'detached'});
    assert.equal(await p.evaluate(()=>document.querySelector('.sd-rail').inert),false,name+' the map can be used again');
    await key.click();await panel.locator('[data-gd-section="101015-YR01103EA"]').click();await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');assert.match(p.url(),/YR01103EA/);
    await p.finish();
  }));
  await Promise.all([[1025,10250106,['132339-ZX03806BA','132339-ZX03806EA']],[1025,10250111,['132344-ZX03811BA','132344-ZX03811EA']],[1028,10280135,['132443-ZX04235BA','132443-ZX04235EA']],[1040,10390101,['132693-ZX06401BA']]].map(async([id,stage,plays])=>{
    const p=await open(id);assert.equal(await p.locator('[data-sd-extra]:visible').count(),0,id+' has nothing beside the map');
    await p.evaluate(id=>document.querySelector('.sd-node[data-sd-stages*="'+id+'"]').click(),stage);
    const list=p.locator('[data-sd-member]');if(await list.count())await list.selectOption('0');
    assert.deepEqual(await p.locator('.sd-detail .sd-play[data-sd-play]').evaluateAll(l=>l.map(b=>b.dataset.sdPlay)),plays,id+' '+stage);await p.finish();
  }));
}
// Several stages on one spot: it opens on the first one still to be read, and the list tells them apart.
async function shared(){
  const press=async(p,id)=>{await p.evaluate(id=>document.querySelector('.sd-node[data-sd-stages*="'+id+'"]').click(),id);const list=p.locator('[data-sd-member]');
    const value={at:Number(await list.inputValue()),names:await list.locator('option').allTextContents(),plays:await p.locator('.sd-detail .sd-play[data-sd-play]').evaluateAll(l=>l.map(b=>b.dataset.sdPlay))};await p.keyboard.press('Escape');return value;};
  const spots=p=>p.evaluate(()=>[...document.querySelectorAll('.sd-node[data-sd-stages*=","]')].map(n=>[n.title.split(' ')[0],n.dataset.sdStages.split(',')[0]]));
  const fresh=await open(1030),at=Object.fromEntries(await spots(fresh));
  const before=await press(fresh,at['30-3']);assert.equal(before.at,0);assert.deepEqual(before.plays,['132466-ZX04403BA'],'the battle has not been fought yet');assert.deepEqual(before.names.map(n=>n.split(' · ')[1]),['战前','战后']);
  const scout=await press(fresh,at['30-7']);assert.deepEqual(scout.plays,['132470-ZX04407BA'],'the one with a story opens');assert.equal(scout.names[1].split(' · ')[1],'没有剧情');await fresh.finish();
  const read=await open(1030,{read:true});assert.equal((await press(read,at['30-3'])).at,1,'once all is read, the stage in the picture opens');await read.finish();
}
// The site's own story pictures stay behind what the client draws and move none of it.
async function behind(){
  const queue=[1001,1011,1015,1018,1021,1027,1030,1033,1042].flatMap(id=>[[id,false],[id,true]]);
  await Promise.all([0,1,2].map(async()=>{for(let job;(job=queue.shift());){
    const [id,read]=job,p=await open(id,{read}),name=id+(read?' read':'');
    assert.equal(await p.locator('.sd-original').getAttribute('data-moment'),String(id).slice(-2));
    if(id===1011)await p.locator('.sm-sand').waitFor({state:'detached'});
    for(const at of [0,.5,1]){
      await p.evaluate(at=>{const r=document.querySelector('.sd-rail');r.scrollLeft=at*(r.scrollWidth-r.clientWidth);},at);await p.waitForTimeout(300);
      const covered=await p.evaluate(()=>[...document.querySelectorAll('.sd-node')].filter(n=>{const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return x>0&&x<innerWidth&&!n.contains(document.elementFromPoint(x,y))}).map(n=>n.dataset.sdNode||n.textContent));
      assert.deepEqual(covered,[],name+' stages covered at '+at);
      // Nothing of the story pictures stands in front of the map: every one lies in the layers behind the rail.
      const front=await p.evaluate(()=>{const layers=document.querySelector('.sd-layers'),rail=document.querySelector('.sd-rail');
        return [...document.querySelectorAll('.sd-original [class*="sm-"]')].filter(e=>!layers.contains(e)&&!(e.compareDocumentPosition(rail)&Node.DOCUMENT_POSITION_FOLLOWING)&&!rail.contains(e)).map(e=>e.className);});
      assert.deepEqual(front,[],name+' in front of the map');
    }
    const box=()=>p.evaluate(()=>[...document.querySelectorAll('.sd-heading h2,.so-tile,.so-piece')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round).join()}).join(' ')),with_=await box();
    await p.evaluate(()=>{delete document.querySelector('.sd-original').dataset.moment});assert.equal(await box(),with_,name+': the map keeps its places');await p.finish();
  }}));
}
// 序章的正文只登在剧情档案里，影片在另一本书里：两样都回到自己的那一关，按故事顺序排，不剩“补充剧情”。
async function prologue(){
  const plays=['100001-ZX00000BA,10010001-MC00000BA,100002-ZX00001BA','100003-ZX00002BA','100004-ZX00003BA,10010003-ZX00003CG,100004-ZX00003EA'];
  const p=await open(1000);assert.deepEqual(await p.locator('.sd-group .sd-name').allTextContents(),['普通剧情']);
  for(const [i,want] of plays.entries()){
    await p.locator('.sd-node').nth(i).dispatchEvent('click');await p.locator('.sd-detail').waitFor();
    assert.equal(await p.locator('.sd-detail [data-sd-play]').evaluateAll(l=>l.map(b=>b.dataset.sdPlay).join()),want,'0-'+(i+1));
    if(i!==1){
      assert.equal(await p.locator('.sd-detail .sd-play-actions.nd-grid').count(),1,'0-'+(i+1)+' grid');
      assert.equal(await p.locator('.sd-detail .nd-button-icon, .sd-detail .nd-has-icon').count(),0,'0-'+(i+1)+' no squished icon');
    }
    await p.keyboard.press('Escape');await p.locator('.sd-detail').waitFor({state:'detached'});
  }
  // 三关各看各的：读完 0-2 是三分之一，影片没看完的那一关不算。
  const percent=(...read)=>p.evaluate(read=>{const books=PGRCatalog.books,positions=Object.fromEntries(read.map(k=>[JSON.stringify(k),{readToEnd:true}]));
    return PGRStageDirectory.entrancesOf('pgr-1000',{books,positions},()=>({complete:false})).map(e=>e.read).join();},read);
  assert.equal(await percent(['pgr-1000','100003-ZX00002BA']),'false,true,false,false');
  assert.equal(await percent(['pgr-1000','100004-ZX00003BA'],['pgr-1000','100004-ZX00003EA']),'false,false,false,false');
  assert.equal(await percent(['pgr-1000','100004-ZX00003BA'],['pgr-1000','100004-ZX00003EA'],['stg-229','10010003-ZX00003CG']),'false,false,true,false');
  await p.finish();
}
// Chapter 36 runs over a film: at every place and on every screen it moves exactly as far as the stages before it.
async function film(){
  await Promise.all([[1920,1080],[390,844],[844,390]].map(async([width,height])=>{
    const p=await open(1036,{width,height,touch:width<1000}),name='film '+width+'×'+height;
    const spot=()=>p.evaluate(()=>{const f=document.querySelector('[data-photo-index="0"]').getBoundingClientRect(),n=document.querySelector('.sd-node').getBoundingClientRect(),g=document.querySelector('[data-chapter-gallery]').getBoundingClientRect();return [f.left-n.left,f.width/n.width,g.top+g.height/2-innerHeight/2];});
    const start=await spot();near(start[2],0,name+' in the middle',2);
    for(const at of [.4,1]){await p.evaluate(at=>{const r=document.querySelector('.sd-rail');r.scrollLeft=at*(r.scrollWidth-r.clientWidth)},at);await p.waitForTimeout(150);const now=await spot();near(now[0],start[0],name+' at '+at,2);}
    near(start[1],924.56/145.6,name+' size',.3);await p.finish();
  }));
}
// Buttons and keys reach every stage in order, the last one too.
async function steps(){
  const p=await open(1040);
  await p.locator('.sd-rail').focus();
  for(let i=1;i<23;i++){await p.keyboard.press('ArrowRight');assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.sd-node')].indexOf(document.activeElement)),i);}
  const v=await look(p);near(v.nodes.at(-1).x,960,'the last stage reaches the middle');
  await p.keyboard.press('Home');near((await look(p)).x,0,'back at the start');
  const q=await open(1001);
  for(let i=1;i<=4;i++){await q.locator('.sd-controls button').last().dispatchEvent('click');assert.equal(await q.evaluate(()=>[...document.querySelectorAll('.sd-node')].indexOf(document.activeElement)),i);}
  await p.finish();await q.finish();
}
// Chapter 12 is dragged both ways, and what lies behind it follows at the rate read from the client.
async function dragged(){
  const p=await open(1012),before=await look(p),back=()=>p.locator('.sd-bg.sd-active').evaluate(i=>{const r=i.getBoundingClientRect();return [r.left+r.width/2-960,540-r.top-r.height/2]});
  const [x0,y0]=await back();near(x0,335,'backdrop x');near(y0,0,'backdrop y');
  await p.mouse.move(700,900);await p.mouse.down();await p.mouse.move(500,800,{steps:4});await p.mouse.move(200,700,{steps:4});await p.mouse.up();
  const after=await look(p);near(after.x-before.x,500,'across',2);near(after.y-before.y,200,'down',2);assert.equal(await p.locator('.sd-detail').count(),0,'a drag opens nothing');
  const [x1,y1]=await back();near(x1,335-500*.16735,'backdrop x after',2);near(y1,200*.16543,'backdrop y after',2);
  await p.evaluate(()=>{const r=document.querySelector('.sd-rail');r.scrollLeft=1e5;r.scrollTop=1e5});await p.waitForTimeout(100);
  assert(await p.locator('.sd-bg.sd-active').evaluate(i=>{const r=i.getBoundingClientRect();return r.left<=0&&r.top<=0&&r.right>=innerWidth&&r.bottom>=innerHeight}),'the backdrop still covers the screen');
  await p.finish();
}
// A card opens on the chosen stage, the stage moves beside it, Escape brings the focus back, and playing leads to the text and back.
async function chosen(){
  const p=await open(1001);await p.locator('.sd-node').nth(2).click();await p.locator('.sd-detail').waitFor();await p.waitForTimeout(900);
  near((await look(p)).nodes[2].x,740,'the stage beside the card',3);
  assert.equal(await p.locator('.so-tile[aria-expanded=true] .so-chosen').evaluate(e=>getComputedStyle(e).opacity),'1');
  await p.keyboard.press('Escape');await p.locator('.sd-detail').waitFor({state:'detached'});
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.sd-node')].indexOf(document.activeElement)),2);
  // Every route is in sight at once, and one press leads there.
  await p.evaluate(()=>{document.querySelector('.sd-rail').scrollLeft=1e6});await p.waitForTimeout(100);
  assert.equal(await p.locator('.sd-group:visible').count(),2);await p.locator('.sd-group[aria-pressed=false]').first().click();
  const hidden=map(1101);await p.waitForFunction(title=>document.querySelector('.sd-heading h2').textContent===title,hidden.title);
  assert.equal((await look(p)).x,0,'another route opens at its first stage');
  assert.equal(await p.locator('.sd-original').count(),1);assert.equal(await p.locator('.sd-node').count(),Object.values(hidden.stages).length);
  await p.locator('.sd-group[data-variant-id="1001"]').click();
  await p.waitForFunction(title=>document.querySelector('.sd-heading h2').textContent===title,map(1001).title);await p.finish();
}
// Every map counts as unlocked: unread, it offers the stories beside it and shows all its pictures, but no stage has a tick.
async function unlocked(){
  const p=await open(1036),q=await open(1001),r=await open(1021);
  assert.equal(await p.locator('[data-photo-index]').count(),15);assert.equal(await p.locator('[data-photo-index]').evaluateAll(l=>l.filter(n=>n.querySelector('[hidden]')||n.querySelectorAll('img').length<4).length),0,'every picture of the film is lit');
  assert.equal(await p.locator('.so-jump').count(),1);
  for(const page of [p,q,r]){assert.equal(await page.locator('.so-clear').count(),0,'no tick before reading');await page.finish();}
  const read=await open(1036,{read:true});assert.equal(await read.locator('.so-clear').count(),await read.locator('.sd-node').count(),'a tick on every stage once read');await read.finish();
}
// The stories beside a chapter are offered as the client does, and nothing of the client's rewards.
async function onward(){
  await Promise.all([[1001,[]],[1012,['pgr-30102','pgr-1013','pgr-8001']],[1021,['pgr-1022']],[1040,['pgr-1041']]].map(async([id,targets])=>{
    const p=await open(id);
    assert.deepEqual(await p.locator('.so-jump').evaluateAll(l=>l.map(b=>b.dataset.soJump)),targets);
    assert(!(await p.locator('.sd-screen').innerText()).includes('通关数量'));
    if(targets.length){const r=await p.locator('.so-jump').last().boundingBox();near(1920-r.x-r.width,60,'right edge');near(1080-r.y-r.height,38.5,'lower edge');}
    await p.finish();
  }));
  await Promise.all(['pgr-30102','pgr-1013','pgr-8001'].map(async(to,i)=>{
    const p=await open(1012),here=id=>p.waitForFunction(id=>location.pathname==='/book/'+id&&!!document.querySelector('.sd-original')===['pgr-1012','pgr-8001'].includes(id),id);
    await p.locator('.so-jump').nth(i).click();await here(to);await p.goBack();await here('pgr-1012');
    // The page's own way back never circles between the two maps.
    await p.locator('.so-jump').nth(i).click();await here(to);await p.locator('.gd-top button:visible').first().click();
    await p.waitForFunction(to=>location.pathname!=='/book/'+to,to);await p.finish();
  }));
}
// On a phone: everything within reach, nothing outside the screen, large enough upright.
async function phones(){
  await Promise.all([[844,390],[390,844],[768,1024]].flatMap(([width,height])=>[1001,1012,1021,1040].map(async id=>{
    const p=await open(id,{width,height,touch:true,read:true}),name=id+' '+width+'×'+height;
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' does not overflow');
    const boxes=await p.locator('.gd-top button:visible,.sd-group:visible,.sd-actions button:visible,.sd-achievements button:visible,.so-jump').evaluateAll(l=>l.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,b.textContent,b.matches('.so-jump')]}));
    for(const [l,t,r,b,text] of boxes)assert(l>=-1&&t>=-1&&r<=width+1&&b<=height+1,name+' '+text+' is on the screen');
    // The banners overlap by their faded left edges, as the client's do.
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(a[5]&&b[5])continue;assert(Math.min(a[2],b[2])-Math.max(a[0],b[0])<=3||Math.min(a[3],b[3])-Math.max(a[1],b[1])<=3,name+': '+a[4]+' lies on '+b[4]);}
    const v=await look(p);if(height>width)assert(v.nodes[0].h>=60,name+' stages can be pressed');
    assert(v.nodes[0].x>0&&v.nodes[0].x<width,name+' opens on the first stage');
    await p.evaluate(()=>{const r=document.querySelector('.sd-rail');r.scrollLeft=1e6});await p.waitForTimeout(150);
    const end=(await look(p)).nodes;assert(end.some(n=>n.x>0&&n.x<width),name+' ends on a stage');
    await p.locator('.sd-node').last().tap({position:{x:8,y:8}});await p.locator('.sd-detail').waitFor();await p.finish();
  })));
}
// Opened anew, a map begins at the first stage still to be read, and at the start when there is none or nothing was read.
async function goesOn(){
  await Promise.all([[1003,305],[1030,471],[1003,false],[1003,true]].map(async([id,read])=>{
    const p=await open(id,{read,width:390,height:844,touch:true}),name=id+' read '+read;await p.waitForTimeout(400);
    const v=await look(p),next=await p.locator('.sd-node').evaluateAll(l=>l.findIndex(n=>n.dataset.sdFinished!=='true'));
    const at=typeof read==='number'?next:0;if(typeof read==='number')assert(at>1,name+' has been begun');
    assert(v.nodes[at].x>0&&v.nodes[at].x<390,name+': stage '+(at+1)+' at '+v.nodes[at].x);if(!at)assert.equal(v.x,0,name);
    await p.finish();
  }));
}
// The stage with the focus is outlined light and dark, so that it shows on every map.
async function ring(){
  const p=await open(1003);await p.locator('.sd-rail').focus();await p.keyboard.press('ArrowRight');
  const line=await p.evaluate(()=>{const n=document.activeElement,c=getComputedStyle(n),i=getComputedStyle(n.querySelector('.so-chosen'));return [c.outlineStyle,i.borderTopColor,c.outlineColor,i.opacity,parseFloat(c.outlineWidth)+parseFloat(i.borderTopWidth)]});
  const light=c=>c.match(/\d+/g).slice(0,3).reduce((a,b)=>a+Number(b),0);
  assert.equal(line[0],'solid');assert.equal(line[3],'1');assert(line[4]<=3,'a thin line');assert(light(line[1])>450&&light(line[2])<120,'light and dark: '+line);await p.finish();
}
// Out of a story and back: the map stands where it was left, on the stage the story belongs to. The large picture on the page
// shrinks into that stage; in the novel or in an older browser the pages only fade.
async function comesBack(){
  const cases=[{shrinks:true},{shrinks:true,touch:true,width:390,height:844},{novel:true},{older:true}];
  await Promise.all([0,1].map(async()=>{for(let c;(c=cases.shift());){
    const name=JSON.stringify(c),p=await open(1003,{width:1280,height:800,...c});
    if(c.novel){await p.goto(url+'/movie/ZX00301BA?mode=novel');await p.locator('.sr-bar .pgr-back').waitFor();await p.goto(url+'/book/pgr-1003');await p.locator('.so-tile').first().waitFor();}
    if(c.older)await p.evaluate(()=>{Document.prototype.startViewTransition=undefined});
    const node=i=>p.locator('.sd-node').nth(i),chosen=()=>p.locator('.sd-node[aria-current]').getAttribute('data-sd-stage');
    await node(3).focus();await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');await p.locator('.sd-detail').waitFor();await still(p);
    const id=await node(4).getAttribute('data-sd-stage'),left=(await look(p)).x;assert(left>0);
    await p.locator('.sd-play').first().click();await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');
    if(c.novel){await p.locator('.sr-bar .pgr-back').waitFor();const before=p.url();await p.keyboard.press(']');await p.waitForFunction(before=>location.href!==before,before);}
    else await p.waitForFunction(()=>[...document.querySelectorAll('.rs-stage-art img')].some(i=>i.naturalWidth>=640&&i.checkVisibility({opacityProperty:true})));
    await p.evaluate(()=>{window.moved=[];(function look(){for(const a of document.documentElement.getAnimations({subtree:true}))moved.push(a.effect.pseudoElement||a.effect.target?.id);requestAnimationFrame(look)})()});
    if(c.novel)await p.locator('.sr-bar .pgr-back').click();else await p.goBack();
    await p.locator('.sd-node[aria-current]').waitFor();await p.waitForTimeout(900);await still(p);
    const now=await look(p),moved=await p.evaluate(()=>window.moved);
    assert.equal(moved.includes('::view-transition-group(pgr-picture)'),!!c.shrinks,name+' picture');
    assert(moved.includes(c.older?'pgr-home':'::view-transition-new(root)'),name+' fades');
    // Read on in the reader: the stage read last, not the one that was pressed.
    if(c.novel)assert.equal(await chosen(),await node(5).getAttribute('data-sd-stage'),name);
    else{assert.equal(await chosen(),id,name);near(now.x,left,name+' stays',2);}
    const spot=now.nodes.find(n=>n.id===(c.novel?'':id));if(spot)assert(spot.x>0&&spot.x<now.w,name+' in sight');
    assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('aria-current')),'location',name+' focus');
    assert.equal(await p.locator('.sd-detail').count(),0);
    // The arrow keys go on from there, and the mark goes with the next card.
    await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');await p.locator('.sd-detail').waitFor();assert.equal(await p.locator('.sd-node[aria-current]').count(),0);
    await p.finish();
  }}));
  // A story opened from a link has no map behind it: the way back opens the map of its chapter, with its stage marked.
  const p=await open(1003);await p.goto('about:blank');await p.goto(url+'/movie/ZX00301BA?mode=novel');await p.locator('.sr-bar .pgr-back').click();
  await p.locator('.gd-shell[data-view=stage] .so-tile').first().waitFor();await p.locator('.sd-node[aria-current=location]').waitFor();await p.finish();
}
// The same screen without the client's data, and another chapter with it.
async function fallback(){
  const p=await open(1001,{without:true});await p.waitForTimeout(500);assert.equal(await p.locator('.sd-original,.so-tile').count(),0);assert.equal(await p.locator('.sd-node .sd-caption').count(),12);
  await p.locator('.sd-node').first().click();await p.locator('.sd-detail').waitFor();await p.finish();
  const context=await browser.newContext({locale:'zh-CN'}),q=await context.newPage();await q.goto(url+'/book/pgr-1045');await q.locator('.sd-node').first().waitFor();await q.waitForTimeout(700);assert.equal(await q.locator('.sd-original').count(),0);await context.close();
}

(async()=>{
  const active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  url='http://127.0.0.1:'+server.address().port;
  const answer=await fetch(url+'/api/v1/stage-map-assets/maps.json');
  browser=await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
  const failed=[];
  try{
    assert.equal((await fetch(url+'/api/v1/stage-map-assets/other.txt')).status,404);
    maps=answer.status===200?await answer.json():null;
    if(!maps)console.log('No client maps on this computer: only the fallback is checked.');
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=(maps?[comesBack,goesOn,ring,phones,unlocked,onward,places,lettering,turns,extras,prologue,shared,behind,film,steps,dragged,chosen,names,fallback]:[fallback]).filter(run=>!only||only.includes(run.name));
    await Promise.all([0,1].map(async()=>{for(let run;(run=queue.shift());){const t=Date.now();try{await run();console.log('ok',run.name,Date.now()-t+'ms')}catch(e){failed.push(run.name);console.error('FAIL',run.name,e.message.slice(0,700),(e.stack.match(/test-map-original\.cjs:\d+/g)||[]).slice(0,3).join(' '))}}}));
  }finally{await browser.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));await active.close?.()}
  if(failed.length)process.exitCode=1;else console.log('Original maps: PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
