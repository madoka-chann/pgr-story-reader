// node scripts/test-back.cjs
// The ways back between the directory, the maps, the section lists, the character stories and the reading page.
// Only a loopback server is used. PGR_TEST_ONLY=direct,lists,... runs a part.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
let url,browser;

const VIEWS='#pgr-home:not([hidden]) .gd-shell';
async function visit({width=1280,height=720,touch=false}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  const at=async(view,path)=>{
    await p.waitForFunction(([shell,view,path])=>document.querySelector(shell)?.dataset.view===view&&(!path||location.pathname+location.search===path),[VIEWS,view,path]).catch(async()=>{
      assert.fail(`${view} ${path||''} expected, at ${await p.evaluate(s=>document.querySelector(s)?.dataset.view+' '+location.pathname+location.search,VIEWS)}`);});
    if(view==='tree')await p.locator('.lt-root').waitFor();
  };
  // The page a way back names is the page it leads to.
  const says=async name=>assert.equal(await p.locator(VIEWS+' [data-gd=back]').getAttribute('aria-label'),name);
  const ways={button:()=>p.locator('.gd-top [data-gd=back]:visible,.vn-client-actions .pgr-back:visible,.sr-bar .pgr-back:visible').first().click(),
    escape:()=>p.keyboard.press('Escape'),browser:()=>p.goBack({waitUntil:'commit'})};
  const read=async mode=>{await p.locator(`.sr-page[data-mode="${mode}"]`).waitFor();await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');};
  const list=()=>p.locator('.gd-tools [data-gd=stage-list]').click();
  const open=async(address,view)=>{await p.goto(url+address);await at(view);};
  const scroll=()=>p.locator('.gd-panel').evaluate(e=>e.scrollTop);
  // 各节的简介晚一点才到，列表变高以后才滚得到位。
  const settled=()=>p.waitForFunction(()=>{const height=document.querySelector('.gd-panel').scrollHeight;const same=window.__height===height;window.__still=same?(window.__still||0)+1:0;window.__height=height;return window.__still>5;},null,{polling:50});
  // Presses a row far down the list and tells where the list stood.
  const press=async n=>{
    await settled();
    const row=p.locator('.gd-section-list [data-gd=section]').nth(n);
    await row.evaluate(e=>e.scrollIntoView({block:'center'}));
    const kept={top:await scroll(),id:await row.getAttribute('data-gd-section')};assert(kept.top>100,'a long list');
    await row.click();return kept;
  };
  const stands=async kept=>{
    await p.waitForFunction(id=>document.activeElement?.dataset.gdSection===id,kept.id).catch(async()=>assert.fail('the focus is on '+await p.evaluate(()=>document.activeElement.outerHTML.slice(0,90))));
    await scrolled(kept.top);
  };
  // The texts of the sections arrive a moment after the list, which only then is as long as before.
  const scrolled=async top=>{await p.waitForFunction(top=>Math.abs(document.querySelector('.gd-panel').scrollTop-top)<=2,top).catch(async()=>assert.fail(`the list stands at ${await scroll()}, not ${top}`));};
  const close=async()=>{await context.close();assert.deepEqual(errors,[]);};
  return {p,at,says,ways,read,list,open,settled,scrolled,press,stands,close};
}

// A story opened from a link: back leads up, one page at a time, and never to a list nobody asked for.
async function direct(){
  await Promise.all([['ZX07125EA?line=a396&mode=theater','immersive','button','stage','/book/pgr-1044'],['ZX00101BA?mode=novel','novel','escape','stage','/book/pgr-1001'],
    ['JS00403BA?mode=novel','novel','button','side-map','/book/pgr-15004']].map(async([movie,mode,way,view,path])=>{
    const v=await visit();await v.p.goto(url+'/movie/'+movie);await v.read(mode);
    const length=await v.p.evaluate(()=>history.length);
    await v.ways[way]();await v.at(view,path);await v.says('返回目录');
    await v.p.reload();await v.at(view,path);
    await v.ways[way]();await v.at('tree','/');
    assert.equal(await v.p.evaluate(()=>history.length),length,'going up adds nothing to the history');
    await v.close();
  }));
  // A list opened from a link has its map above it, and the directory above that.
  const v=await visit();await v.open('/book/pgr-1001?view=section','section');await v.says('返回地图');
  await v.ways.button();await v.at('stage','/book/pgr-1001');await v.says('返回目录');
  await v.ways.escape();await v.at('tree','/');await v.close();
}
// Map, list, story and back, by every way back and after a refresh. The list stands where it was left.
async function lists(){
  await Promise.all([[1001,'button',9],[1042,'escape',8],[1013,'browser',12]].map(async([id,way,n])=>{
    const v=await visit(),book='/book/pgr-'+id;
    await v.open(book,'stage');await v.list();await v.at('section',book+'?view=section');await v.says('返回地图');
    const kept=await v.press(n);await v.read('immersive');
    if(way==='button'){await v.p.reload();await v.read('immersive');}
    await v.ways[way]();await v.at('section',book+'?view=section');await v.says('返回地图');await v.stands(kept);
    await v.p.waitForTimeout(250);await v.p.reload();await v.at('section');await v.stands(kept);
    await v.ways[way]();await v.at('stage',book);
    await v.p.goForward();await v.at('section');await v.stands(kept);
    await v.ways.button();await v.at('stage',book);await v.close();
  }));
}
// Other pages opened from a list or a map lead back to it and say so.
async function aside(){
  const v=await visit();
  await v.open('/book/pgr-1001','stage');await v.list();await v.at('section');
  await v.settled();const down=await v.p.locator('.gd-panel').evaluate(e=>{e.scrollTop=400;return e.scrollTop});assert(down>200,'a long list');
  await v.p.locator('[data-gd=roles]').click();await v.at('roles');await v.says('返回小节列表');
  await v.p.reload();await v.at('roles');await v.says('返回小节列表');
  await v.ways.button();await v.at('section');await v.scrolled(down);
  for(const id of ['search','favorites']){
    await v.p.locator(`[data-gd=${id}]`).click();await v.p.locator(id==='search'?'.sfd[open]':'pgr-dialog[open],dialog[open]').first().waitFor().catch(()=>assert.fail(id+' does not open'));
    await v.p.keyboard.press('Escape');await v.p.waitForFunction(id=>document.activeElement.dataset.gd===id,id);
    await v.at('section');await v.scrolled(down);
  }
  await v.ways.escape();await v.at('stage');await v.p.locator('[data-gd=roles]').click();await v.at('roles');await v.says('返回地图');
  await v.ways.escape();await v.at('stage');await v.close();
  // The list of a side map, and the original stage of a section.
  const s=await visit();
  await s.open('/book/pgr-15004','side-map');await s.p.locator('.gd-tools [data-gd=stage-list]').click();await s.at('section');await s.says('返回地图');
  await s.p.locator('.gd-section-list [data-gd=section]').nth(3).click();await s.read('immersive');await s.ways.button();await s.at('section');
  assert.equal(await s.p.evaluate(()=>[...document.querySelectorAll('.gd-section-list [data-gd=section]')].indexOf(document.activeElement)),3);
  await s.p.reload();await s.at('section');await s.says('返回地图');await s.ways.button();await s.at('side-map','/book/pgr-15004');
  await s.open('/book/stg-229?view=section','section');await s.says('返回目录');
  await s.p.locator('[data-gd=origin-stage]').first().click();await s.at('stage');await s.says('返回小节列表');
  await s.p.locator('.sd-detail').waitFor();await s.ways.escape();await s.p.locator('.sd-detail').waitFor({state:'detached'});
  await s.ways.button();await s.at('section','/book/stg-229?view=section');
  await s.p.waitForFunction(()=>document.activeElement?.dataset.gd==='origin-stage');await s.close();
}
// One character's stories are a page of their own.
async function roles(){
  const v=await visit();await v.open('/?view=roles','roles');await v.says('返回目录');
  const tile=v.p.locator('.gr-open-role').nth(14);await tile.scrollIntoViewIfNeeded();
  const id=await tile.getAttribute('data-gr-role'),top=await v.p.locator('.gr-grid').evaluate(e=>e.scrollTop);assert(top>50);
  await tile.click();await v.p.locator('.gr-detail').waitFor();await v.says('返回角色剧情');
  await v.p.locator('.gr-story-button:enabled').last().click();await v.p.waitForFunction(s=>document.querySelector(s).dataset.view!=='roles',VIEWS);await v.says('返回角色剧情');
  const story=()=>v.p.waitForFunction(()=>document.activeElement?.dataset.grStory);
  await v.p.reload();await v.ways.button();await v.at('roles');await v.p.locator('.gr-detail').waitFor();await story();
  await v.p.reload();await v.p.locator('.gr-detail').waitFor();await v.says('返回角色剧情');
  await v.ways.browser();await v.p.locator('.gr-grid').waitFor();await v.says('返回目录');
  await v.p.waitForFunction(id=>document.activeElement?.dataset.grRole===id,id);
  assert(Math.abs(await v.p.locator('.gr-grid').evaluate(e=>e.scrollTop)-top)<=2);
  await v.ways.button();await v.at('tree','/');await v.close();
}
// “Home 主界面” is written on every map, so the key works on every map. It leads to the directory as it was left.
async function homeKey(){
  await Promise.all([['pgr-1042','stage'],['pgr-15004','side-map'],['pgr-6003','archive-chapter']].map(async([id,view])=>{
    const v=await visit();await v.open('/book/'+id,view);await v.p.keyboard.press('Home');await v.at('tree','/');
    await v.ways.browser();await v.at(view,'/book/'+id);await v.ways.button();await v.at('tree','/');await v.close();
  }));
  const v=await visit();await v.open('/','tree');
  await v.p.locator('.lt-search-open').click();await v.p.locator('.sfd-input').fill('歧海循光');await v.p.locator('.sfd-item[data-key^="n:"]').filter({hasText:'歧海循光'}).first().click();
  await v.p.waitForFunction(()=>/歧海循光/.test(document.querySelector('.lt-head h3')?.innerText));await v.p.waitForTimeout(700);
  await v.p.locator('.lt-current').click();await v.at('stage','/book/pgr-1042');await v.list();await v.at('section');
  await v.p.reload();await v.at('section');await v.ways.button();await v.at('stage');await v.p.keyboard.press('Home');await v.at('tree','/');
  assert.match(await v.p.locator('.lt-head h3').innerText(),/歧海循光/,'the directory stands at the chapter that was opened');
  await v.close();
}
// The stories of one map are no steps of their own: however often they were changed, one press leaves the map.
async function groups(){
  const settle=(v,name)=>v.p.waitForFunction(name=>document.querySelector('.sd-group[aria-pressed=true] .sd-name')?.textContent===name,name);
  const pick=async(v,name)=>{await v.p.locator('.sd-group',{hasText:name}).click();await settle(v,name);};
  await Promise.all([['button',{width:390,height:844,touch:true}],['browser',{width:390,height:844,touch:true}],['button',{width:844,height:390,touch:true}],['escape',{}]].map(async([way,size])=>{
    const v=await visit(size);
    // From the directory, so that there is a page behind the map.
    const enter=async id=>{
      await v.open('/book/pgr-'+id+'?view=cover','tree');await v.p.waitForTimeout(700);
      await v.p.locator('.lt-current').evaluate(e=>e.click());await v.at('stage','/book/pgr-'+id);return v.p.evaluate(()=>history.length);
    };
    let length=await enter(1002);
    for(const name of ['隐藏剧情','普通剧情','隐藏剧情'])await pick(v,name);
    assert.equal(await v.p.evaluate(()=>history.length),length,'changing the story adds nothing to the history');
    assert.equal(new URL(v.p.url()).pathname,'/book/pgr-2002');await v.says('返回目录');
    await v.p.reload();await v.at('stage','/book/pgr-2002');await settle(v,'隐藏剧情');
    await v.ways[way]();await v.at('tree');
    // “补充剧情” opens over the map. The key and the browser leave at once, Escape closes the panel first.
    length=await enter(1010);const panel=v.p.locator('.sd-extras');
    await pick(v,'隐藏剧情');await v.p.locator('[data-sd-extra]').click();await panel.waitFor();
    assert.equal(await v.p.evaluate(()=>history.length),length);
    if(way==='escape'){await v.ways.escape();await panel.waitFor({state:'detached'});await v.at('stage','/book/pgr-1010');}
    await v.ways[way]();await v.at('tree');await v.close();
  }));
  // The neighbouring chapter of an archive map.
  const a=await visit();await a.open('/book/pgr-6003','archive-chapter');const length=await a.p.evaluate(()=>history.length);
  await a.p.locator('[data-archive-control=BtnRight]').click();await a.p.waitForFunction(()=>location.pathname!=='/book/pgr-6003');
  await a.p.locator('[data-archive-control=BtnRight]').click();
  assert.equal(await a.p.evaluate(()=>history.length),length);await a.ways.escape();await a.at('tree','/');await a.close();
}
async function phones(){
  await Promise.all([[844,390],[390,844]].map(async([width,height])=>{
    const v=await visit({width,height,touch:true});await v.open('/book/pgr-1042','stage');
    await v.p.locator('.gd-tools [data-gd=stage-list]').tap();await v.at('section');
    const kept=await v.press(6);await v.read('immersive');await v.p.goBack();await v.at('section');await v.stands(kept);
    await v.p.locator('.gd-top [data-gd=back]').tap();await v.at('stage','/book/pgr-1042');await v.close();
  }));
}

(async()=>{
  const release=process.env.PGR_TEST_RELEASE||resolveRelease(),active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge'});
  try{
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[direct,lists,aside,roles,homeKey,groups,phones].filter(run=>!only||only.includes(run.name));
    await Promise.all([1,2].map(async()=>{
      for(let run;run=queue.shift();)try{await run();console.log('ok',run.name);}
      catch(e){process.exitCode=1;console.error('FAIL',run.name,String(e.message||e).split('\n')[0],String(e.stack).match(/test-back\.cjs:\d+/g)?.slice(0,3).join(' '));}
    }));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
