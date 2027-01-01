// node scripts/test-site-look.cjs
// 全站按键和阅读选项：顶上的按键不互相压住，活动和档案地图也能进小节列表，阅读选项改了马上生效并记住。
// PGR_TEST_ONLY=bars,tops,lists,options,saved 只跑一部分。
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
let url,browser;
const SHELL='#pgr-home:not([hidden]) .gd-shell';

async function visit({width=1280,height=720,touch=false}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),errors=[];
  const p=await context.newPage();await plain(p);p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  const at=view=>p.waitForFunction(([shell,view])=>document.querySelector(shell)?.dataset.view===view,[SHELL,view]);
  return {p,at,open:async(address,view)=>{await p.goto(url+address);await at(view);},close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
}
// 同一行里的按键谁也不压谁，也不出屏幕；竖着看时，每一行左右两边留的空一样宽。
async function bars(){
  const pages=[['/book/pgr-1001','stage'],['/book/pgr-1013','stage'],['/book/pgr-1021','stage'],['/book/pgr-1031','stage'],['/book/pgr-1040','stage'],['/book/pgr-1042','stage'],['/book/pgr-15004','side-map'],['/book/pgr-6003','archive-chapter'],['/?view=roles','roles'],['/','tree']];
  const sizes=[{width:1440,height:810},{width:1180,height:720},{width:768,height:1024,touch:true},{width:844,height:390,touch:true},{width:390,height:844,touch:true}];
  await Promise.all(sizes.map(async size=>{
    const v=await visit(size),wrong=[];
    for(const [address,view] of pages){
      await v.open(address,view);await v.p.locator('.gd-top button:visible,.lt-bar button:visible').first().waitFor();await v.p.waitForTimeout(400);
      const bad=await v.p.evaluate(()=>{
          const boxes=[...document.querySelectorAll('#pgr-home .gd-top button,#pgr-home .sd-groups .sd-group,#pgr-home .sd-actions button,#pgr-home .sd-achievements button,#pgr-home .gs-map-header select,#pgr-home .lt-bar button,#pgr-home .lt-bar a')]
            .filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>({name:(e.getAttribute('aria-label')||e.innerText||e.className).trim().slice(0,12),r:e.getBoundingClientRect()})).filter(b=>b.r.width>0);
          const out=boxes.filter(b=>b.r.left<-1||b.r.right>innerWidth+1||b.r.top<-1).map(b=>b.name+' 出屏幕');
          boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>{if(Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>1&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>1)out.push(a.name+' 压住 '+b.name);}));
          const title=document.querySelector('#pgr-home .sd-original .sd-heading h2')?.getBoundingClientRect(),hits=r=>r.width>0&&Math.min(r.right,title.right)-Math.max(r.left,title.left)>1&&Math.min(r.bottom,title.bottom)-Math.max(r.top,title.top)>2;
          if(title&&innerHeight>innerWidth&&[...document.querySelectorAll('#pgr-home .sd-group')].some(e=>hits(e.getBoundingClientRect())))out.push('进度压住标题');
          if(innerHeight>innerWidth)for(const row of ['.gd-top','.lt-bar','.sd-groups']){
            const r=[...document.querySelectorAll('#pgr-home '+row+' :is(button,a,.sd-group)')].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>e.getBoundingClientRect()).filter(b=>b.width>0);
            if(!r.length)continue;const left=Math.min(...r.map(b=>b.left)),right=innerWidth-Math.max(...r.map(b=>b.right));if(Math.abs(left-right)>2)out.push(row+' 左右不一样 '+Math.round(left)+'/'+Math.round(right));
          }
          return out;
        });
      if(bad.length)wrong.push(`${size.width} ${address}: ${bad.join('、')}`);
    }
    assert.deepEqual(wrong,[]);await v.close();
  }));
}
// 目录顶上那一排，字最长的英文和从世界地图进来（多一个返回键）时，在平板和窄窗口里也放得下。
async function tops(){
  const v=await visit({width:768,height:1024}),wrong=[];
  for(const address of ['/?lang=en','/book/pgr-1021?view=cover&lang=en&map='+encodeURIComponent('https://gray-raven-fan-club.github.io/pgr-story-map/map/')]){
    await v.open(address,'tree');if(address.includes('map='))await v.p.locator('.lt-map-back').waitFor();
    for(const width of [761,768,900,960,1023,1024]){
      await v.p.setViewportSize({width,height:1024});await v.p.waitForTimeout(250);
      wrong.push(...await v.p.evaluate(()=>{const keys=[...document.querySelectorAll('.lt-bar :is(button,a)')].filter(e=>e.checkVisibility()).map(e=>[e.getAttribute('aria-label')||e.innerText,e.getBoundingClientRect()]).sort((a,b)=>a[1].left-b[1].left);
        return keys.flatMap(([name,r],i)=>[...r.left<0||r.right>innerWidth?[innerWidth+' '+name+' 出屏幕']:[],...i&&r.left<keys[i-1][1].right-1?[innerWidth+' '+name+' 压住 '+keys[i-1][0]]:[]]);}));
    }
  }
  assert.deepEqual(wrong,[]);await v.close();
}
// 活动和档案的地图也从顶上进同一张小节列表，不再有“回顾列表”。
async function lists(){
  await Promise.all([['pgr-15004','side-map'],['pgr-6003','archive-chapter']].map(async([id,view])=>{
    const v=await visit();await v.open('/book/'+id,view);
    assert.equal(await v.p.locator('[data-side=map-archive]:visible').count(),0);
    await v.p.locator('.gd-tools [data-gd=stage-list]').click();await v.at('section');
    assert.equal(await v.p.locator(SHELL+' [data-gd=back]').getAttribute('aria-label'),'返回地图');
    await v.p.waitForFunction(()=>/url/.test(document.querySelector('.gd-panel-title').style.getPropertyValue('--gd-cover')),null,{timeout:3000}).catch(()=>assert.fail(id+' 没有封面'));
    await v.p.reload();await v.at('section');
    await v.p.locator('.gd-section-list [data-gd=section]').nth(1).click();await v.p.locator('.sr-page').waitFor();await v.p.goBack();await v.at('section');
    await v.p.locator(SHELL+' [data-gd=back]').click();await v.at(view);await v.close();
  }));
}
const gear='.vn-client-actions button[title="设置"]:visible,.sr-gear:visible';
const read=async(v,address)=>{await v.p.goto(url+address);await v.p.locator('.sr-page').waitFor();await v.p.waitForFunction(()=>document.body.dataset.pgrView==='reader');await v.p.locator(gear).first().waitFor();};
// 动作和设置都在，改了马上生效并记住，关掉以后焦点回到原来的键；三种屏幕上都不出界、不盖住正在读的那句；手机横着看小说时浮在正文上，正文的宽和排行不变。
async function options(){
  const screens=[{},{width:844,height:390,touch:true},{width:390,height:844,touch:true}];
  await Promise.all(['novel','theater'].map(async mode=>{
    for(const screen of screens){
      if(mode==='theater'&&screen.width===390)continue;
      const v=await visit(screen),{p}=v,name=mode+' '+(screen.width||1280),box=p.locator('.sr-drawer[data-options]');
      const press=name=>box.getByRole('button',{name,exact:true}).click(),part=name=>box.locator('.so-tabs').getByRole('button',{name,exact:true}).click();
      const floats=mode==='novel'&&screen.width===844,paper=()=>p.evaluate(()=>{const e=document.querySelector('.sr-content'),t=document.querySelector('.sr-book [aria-current=true]').getBoundingClientRect();return [e.clientWidth,Math.round(t.width),Math.round(t.height)];});
      const show=async()=>{await p.locator(gear).first().press('Enter');await box.waitFor();};
      await read(v,mode==='novel'?'/movie/ZX00101BA?mode=novel&line=a5':'/movie/ZX07125EA?line=a396&mode=theater');if(floats)await p.locator('.sr-book [aria-current=true]').waitFor();const wide=floats&&await paper();await show();
      const names=await box.locator('.so-actions button span').allInnerTexts();
      for(const each of mode==='novel'?['本章目录','查找','书签与最近','全屏','从头读']:['换成小说','本章目录','查找','书签与最近','上一句','暂停演出','全屏','从头读'])assert(names.includes(each),name+' 少了 '+each);
      for(const each of ['常用','文字','画面','声音','关于']){
        await part(each);
        const wrong=await box.evaluate(node=>{const out=[],b=node.getBoundingClientRect();if(b.left<-1||b.right>innerWidth+1||b.top<-1||b.bottom>innerHeight+1)out.push('出屏幕');
          for(const e of node.querySelectorAll('.so-tabs,.so-body,.so-row,.so-body button')){if(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX!=='visible')out.push(e.className+' 放不下');}
          for(const e of node.querySelectorAll('.so button,.so summary,.sr-close')){const r=e.getBoundingClientRect();if(r.width&&Math.min(r.width,r.height)<30)out.push((e.ariaLabel||e.innerText)+' 太小 '+Math.round(r.width)+'×'+Math.round(r.height));}
          return out;});
        assert.deepEqual(wrong,[],name+' '+each);
        const line=await p.locator(mode==='novel'?'.sr-book [aria-current=true]':'.rs-stage-dialogue').first().boundingBox(),b=await box.boundingBox();
        if(floats)assert.deepEqual(await paper(),wide,name+' '+each+' 正文被挤窄了');
        else if(mode==='novel'&&screen.width===390); // 从顶上落下来，允许盖住
        // 电脑和横着的手机上是右边的小窗口（“细线”的摆法），会盖住靠右的一截，前一半要露着
        else if(screen.width!==390)assert(line&&b.x-line.x>=line.width*.5,name+' '+each+' 盖住了前一半 '+JSON.stringify([line,b]));
        else assert(line&&(line.x+line.width<=b.x+1||line.y>=b.y+b.height-1||line.y+Math.min(line.height,40)<=b.y+1),name+' '+each+' 盖住了正在读的那句 '+JSON.stringify([line,b]));
      }
      // 语言的两行同一种排法：够宽时名字在左、选项在右；放不下时两行一起把名字放到上面
      await part('语言');const rows=await box.evaluate(node=>[...node.querySelectorAll('.so-language .so-row')].map(row=>{const r=e=>e.getBoundingClientRect(),a=r(row.querySelector('.so-label')),b=r(row.querySelector('.so-pick'));if(b.right>r(row).right+1)return '出行 '+row.innerText;return a.right<=b.left+1&&Math.abs(a.top+a.height/2-b.top-b.height/2)<3?'一行':a.bottom<=b.top+1?'上下':'乱了 '+row.innerText;}));
      assert(rows.length===2&&new Set(rows).size===1&&/^(一行|上下)$/.test(rows[0]),name+' 语言两行的排法 '+rows.join('、'));
      await part('文字');const size=()=>box.getByLabel('当前字号').innerText(),was=+await size();
      await press('增大字号');assert.equal(+await size(),was+2);
      await part('声音');const music=box.getByRole('slider',{name:'音乐'});
      if(!await music.isVisible())await box.getByRole('switch',{name:'开启声音'}).click();
      await music.fill('35');assert.equal(await music.inputValue(),'35');
      await part('画面');
      if(mode==='novel'){const key=box.getByRole('switch',{name:'连续阅读'});await key.click();assert.equal(await key.getAttribute('aria-checked'),'true');await key.click();}
      else{await press('原比例');assert.equal(await box.getByRole('button',{name:'原比例',exact:true}).getAttribute('aria-pressed'),'true');await press('铺满');}
      await part('关于');assert.match(await box.locator('.so-about').innerText(),/731668751[^]*灰鸦同好会[^]*小圆[^]*本站开发/);
      assert.equal(await box.locator('.so-about a[href="https://github.com/madoka-chann/pgr-story-reader"]').getAttribute('target'),'_blank');
      // 往里一层再回来
      await part('声音');await box.getByRole('button',{name:/^配音来源/}).click();await p.locator('.sr-pack').first().waitFor();
      await p.getByRole('button',{name:/返回阅读选项/}).click();await box.waitFor();
      await p.keyboard.press('Escape');await box.waitFor({state:'detached'});
      await p.waitForFunction(gear=>document.activeElement?.matches(gear.replaceAll(':visible','')),gear).catch(async()=>assert.fail(name+' 焦点在 '+await p.evaluate(()=>document.activeElement.outerHTML.slice(0,90))));
      await p.reload();await p.locator(gear).first().waitFor();await show();await part('文字');assert.equal(+await size(),was+2,'字号记住了');await press('减小字号');await p.keyboard.press('Escape');
      if(mode==='novel'){await p.locator('button[aria-label="字号与纸色"]').click();await box.waitFor();assert.equal(await box.locator('.so-tabs [aria-pressed=true]').innerText(),'文字');
        await press('夜间');await p.waitForFunction(()=>/night/.test(JSON.stringify(localStorage))).catch(()=>assert.fail('纸色没有记住'));}
      await v.close();
    }
  }));
}

