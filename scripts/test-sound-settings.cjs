// node scripts/test-sound-settings.cjs [网址] [只跑名字里带这几个字的]
// 阅读选项里的声音设置：滑块默认在中间，每个开关和滑块真的管用，有人说话和换句时音乐不变，刷新和换标签页都记得，影片一律有声、被浏览器拦住就等读者点一下，读者原来的数不动。
// 量的是播放器实际用的音量，不是真人听。PGR_TEST_BROWSER 可以换浏览器，默认 Edge。
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{plain}=require('./test-phone.cjs');
const KEY='pgr:story:v1:mix',scene='/movie/ZX07125EA?line=a396&mode=immersive';
const film='/movie/ZX04315BA?line=battle-10290115-film-10118&mode=novel',films=['/movie/MC00001BA?line=a3&mode=immersive','/movie/ZX04315BA?line=battle-10290115-film-10118&mode=immersive','/movie/ZX07212BA?line=a37160&mode=immersive','/movie/ZX07224BA?line=a66770&mode=immersive'],sliders=['人声','音乐','背景声音'];

async function main(){
  let [url,only='']=process.argv.slice(2),server;
  if(!/^http/.test(url||'')){
    only=url||'';
    const {openRelease}=require('./site-server.cjs'),{resolveRelease}=require('./release.cjs'),{buildReader}=require('./assemble.cjs');
    server=(await openRelease(resolveRelease(),await buildReader())).server().listen(0,'127.0.0.1');
    await new Promise(done=>server.once('listening',done));url='http://127.0.0.1:'+server.address().port;
  }
  const browser=await chromium.launch({channel:process.env.PGR_TEST_BROWSER||'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
  const near=(got,want,why)=>assert.ok(Math.abs(got-want)<=Math.max(.012,want*.06),`${why}：该是 ${want.toFixed(3)}，实际 ${got}`);

  async function visit(address,{mix}={}){
    const context=await browser.newContext({viewport:{width:1280,height:760}}),p=await context.newPage(),errors=[];
    p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
    await plain(p);
    if(mix)await p.addInitScript(([key,mix])=>{if(!localStorage.getItem(key))localStorage.setItem(key,mix)},[KEY,JSON.stringify(mix)]);
    await p.addInitScript(()=>{
      const all=new Set(),play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){if(this.src||this.currentSrc)all.add(this);return play.call(this)};
      const kind=a=>a.tagName==='VIDEO'?'film':/\.m4a$/.test(a.src)?'dub':a.src.startsWith('blob:')?'ai':a.loop||/\.ogg$/.test(a.src)?'music':'clip';
      window.heard=()=>[...all].filter(a=>(a.src||a.currentSrc)&&(a.tagName!=='VIDEO'||a.closest('.library-film,.pgr-film-screen'))).map(a=>
        ({kind:kind(a),src:a.src,on:!a.paused&&!a.ended&&!a.muted&&a.volume>0,volume:a.volume,time:a.currentTime}));
    });
    await p.goto(url+address);
    const heard=async(kind,sounding=true)=>(await p.evaluate(()=>heard())).filter(a=>a.kind===kind&&(!sounding||a.on));
    const plays=(kind,why)=>p.waitForFunction(kind=>heard().findLast(a=>a.kind===kind&&a.on),kind).then(found=>found.jsonValue(),()=>assert.fail((why||'')+'：没有放 '+kind));
    const silent=async why=>{try{await p.waitForFunction(()=>!heard().some(a=>a.on),null,{timeout:5000})}catch{assert.fail(why+'：还在响 '+JSON.stringify((await p.evaluate(()=>heard())).filter(a=>a.on)))}
      await p.waitForTimeout(700);assert.deepEqual((await p.evaluate(()=>heard())).filter(a=>a.on),[],why)};
    /** 等音量停稳再量。 */
    const steady=async kind=>{let last=-1;for(let i=0;i<40;i++){const [a]=await heard(kind,false);if(a&&Math.abs(a.volume-last)<.0005)return a;last=a?.volume;await p.waitForTimeout(300)}assert.fail(kind+' 的音量一直在变')};
    const options=async()=>{await p.locator('.vn-client-actions button[title="设置"]:visible,.sr-gear:visible').click();await p.locator('.so-tabs').getByRole('button',{name:'声音',exact:true}).click()};
    const box=()=>p.locator('.sr-drawer .so');
    const slide=(name,value)=>box().getByRole('slider',{name,exact:true}).fill(String(value));
    const toggle=name=>box().getByRole('switch',{name:new RegExp('^'+name)});
    const shut=()=>p.locator('.sr-drawer header button:visible').first().click();
    const done=async()=>{await context.close();assert.deepEqual(errors,[])};
    return {p,heard,plays,silent,steady,options,slide,toggle,shut,done};
  }

  const runs={
    async 三个滑块(){
      const v=await visit(scene);await v.plays('ai');await v.options();
      for(const name of sliders)assert.equal(await v.p.getByRole('slider',{name,exact:true}).inputValue(),'50','默认 '+name);
      await v.shut();const voice=await v.plays('ai'),music=await v.steady('music');near(voice.volume,.5,'人声');near(music.volume,.5,'有人说话时音乐不变');
      await v.options();await v.slide('背景声音',80);await v.slide('人声',30);await v.slide('音乐',90);await v.shut();
      near((await v.plays('ai')).volume,.3,'人声调到 30');near((await v.steady('music')).volume,.9,'音乐调到 90');
      await v.p.keyboard.press('ArrowRight');near((await v.plays('clip','下一句有音效')).volume,.8,'背景声音调到 80');
      await v.options();await v.slide('音乐',0);await v.shut();await v.plays('ai');near((await v.steady('music')).volume,0,'音乐调到 0');
      await v.p.reload();await v.plays('ai','刷新');await v.options();
      for(const [name,value] of [['人声',30],['音乐',0],['背景声音',80]])assert.equal(await v.p.getByRole('slider',{name,exact:true}).inputValue(),String(value),'刷新后 '+name);
      await v.done();
    },
    async 说话和换句时音乐不变(){
      const v=await visit(scene);await v.plays('ai');await v.plays('music');
      await v.p.evaluate(()=>{window.music=[];setInterval(()=>music.push({...heard().find(a=>a.kind==='music'),line:document.querySelector('.sr-page').dataset.readingLine,speaking:PGRReaderEngine.dialogue.state()==='playing'}),15)});
      await v.p.keyboard.press('a');await v.p.waitForFunction(()=>new Set(music.map(m=>m.line)).size>=4,null,{timeout:40000});const list=await v.p.evaluate(()=>music);
      assert.ok(list.some(m=>m.speaking)&&list.some(m=>!m.speaking),'说话和不说话都量到了');
      assert.deepEqual([...new Set(list.map(m=>m.volume))],[.5],'音量一直没变');assert.ok(list.every(m=>m.on),'一直在放');
      assert.equal(new Set(list.map(m=>m.src)).size,1,'是同一首');assert.ok(list.every((m,i)=>!i||m.time>=list[i-1].time),'不回到开头');await v.done();
    },
    async 读者原来的设置不动(){
      const mix={master:100,voice:70,original:70,music:35,effects:20,duck:true,narration:false,stereo:2,rain:true},v=await visit(scene,{mix});
      await v.plays('ai');assert.deepEqual(JSON.parse(await v.p.evaluate(key=>localStorage.getItem(key),KEY)),mix);
      await v.options();for(const [name,value] of [['人声',70],['音乐',35],['背景声音',20]])assert.equal(await v.p.getByRole('slider',{name,exact:true}).inputValue(),String(value));
      assert.equal(await v.toggle('AI 旁白').getAttribute('aria-checked'),'false');assert.equal(await v.toggle('下雨时有雨声').getAttribute('aria-checked'),'true');await v.done();
    },
    async 总开关(){
      const v=await visit(scene);await v.plays('ai');await v.options();await v.toggle('开启声音').click();await v.shut();await v.silent('关掉');
      await v.p.keyboard.press('ArrowRight');await v.silent('翻到下一句');
      await v.p.reload();await v.p.waitForTimeout(2500);await v.silent('刷新');
      await v.options();assert.equal(await v.toggle('开启声音').getAttribute('aria-checked'),'false');
      await v.toggle('开启声音').click();await v.shut();await v.p.keyboard.press('ArrowRight');await v.plays('ai','重新打开');await v.plays('music','重新打开');await v.done();
    },
    async 总开关换标签页也记得(){
      const v=await visit(scene);await v.plays('ai');await v.options();await v.toggle('开启声音').click();await v.shut();
      const p=await v.p.context().newPage();await plain(p);await p.goto(url+scene);await p.locator('.sr-page').waitFor();await p.locator('.vn-client-actions button[title="设置"]:visible').click();
      await p.locator('.so-tabs').getByRole('button',{name:'声音',exact:true}).click();assert.equal(await p.locator('.so').getByRole('switch',{name:/^开启声音/}).getAttribute('aria-checked'),'false');await v.done();
    },
    async AI配音(){
      const v=await visit(scene);await v.plays('ai');await v.options();await v.toggle('AI 配音').click();await v.shut();
      const none=async why=>{await v.plays('music',why);await v.p.waitForTimeout(1500);assert.deepEqual(await v.heard('ai'),[],why)};
      await none('关掉');await v.p.reload();await none('刷新');
      await v.options();await v.toggle('开启声音').click();await v.toggle('开启声音').click();assert.equal(await v.toggle('AI 配音').getAttribute('aria-checked'),'false','关了声音再开，AI 配音还是关着');
      await v.toggle('AI 配音').click();await v.shut();await v.p.keyboard.press('ArrowRight');await v.plays('ai','再打开');await v.done();
    },
    async 影片的静音键(){
      const v=await visit(film);await v.p.locator('.library-film .pgr-film-big').first().click();await v.plays('dub','中文配音');
      const key=v.p.locator('.library-film').first().getByRole('button',{name:/静音|声音/}).first();await v.p.locator('.library-film').first().hover();await key.click();await v.silent('静音');
      await key.click();await v.plays('dub','再打开');await v.done();
    },
    async 关着声音影片照样有声(){
      const v=await visit(scene);await v.plays('ai');await v.options();await v.toggle('开启声音').click();await v.shut();
      await v.p.goto(url+film);await v.p.locator('.library-film .pgr-film-big').first().click();await v.plays('dub','影片');
      // 沉浸式里自己开始放的影片也一样。
      for(const address of films){await v.p.goto(url+address);await v.p.waitForFunction(()=>{const f=document.querySelector('.pgr-film-screen[open] video');return f?.currentTime>.3&&heard().some(a=>a.on&&(a.kind==='film'||a.kind==='dub'))}).catch(()=>assert.fail(address+' 没有声音'));}
      await v.done();
    },
    async 被浏览器拦住的影片等读者点一下(){
      // Playwright 每次在页面里执行代码都算读者点过，所以点之前只听控制台。
      const strict=await chromium.launch({channel:process.env.PGR_TEST_BROWSER||'msedge',args:['--mute-audio','--autoplay-policy=document-user-activation-required']});
      try{await Promise.all(films.map(async address=>{
        const p=await strict.newPage({viewport:{width:1280,height:760}}),seen=[];await plain(p);
        p.on('console',m=>{if(m.text().startsWith('film '))seen.push(JSON.parse(m.text().slice(5)))});
        await p.addInitScript(()=>{
          const all=new Set(),play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){all.add(this);return play.call(this)};
          setInterval(()=>{const v=document.querySelector('.pgr-film-screen[open] video');if(!v)return;
            const dub=[...all].find(a=>a.tagName==='AUDIO'&&a.src&&!a.paused&&!a.muted&&/\.m4a$/.test(a.src));
            console.debug('film '+JSON.stringify({on:!v.paused,time:v.currentTime,sound:!v.paused&&(!v.muted||!!dub),waits:'awaitingSound' in v.dataset}));},100);
        });
        await p.goto(url+address);
        const until=async(test,why)=>{for(let i=0;i<150;i++){if(seen.some(test))return;await new Promise(done=>setTimeout(done,100))}assert.fail(address+' '+why+' '+JSON.stringify(seen.at(-1)))};
        await until(s=>s.waits&&!s.on,'该停着等');await new Promise(done=>setTimeout(done,1500));
        assert.ok(seen.every(s=>s.time<.3),address+' 没点之前不放');assert.equal(seen.at(-1).on,false);
        seen.length=0;await p.mouse.click(640,380);await until(s=>s.on&&s.sound&&s.time>.5,'点一下就有声地放');
        assert.ok(!seen.some(s=>s.on&&s.time>.3&&!s.sound),address+' 没有无声播放');
      }))}finally{await strict.close()}
    },
  };
  const bad=[],queue=Object.entries(runs).filter(([name])=>name.includes(only));
  await Promise.all(Array.from({length:3},async()=>{for(let item;item=queue.shift();){const [name,run]=item;
    try{await run();console.log('通过',name)}catch(error){bad.push(name);console.log('没过',name,String(error.stack).slice(0,600))}}}));
  await browser.close();server?.close();assert.deepEqual(bad,[]);
}
main().then(()=>process.exit(0),error=>{console.error(String(error.message));process.exit(1)});
