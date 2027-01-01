// node scripts/test-site-music.cjs [网址]
// 背景音乐：打开网站自动放登录界面那首，进地图换成那张图的，放视频时让开，进剧情停下，能关掉。不写网址就自己开一个站。
// PGR_TEST_BROWSER=msedge 用装好的 Edge。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {privatePath}=require('./private-path.cjs');
const pack=JSON.parse(fs.readFileSync(path.join(process.env.PGR_SITE_MUSIC||privatePath('site-music'),'index.json')));
const file=cue=>pack.tracks[cue].file;

async function main(){
  let url=process.argv[2],server;
  if(!url){
    const {openRelease}=require('./site-server.cjs'),{resolveRelease}=require('./release.cjs'),{buildReader}=require('./assemble.cjs');
    const release=await openRelease(resolveRelease(),await buildReader());
    server=release.server().listen(0,'127.0.0.1');
    await new Promise(done=>server.once('listening',done));url='http://127.0.0.1:'+server.address().port;
  }
  const at=(policy='user-gesture-required')=>chromium.launch({channel:process.env.PGR_TEST_BROWSER,args:['--autoplay-policy='+policy,'--mute-audio']});
  const [strict,free]=await Promise.all([at(),at('no-user-gesture-required')]);
  async function visit(browser,address,{width=1280,height=720,told=true,...options}={}){
    const context=await browser.newContext({locale:'zh-CN',viewport:{width,height},...options}),p=await context.newPage(),errors=[];if(told)await require('./test-phone.cjs').told(p);
    p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
    // told：平时公告和音乐的提示都当作见过，只看音乐。
    if(told)await p.addInitScript(()=>{localStorage.setItem('pgr-music-told','1');});
    await p.addInitScript(()=>{
      const make=AudioContext.prototype.createGain;AudioContext.prototype.createGain=function(){window.context=this;return window.gain=make.call(this);};
      const {play}=HTMLMediaElement.prototype;
      // 背景音乐那个播放器不在页面上，按地址认。
      HTMLMediaElement.prototype.play=function(){if(this instanceof HTMLAudioElement&&/\/audio\/[a-f0-9]{24}\.ogg$/.test(this.src)&&document.body.dataset.pgrView==='home')window.tune=this;const answer=play.call(this);answer.catch(error=>{window.refused||=error.name;if(error.name==='NotAllowedError'&&this===window.tune)console.debug('held music');});return answer;};
    });
    // Playwright 每次在页面里执行代码都算读者动过手，所以等浏览器拦下音乐时只听控制台，不问页面。
    const held=new Promise((done,fail)=>{p.on('console',m=>{if(m.text()==='held music')done();});setTimeout(()=>fail(Error('等了 40 秒，音乐没被拦下')),40000).unref();});held.catch(()=>{});
    await p.goto(url+address);
    const now=()=>p.evaluate(()=>window.tune&&{file:new URL(tune.src).pathname.slice(1),on:!tune.paused&&tune.currentTime>0,volume:tune.volume,time:tune.currentTime});
    const plays=async(cue,why)=>{
      try{await p.waitForFunction(name=>window.tune?.src.endsWith(name)&&!tune.paused&&tune.currentTime>0&&Math.abs((window.gain?gain.gain.value:tune.volume)-.18)<.005,file(cue),{timeout:20000});}
      catch{assert.fail(why+'：该放 '+cue+'（'+file(cue)+'），现在 '+JSON.stringify(await now()));}
    };
    const quiet=async why=>{try{await p.waitForFunction(()=>!window.tune||tune.paused,null,{timeout:8000});}catch{assert.fail(why+'：该停下，现在 '+JSON.stringify(await now()));}};
    return {p,held,now,plays,quiet,close:async()=>{await context.close();assert.deepEqual(errors,[]);}};
  }
  const runs={
    async 浏览器拦着时点一下就放(){
      const v=await visit(strict,'/');
      await v.held;
      assert.equal(await v.p.evaluate(()=>window.refused),'NotAllowedError');
      await v.p.mouse.click(640,5);await v.plays(pack.login,'点过页面');await v.close();
    },
    async 首页到地图再回来(){
      const v=await visit(free,'/');await v.plays(pack.login,'打开网站');
      await v.p.evaluate(()=>{tune.currentTime=30;});
      await v.p.evaluate(()=>{history.pushState(null,'','/book/pgr-1030');dispatchEvent(new PopStateEvent('popstate'));});
      await v.plays(pack.maps['fubennor30-1030'],'第 30 章');
      await v.p.locator('.gd-top [data-gd=stage-home]').click();await v.plays(pack.login,'回到目录');
      assert.ok((await v.now()).time>=30,'登录界面那首接着放');
      await v.close();
    },
    async 每种地图(){
      const list=[['/book/pgr-1013','pgr-1013'],['/book/pgr-1017','pgr-1017'],['/book/pgr-1044','fubennor44-1044'],['/book/pgr-1001',null],['/book/pgr-30100','uiprequelmain-']];
      await Promise.all(list.map(async([address,key])=>{const v=await visit(free,address);await v.plays(key?pack.maps[Object.keys(pack.maps).find(name=>name.startsWith(key))]:pack.main,address);await v.close();}));
    },
    async 视频和阅读(){
      const v=await visit(free,'/book/pgr-1030');await v.plays(pack.maps['fubennor30-1030'],'地图');
      const film=Object.keys(JSON.parse(fs.readFileSync(path.join(process.env.PGR_VIDEOS||privatePath('videos'),'index.json'))).files)[0];
      await v.p.evaluate(src=>{const film=document.createElement('video');film.id='film';film.src='/'+src;document.body.append(film);return film.play();},film);
      await v.quiet('放视频');
      await v.p.evaluate(()=>document.getElementById('film').pause());await v.plays(pack.maps['fubennor30-1030'],'视频停了');
      const book=(await (await fetch(url+'/api/v1/catalog')).json()).books.find(b=>b.id==='pgr-1030'),section=book.chapters.find(c=>c.movie);
      await v.p.evaluate(to=>{history.pushState(null,'',to);dispatchEvent(new PopStateEvent('popstate'));},'/movie/'+section.movie);
      await v.p.waitForFunction(()=>document.body.dataset.pgrView==='reader');await v.quiet('进剧情');await v.close();
    },
    async 关掉和记住(){
      const v=await visit(free,'/book/pgr-1030');await v.plays(pack.maps['fubennor30-1030'],'地图');
      const key=v.p.locator('.gd-top .gd-music');
      await key.click();await v.quiet('关掉');assert.equal(await key.getAttribute('aria-checked'),'false');
      await v.p.reload();await v.p.locator('.gd-top .gd-music[aria-checked=false]').waitFor();await v.p.waitForTimeout(1500);assert.equal(await v.now(),undefined,'关着时不下载');
      await key.click();await v.plays(pack.maps['fubennor30-1030'],'再打开');await v.close();
    },
    async 从中间接着循环(){
      const cue=pack.maps['fubennor42-1042'],track=pack.tracks[cue];assert.ok(track.loop>0);
      const v=await visit(free,'/book/pgr-1042');await v.plays(cue,'第 42 章');
      await v.p.evaluate(end=>{tune.currentTime=end-1;},track.seconds);
      await v.p.waitForFunction(from=>!tune.paused&&tune.currentTime>=from&&tune.currentTime<from+4,track.loop,{timeout:8000});await v.close();
    },
  };
  // 头一次响起来说一声，带“关掉”：等指南和公告都走完，只说一次，不和安装提醒叠在一起。
  const LANGS={'zh-CN':/背景音乐已开启\s*关掉/,'zh-TW':/背景音樂已開啟\s*關掉/,ja:/BGM[^]*オフにする/,ko:/배경 음악[^]*끄기/,en:/music is on\s*Turn off/};
  const tip=p=>p.locator('.pgr-notice').filter({hasText:/背景音|BGM|배경 음악|Background music/});
  const shots=process.env.PGR_TEST_SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
  const shot=(p,name)=>shots&&p.screenshot({path:path.join(shots,name+'.png')});
  async function first(locale,size){
    const v=await visit(strict,'/',{...size,told:false,locale}),{p}=v,where=locale+' '+size.width;
    await p.locator('.lt-first-ok').click({timeout:30000});
    const news=p.locator('dialog.pgr-news[open]');await news.waitFor({timeout:20000});await p.waitForTimeout(2500);
    assert.equal(await tip(p).count(),0,where+'：公告开着时不该出');
    await p.keyboard.press('Escape');await tip(p).waitFor({timeout:20000});
    assert.match(await tip(p).innerText(),LANGS[locale],where);
    await p.waitForTimeout(400);await shot(p,'first-'+locale+'-'+size.width);
    const box=await tip(p).boundingBox();assert(box.x>=0&&box.x+box.width<=size.width&&box.y+box.height<=size.height,where+'：提示出了画面');
    assert.equal(await p.locator('.lt-ask').count(),0,where+'：和安装提醒叠在一起');
    assert.equal(await p.locator('.lt-menu-open').isVisible(),true);
    return v;
  }
  Object.assign(runs,{
    async 第一次说一声(){
      const v=await first('zh-CN',{width:1280,height:720}),{p}=v;
      await tip(p).waitFor({state:'detached',timeout:12000});
      await p.reload();await p.locator('.lt-menu-open').waitFor();await p.mouse.click(640,5);await v.plays(pack.login,'刷新');await p.waitForTimeout(2500);
      assert.equal(await tip(p).count(),0,'又说了一次');await v.close();
    },
    async 各种语言和手机(){
      for(const [locale,size] of [['zh-TW',{width:390,height:844}],['ja',{width:360,height:740}],['ko',{width:844,height:390}],['en',{width:360,height:740}]])await (await first(locale,size)).close();
    },
    async 地图上直接关掉(){
      const v=await visit(free,'/book/pgr-1030',{locale:'zh-CN',told:false,width:390,height:844}),{p}=v;await v.plays(pack.maps['fubennor30-1030'],'地图');
      const news=p.locator('dialog.pgr-news[open]');await news.waitFor({timeout:20000});await p.keyboard.press('Escape');
      await tip(p).waitFor({timeout:20000});assert.equal(await p.locator('.gd-music').getAttribute('aria-checked'),'true');await p.waitForTimeout(400);await shot(p,'map-390');
      await tip(p).locator('.pgr-notice-more').click();await tip(p).waitFor({state:'detached'});assert.equal(await p.locator('.gd-music').getAttribute('aria-checked'),'false','地图顶上的开关没跟着变');assert.equal(await p.evaluate(()=>localStorage.getItem('pgr-site-music')),'off');await v.close();
    },
    // Edge 冒充 iPhone，只能查走的是另一条路、点一下能响；真机上多响要用真机听。
    async 苹果手机另走一条路(){
      const v=await visit(strict,'/',{width:390,height:844,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'}),{p}=v;
      await v.held;await p.mouse.click(200,5);await v.plays(pack.login,'点过页面');
      assert.deepEqual(await p.evaluate(()=>[context.state,tune.volume]),['running',0]);await v.close();
    },
  });
  const bad=[];
  // 每项都要开一个立体的首页。十项一起开，电脑忙不过来就会等过头，所以同时只跑四项。
  const queue=Object.entries(runs).filter(([name])=>!process.env.PGR_TEST_ONLY||process.env.PGR_TEST_ONLY.split(',').some(part=>name.includes(part)));
  const work=async()=>{for(let next;next=queue.shift();){const [name,run]=next;try{await run();console.log('通过',name);}catch(error){bad.push(name);console.log('没过',name,String(error.stack).slice(0,500));}}};
  await Promise.all([work(),work(),work(),work()]);
  await Promise.all([strict.close(),free.close()]);server?.close();
  assert.deepEqual(bad,[]);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