// 早先存过“动态效果”和“随文场景”的读者：照常打开，别的设置一样不少，没存过的倍速补成 1 倍，改一项再存时旧的那两格就没了。
async function saved(){
  // 旧的一份只读，改过的存在后面加了 :1044 的那一份。
  const key='pgr:story:v1:type',now=key+':1044',old={size:22,high:true,pronoun:'她',paper:'night',day:'rice',color:'#ede5d3',font:'kai',spacing:1,leading:2.1,gap:1.5,margin:8,look:'text',art:true,continuous:false,framing:'wide',speed:50,actorInfo:true};
  await Promise.all(['reduced','light'].map(async motion=>{
    const v=await visit(),{p}=v,box=p.locator('.sr-drawer[data-options]');
    await p.addInitScript(([key,value])=>{if(!localStorage.getItem(key))localStorage.setItem(key,value);},[key,JSON.stringify({...old,motion,mini:true})]);
    await read(v,'/movie/ZX00101BA?mode=novel&line=a5');await p.locator(gear).first().press('Enter');await box.waitFor();
    for(const each of ['常用','文字','画面','声音','关于']){await box.locator('.so-tabs').getByRole('button',{name:each,exact:true}).click();assert.doesNotMatch(await box.innerText(),/动态效果|减少动态|随文场景/,each);}
    assert.equal(await p.locator('.sr-book-mini,[data-illustrated]').count(),0);
    await box.locator('.so-tabs').getByRole('button',{name:'文字',exact:true}).click();assert.equal(await box.getByLabel('当前字号').innerText(),'22');
    await box.getByRole('button',{name:'增大字号',exact:true}).click();await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.size===24,now);
    assert.deepEqual(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),now),{...old,size:24,indent:false,autoRate:1,autoChoose:false,upright:'wide'},motion);
    await v.close();
  }));
}

(async()=>{
  const release=process.env.PGR_TEST_RELEASE||resolveRelease(),active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio']});
  try{
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[bars,tops,options,saved,lists].filter(run=>!only||only.includes(run.name));
    await Promise.all([1,2].map(async()=>{
      for(let run;run=queue.shift();)try{await run();console.log('ok',run.name);}
      catch(e){process.exitCode=1;console.error('FAIL',run.name,String(e.message||e).slice(0,1500),String(e.stack).match(/test-site-look\.cjs:\d+/g)?.slice(0,3).join(' '));}
    }));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
