// node scripts/test-site-news.cjs [截图目录]
// 公告：每次进来弹一次，刷新、换页不再弹；看剧情时不打断；第一次来先看指南；菜单里能翻看，没看过的有红点。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {resolveRelease}=require('./release.cjs'),{openRelease}=require('./site-server.cjs'),{buildReader}=require('./assemble.cjs');
const {realDay}=require('./repo-rules.cjs');
const NEWS=require('../engine/i18n/site-news.json'),LANGS=['zh','tw','ja','ko','en'];
const UPDATES=require('../engine/i18n/site-updates.json'),KINDS=['new','better','fixed'];
// 平时没有更新记录，用这份假的查“最近更新”。
const LONG={zh:'这是一句用来试排版的更新说明，长度和平时写的差不多。',tw:'這是一句用來試排版的更新說明，長度和平時寫的差不多。',ja:'これはレイアウトを確かめるための文です。普段の更新のお知らせと同じくらいの長さです。',ko:'이것은 화면 배치를 확인하기 위한 문장이며, 평소 업데이트 안내와 길이가 비슷합니다.',en:'This sentence is here to test the layout and is about as long as a usual update note.'};
const SAMPLE=[{date:'2027-02-03',new:[LONG,LONG],better:[LONG],fixed:[LONG]},{date:'2027-01-02',fixed:[LONG]}];
const out=path.resolve(process.argv[2]||'reports/site-news');
const NOVEL='/movie/ZX00101BA?mode=novel',STAGE='/movie/ZX07125EA?line=a396&mode=theater';

function contents(){
  for(const list of [UPDATES,SAMPLE])list.forEach((day,i)=>{
    assert(realDay(day.date),day.date);assert(!i||day.date<list[i-1].date,day.date+'：新的放前面，一天只写一条');
    assert(Object.keys(day).every(key=>['date',...KINDS].includes(key)),day.date+' 有不认识的类别');
    const lines=KINDS.flatMap(kind=>day[kind]||[]);assert(lines.length,day.date+' 一句也没写');
    for(const line of lines)for(const lang of LANGS)assert(line[lang],day.date+' 缺 '+lang+'：'+line.zh);
  });
  assert.equal(new Set(NEWS.map(item=>item.id)).size,NEWS.length,'公告编号重复');
  for(const item of NEWS){
    assert(realDay(item.date),item.id);
    for(const words of [item.title,item.text].filter(Boolean))for(const lang of LANGS)assert(words[lang],item.id+' 缺 '+lang);
    for(const {name,url,copy} of item.links||[]){assert(name.zh,item.id);if(copy)assert.match(copy,/^\d+$/,item.id);else assert.match(url,/^https:\/\//,item.id);}
  }
  assert.deepEqual(NEWS.map(item=>item.date),NEWS.map(item=>item.date).toSorted().reverse(),'新的放前面');
}

async function main(){
  contents();fs.mkdirSync(out,{recursive:true});
  const active=await openRelease(resolveRelease(),await buildReader()),server=active.server().listen(0,'127.0.0.1');
  await new Promise(done=>server.once('listening',done));
  const url='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
  // 更新记录打在程序里。测试各用各的，不看文件里现在写了什么。
  const MARK=/var site_updates_default = \[[^]*?\];(?=\n\n  \/\/ engine)/,page=await (await fetch(url+'/')).text();
  let program;for(const [,src] of page.matchAll(/src="([^"]+\.js)"/g)){const at=new URL(src,url+'/'),text=await (await fetch(at)).text();if(MARK.test(text)){program={src:at.pathname,text};break;}}
  assert(program,'没找到更新记录在哪个程序里');
  const box=p=>p.locator('dialog.pgr-news[open]'),gone=p=>p.locator('dialog.pgr-news').waitFor({state:'detached'});
  const pops=p=>box(p).waitFor({timeout:20000}),dot=p=>p.locator('.lt-menu-open[data-news]').count();
  const calm=async(p,why)=>{await p.waitForTimeout(3000);assert.equal(await box(p).count(),0,why);};
  async function visit({updates=[],greeted=true,width=1280,height=720,touch=false,...options}={}){
    const context=await browser.newContext({locale:'zh-CN',viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block',...options}),errors=[];
    await context.route(to=>to.pathname===program.src,route=>route.fulfill({contentType:'text/javascript; charset=utf-8',body:program.text.replace(MARK,()=>'var site_updates_default = '+JSON.stringify(updates)+';')}));
    if(greeted)await context.addInitScript(()=>{try{localStorage.setItem('pgr-directory-greeted','1');localStorage.setItem('pgr-tour','1')}catch{}});
    // 电脑上浏览器给了安装机会才提醒安装。
    await context.addInitScript(()=>addEventListener('load',()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.asked=(window.asked||0)+1;};e.userChoice=Promise.resolve({outcome:'dismissed'});dispatchEvent(e);}));
    context.on('page',p=>p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400))));
    const p=await context.newPage();p.setDefaultTimeout(15000);
    return {p,context,close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
  }
  // 装成 2023 年春天以前的手机浏览器内核：没有 popover，不认嵌套样式和 rgb(from …)，也不会按中文写日期。
  async function old(context){
    await context.addInitScript(()=>{
      for(const name of ['popover','showPopover','hidePopover','togglePopover'])delete HTMLElement.prototype[name];
      const supports=CSS.supports.bind(CSS);CSS.supports=(...of)=>!/&|from/.test(of.join())&&supports(...of);
      for(const of of [Document,Element])for(const name of ['querySelector','querySelectorAll','matches']){const real=of.prototype[name];if(real)of.prototype[name]=function(css){if(/:popover-open/.test(css))throw new DOMException(css,'SyntaxError');return real.call(this,css);};}
      Date.prototype.toLocaleDateString=function(){return this.getFullYear()+' M'+(this.getMonth()+1)+' '+this.getDate();};
    });
    const plain=css=>css.replace(/@supports not \(color:rgb\(from[^{]*\{/g,'@supports (color:red){').replaceAll('rgb(from','none(from').replace(/(^|[\s{};,(])&(?=[\s:[.])/g,'$1%');
    await context.route(to=>/\.css$/.test(to.pathname),async route=>{const got=await route.fetch();await route.fulfill({response:got,body:plain(await got.text())});});
    await context.route(to=>to.origin===url&&/^\/$|^\/movie\//.test(to.pathname),async route=>{const got=await route.fetch();await route.fulfill({response:got,body:(await got.text()).replace(/<style[^]*?<\/style>/g,plain)});});
  }
  const runs={
    async 旧浏览器也关得掉(){
      const v=await visit({width:390,height:844,touch:true,updates:UPDATES});await old(v.context);const {p}=v;await p.goto(url+'/');await pops(p);await p.waitForTimeout(500);
      await p.screenshot({path:path.join(out,'old.png')});
      const ink=await box(p).evaluate(node=>getComputedStyle(node).backgroundColor),day=await box(p).locator('time').innerText();
      const board=async()=>{await p.locator('.lt-menu-open').click();await p.locator('[data-gd=news]').click();await pops(p);};
      const left=async why=>{await p.waitForTimeout(600);assert.equal(await p.locator('dialog.pgr-news').count(),0,why+'关不掉');};
      await box(p).locator('.pn-copy').click();await p.locator('.pgr-notice').waitFor();await p.waitForTimeout(400);assert(await box(p).locator('.pgr-notice').count(),'提示条在公告后面');await p.screenshot({path:path.join(out,'old-copy.png')});await p.locator('.pgr-notice').waitFor({state:'detached',timeout:8000});
      await box(p).locator('.pn-close').click();await left('叉');await p.screenshot({path:path.join(out,'old-closed.png')});
      await board();await box(p).locator('.pn-main').click();await left('知道了');
      await board();await p.mouse.click(195,20);await left('点空白');
      assert.match(ink,/^rgb\(/,'底是透的 '+ink);assert.equal(day,'2026年12月27日');
      // 目录里别的弹窗走同一段收起。
      await p.locator('.lt-menu-open').click();await p.locator('[data-gd=about]').click();await p.locator('dialog.lt-page[open]').waitFor();await p.waitForTimeout(400);
      await p.screenshot({path:path.join(out,'old-about.png')});await p.keyboard.press('Escape');await p.waitForTimeout(600);assert.equal(await p.locator('dialog.lt-page').count(),0,'关于关不掉');
      // 换语言时盖一下，换完要揭开。
      await p.evaluate(()=>{window.PGRText.choose('en');}).catch(()=>{});await p.waitForFunction(()=>window.PGRText?.lang==='en'&&document.querySelector('.lt-current'));await p.locator('.pgr-language-veil').waitFor({state:'detached'});await v.close();
    },
    async 每次进来弹一次(){
      const v=await visit(),{p}=v;await p.goto(url+'/');await pops(p);
      assert.deepEqual(await box(p).locator('.pn-links a').evaluateAll(all=>all.map(a=>[a.innerText.trim(),a.href,a.target,a.rel])),NEWS[0].links.filter(link=>link.url).map(({name,url})=>[name.zh,url,'_blank','noopener']));
      assert((await box(p).innerText()).includes(NEWS[0].text.zh));
      assert.equal(await box(p).locator('.pn-more').count(),0,'没有更新记录时不出现“最近更新”');
      // 焦点出不去；Esc 关掉，后面的目录不动。
      for(let i=0;i<12;i++){await p.keyboard.press('Tab');assert(await p.evaluate(()=>document.activeElement===document.body||!!document.activeElement.closest('.pgr-news')),'焦点跑出去了');}
      await p.keyboard.press('Escape');await gone(p);assert(await p.locator('.lt-root').isVisible());assert.equal(await dot(p),0,'没有更新记录，看过公告就没有红点');
      await p.reload();await p.locator('.lt-current').waitFor();await calm(p,'刷新又弹了');
      await p.goto(url+NOVEL);await p.locator('.sr-page[data-mode=novel]').waitFor();await calm(p,'换页又弹了');
      // 站内链接开的新标签页是同一次。
      const [next]=await Promise.all([v.context.waitForEvent('page'),p.evaluate(()=>{const a=Object.assign(document.createElement('a'),{href:'/',target:'_blank',rel:'noopener'});document.body.append(a);a.click();})]);
      await next.locator('.lt-current').waitFor();await calm(next,'站内开新标签页又弹了');await next.close();
      // 关掉标签页再进来。点框外面关。
      await p.close();const again=await v.context.newPage();await again.goto(url+'/');await pops(again);
      await again.mouse.click(10,400);await gone(again);await v.close();
    },
    async 点一下复制群号(){
      const v=await visit({permissions:['clipboard-read','clipboard-write']}),{p}=v,group=NEWS[0].links.find(link=>link.copy);await p.goto(url+'/');await pops(p);
      const said=text=>p.locator('.pgr-notice',{hasText:text}).waitFor(),button=box(p).locator('.pn-copy');
      assert.deepEqual((await button.innerText()).split(/\s*\n\s*/),[group.name.zh,group.copy]);await button.click();await said('群号 '+group.copy+' 已复制。');
      assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),group.copy);await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'copy.png')});
      assert(await p.locator('.pgr-notices').evaluate(box=>box.matches(':popover-open')),'提示被公告盖住');
      await p.evaluate(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error('no'));});await button.click();await said('没能复制，请手动输入群号 '+group.copy+'。');assert.equal(await box(p).count(),1);await v.close();
    },
    async 真写的更新记录(){
      if(!UPDATES.length)return;
      for(const lang of LANGS){const v=await visit({width:390,height:844,touch:true,deviceScaleFactor:2,updates:UPDATES}),{p}=v;await p.goto(url+'/?lang='+lang);await pops(p);await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'real-'+lang+'.png')});await p.locator('.pn-more').click();await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'log-'+lang+'.png')});for(const line of KINDS.flatMap(kind=>UPDATES[0][kind]||[]))assert((await box(p).innerText()).includes(line[lang]),line[lang]);await v.close();}
    },
    async 收起的动作还在(){
      const v=await visit(),{p}=v;await p.goto(url+'/');await pops(p);await p.waitForTimeout(400);
      const seen=await box(p).evaluate(node=>new Promise(done=>{let leaving=false;node.querySelector('.pn-main').click();const at=performance.now();(function look(){const now=performance.now()-at;if('leaving' in node.dataset&&node.isConnected)leaving=true;else if(leaving)return done([now,false]);if(now<5000)requestAnimationFrame(look);else done([0,node.isConnected]);})();}));
      assert(seen[0]>80&&!seen[1],'收起的动作 '+seen);await v.close();
    },
    async 从小说进来也弹(){
      const v=await visit(),{p}=v;await p.goto(url+NOVEL);await pops(p);
      const at=p.url();await p.keyboard.press('Escape');await gone(p);await p.waitForTimeout(300);
      assert.equal(p.url(),at,'Esc 只关公告');assert(await p.locator('.sr-page[data-mode=novel]').isVisible());await v.close();
    },
    async 看沉浸式时等着(){
      const v=await visit(),{p}=v;await p.goto(url+STAGE);await p.locator('.sr-page[data-mode=immersive]').waitFor();await calm(p,'打断了剧情');
      await p.reload();await p.locator('.sr-page[data-mode=immersive]').waitFor();await calm(p,'打断了剧情');
      await p.goto(url+'/');await pops(p);await v.close();
    },
    async 第一次来先看指南(){
      const v=await visit({greeted:false}),{p}=v;await p.goto(url+'/');await p.locator('.lt-first').waitFor();await calm(p,'和第一次来的提示撞上');
      assert.equal(await dot(p),1);await p.screenshot({path:path.join(out,'dot.png')});
      await p.locator('.lt-first-guide').click();await p.locator('.lt-tour').waitFor();await calm(p,'和指南撞上');
      await p.locator('.lt-tour-skip').click();await pops(p);await v.close();
    },
    async 安装提醒排在公告后面(){
      const v=await visit(),{p}=v,ask=p=>p.locator('.lt-ask'),none=async(p,why)=>{await p.locator('.lt-current').waitFor();await p.waitForTimeout(4000);assert.equal(await ask(p).count(),0,why);};
      const later=()=>v.context.pages()[0].evaluate(()=>{const s=JSON.parse(localStorage.getItem('pgr-install-ask'));localStorage.setItem('pgr-install-ask',JSON.stringify({...s,until:0}));return s;});
      const come=async()=>{const next=await v.context.newPage();await next.goto(url+'/');await pops(next);await next.keyboard.press('Escape');await gone(next);return next;};
      // 以前来过的：公告关了才出来，刷新不再出。
      await p.goto(url+'/');await pops(p);await p.waitForTimeout(2500);assert.equal(await ask(p).count(),0,'和公告撞上');await p.keyboard.press('Escape');await gone(p);
      await ask(p).waitFor();assert.match(await ask(p).innerText(),/还是这个网站，但能带给你全屏的体验。按 F11/);await p.reload();await none(p,'刷新又出来');
      // 看教程不算拒绝；叉一次隔 30 天，叉两次不再出。
      const two=await come();await ask(two).locator('.lt-ask-close').click();await ask(two).waitFor({state:'detached'});
      const kept=await later();assert.equal(kept.closed,1);assert(Math.abs(kept.until-Date.now()-30*864e5)<6e5);
      const three=await come();await ask(three).locator('.lt-first-ok').click();await three.waitForFunction(()=>window.asked===1);await ask(three).waitFor({state:'detached'});assert.equal((await later()).closed,1);
      const four=await come();await ask(four).locator('.lt-ask-close').click();assert.equal((await later()).closed,2);
      await none(await come(),'叉过两次');await v.close();
    },
    async 第一次来先不催安装(){
      const v=await visit({greeted:false}),{p}=v,ask=p.locator('.lt-ask');await p.goto(url+'/');await p.locator('.lt-first-ok').click();await pops(p);await p.keyboard.press('Escape');await gone(p);
      await p.waitForTimeout(4000);assert.equal(await ask.count(),0,'第一次来就催');
      // 看过剧情回来再说。装好以后不再提醒。
      await p.goto(url+NOVEL);await p.locator('.sr-page[data-mode=novel]').waitFor();await p.waitForTimeout(1500);await p.goto(url+'/');await ask.waitFor();
      await p.evaluate(()=>dispatchEvent(new Event('appinstalled')));assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('pgr-install-ask')).done),true);await v.close();
    },
    async 最近更新(){
      const v=await visit({updates:SAMPLE}),{p}=v;await p.goto(url+'/');await pops(p);assert.equal(await dot(p),1);
      await p.locator('.pn-more').click();assert.equal(await box(p).locator('h2').innerText(),'更新记录');assert.equal(await box(p).locator('.pn-day').count(),SAMPLE.length);
      assert.deepEqual(await box(p).locator('.pn-day').first().locator('li').allInnerTexts(),['new','better','fixed'].flatMap(kind=>(SAMPLE[0][kind]||[]).map(line=>line.zh)));
      assert(await p.evaluate(()=>document.activeElement.id==='pgr-news-title'),'焦点跟到新的一页');assert.equal(await dot(p),0,'看过就灭');
      await box(p).getByText('返回公告').click();assert.equal(await box(p).locator('article time').count(),1);await p.keyboard.press('Escape');await gone(p);
      await p.reload();await p.locator('.lt-current').waitFor();assert.equal(await dot(p),0);await v.close();
    },
    async 存不了的浏览器(){
      const v=await visit();await v.context.addInitScript(()=>{for(const name of ['getItem','setItem'])Storage.prototype[name]=()=>{throw new DOMException('no','SecurityError')};});
      const {p}=v;await p.goto(url+NOVEL);await pops(p);await p.keyboard.press('Escape');await gone(p);
      await p.reload();await p.locator('.sr-page').waitFor();await calm(p,'刷新又弹了');
      await p.evaluate(()=>{location.href='/'});await p.locator('.lt-root,.sr-page').first().waitFor();await calm(p,'换页又弹了');await v.close();
    },
    async 菜单里翻看(){
      const v=await visit(),{p}=v;await p.goto(url+'/');await pops(p);await p.locator('.pn-main').click();await gone(p);
      await p.evaluate(()=>localStorage.removeItem('pgr-news-seen'));await p.reload();await p.locator('.lt-current').waitFor();assert.equal(await dot(p),1);
      await p.locator('.lt-menu-open').click();const item=p.locator('[data-gd=news]');assert.equal(await item.getAttribute('data-news'),'');await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'menu.png')});
      await item.click();await pops(p);assert.equal(await box(p).locator('article').count(),NEWS.length);assert.equal(await dot(p),0);
      await p.locator('.pn-close').click();await gone(p);assert(await p.evaluate(()=>document.activeElement.matches('.lt-menu-open')),'焦点回到菜单键');await v.close();
    }
  };
  // 每种屏幕看五种语言。
  for(const [name,how] of [['desk',{}],['narrow',{width:360,height:740,touch:true}],['phone',{width:390,height:844,touch:true,deviceScaleFactor:2}],['small',{width:320,height:568,touch:true}],['flat',{width:844,height:390,touch:true,deviceScaleFactor:2}],['low',{width:568,height:320,touch:true}]])runs['屏幕 '+name]=async()=>{
      for(const lang of LANGS){
        const v=await visit({...how,updates:SAMPLE}),{p}=v,label=name+' '+lang;await p.goto(url+'/?lang='+lang);await pops(p);await p.waitForTimeout(500);await p.screenshot({path:path.join(out,name+'-'+lang+'.png')});
        const fits=async what=>assert.deepEqual(await box(p).evaluate(box=>{const r=box.getBoundingClientRect(),list=box.querySelector('.pn-list');return [...r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight?['框出界']:[],
          ...list.scrollWidth>list.clientWidth+1?['横着溢出']:[],...list.clientHeight<80?['正文太矮 '+list.clientHeight]:[],
          ...[...box.querySelectorAll('button,a')].filter(b=>{const k=b.getBoundingClientRect();return k.width<44||k.height<44||b.scrollWidth>b.clientWidth+1}).map(b=>b.innerText+' 太小或溢出')]}),[],label+' '+what);
        // 放不下时边上淡一截，滚到底就没了，最后一个链接看得全。
        const list=box(p).locator('.pn-list'),over=await list.evaluate(node=>node.scrollHeight-node.clientHeight>4);assert.equal(await list.getAttribute('data-more')!==null,over,label+' 没露完的提示');
        await list.evaluate(node=>{node.scrollTop=node.scrollHeight});await p.waitForFunction(()=>!document.querySelector('.pn-list').hasAttribute('data-more'),null,{timeout:5000}).catch(()=>assert.fail(label+' 滚到底，边上还是淡的'));
        assert.deepEqual(await box(p).evaluate(box=>[...box.querySelectorAll('.pn-links a,.pn-copy,.pn-more')].filter(node=>node.offsetHeight>48).map(node=>node.innerText)),[],label+' 一项折成了两行');
        await fits('公告');const text=await box(p).innerText();assert(text.includes(NEWS[0].text[lang]),label+' '+text);
        await p.locator('.pn-more').click();await fits('更新记录');const said=await box(p).innerText();for(const line of SAMPLE[0].new||[])assert(said.includes(line[lang]),label+' '+said);
        await p.waitForTimeout(200);await p.screenshot({path:path.join(out,name+'-'+lang+'-log.png')});
        // 关掉公告，接着是安装提醒，也要放得下。
        await p.keyboard.press('Escape');await gone(p);const ask=p.locator('.lt-ask');await ask.waitFor();await p.waitForTimeout(1000);await p.screenshot({path:path.join(out,'ask-'+name+'-'+lang+'.png')});
        assert.deepEqual(await ask.evaluate(box=>{const r=box.getBoundingClientRect();return [...r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight?['提醒出界']:[],...[box,...box.querySelectorAll('button')].filter(b=>b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1).map(b=>b.innerText+' 溢出'),...[...box.querySelectorAll('button')].filter(b=>{const k=b.getBoundingClientRect();return k.width<44||k.height<44}).map(b=>b.innerText+' 太小')]}),[],label);
        await v.close();
      }
  };
  let failed=0;
  const queue=Object.entries(runs).filter(([name])=>!process.env.PGR_TEST_ONLY||name.includes(process.env.PGR_TEST_ONLY));
  // 各开各的浏览器窗口，互不相干，三个一起跑。
  try{await Promise.all([0,1,2].map(async()=>{for(let next;(next=queue.shift());){const [name,run]=next;try{await run();console.log('PASS',name);}catch(error){failed++;console.error('FAIL',name,error.message.slice(0,900),(error.stack.match(/test-site-news\.cjs:\d+/g)||[]).slice(0,3).join(' '));}}}));}
  finally{await browser.close();server.closeAllConnections();server.close();await active.close?.();}
  if(failed)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1});
