// node scripts/test-browser.cjs [evidence] [--fixture <directory containing tone.zip>]
// Only a loopback server is used. Audio assertions inspect the browser's media clock, not its speaker.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { plain, soundNames, told: newsTold } = require('./test-phone.cjs');
const { resolveRelease } = require('./release.cjs');
const site = path.join(process.env.PGR_TEST_RELEASE ? path.resolve(process.env.PGR_TEST_RELEASE) : resolveRelease(), 'site');
const out = path.resolve(process.argv[2] || 'reports/browser');
const release = path.dirname(site);
const { openRelease } = require('./site-server.cjs');
const { buildReader } = require('./assemble.cjs');
const fixture = process.argv.includes('--fixture') && path.resolve(process.argv[process.argv.indexOf('--fixture')+1]);
const errors = [];
const report = {};
let url;
fs.mkdirSync(out, { recursive:true });

async function page(browser, width=1440, height=956, touch=false) {
  const p = await browser.newPage({viewport:{width,height}, isMobile:touch, hasTouch:touch});
  await plain(p);
  p.setDefaultTimeout(9000);
  p.on('pageerror', e=>errors.push(String(e.stack||e).slice(0,300)));
  p.on('console', m=>{if(m.type()==='error')errors.push(m.text().slice(0,260)+' '+m.location().url)});
  p.on('response', r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  p.on('request', r=>{
    if(!['GET','HEAD'].includes(r.method()))errors.push(r.method()+' '+r.url());
    if(/^https?:/.test(r.url()) && !r.url().startsWith(url+'/'))errors.push('Offsite: '+r.url());
  });
  return p;
}
const shot = (p,name)=>p.screenshot({path:path.join(out,name+'.png')});
const button = (p,name)=>p.getByRole('button',{name,exact:true});
// 打开阅读选项，站到某一类，再按里面的一个键。
const part = (p,name)=>button(p.locator('.so-tabs'),name).click();
const menu = async (p,kind,option)=>{
  await p.locator('.vn-client-actions button[title="设置"]:visible,.sr-gear:visible').click();
  await p.locator('.so').waitFor();
  if(kind)await part(p,kind);
  if(option)await p.locator('.so-body').getByRole('button',{name:option,exact:true}).click();
};
// 用“选一句”给正在读的这一段加上或去掉书签。
const markHere = async p=>{
  await button(p,'选一句加书签').click();
  await p.locator('.sr-book [aria-current=true] > p').click();
};
const resumeKey = p=>button(p,'下次从这里读');
const close = p=>p.locator('.sr-drawer header button,.rv-back').click();
const at = async(p,line,mode)=>{
  await p.locator('.sr-page[data-mode="'+mode+'"][data-reading-line="'+line+'"]').waitFor();
  await p.waitForFunction(id=>new URL(location.href).searchParams.get('line')===id,line);
};
const goto = async(p,scene,line,mode='immersive')=>{
  await p.goto(url+'/movie/'+scene+'?line='+line+'&mode='+mode);
  await at(p,line,mode);
  assert.equal(new URL(p.url()).searchParams.get('lang'),'zh');
  assert(!new URL(p.url()).searchParams.has('second'));
};

async function instruments(p) {
  await soundNames(p);
  await p.addInitScript(()=>{
    window.spoken=[];window.concurrent=[];
    const observed=new WeakSet();
    const audio = new Set(), play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(...args){
      if(this.nodeName==='AUDIO'){
        audio.add(this);
        if(!observed.has(this)){
          observed.add(this);
          this.addEventListener('playing',()=>{
            window.concurrent.push([...audio].filter(a=>a.src&&!a.paused&&!a.ended).map(a=>soundName(a.src)));
          });
        }
        const clock=window.PGRReaderEngine?.dialogue?.inspect();
        window.spoken.push({src:soundName(this.src),clock,time:this.currentTime});
      }
      return play.apply(this,args);
    };
    window.samples=()=>Array.from(audio).filter(el=>el.src).map(el=>({
      src:soundName(el.src),t:el.currentTime,playing:!el.paused && !el.ended,volume:el.volume,rate:el.playbackRate,
    }));
  });
}
async function unblock(p) {
  // Autoplay permission differs between clean browser profiles. A key the reader does not use counts as the first touch.
  await p.waitForFunction(()=>window.samples().some(el=>el.playing)||PGRReaderEngine.dialogue.state()==='blocked'||PGRSoundPrompt.isBlocked());
  if(!await p.evaluate(()=>window.samples().some(el=>el.playing)))await p.keyboard.press('q');
}
async function playing(p,fragment,except='') {
  await p.waitForFunction(([part,old])=>window.samples().some(a=>
    a.playing&&a.src.includes(part)&&a.t>0.05&&a.src!==old),[fragment,except]);
  const clips=await p.evaluate(([part,old])=>window.samples().filter(a=>
    a.playing&&a.src.includes(part)&&a.src!==old),[fragment,except]);
  assert.equal(clips.length,1,'one active copy of the selected dialogue');
  return clips[0];
}

// 浏览器拦下第一次出声：画面上不弹提示，读者随便点一下或按一下，这一句就自己接上。
async function firstSound() {
  const browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio','--autoplay-policy=document-user-activation-required']});
  try{
    const open=async()=>{
      const p=await page(browser);await instruments(p);
      // Playwright 每次在页面里执行代码都算读者点过，所以被拦下之前只听控制台。
      await p.addInitScript(()=>{const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){
        const result=play.call(this);result.catch(e=>{if(e.name==='NotAllowedError')console.debug('held '+soundName(this.src));});return result;};});
      await Promise.all([p.waitForEvent('console',m=>/^held .*f502e6a4e521a0a17862c849/.test(m.text())),p.goto(url+'/movie/CS3D001BA?line=a14&mode=immersive')]);
      await p.waitForFunction(()=>PGRReaderEngine.dialogue.state()==='blocked');
      assert.equal(await p.locator('.vn-unlock:visible,.pgr-sound-prompt:visible').count(),0);
      return p;
    };
    const voice=(p,state)=>p.waitForFunction(state=>PGRReaderEngine.dialogue.state()===state,state);
    let p=await open();await p.keyboard.press('q');await voice(p,'playing');await at(p,'a14','immersive');await p.close();
    // 点的是设置：面板开着时先停着，关掉就放。
    p=await open();await menu(p);await voice(p,'paused');await close(p);await voice(p,'playing');await at(p,'a14','immersive');await p.close();
    // 点一下翻到了下一句：放下一句，上一句不再出声。
    p=await open();await p.evaluate(()=>{PGRTypewriter.complete();spoken.length=0;});await p.keyboard.press('ArrowRight');await voice(p,'playing');
    assert.equal(await p.evaluate(()=>spoken.filter(a=>a.src.includes('f502e6a4e521a0a17862c849')).length),0);await p.close();
    // 读者自己关了声音：点页面也不出声。
    p=await open();await menu(p,'声音');await p.locator('.sr-drawer').getByRole('switch',{name:'开启声音'}).click();await close(p);await p.keyboard.press('q');await p.waitForTimeout(600);
    assert.notEqual(await p.evaluate(()=>PGRReaderEngine.dialogue.state()),'playing');
    report.firstSound={prompt:false,muted:await p.evaluate(()=>PGRReaderEngine.dialogue.state())};await p.close();
  }catch(error){for(const p of browser.contexts().flatMap(c=>c.pages()))await shot(p,'first-sound');throw error;
  }finally{await browser.close();}
}

async function voices(browser) {
  const p=await page(browser);
  await instruments(p);
  const calls=[];
  p.on('request',r=>{if(r.url().includes('/story-data/'))calls.push(new URL(r.url()).pathname)});
  await goto(p,'ZX07125EA','a396');
  const offered=await p.evaluate(()=>!!PGRReaderVoices.chapters["1044"]);
  if(fixture)assert(offered);
  if(fixture){
    await unblock(p);
    const online=await playing(p,'blob:');
    await menu(p,'声音',/^配音来源/);
    const file=p.locator('input[type=file][aria-label=本章重配包]');
    const bad=fs.readFileSync(path.join(fixture,'tone.zip'));
    bad[bad.length-1]^=1;
    await file.setInputFiles({name:'wrong.zip',mimeType:'application/zip',buffer:bad});
    await p.locator('.sr-drawer [role=status]').filter({hasText:'不符'}).waitFor();
    assert.equal(await button(p,'移除关联').count(),0);
    await file.setInputFiles(path.join(fixture,'tone.zip'));
    await button(p,'移除关联').waitFor();
    await close(p);
    const linked=await playing(p,'blob:',online.src);
    await menu(p,'声音',/^配音来源/);
    await button(p,'移除关联').click();
    await close(p);
    await playing(p,'blob:',linked.src);
    await menu(p,'常用','补充对白');
    await p.locator('.sr-lines button').first().click();
    await playing(p,'blob:');
    await close(p);
    assert.equal(calls.filter(path=>path.endsWith('.bin')).length,1,'one group shared by multiple reads');
    assert.equal(calls.filter(path=>path.endsWith('/bundles/1044.json')).length,2);
    assert(calls.some(path=>path.includes('/lines/')));
    const peak=await p.evaluate(()=>Math.max(...concurrent.map(list=>list.filter(src=>src.startsWith('blob:')).length)));
    assert.equal(peak,1);
    report.fixture={peak,rejectedWrongZip:true,localClock:linked.t,onlineClock:online.t,calls};
    await p.close();
    return;
  }
  if(!offered){
  await menu(p,'声音',/^配音来源/);
  assert.match(await p.locator('.sr-drawer').innerText(),/未提供本章 AI|暂无可用 AI/);
  assert.equal(await p.locator('.sr-drawer input[type=file]').count(),0);
  assert.deepEqual(calls,[]);
  await close(p);
  }
  await goto(p,'CS3D001BA','a14');
  await unblock(p);
  const clip='f502e6a4e521a0a17862c849.mp3';
  const first=await playing(p,clip);
  const clock=await p.evaluate(id=>spoken.find(a=>a.src.includes(id))?.clock,clip);
  assert.equal(clock.at,400);assert(clock.elapsed>=clock.at,JSON.stringify(clock));
  await menu(p,'声音');
  await p.waitForFunction(()=>window.samples().every(a=>!a.playing));
  const paused=await p.evaluate(id=>samples().find(a=>a.src.includes(id)).t,clip);
  await shot(p,'audio');
  await close(p);
  await p.waitForFunction(([id,t])=>samples().some(a=>a.src.includes(id)&&a.t>t+.08),[clip,paused]);
  const resumed=await playing(p,clip);
  assert(resumed.t>=first.t);
  await button(p.locator('.vn-client-actions'),'回顾').click();
  await p.waitForFunction(id=>!samples().some(a=>a.src.includes(id)&&a.playing),clip);
  const anchor=await p.evaluate(id=>samples().find(a=>a.src.includes(id)).t,clip);
  await p.locator('.rv-row[aria-current]').getByRole('button',{name:/^听这一句/}).click();
  await playing(p,clip);
  assert.equal(await p.evaluate(()=>PGRReaderEngine.dialogue.state()),'paused');
  const whileReview=await p.evaluate(id=>samples().find(a=>a.src.includes(id)&&!a.playing).t,clip);
  assert(Math.abs(whileReview-anchor)<.01);
  await close(p);
  await p.waitForFunction(([id,t])=>samples().some(a=>a.src.includes(id)&&a.playing&&a.t>t+.08),[clip,anchor]);
  const continued=await playing(p,clip);
  await menu(p,'常用','换成小说');
  await at(p,'a14','novel');
  await p.waitForFunction(()=>window.samples().every(a=>!a.playing));
  await button(p.locator('.sr-book-controls'),'听小说').click();
  await playing(p,clip);
  const player=p.locator('.sr-listener');
  await player.getByLabel('听书语速').selectOption({index:0});
  await button(player,'暂停').click();
  await p.waitForFunction(()=>samples().every(a=>!a.playing));
  await button(player,'继续').click();
  const novel=await playing(p,clip);
  assert.equal(novel.rate,Number(await player.getByLabel('听书语速').inputValue()));
  const peak=await p.evaluate(id=>Math.max(...concurrent.map(list=>list.filter(src=>src.includes(id)).length)),clip);
  assert.equal(peak,1);
  report.reviewPlayback={anchor,whileReview,resume:continued.t,peak};
  report.original={clock,initial:first.t,paused,resumed:resumed.t,rate:novel.rate,novel:novel.t};
  await p.close();
}

// 人声跟着站位：量实际送进左右耳的声音，不只看参数。
async function voiceSides(browser) {
  const listen=async broken=>{
    const p=await page(browser);
    await instruments(p);
    await p.addInitScript(broken=>{
      const Native=window.AudioContext;
      window.graphs=[];window.captured=0;
      window.AudioContext=class extends Native{
        constructor(){super();window.graphs.push(this);this.panners=new Set();}
        createStereoPanner(){
          if(broken)throw Error('no panner');
          const panner=super.createStereoPanner(),split=this.createChannelSplitter(2),connect=panner.connect.bind(panner),cut=panner.disconnect.bind(panner);
          this.ears=[0,1].map(i=>{const ear=this.createAnalyser();split.connect(ear,i);return ear;});
          panner.connect=next=>{next.connect(split);this.panners.add(panner);return connect(next);};
          panner.disconnect=()=>{this.panners.delete(panner);cut();};
          return panner;
        }
        createMediaElementSource(el){window.captured++;return super.createMediaElementSource(el);}
      };
      const live=()=>window.graphs.filter(g=>g.state!=='closed');
      window.pans=()=>live().flatMap(g=>[...g.panners].map(p=>p.pan.value));
      window.loudness=()=>live().at(-1).ears.map(ear=>{
        const wave=new Float32Array(ear.fftSize);ear.getFloatTimeDomainData(wave);return wave.reduce((n,v)=>n+v*v,0);
      });
    },broken);
    return p;
  };
  const speaking=async p=>{
    await p.waitForFunction(()=>['playing','blocked'].includes(PGRReaderEngine.dialogue.state()));
    if(await p.evaluate(()=>PGRReaderEngine.dialogue.state()==='blocked'))await p.keyboard.press('q');
    await p.waitForFunction(()=>PGRReaderEngine.dialogue.state()==='playing');
  };
  const side=async p=>{
    await speaking(p);
    await p.waitForFunction(()=>window.pans().length===1);
    return p.evaluate(async()=>{
      let left=0,right=0;
      for(const end=performance.now()+500;performance.now()<end;await new Promise(requestAnimationFrame)){
        const [l,r]=window.loudness();left+=l;right+=r;
      }
      return {pan:window.pans()[0],db:10*Math.log10(right/left)};
    });
  };
  const choice=(p,name)=>button(p.getByRole('group',{name:'人声跟着站位'}),name);

  const p=await listen(false);
  await goto(p,'HD017305BA','a25');
  await speaking(p);
  await menu(p,'声音');
  assert.equal(await choice(p,'关').getAttribute('aria-pressed'),'true');
  assert.deepEqual(await p.evaluate(()=>[graphs.length,captured]),[0,0],'off by default: no audio graph');
  const before=await p.evaluate(()=>PGRReaderEngine.dialogue.request.audio.currentTime);
  await choice(p,'标准').click();
  await choice(p,'标准').scrollIntoViewIfNeeded();
  await shot(p,'voice-sides');
  await close(p);
  const right=await side(p);
  assert(right.pan>.1&&right.pan<=.425&&right.db>1.5,JSON.stringify(right));
  assert(await p.evaluate(t=>PGRReaderEngine.dialogue.request.audio.currentTime>t,before),'the same take continues');

  await menu(p,'声音');
  await p.waitForFunction(()=>samples().every(a=>!a.playing));
  const held=await p.evaluate(()=>PGRReaderEngine.dialogue.request.audio.currentTime);
  await choice(p,'关').click();
  await close(p);
  await p.waitForFunction(t=>PGRReaderEngine.dialogue.request?.audio.currentTime>t+.05,held);
  assert.deepEqual(await p.evaluate(()=>[pans().length,graphs.filter(g=>g.state!=='closed').length]),[0,0],'turning it off leaves no graph');
  await menu(p,'声音');await choice(p,'标准').click();await close(p);

  // 刷新后设置还在。
  await goto(p,'HD017305BA','a26');
  await side(p);
  await p.evaluate(()=>PGRTypewriter.complete());
  await p.keyboard.press('ArrowRight');await at(p,'a27','immersive');
  const left=await side(p);
  assert(left.pan<-.1&&left.pan>=-.425&&left.db<-1.5,JSON.stringify(left));
  // 站在 ±400 的人：标准差约 4 分贝，增强约 7 分贝。
  assert.equal(await p.evaluate(()=>PGRReaderEngine.dialogue.x),-400);
  assert(Math.abs(left.db+4)<.3,JSON.stringify(left));
  await menu(p,'声音');await choice(p,'增强').click();await close(p);
  const strong=await side(p);
  assert(Math.abs(strong.db+7)<.3,JSON.stringify(strong));
  await menu(p,'声音');await choice(p,'标准').click();await close(p);
  await goto(p,'HD017305BA','a47');
  const centre=await side(p);
  assert(centre.pan===0&&Math.abs(centre.db)<.1,JSON.stringify(centre));

  // 说话时从中间走到右边，声音跟着过去，不突跳。
  await goto(p,'HD04605BA','a81');
  await side(p);
  await p.evaluate(()=>PGRTypewriter.complete());
  await p.keyboard.press('ArrowRight');await at(p,'a84','immersive');
  const walk=await p.evaluate(async()=>{
    const seen=[];
    for(const end=performance.now()+1600;performance.now()<end;await new Promise(requestAnimationFrame))
      if(PGRReaderEngine.dialogue.state()==='playing'&&pans().length)seen.push({at:performance.now(),pan:pans()[0]});
    return seen;
  });
  const fastest=Math.max(...walk.slice(1).map((v,i)=>Math.abs(v.pan-walk[i].pan)/Math.max(16,v.at-walk[i].at)));
  assert(walk[0].pan<.1&&walk.at(-1).pan>.2,JSON.stringify([walk[0],walk.at(-1)]));
  assert(fastest<.003,'per millisecond: '+fastest);

  await menu(p,'常用','换成小说');
  await at(p,'a84','novel');
  await p.waitForFunction(()=>pans().length===0&&graphs.every(g=>g.state==='closed')&&samples().every(a=>!a.playing));
  await p.close();

  // 声像节点建不起来时照常播放。
  const plain=await listen(true);
  await plain.addInitScript(()=>localStorage.setItem('pgr:story:v1:mix',JSON.stringify({stereo:true})));
  await goto(plain,'HD017305BA','a25');
  await speaking(plain);
  const start=await plain.evaluate(()=>PGRReaderEngine.dialogue.request.audio.currentTime);
  await plain.waitForFunction(t=>graphs[0]?.state==='running'&&PGRReaderEngine.dialogue.request?.audio.currentTime>t+.3,start);
  assert.equal(await plain.evaluate(()=>captured),0,'the voice still plays directly');
  report.voiceSides={left,strong,right,centre,walk:{from:walk[0].pan,to:walk.at(-1).pan,fastest}};
  await plain.close();
}

// 雨声：量这一层真正送出去的声音。人声和场景自带的音效不经过它。
async function rainfall(browser) {
  const meter=()=>{
    const connect=AudioNode.prototype.connect,Native=window.AudioContext;
    window.rains=[];window.rainStarts=0;
    window.AudioContext=class extends Native{
      constructor(){super();window.rains.push(this);this.ear=this.createAnalyser();}
      createBufferSource(){window.rainStarts++;return super.createBufferSource();}
    };
    AudioNode.prototype.connect=function(to,...rest){
      if(to===this.context.destination)connect.call(this,this.context.ear);
      return connect.call(this,to,...rest);
    };
    window.rainLevel=()=>{
      const context=window.rains.findLast(c=>c.state==='running');
      if(!context)return -100;
      const wave=new Float32Array(context.ear.fftSize);context.ear.getFloatTimeDomainData(wave);
      return Math.max(-100,10*Math.log10(wave.reduce((n,v)=>n+v*v,0)/wave.length));
    };
    // 一段时间里的平均和最低响度。
    window.listenRain=async ms=>{
      const seen=[];
      for(const end=performance.now()+ms;performance.now()<end;await new Promise(done=>setTimeout(done,40)))seen.push(window.rainLevel());
      return {mean:10*Math.log10(seen.reduce((n,v)=>n+10**(v/10),0)/seen.length),low:Math.min(...seen)};
    };
  };
  const p=await page(browser),asked=[];
  p.on('request',r=>{if(r.url().endsWith('/audio/2667b3d9ea0e545bb72c17e8.mp3'))asked.push(r.url())});
  await instruments(p);await p.addInitScript(meter);
  const toggle=()=>p.getByRole('switch',{name:'下雨时有雨声'});
  const raining=()=>p.waitForFunction(()=>rainLevel()>-52);
  const steady=()=>p.waitForFunction(()=>rainLevel()>-46.5);
  const silent=()=>p.waitForFunction(()=>rainLevel()<=-90);
  const listen=ms=>p.evaluate(ms=>listenRain(ms),ms);
  const next=async line=>{await p.evaluate(()=>PGRTypewriter.complete());await p.keyboard.press('ArrowRight');await at(p,line,'immersive');};

  await goto(p,'ZX05711BA','a10');
  await menu(p,'声音');
  assert.equal(await toggle().getAttribute('aria-checked'),'false');
  assert.deepEqual([asked.length,await p.evaluate(()=>rains.length)],[0,0],'off by default: nothing is downloaded or created');
  await toggle().click();
  await toggle().scrollIntoViewIfNeeded();
  await shot(p,'rain-switch');
  assert.equal(asked.length,0,'nothing while the settings are open');
  await close(p);
  await steady();
  const first=await listen(600);

  // 下一句还在下雨，同一段声音接着放，中间不变小。
  const across=listen(1500);
  await next('a11');
  const same=await across;
  assert(same.low>first.mean-6,JSON.stringify([first,same]));
  assert.equal(await p.evaluate(()=>rainStarts),1);

  await menu(p,'声音');await silent();
  await close(p);await raining();
  await p.keyboard.press('p');await silent();
  await p.keyboard.press('p');await raining();
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
  await silent();
  await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await raining();
  await next('a13');
  await steady();

  // 雨停了是慢慢淡出，不是突然断掉。
  await next('a20');
  const leaving=await listen(300);
  assert(leaving.mean>first.mean-12,JSON.stringify([first,leaving]));
  await silent();
  assert.equal(asked.length,1,'downloaded once');

  // 场景自己的雨声更响，它响着时这一层让开，放完再回来。
  await goto(p,'HD02929BA','a29');
  await next('a32');
  await p.waitForFunction(()=>samples().some(a=>a.playing&&a.src.includes('7e30a6d8f42ec959d530caf0')));
  await p.waitForTimeout(2200);
  const under=await listen(600);
  await p.waitForFunction(()=>!samples().some(a=>a.playing&&a.src.includes('7e30a6d8f42ec959d530caf0')));
  await steady();
  const alone=await listen(600);
  assert(alone.mean-under.mean>9&&alone.mean-under.mean<15,JSON.stringify([under,alone]));

  await menu(p,'常用','换成小说');
  await at(p,'a32','novel');
  await p.waitForFunction(()=>rains.every(c=>c.state==='closed'));
  await p.locator('.sr-mode').click();
  await at(p,'a32','immersive');
  await raining();
  await p.keyboard.press('Escape');
  await p.locator('.sr-page').waitFor({state:'detached'});
  await p.waitForFunction(()=>rains.every(c=>c.state==='closed'));

  // 消防喷淋用了下雨的画面，不是雨。
  asked.length=0;
  await goto(p,'ZX05309BA','a14');
  await p.waitForTimeout(600);
  assert.deepEqual([asked.length,await p.evaluate(()=>rains.length)],[0,0],'sprinklers are not rain');

  await p.close();

  // 浏览器拦住声音时，读者点一下之后才响。测试工具自己会解除拦截，所以在页面里照样拦一次。
  const fresh=await page(browser);
  await fresh.addInitScript(meter);
  await fresh.addInitScript(()=>{
    localStorage.setItem('pgr:story:v1:mix',JSON.stringify({rain:true}));
    const Open=window.AudioContext;
    window.AudioContext=class extends Open{
      constructor(){super();void super.suspend();}
      resume(){return window.event?.isTrusted&&window.event.type==='click'?super.resume():Promise.reject(Error('no gesture'));}
    };
  });
  await goto(fresh,'ZX05711BA','a10');
  await fresh.waitForFunction(()=>rainStarts===1);
  assert.equal(await fresh.evaluate(()=>rains[0].state),'suspended');
  await fresh.mouse.click(720,300);
  await fresh.waitForFunction(()=>rainLevel()>-52);
  await fresh.close();
  report.rainfall={first,same,leaving,under,alone};
}

async function delay(browser) {
  const p=await page(browser),clip='49537e524f1d71ec95579bd1.mp3';
  await instruments(p);
  await goto(p,'HD017302BA','a5');
  await p.waitForFunction(()=>PGRReaderEngine.dialogue.state()==='waiting');
  await menu(p);
  const frozen=await p.evaluate(()=>PGRReaderEngine.dialogue.inspect());
  assert.equal(frozen.at,2000);assert(frozen.held && frozen.elapsed<2000,JSON.stringify(frozen));
  await p.waitForTimeout(2100);
  assert.equal(await p.evaluate(id=>spoken.filter(a=>a.src.includes(id)).length,clip),0);
  await close(p);
  await p.waitForFunction(id=>spoken.some(a=>a.src.includes(id)),clip);
  const played=await p.evaluate(id=>spoken.find(a=>a.src.includes(id)).clock,clip);
  assert(played.elapsed>=played.at && !played.held,JSON.stringify(played));
  await playing(p,clip);
  await p.evaluate(()=>PGRTypewriter.complete());
  await p.keyboard.press('ArrowRight');await at(p,'a8','immersive');
  assert.equal(await p.evaluate(id=>samples().filter(a=>a.playing&&a.src.includes(id)).length,clip),0);
  report.delay={frozen,played};
  await p.close();
}

async function alternate(browser) {
  const p=await page(browser);
  await instruments(p);
  await goto(p,'HD017302BA','a5');
  if(!await p.evaluate(()=>PGRReaderVoices.chapters["6035"])){await p.close();return;}
  await menu(p,'声音');
  await p.locator('.so').getByText(/1 句 AI 配音/).waitFor();
  await button(p,'仅 AI 配音').click();
  await close(p);
  await p.waitForFunction(()=>spoken.some(a=>a.src.startsWith('blob:')));
  const take=await p.evaluate(()=>spoken.find(a=>a.src.startsWith('blob:')));
  assert.equal(take.clock.at,2000);
  assert(take.clock.elapsed>=2000,JSON.stringify(take.clock));
  const first=await playing(p,'blob:');
  assert(!await p.evaluate(()=>spoken.some(a=>a.src.includes('49537e524f1d71ec95579bd1.mp3'))));
  await menu(p,'声音');await button(p,'智能混合').click();await close(p);
  const original=await playing(p,'49537e524f1d71ec95579bd1.mp3');
  assert.equal(await p.evaluate(()=>samples().filter(a=>a.src.startsWith('blob:')&&a.playing).length),0);
  report.alternate={clock:take.clock,pack:first.t,original:original.t};
  await p.close();
}

async function interrupted(browser) {
  const p=await page(browser);
  await instruments(p);
  let letFinish,requested;
  const hold=new Promise(resolve=>{letFinish=resolve});
  const waiting=new Promise(resolve=>{requested=resolve});
  await p.route('**/story-data/voices/*.bin',async route=>{
    const response=await route.fetch();
    requested();
    await hold;
    await route.fulfill({response}).catch(()=>{});
  });
  await goto(p,'ZX07125EA','a396');
  await Promise.race([waiting,p.waitForFunction(()=>PGRReaderEngine.dialogue.state()==='loading')]);
  await p.evaluate(()=>PGRTypewriter.complete());
  await p.keyboard.press('ArrowRight');
  await at(p,'a404','immersive');
  letFinish();
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(()=>spoken.filter(a=>a.src.startsWith('blob:')).length),0);
  report.cancelled={lateAudio:false};
  await p.close();
}

async function damaged(browser) {
  const p=await page(browser);
  await instruments(p);
  const calls=[];
  p.on('request',r=>{if(r.url().includes('/story-data/'))calls.push(new URL(r.url()).pathname)});
  await p.route('**/story-data/dialogue/*.json',r=>r.fulfill({contentType:'application/json',body:'{}'}),{times:1});
  await p.route('**/story-data/voices/*.bin',async r=>{
    const bytes=Buffer.from(await (await r.fetch()).body());
    bytes[bytes.length-1]^=1;
    await r.fulfill({contentType:'application/octet-stream',body:bytes});
  },{times:1});
  await goto(p,'ZX07125EA','a396');
  await menu(p,'声音',/^配音来源/);
  await button(p,'重试载入配音目录').click();
  await p.locator('.sr-pack').getByText(/1 句 AI 配音/).first().waitFor();
  await close(p);
  await button(p,'重试本句配音').waitFor();
  assert.equal(await p.evaluate(()=>spoken.filter(a=>a.src.startsWith('blob:')).length),0);
  await button(p,'重试本句配音').click();
  const recovered=await playing(p,'blob:');
  assert.equal(calls.filter(s=>s.includes('/dialogue/')).length,3);
  assert.equal(calls.filter(s=>s.endsWith('.bin')).length,2);
  assert(!calls.some(s=>s.endsWith('/index.json')));
  report.recovery={rejectedCorruptDirectory:true,rejectedCorruptAudio:true,recovered:recovered.t};
  await p.close();
}

async function catalogue(browser) {
  const p=await page(browser);
  const requests=[];
  p.on('request',r=>requests.push(new URL(r.url()).pathname));
  const home=p.locator('#pgr-home .gd-shell[data-view=tree]');
  await p.goto(url+'/');
  await home.waitFor();
  assert.equal(requests.filter(u=>u.startsWith('/api/v1/movies/')).length,0);
  const labels=await p.evaluate(()=>window.PGRCatalog.languageNames);
  assert.deepEqual(Object.keys(labels),['zh']);
  await shot(p,'home');
  assert.equal(await button(home,'资料站').count(),0);
  await p.locator('#pgr-home .lt-current').waitFor();
  await p.locator('#pgr-home .lt-menu-open').click();
  await p.locator('#pgr-home [data-gd=resume]').click();
  await p.locator('.sr-page[data-mode=immersive]').waitFor();
  await p.goBack();
  await home.waitFor();
  assert.equal(await p.locator('#story-reader .sr-page').count(),0);
  assert.equal(await p.locator('#pgr-home .lt-current .lt-card-on').innerText(),'继续阅读');
  await p.locator('#pgr-home .lt-menu-open').click();
  assert.equal(await p.locator('#pgr-home [data-gd=resume]').innerText().then(s=>s.includes('继续')),true);
  report.navigation={directory:true,portalRemoved:true,resume:true};
  await p.close();
}

async function particleFrames(browser) {
  const p=await page(browser);
  await goto(p,'ZX07125EA','a6');
  await p.waitForFunction(()=>window.PGRReaderEngine?.inspect().line==='a6');
  report.particles=await p.evaluate(async()=>{
    PGRReaderEngine.pause();
    const canvas=document.createElement('canvas');
    canvas.width=640;
    canvas.height=360;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const results={};
    for(const [name,t] of [['fxuihit01',.08],['fxuistorybubble',1.5]]){
      const fx=PGRParticleFX, program=fx.get(name);
      if(!await fx.preload(program))throw Error('Cannot load '+name);
      function frame(time){
        ctx.reset();
        fx.draw(ctx,program,time,640,360,{item:{id:'sample'}});
        return ctx.getImageData(0,0,640,360).data;
      }
      const target=frame(t), later=frame(t*1.8);
      frame(0);
      frame(t/2);
      const replay=frame(t);
      results[name]={
        visible:target.some((v,i)=>i%4===3 && v>0),
        animated:target.some((v,i)=>v!==later[i]),
        repeatable:target.every((v,i)=>v===replay[i])
      };
    }
    return results;
  });
  for(const [name,result] of Object.entries(report.particles)){
    assert.deepEqual(result,{visible:true,animated:true,repeatable:true},name);
  }
  await p.close();
}

async function theater(browser) {
  const p=await page(browser);
  await p.addInitScript(()=>localStorage.setItem('pgr-theater-track','overlay'));
  await goto(p,'ZX07125EA','a6');
  await p.waitForFunction(()=>window.PGRReaderEngine?.inspect().line==='a6');
  const effects=await p.evaluate(()=>{
    const r=PGRReaderEngine;
    r.pause();
    return [1700,2110,3490,3505].map(ms=>{
      r.seek(ms);return r.inspect().effects.some(e=>e.preset==='fxuihit01');
    });
  });
  assert.deepEqual(effects,[false,true,true,false]);
  await p.goto(url+'/?section=story&chapter=1044&scene=zx07125ea&read=immersive&line=a396#story');
  await at(p,'a396','immersive');
  await p.waitForFunction(()=>window.PGRReaderEngine?.inspect().line==='a396');
  assert(!await p.evaluate(()=>PGRReaderEngine.inspect().effects.some(e=>e.preset==='fxuihit01')));
  await p.evaluate(()=>PGRTypewriter.complete());
  assert.equal(await p.locator('.rs-stage-track,[data-pgr-track=overlay],[data-rt-play=overlay]').count(),0);
  assert.equal(await p.locator('.rs-stage-speaker:visible').first().innerText(),'莱亚');
  assert.match(await p.locator('.rs-stage-dialogue').innerText(),/奥夫巴赫/);
  await shot(p,'theater-44-25');
  // 加了只说一声，2 秒就收；同一个键再点一次是移除，和小说、回顾里一样，还能撤销。
  await button(p.locator('.vn-client-actions'),'加书签').click();
  await menu(p,'常用','书签与最近');
  assert.match(await p.locator('.library-quote[data-here]').innerText(),/奥夫巴赫[^]*正在读这句/);
  await p.keyboard.press('Escape');
  await button(p.locator('.vn-client-actions'),'移除书签').click();
  await button(p.locator('.vn-client-actions'),'加书签').waitFor();
  assert.equal(await p.locator('.sr-drawer').count(),0);
  await button(p.locator('.pgr-notice'),'撤销').click();
  // 用键盘打开的面板，关掉后焦点回到原来的按钮。
  await button(p.locator('.vn-client-actions'),'移除书签').focus();
  for(const key of ['Tab','Tab','Enter'])await p.keyboard.press(key);
  await p.locator('.rv').waitFor();
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.activeElement.getAttribute('aria-label')==='回顾'||document.activeElement.textContent==='回顾',null,{timeout:3000});
  await menu(p);
  await shot(p,'menu-44-25');
  await button(p.locator('.so-actions'),'暂停演出').click();
  await p.locator('.library-paused').waitFor();
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(430);
  await at(p,'a396','immersive');
  await button(p,'继续演出').click();
  await button(p.locator('.vn-client-actions'),'隐藏').click();
  await button(p,'显示界面').click();
  await button(p.locator('.vn-client-actions'),'回顾').click();
  await button(p,'查找已读台词').click();
  const query=p.getByLabel('查找已读人名或台词');
  await query.fill('莱亚 奥夫巴赫');
  assert.equal(await p.locator('.rv-list .rv-row').count(),1);
  const colors=await query.evaluate(n=>[getComputedStyle(n).color,getComputedStyle(n).backgroundColor]);
  assert.notEqual(colors[0],colors[1]);
  await shot(p,'review');
  await p.locator('.rv-list .rv-row').hover();
  await button(p,'从这里继续').click();
  await at(p,'a396','immersive');
  await menu(p,'常用','换成小说');
  await at(p,'a396','novel');
  assert.match(await p.locator('.sr-book [aria-current=true]').first().innerText(),/奥夫巴赫/);
  await shot(p,'novel-44-25');
  await p.reload();await at(p,'a396','novel');
  await menu(p,'常用','书签与最近');
  await button(p.locator('.sr-drawer'),'移除书签').click();
  assert.equal(await p.locator('.library-quote').count(),0);
  await close(p);
  await p.locator('.sr-mode').click();
  await at(p,'a396','immersive');
  await button(p.locator('.vn-client-actions'),'返回本章').click();
  await p.locator('#pgr-home .gd-shell[data-view=stage]').waitFor();
  assert.equal(new URL(p.url()).pathname,'/book/pgr-1044');
  report.theater={effects,review:'莱亚 奥夫巴赫',bookmark:true,chapter:true};
  await p.close();
}

async function dialogueAlignment(browser) {
  const p=await page(browser,1920,1080);
  const geometry=async line=>{
    await goto(p,'ZX07125EA',line);
    await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
    await p.evaluate(()=>PGRTypewriter.complete());
    return p.evaluate(()=>{
      const credit=document.querySelector('.rs-stage-credit').getBoundingClientRect();
      const dialogue=document.querySelector('.rs-stage-dialogue').getBoundingClientRect();
      const speech=document.querySelector('.rs-stage-speech').getBoundingClientRect();
      return {rule:credit.bottom-speech.top,top:dialogue.top-speech.top,left:dialogue.left-speech.left,
        narrator:!!document.querySelector('.rs-stage-credit .pgr-narration-name')};
    });
  };
  const results=[];
  for(const [width,height] of [[1920,1080],[844,390],[390,844]]){
    await p.setViewportSize({width,height});
    const narration=await geometry('a127'), spoken=await geometry('a135');
    assert(narration.narrator&&!spoken.narrator);
    for(const key of ['rule','top','left'])assert(Math.abs(narration[key]-spoken[key])<1,JSON.stringify({width,height,key,narration,spoken}));
    results.push({width,height,narration,spoken});
  }
  report.dialogueAlignment=results;
  await p.close();
}

async function phonetic(browser) {
  const p=await page(browser);
  await goto(p,'ZX07125EA','a52');
  const stage=p.locator('.rs-stage-primary ruby').filter({hasText:'力量美丽'});
  await stage.waitFor();
  await p.evaluate(()=>PGRTypewriter.complete());
  const geometry=await stage.evaluate(ruby=>{
    const base=ruby.querySelector('.pgr-phonetic-base').getBoundingClientRect();
    const annotation=ruby.querySelector('rt').getBoundingClientRect();
    return {base:ruby.querySelector('.pgr-phonetic-base').textContent,annotation:ruby.querySelector('rt').textContent,
      above:annotation.top<base.top,centered:Math.abs((annotation.left+annotation.right)-(base.left+base.right))<4};
  });
  assert.deepEqual(geometry,{base:'力量',annotation:'美丽',above:true,centered:true});
  assert.ok(!(await p.locator('.rs-stage-primary').textContent()).includes('<phonetic'));
  await p.waitForFunction(()=>{
    const speech=document.querySelector('.rs-stage-speech');
    return speech&&Number(getComputedStyle(speech).opacity)>.9&&!PGRReaderEngine.inspect().loading;
  });
  await shot(p,'phonetic-theater');
  await goto(p,'ZX07125EA','a216');
  const latin=p.locator('.rs-stage-primary ruby').filter({hasText:'Willka太阳'});
  await latin.waitFor();
  await p.evaluate(()=>PGRTypewriter.complete());
  const latinGeometry=await latin.evaluate(ruby=>{
    const base=ruby.querySelector('.pgr-phonetic-base').getBoundingClientRect();
    const rt=ruby.querySelector('rt').getBoundingClientRect();
    const rule=ruby.closest('.rs-stage-speech').querySelector('.rs-stage-credit').getBoundingClientRect();
    return {gap:rt.top-rule.bottom,centered:Math.abs((rt.left+rt.right)-(base.left+base.right))<4};
  });
  assert(latinGeometry.gap>=3,JSON.stringify(latinGeometry));
  assert(latinGeometry.centered,JSON.stringify(latinGeometry));
  await shot(p,'phonetic-latin');
  const reveal=await latin.evaluate(async ruby=>{
    // Isolate the typewriter from the active stage's animation clock while
    // retaining its actual text and CSS. Slow the reveal to sample each step.
    const root=document.createElement('div');
    root.style.cssText='position:fixed;left:-10000px;width:800px';
    root.className='rs-stage rs-stage-theater';
    root.innerHTML='<div class="rs-stage-body"><div class="rs-stage-speech"><div class="rs-stage-dialogue"></div></div></div>';
    const primary=ruby.closest('.rs-stage-primary').cloneNode(true);
    root.querySelector('.rs-stage-dialogue').append(primary);
    document.body.append(root);
    const word=primary.querySelector('ruby');
    const oldSpeed=document.body.dataset.dialogSpeed;
    const until=async test=>{
      const deadline=performance.now()+3000;
      while(!test()&&performance.now()<deadline)await new Promise(requestAnimationFrame);
      return test();
    };
    try{
      document.body.dataset.dialogSpeed='200';
      PGRTypewriter.mount(root,'test-phonetic-reveal',{});
      const first=primary.style.clipPath;
      const height=primary.getBoundingClientRect().height;
      const initiallyPending=word.classList.contains('pgr-phonetic-pending');
      const progressed=await until(()=>primary.style.clipPath!==first);
      const stillPending=word.classList.contains('pgr-phonetic-pending');
      const revealed=await until(()=>!word.classList.contains('pgr-phonetic-pending'));
      return {initiallyPending,progressed,stillPending,revealed,stableHeight:height===primary.getBoundingClientRect().height};
    }finally{
      PGRTypewriter.stop();
      root.remove();
      if(oldSpeed===undefined)delete document.body.dataset.dialogSpeed;
      else document.body.dataset.dialogSpeed=oldSpeed;
    }
  });
  assert.deepEqual(reveal,{initiallyPending:true,progressed:true,stillPending:true,revealed:true,stableHeight:true});
  await goto(p,'ZX07125EA','a52','novel');
  const novelRuby=p.locator('.sr-book ruby').filter({hasText:'力量美丽'}).first();
  await novelRuby.waitFor();
  assert.equal(await novelRuby.locator('rt').textContent(),'美丽');
  await shot(p,'phonetic-novel');
  // Outline, underline, dashed underline, strike and glossary marks are drawn; words in angle brackets that a character says stay.
  for(const [movie,line,mark,words] of [['ZX06623BA','a532','o','卡桑德拉……是谁？'],['ZX06902BA','a446','u','天气晴'],['ZX05911BA','a395','s','选择？'],['ZX06705BA','a401','ud','亚利乌斯']]){
    await goto(p,movie,line);
    await p.locator('.rs-stage-primary .pgr-mark-'+mark).filter({hasText:words}).waitFor();
    assert.doesNotMatch(await p.locator('.rs-stage-primary').textContent(),/<\/?(?:o|u|ud|s|link)(?:=|>)/,movie+' '+line);
  }
  await goto(p,'ZX04216BA','a620');
  await p.locator('.rs-stage-primary').filter({hasText:'人类<homo_sapiens>拥有身体<body>'}).waitFor();
  report.phonetic={...geometry,latinBase:latinGeometry,reveal,novel:true,marks:true};
  await p.close();
}

// 剧情包里两种称呼写在一起，读者只看到自己选的那一种，翻页字幕的前文也一样。
async function address(browser) {
  const p=await page(browser);
  await goto(p,'ZX06617BA','a260');
  const text=p.locator('.rs-stage-dialogue');
  await text.filter({hasText:'他们都是这样度过的'}).filter({hasText:'他们开始轮流'}).waitFor();
  assert.doesNotMatch(await text.textContent(),/<|她们/);
  await menu(p,'文字');
  await button(p,'她').click();
  await close(p);
  await text.filter({hasText:'她们都是这样度过的'}).filter({hasText:'她们开始轮流'}).waitFor();
  assert.doesNotMatch(await text.textContent(),/<|他们/);
  await menu(p,'常用','换成小说');
  await at(p,'a260','novel');
  const row=p.locator('.sr-book [aria-current=true]').first();
  await row.filter({hasText:'她们开始轮流'}).waitFor();
  assert.doesNotMatch(await row.innerText(),/<|他们/);
  report.address=true;
  await p.close();
}

async function novel(browser) {
  const p=await page(browser,390,844,true);
  await goto(p,'ZX07110EA','a64','novel');
  assert.match(await p.locator('.sr-book [aria-current=true]').first().innerText(),/纯白色的光线/);
  assert(Number(await p.locator('.sr-read-progress').getAttribute('aria-valuenow'))<100);
  await p.locator('.sr-book-controls [aria-label="字号与纸色"]').tap();
  await part(p,'画面');
  assert.equal(await p.getByRole('switch',{name:'随文场景'}).count(),0);
  await p.getByRole('switch',{name:'显示插图'}).tap();
  await close(p);
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('.sr-book img')).some(img=>img.naturalWidth>0));
  await shot(p,'phone-illustrations');
  await p.locator('.sr-mode').tap();
  await at(p,'a64','immersive');
  // 沉浸式在手机上只有横屏。
  await p.setViewportSize({width:844,height:390});
  await goto(p,'ZX07125EA','a396');
  await p.locator('.rs-stage-dialogue:visible').waitFor();
  const layout=await p.evaluate(()=>{
    const {left,right,bottom}=document.querySelector('.rs-stage-dialogue').getBoundingClientRect();
    return {art:document.querySelector('.rs-stage-art').clientHeight,fits:document.body.scrollWidth<=innerWidth&&left>=0&&right<=innerWidth&&bottom<=innerHeight+1};
  });
  assert(layout.fits&&layout.art>200,JSON.stringify(layout));
  await menu(p,'画面');
  await button(p,'原比例').tap();await close(p);
  await shot(p,'phone-landscape');
  report.mobile=layout;
  await p.close();
}

// 手机横屏时每个回应选项都完整可见、点得到，不压人名和提问，也不被按键盖住。
async function phoneChoices(browser) {
  const p=await page(browser,844,390,true);
  const sizes=[[844,390],[667,375],[664,390]],seen={};
  // 四个选项、三个两行的长选项、三个短选项。
  for(const [scene,line,count] of [['HG16402BA','a231',4],['HG16103EA','a353',3],['ZX00101BA','a8',3]]){
    await goto(p,scene,line);
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      await p.waitForFunction(w=>innerWidth===w,width);
      const found=await p.evaluate(async()=>{
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        const keys=Math.max(...[...document.querySelectorAll('.vn-client-actions button')].map(key=>key.getBoundingClientRect().bottom));
        const asked=['.rs-stage-credit','.rs-stage-dialogue'].map(s=>document.querySelector(s).getBoundingClientRect());
        return [...document.querySelectorAll('.rs-stage-option')].map(option=>{
          const r=option.getBoundingClientRect(),x=r.right-24;
          return {left:r.left,top:r.top,bottom:r.bottom,height:r.height,apart:r.top>=keys,
            hit:[r.top+3,r.bottom-3].every(y=>option.contains(document.elementFromPoint(x,y))),
            clear:asked.every(a=>r.bottom<=a.top||r.top>=a.bottom||r.left>=a.right||r.right<=a.left)};
        });
      });
      const where=JSON.stringify([scene,width,height,found]);
      assert.equal(found.length,count,where);
      assert(found.every(o=>o.top>=0&&o.bottom<=height&&o.height>=43.9&&o.hit&&o.clear&&o.apart),where);
      seen[[scene,width,height].join(' ')]=Math.round(height-found.at(-1).bottom);
    }
  }
  await p.locator('.rs-stage-option').last().tap();
  await p.waitForFunction(()=>document.querySelector('.sr-page').dataset.readingLine!=='a8');
  report.phoneChoices=seen;
  await p.close();
}

// 手机横屏：一到三行的台词和点回应时，人名、横线和第一行都停在同一处；上面一排只有图标，不带底色，各自点得到。
async function phoneLine(browser) {
  const p=await page(browser,844,390,true),seen={};
  for(const [width,height] of [[844,390],[664,390],[667,375]]){
    await p.setViewportSize({width,height});
    const spots=[],rows=new Set;
    for(const [scene,line] of [['ZX06901BA','a14'],['ZX06901BA','a37'],['HG12202BA','a126'],['ZX06901BA','a71'],['HG16402BA','a231']]){
      await goto(p,scene,line);
      await p.waitForFunction(()=>document.querySelector('.rs-stage-primary')?.getClientRects().length);
      const found=await p.evaluate(async()=>{
        PGRTypewriter.complete();
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        const rect=s=>document.querySelector(s)?.getBoundingClientRect(),speech=document.querySelector('.rs-stage-speech');
        const text=rect('.rs-stage-primary'),apart=other=>!other?.width||text.right<=other.left||text.left>=other.right||text.bottom<=other.top||text.top>=other.bottom;
        return {spot:[rect('.rs-stage-speech').top,rect('.rs-stage-credit').top,text.top].map(Math.round),rows:Math.round(text.height/24),
          fits:text.bottom<=innerHeight&&speech.scrollHeight<=speech.clientHeight,clear:apart(rect('.pgr-next-arrow')),round:!!rect('.pgr-stage-back')?.width,
          keys:[...document.querySelectorAll('.vn-client-actions button:not(.pgr-back)')].map(key=>{
            const r=key.getBoundingClientRect(),style=getComputedStyle(key);
            return r.width>=44&&r.height>=44&&r.bottom<=50&&key.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&
              style.backgroundColor==='rgba(0, 0, 0, 0)'&&!parseFloat(style.borderTopWidth)&&!!(key.ariaLabel||key.textContent);})};
      });
      const where=JSON.stringify([scene,line,width,height,found]);
      assert(found.fits&&found.clear&&found.keys.length===8&&!found.round&&found.keys.every(Boolean),where);
      spots.push(found.spot.join());rows.add(found.rows);
    }
    assert.equal(new Set(spots).size,1,JSON.stringify([width,height,spots]));
    assert([1,2,3].every(n=>rows.has(n)),'one to three rows are covered: '+[...rows]);
    seen[width+'x'+height]=spots[0];
  }
  // 上一句：退一句并停下自动播放，第一句时按不动。
  await goto(p,'ZX06901BA','a37');
  await button(p,'自动').tap();
  await button(p,'上一句').tap();await at(p,'a36','immersive');
  assert.equal(await button(p,'自动').getAttribute('aria-pressed'),'false');
  await shot(p,'phone-line');
  report.phoneLine=seen;
  await p.close();
}

// 声波跟着人名；没有人名时停在台词上方。逐帧看到对白框滑入并停稳，换句和换尺寸也不能压字。
async function voiceWave(browser) {
  const p=await page(browser,1280,800);
  const watch=()=>p.evaluate(async()=>{
    let frames=0,covered=0,still=0,wave,name;
    for(const end=performance.now()+8000;still<30&&performance.now()<end;){
      await new Promise(requestAnimationFrame);
      still=document.querySelector('.rs-stage-speech')?.style.opacity===''?still+1:0;
      const canvas=document.querySelector('[data-native-voice-wave]'),text=document.querySelector('.rs-stage-primary');
      if(!canvas?.getClientRects().length||!text)continue;
      const words=document.createRange(),speaker=document.querySelector('.rs-stage-speaker:not(.pgr-narration-name)');
      words.selectNodeContents(text);wave=canvas.getBoundingClientRect();frames++;
      if([...words.getClientRects()].some(r=>r.left<wave.right-.5&&wave.left<r.right-.5&&r.top<wave.bottom-.5&&wave.top<r.bottom-.5))covered++;
      if(speaker?.getClientRects().length){words.selectNodeContents(speaker);name=words.getBoundingClientRect();}else name=undefined;
    }
    return {frames:still===30?frames:0,covered,gap:name&&wave.left-name.right,drift:name&&Math.abs((wave.top+wave.bottom-name.top-name.bottom)/2)};
  });
  const seen={};
  for(const [width,height] of [[1280,800],[390,844]]){
    await p.setViewportSize({width,height});
    for(const [scene,line,named] of [['ZX00101BA','a4',true],['ZX02613BA','a8',false],['HD05005BA','a268',false]]){
      await goto(p,scene,line);
      const found=await watch(),where=[scene,line,width].join(' ');
      assert(found.frames>10&&!found.covered,where+JSON.stringify(found));
      if(named)assert(found.gap>=0&&found.gap<20&&found.drift<3,where+JSON.stringify(found));
      seen[where]=found;
    }
  }
  await goto(p,'ZX00101BA','a4');
  await p.evaluate(()=>PGRTypewriter.complete());
  await p.locator('.rs-stage-dialogue').click();
  await at(p,'a5','immersive');
  const next=await watch();
  assert(next.frames>10&&!next.covered&&next.gap<20,JSON.stringify(next));
  report.voiceWave=seen;
  await p.close();
}

async function films() {
  const browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio','--autoplay-policy=document-user-activation-required']});
  try{
  const p=await page(browser,1240,780);
  // Playwright 每次在页面里执行代码都算读者点过，影片就不停着等了。所以被拦下之前只听控制台，不问页面。影片的声音是另一个播放器，被拦的是它。
  await p.addInitScript(()=>{const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){
    const result=play.call(this);result.catch(e=>{if(e.name==='NotAllowedError')console.debug('film held');});return result;};});
  await Promise.all([p.waitForEvent('console',m=>m.text()==='film held'),p.goto(url+'/movie/MC00001BA?line=a3&mode=immersive')]);
  await at(p,'a3','immersive');
  // 直接打开的网址，浏览器要先点一下才许出声，影片停着等。
  await p.waitForFunction(()=>'awaitingSound' in (document.querySelector('.pgr-film-screen[open] video')?.dataset||{}));
  await p.mouse.click(620,390);
  await p.waitForFunction(()=>document.querySelector('.pgr-film-screen[open] video')?.currentTime>.12);
  assert.equal(await p.locator('.sr-page').getAttribute('data-paused'),'false');
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.querySelector('.rs-stage-art > .pgr-film video')?.currentTime>.45);
  const layers=await p.evaluate(()=>{
    const film=document.querySelector('.rs-stage-art > .pgr-film'),fx=film.parentNode.querySelector('.pgr-fx-canvas');
    return {movie:Number(getComputedStyle(film).zIndex),fx:fx?Number(getComputedStyle(fx).zIndex):0,
      controls:film.querySelector('.pgr-film-tools').getBoundingClientRect().top,
      menu:document.querySelector('.vn-client-actions button').getBoundingClientRect().bottom};
  });
  assert(layers.movie>layers.fx && layers.controls>=layers.menu,JSON.stringify(layers));
  // The keys leave the picture by themselves and come back with the mouse.
  await p.mouse.move(620,300);await p.waitForFunction(()=>'idle' in document.querySelector('.pgr-film').dataset);
  await p.mouse.move(640,320);await p.waitForFunction(()=>!('idle' in document.querySelector('.pgr-film').dataset));
  await p.locator('.pgr-film-toggle').click();
  await p.waitForFunction(()=>document.querySelector('.pgr-film video').paused);
  await shot(p,'film-return');
  for(const [width,height] of [[1240,780],[844,390],[390,844]]){
    await p.setViewportSize({width,height});
    const apart=await p.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
const key=document.querySelector('.pgr-film-toggle').getBoundingClientRect(),back=document.querySelector('.vn-client-actions .pgr-back').getBoundingClientRect();
      return Math.max(key.left-back.right,key.top-back.bottom);
    });
    assert(apart>=20,'pause keeps clear of leave '+JSON.stringify([width,height,apart]));
  }
  await p.setViewportSize({width:1240,height:780});
  await menu(p,'常用','换成小说');await at(p,'a3','novel');
  const video=p.locator('.library-film video');
  await video.waitFor();
  await p.waitForFunction(()=>document.querySelector('.library-film video')?.currentTime>2);
  await p.locator('.library-film .pgr-film-big').click();
  await p.waitForFunction(()=>{const v=document.querySelector('.library-film video');return !v.paused&&v.currentTime>.14&&v.currentTime<2.4});
  await p.locator('.library-film .pgr-film-expand').click();
  await p.waitForFunction(()=>{const v=document.querySelector('.pgr-film-screen[open] video');return v&&!v.paused});
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>{const v=document.querySelector('.library-film > .pgr-film video');return v&&!v.paused&&!document.querySelector('.pgr-film-screen')});
  await menu(p);
  await p.waitForFunction(()=>document.querySelector('.library-film video')?.paused);
  await close(p);
  await shot(p,'film-novel');
  report.films=layers;
  await p.close();
  }finally{await browser.close();}
}

// 战斗里的影片排在战前剧情的末尾，一段接一段放完就翻到战后；旧链接落到同一段，地图的弹窗里没有影片。
async function battleFilms(browser) {
  const p=await page(browser,1240,780),line=n=>'battle-10290115-film-'+n;
  await p.goto(url+'/?read=pgr-1029&chapter=stage-video-10290115&mode=novel');
  await at(p,line(10118),'novel');
  assert.match(p.url(),/\/movie\/ZX04315BA/);
  assert.equal(await p.locator('.library-film').count(),3);
  // 视频自己的声音是日文，中文、英文另外放，读者可以换。
  await p.evaluate(()=>{window.dubs=[];const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(/video-voices/.test(this.src)&&!dubs.includes(this))dubs.push(this);return play.call(this)}});
  const film=p.locator('.library-film').first(),voice=film.locator('.pgr-voice-menu pgr-select');
  const heard=(dub,own)=>p.waitForFunction(([dub,own])=>{const v=document.querySelector('.library-film video'),a=dubs.find(a=>a.src);return !v.paused&&v.muted!==own&&(dub?a&&!a.paused&&!a.muted&&a.currentTime>.1&&Math.abs(a.currentTime-v.currentTime)<.4:!a||a.paused)},[dub,own]);
  await film.locator('.pgr-film-big').click();await heard(true,false);
  assert.deepEqual(await voice.evaluate(e=>[...e.querySelectorAll('option')].map(o=>o.textContent)),['中文','英文','日文']);
  await voice.evaluate(e=>{e.value='original';e.dispatchEvent(new Event('change',{bubbles:true}))});await heard(false,true);
  await voice.evaluate(e=>{e.value='zh';e.dispatchEvent(new Event('change',{bubbles:true}))});await heard(true,false);
  await goto(p,'ZX04315BA',line(10118));
  const end=()=>p.waitForFunction(()=>{const v=document.querySelector('.pgr-film-screen[open] video');if(!(v?.currentTime>.1))return false;v.currentTime=v.duration-.3;return true});
  for(const next of [10119,10120]){await end();await at(p,line(next),'immersive')}
  await end();await p.waitForURL(u=>u.pathname==='/movie/ZX04315EA');
  await p.waitForFunction(()=>!document.querySelector('.pgr-film-screen'));
  for(const [stage,book] of [[10290115,'pgr-1029'],[10260125,'pgr-1026']]){
    await p.goto(url+'/book/'+book);await p.locator('.sd-node').first().waitFor();
    await p.evaluate(id=>[...document.querySelectorAll('.sd-node')].find(node=>Object.values(node.dataset).includes(id)).click(),String(stage));
    await p.locator('.sd-detail .sd-play').first().waitFor();
    const keys=(await p.locator('.sd-detail .sd-play').allInnerTexts()).map(text=>text.trim());
    assert.deepEqual(keys,stage===10260125?['播放剧情']:['战前','战后']);
  }
  await p.close();
}

// 点立绘默认只翻到下一句，在设置里选“看人物资料”以后才弹出资料。
async function actorTap(browser) {
  const p=await page(browser),profile=p.locator('dialog[open],pgr-dialog[open]');
  const ready=()=>p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
  const actor=p.locator('.pgr-scene-layers [data-pgr-actor]:visible').first();
  const spot=async()=>{const b=await actor.boundingBox();return [b.x+b.width/2,Math.min(b.y+b.height*.4,500)]};
  await goto(p,'ZX00101BA','a5');await ready();await actor.waitFor();await p.evaluate(()=>PGRTypewriter.complete());
  assert.equal(await p.locator('[data-pgr-actor][role=button]').count(),0,'a portrait is not a button by default');
  await p.mouse.click(...await spot());
  await at(p,'a6','immersive');
  assert.equal(await profile.count(),0,'no profile by default');
  await goto(p,'ZX00101BA','a5');await ready();await actor.waitFor();
  await menu(p,'画面');await button(p,'看资料').click();
  await p.keyboard.press('Escape');
  await p.locator('[data-pgr-actor][role=button]').first().waitFor();
  await p.waitForTimeout(600);await p.mouse.click(...await spot());
  await p.locator('.pp-meta').first().waitFor();
  assert.deepEqual(await p.locator('.pp-card').evaluate(e=>[getComputedStyle(e).display,document.getElementById('dialog').dataset.archivePanel]),['grid','person'],'the profile keeps its own look');
  assert.equal(await p.locator('[data-reading-line]').getAttribute('data-reading-line'),'a5','the line stays');
  await p.reload();await ready();await p.locator('[data-pgr-actor][role=button]').first().waitFor();
  report.actorTap={byDefault:'next line',on:'profile',kept:true};
  await p.close();
}

// 顶栏：电脑和手机都只有图标；进入后清楚，一会儿没碰就变淡，碰到和键盘选中时恢复，开着的“自动”不变淡。
async function dock(browser) {
  const seen=[];
  for(const [width,height,touch] of [[1440,956,false],[1024,700,false],[844,390,true]]){
    const p=await page(browser,width,height,touch),bar=p.locator('.vn-client-actions'),key=name=>p.locator('.vn-dock-keys button[title="'+name+'"]');
    const clear=name=>key(name).evaluate(async e=>{await Promise.all(e.getAnimations().map(a=>a.finished));return +getComputedStyle(e).opacity});
    const rest=()=>p.locator('.vn-client-actions[data-calm]').waitFor();
    await goto(p,'ZX00101BA','a5');await bar.waitFor();
    const keys=await bar.locator('button:not(.pgr-back)').evaluateAll(list=>list.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);
      return r.width>=44&&r.height>=44&&r.right<=innerWidth&&parseFloat(s.fontSize)===0&&!parseFloat(s.borderTopWidth)&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&!!e.title}));
    assert(keys.length===8&&keys.every(Boolean),JSON.stringify([width,height,keys]));
    assert.equal(await p.locator('.pgr-stage-back:visible').count(),0,'one way back a line');
    await rest();assert.equal(await clear('设置'),.25);
    if(!touch){
      await key('设置').hover();assert.equal(await bar.getAttribute('data-calm'),null);assert.equal(await clear('设置'),1);
      await p.mouse.move(width/2,height/2);await rest();
      await key('回顾').focus();assert.equal(await bar.getAttribute('data-calm'),null,'the keyboard wakes it');
      await rest();await p.evaluate(()=>document.activeElement.blur());
      await key('自动播放').click();await p.mouse.move(width/2,height/2);await rest();
      assert(await key('停止自动播放').evaluate(e=>+getComputedStyle(e).opacity)>=.9,'what is on stays clear');
    }else{await key('设置').tap();await p.locator('.so').waitFor()}
    seen.push(width+'x'+height);await p.close();
  }
  // 窗口很窄时八个图标缩小，返回键仍点得到。
  const thin=await page(browser,360,740);await goto(thin,'ZX00101BA','a5');await thin.locator('.vn-dock-keys').waitFor();
  assert(await thin.evaluate(()=>{const keys=[...document.querySelectorAll('.vn-client-actions button')].map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);
    return keys.length===9&&keys.every((r,i)=>r.left>=0&&r.right<=innerWidth&&r.width>=26&&(!i||r.left>=keys[i-1].right-1))}),'nothing overlaps in a narrow window');
  await thin.close();
  report.dock=seen;
}

async function advanceControls(browser) {
  const p=await page(browser);
  await goto(p,'ZX00101BA','a4');
  await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
  await p.evaluate(()=>PGRTypewriter.complete());
  assert.equal(await p.locator('.pgr-advance-hint').count(),0);
  await p.locator('.pgr-next-arrow:visible').waitFor();
  await p.locator('#reading > .rs-stage').focus();
  await p.keyboard.press('Enter');
  await at(p,'a5','immersive');
  await goto(p,'ZX00101BA','a8');
  const choices=p.locator('.rs-stage-choices .rs-stage-option');
  await choices.nth(1).waitFor();
  await p.waitForFunction(()=>!document.querySelector('.rs-stage.pgr-immersive')?.getAnimations().some(a=>a.animationName==='ul-show'));
  await p.evaluate(()=>{
    window.__stageFlashed=false;
    document.querySelector('.rs-stage')?.addEventListener('animationstart',e=>{if(e.animationName==='ul-show')window.__stageFlashed=true;});
  });
  await choices.nth(1).click();
  await at(p,'a11','immersive');
  assert.deepEqual(await p.evaluate(()=>({
    flashed:window.__stageFlashed,
    shellVisible:!!document.querySelector('.shell'),
  })),{flashed:false,shellVisible:false});
  await goto(p,'ZX00101BA','a8');
  await choices.nth(1).waitFor();
  await choices.nth(1).focus();
  assert.equal(await p.locator('.pgr-advance-hint').count(),0);
  await p.keyboard.press('Enter');
  await at(p,'a11','immersive');
  report.advanceControls={hintAbsent:true,nextArrow:true,nextLine:true,choiceConfirmation:true};
  await p.close();
}

async function branches(browser) {
  const p=await page(browser);
  await goto(p,'ZX00101BA','a8','novel');
  const responses=p.locator('.sr-answers:not([data-answered]) .sr-answer');
  assert.equal(await responses.count(),3);
  assert.equal(await p.locator('.sr-book [data-row]').count(),5,'no future route in novel');
  await responses.nth(1).click();
  await at(p,'a11','novel');
  assert.equal(await responses.count(),2);
  await p.locator('.sr-mode').click();
  await at(p,'a11','immersive');
  await button(p.locator('.vn-client-actions'),'加书签').click();
  await menu(p,'常用','书签与最近');
  await resumeKey(p).click();
  assert.equal(await resumeKey(p).getAttribute('aria-pressed'),'true');
  await close(p);
  await button(p.locator('.vn-client-actions'),'回顾').click();
  await button(p,'查找已读台词').click();
  await button(p,'只看回应').click();
  assert.equal(await p.locator('.rv-list .rv-row').count(),1);
  await close(p);
  await menu(p,'常用','换成小说');
  // 几句都还在，点没选的那句就换过来。
  assert.equal(await p.locator('.sr-answers').first().locator('.sr-answer').count(),3);
  await p.locator('.sr-answers').first().locator('.sr-answer[data-choice-id="1"]').click();
  await at(p,'a9','novel');
  await p.goto(url+'/movie/ZX00101BA?mode=novel');
  await at(p,'a11','novel');
  await goto(p,'ZX00101BA','a9','novel');
  await menu(p,'常用','书签与最近');
  await resumeKey(p).click();
  assert.equal(await resumeKey(p).getAttribute('aria-pressed'),'false');
  await close(p);
  await p.goto(url+'/movie/ZX00101BA?mode=novel');
  await at(p,'a9','novel');
  await menu(p,'常用','从头读');
  await at(p,'a4','novel');
  assert.equal(await responses.count(),3);
  report.branch={first:'a11',reselected:'a9',manualResume:'a11',direct:'a9',automaticResume:'a9',reset:'a4'};
  await p.close();
}

// 书签在小说正文里留下笔迹。
async function penStrokes(browser) {
  const p=await page(browser,390,844,true);
  await p.addInitScript(()=>{
    window.drawn=0;
    document.addEventListener('animationstart',e=>{if(e.target.matches('.sr-book mark'))window.drawn++});
  });
  const drawn=()=>p.evaluate(()=>window.drawn);
  const strokes=()=>p.locator('.sr-book mark').allInnerTexts();
  await goto(p,'ZX07130BA','a955','novel');
  const line=p.locator('.sr-book [aria-current=true] p');
  const text=await line.innerText();
  await markHere(p);
  assert.deepEqual(await strokes(),[text],'the stroke covers the whole sentence');
  const toast=await p.locator('.pgr-notice').filter({hasText:'已加入书签'}).elementHandle();
  // 等它滑到位再量。
  await toast.evaluate(n=>Promise.all(n.getAnimations().map(slide=>slide.finished)));
  const covered=await toast.evaluate(n=>{
    const a=n.getBoundingClientRect();
    return [...document.querySelectorAll('.sr-page button')].filter(button=>{
      const b=button.getBoundingClientRect();
      return b.width&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    }).map(button=>button.getAttribute('aria-label')||button.textContent);
  });
  assert.deepEqual(covered,[],'the notice leaves every button free');
  assert.equal(await drawn(),1,'a new stroke is drawn once');
  assert(await p.locator('.sr-book mark').evaluate(n=>n.getClientRects().length)>=3);
  assert.equal(await line.innerText(),text);
  await p.reload();await at(p,'a955','novel');
  assert.deepEqual(await strokes(),[text],'the stroke survives a reload');
  assert.equal(await drawn(),0,'an existing stroke is not drawn again');
  await markHere(p);
  assert.deepEqual(await strokes(),[]);
  await markHere(p);
  await p.waitForFunction(()=>window.drawn);
  assert.equal(await drawn(),1,'a stroke added again is drawn again');
  await goto(p,'ZX07101BA','a298','novel');
  await markHere(p);
  assert.equal(await p.locator('.sr-book mark ruby').count(),1);
  report.penStrokes=true;
  await p.close();
}

// 书签加在读者指定的那一句，和滚到哪里无关。
async function lineMarks(browser) {
  const p=await page(browser,1280,800);
  await p.context().grantPermissions(['clipboard-read','clipboard-write']);
  const lines=p.locator('.sr-book [data-row] > p'),bar=p.locator('.sr-mark-bar'),area=p.locator('.sr-book-scroll');
  const strokes=()=>p.locator('.sr-book mark').allInnerTexts();
  const top=()=>area.evaluate(n=>n.scrollTop);
  const hidden=()=>p.locator('.sr-page').getAttribute('data-clean');
  const reading=()=>p.locator('.sr-page').getAttribute('data-reading-line');
  // 屏幕中间的旁白。人名不划笔迹，旁白的整段就是整句。
  const narration=()=>lines.evaluateAll(list=>list.flatMap((n,i)=>{
    const r=n.getBoundingClientRect();
    return r.top>innerHeight*.35&&r.bottom<innerHeight-110&&!n.querySelector('b')&&n.innerText.length>8?[i]:[];
  }));
  const drag=async(from,to)=>{
    const a=await lines.nth(from).boundingBox(),b=await lines.nth(to).boundingBox();
    await p.mouse.move(a.x+45,a.y+16);await p.mouse.down();
    await p.mouse.move(b.x+90,b.y+16,{steps:6});
    assert.equal(await bar.count(),0,'nothing covers the text while dragging');
    await p.mouse.up();
    await bar.waitFor();
  };
  await goto(p,'ZX07130BA','a955','novel');
  const [one,two]=await narration();
  const first=await lines.nth(one).innerText(),second=await lines.nth(two).innerText();

  // 选中几个字，划整句。
  const place=await top();
  await drag(one,one);
  assert((await bar.innerText()).includes(first.slice(0,8)),'the bar names the sentence');
  const over=await bar.boundingBox(),line=await lines.nth(one).boundingBox();
  assert(over.y+over.height<=line.y+4||over.y>=line.y+20,'the bar does not cover the selection');
  await button(bar,'加书签').click();
  assert.deepEqual(await strokes(),[first]);
  assert(Math.abs(await top()-place)<1,'the page stays where it was');
  assert.equal(await hidden(),'false');
  const told=p.locator('.pgr-notice').filter({hasText:/^已加入书签$/});
  await told.waitFor();
  assert.equal(await told.getByRole('button').count(),0);
  await told.waitFor({state:'detached',timeout:3000});
  // 点笔迹可以移除。
  await p.locator('.sr-book mark').click();
  await button(bar,'移除书签').click();
  assert.deepEqual(await strokes(),[]);
  // 移除的能在提示条里撤销，过一会儿提示自己消失。
  await button(p.locator('.pgr-notice'),'撤销').click();
  await p.waitForFunction(()=>document.querySelector('.sr-book mark'));
  assert.deepEqual(await strokes(),[first]);
  await p.locator('.pgr-notice').waitFor({state:'detached'});
  await p.locator('.sr-book mark').click();
  await button(bar,'移除书签').click();
  assert.deepEqual(await strokes(),[]);

  // 跨几句时加在开头那句，并写明。
  await drag(one,two);
  assert.match(await bar.innerText(),/选了 \d+ 句，加在开头这句/);
  assert.equal(await p.locator('.sr-book [data-target]').innerText(),first);
  await button(bar,'复制').click();
  await bar.waitFor({state:'detached'});
  assert((await p.evaluate(()=>navigator.clipboard.readText())).includes(second.slice(0,3)));
  // Esc 只收起小条；点别处也只收起，再点一下才隐藏工具栏。
  await drag(one,one);
  await p.keyboard.press('Escape');
  await bar.waitFor({state:'detached'});
  await at(p,'a955','novel');
  await drag(one,one);
  await lines.nth(two).click();
  await bar.waitFor({state:'detached'});
  assert.equal(await hidden(),'false');
  await lines.nth(two).click();
  assert.equal(await hidden(),'true');
  await lines.nth(two).click();
  assert.equal(await hidden(),'false');
  assert.deepEqual(await strokes(),[]);

  // 页边图标跟着鼠标走，整页只有一个，不占 Tab。
  const margin=p.locator('.sr-margin-mark');
  await lines.nth(one).hover();
  await lines.nth(two).hover();
  assert.equal(await margin.getAttribute('aria-label').then(name=>name.startsWith('加书签：')),true);
  assert.equal(await margin.getAttribute('tabindex'),'-1');
  const icon=await margin.boundingBox();
  assert(icon.width>=44&&icon.height>=44);
  await margin.click();
  assert.deepEqual(await strokes(),[second]);
  await shot(p,'line-marks-margin');
  assert.match(await margin.getAttribute('aria-label'),/^移除书签：/);
  await margin.click();
  assert.deepEqual(await strokes(),[]);

  // 选一句：翻到别处再点，划的是点中的那句，点完就退出、回到原处，读到的位置不变。画面底下不出东西。
  const spot=await top(),where=await reading();
  const pin=button(p,'选一句加书签'),lit=()=>pin.getAttribute('aria-pressed');
  await pin.click();
  assert.equal(await lit(),'true');
  assert.equal(await bar.count(),0,'nothing covers the bottom while picking');
  await pin.click();
  assert.equal(await lit(),'false','the same key cancels');
  await pin.click();
  await area.evaluate(n=>{n.scrollTop-=900;});
  const [far]=await narration(),text=await lines.nth(far).innerText();
  await lines.nth(far).click();
  assert.deepEqual(await strokes(),[text]);
  assert.equal(await lit(),'false','one line, then out');
  await p.waitForTimeout(300);
  assert(Math.abs(await top()-spot)<2);
  await at(p,where,'novel');

  // 键盘：B 进入，上下键换句，回车加上并退出，Esc 只退出选句。
  await p.keyboard.press('b');
  const aimed=()=>p.locator('.sr-book [data-target] > p').innerText();
  const start=await aimed();
  await p.keyboard.press('ArrowDown');
  assert.notEqual(await aimed(),start);
  await p.keyboard.press('Enter');
  assert.equal((await strokes()).length,2);
  assert.equal(await lit(),'false');
  await p.locator('.pgr-notice').filter({hasText:'已加入书签'}).waitFor();
  await p.keyboard.press('b');
  await p.keyboard.press('Escape');
  assert.equal(await lit(),'false');
  assert.equal((await strokes()).length,2);
  await at(p,where,'novel');

  // 选句时点到选项，不会替读者作答。
  await goto(p,'ZX00101BA','a8','novel');
  await button(p,'选一句加书签').click();
  await p.locator('.sr-answer').first().click();
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.sr-answers:not([data-answered]) .sr-answer').count(),3);
  await at(p,'a8','novel');

  // 回顾里补加前面读过的一句，正在读的位置不动。
  await goto(p,'ZX07125EA','a396');
  await button(p.locator('.vn-client-actions'),'回顾').click();
  const row=p.locator('.rv-list .rv-row').nth(-3),said=await row.locator('p').evaluate(n=>[...n.childNodes].filter(c=>c.className!=='rv-name').map(c=>c.textContent).join(''));
  await row.hover();
  await button(row,'加书签').click();
  assert.equal(await button(row,'移除书签').getAttribute('aria-pressed'),'true');
  await shot(p,'line-marks-review');
  await close(p);
  await at(p,'a396','immersive');
  await button(p.locator('.vn-client-actions'),'加书签').click();
  await p.locator('.pgr-notice').filter({hasText:/^已加入书签$/}).waitFor();
  await menu(p,'常用','换成小说');
  await at(p,'a396','novel');
  const both=await strokes();
  assert.equal(both.length,2);
  assert(both[0].includes(said));
  await p.close();

  // 手指选的，小条停在屏幕下方。这里只模拟选区，长按要在真机上看。
  const phone=await page(browser,390,664,true);
  await goto(phone,'ZX07130BA','a955','novel');
  await phone.locator('.sr-book [aria-current=true] > p').evaluate(n=>{
    for(const type of ['pointerdown','pointercancel'])n.dispatchEvent(new PointerEvent(type,{pointerType:'touch',bubbles:true}));
    const text=document.createTreeWalker(n,NodeFilter.SHOW_TEXT).nextNode();
    getSelection().setBaseAndExtent(text,0,text,3);
  });
  const dock=phone.locator('.sr-mark-bar');
  await dock.waitFor();
  const seat=await dock.boundingBox();
  assert(seat.x===0&&seat.width===390&&seat.y>664/2&&Math.abs(seat.y+seat.height-664)<1);
  for(const key of await dock.getByRole('button').all()){
    const box=await key.boundingBox();
    assert(box.width>=44&&box.height>=44);
  }
  await button(dock,'加书签').tap();
  assert.equal(await phone.locator('.sr-book mark').count(),1);
  assert.equal(await dock.count(),0);
  await phone.locator('.sr-book mark').tap();
  await button(dock,'移除书签').tap();
  assert.equal(await phone.locator('.sr-book mark').count(),0);
  assert.equal(await phone.locator('.sr-page').getAttribute('data-clean'),'false');
  report.lineMarks=true;
  await phone.close();
}

// 一章读完有一页结尾，写明下一章。换章先报章名，连点不会冲过去。
async function endings(browser) {
  const ending='.sr-ending',card='.sr-chapter-card',settle=700;
  // 手机上小说竖着看，沉浸式横着看。
  const hold=async(p,width,height)=>{if(await p.evaluate(()=>matchMedia('(pointer:coarse)').matches))await p.setViewportSize({width,height});};
  const novelEnd=async(p,scene)=>{
    await hold(p,390,844);
    await p.goto(url+'/movie/'+scene+'?mode=novel');
    await p.locator('.sr-book').waitFor();
    for(let i=0;i<30&&await p.locator('.sr-answers:not([data-answered])').count();i++){
      assert.equal(await p.locator(ending).count(),0,'no closing page before the last answer');
      const rows=await p.locator('.sr-book [data-row]').count();
      await p.locator('.sr-answers').last().locator('.sr-answer').last().click();
      await p.waitForFunction(n=>document.querySelectorAll('.sr-book [data-row]').length>n,rows);
    }
  };
  const stageEnd=async p=>{
    await p.locator('.sr-mode').click();await hold(p,844,390);
    await p.locator('.sr-page[data-mode=immersive]').waitFor();
    await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
    for(let i=0;i<20&&!await p.locator(ending).count();i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(250);}
    await p.locator(ending).waitFor();
  };
  const p=await page(browser,390,844,true);
  await novelEnd(p,'ZX00101BA');
  // 下一节是铺满底部的封面，图取下一节自己的场景图。
  const nextSection=p.locator('.sr-next');
  assert.match(await nextSection.innerText(),/^下一节\s+1-1/);
  await p.waitForFunction(()=>{const img=document.querySelector('.sr-next img');return img?.complete&&img.naturalWidth>0;});
  // 正文和封面之间是这一节的回顾，人只列这一节的；不要的时候整块收起。
  const summary=await p.locator(ending).innerText();
  assert.match(summary,/灰鸦过境[^]*本节完[^]*出场的人[^]*露西亚/);assert.doesNotMatch(summary,/哈桑|尼科拉/);
  await p.evaluate(()=>{document.documentElement.dataset.sec='now';});await p.locator(ending).waitFor({state:'detached'});
  await p.evaluate(()=>{delete document.documentElement.dataset.sec;});await p.locator(ending).waitFor();
  const across=await nextSection.evaluate(n=>[n.getBoundingClientRect().width,n.closest('.sr-book-scroll').clientWidth]);assert.equal(...across);
  // 刚选完回应时页面还在滑，停稳了再滚到底。
  await p.waitForFunction(()=>{const n=document.querySelector('.sr-book-scroll');n.scrollTop=n.scrollHeight;return document.querySelector('.sr-read-progress').getAttribute('aria-valuenow')==='100';},null,{polling:200});
  await novelEnd(p,'ZX00112EA');
  const box=p.locator('.sr-book-scroll');
  // Even with 连续阅读 the page waits for the reader.
  await p.locator('.sr-book-controls [aria-label="字号与纸色"]').tap();
  await part(p,'画面');await p.getByRole('switch',{name:'连续阅读'}).tap();
  await close(p);
  await box.evaluate(a=>{a.dispatchEvent(new WheelEvent('wheel',{bubbles:true}));a.scrollTop+=a.querySelector('.sr-ending').getBoundingClientRect().top-a.getBoundingClientRect().bottom+2;});
  await at(p,'a106','novel');
  assert.equal(await p.locator('.sr-read-progress').getAttribute('aria-valuenow'),'100');
  await box.evaluate(a=>{a.scrollTop=a.scrollHeight;});
  await p.waitForTimeout(1500);
  await at(p,'a106','novel');
  assert.match(await p.locator(ending).innerText(),/涂鸦艺术[^]*出场的人[^]*露西亚[^]*接着读：往何处逃离/);
  assert.doesNotMatch(await p.locator(ending).innerText(),/收藏/);
  assert.equal(await button(p,'全屏').count(),0,'nothing floats over the next chapter');
  await shot(p,'ending-novel');
  // 另外三种样子，都写着下一章。
  for(const look of ['a','b','c']){
    await p.evaluate(look=>{document.documentElement.dataset.end=look;},look);
    await p.locator('.se[data-kind='+look+']').waitFor();
    assert.match(await p.locator('.se').innerText(),/往何处逃离/);
  }
  await p.evaluate(()=>{delete document.documentElement.dataset.end;});await p.locator(ending).waitFor();
  await markHere(p);
  assert.match(await p.locator('.sr-ending-saved').innerText(),/稍作休整/);
  await stageEnd(p);
  assert.match(await p.locator('.sr-ending-saved').innerText(),/稍作休整/);
  await shot(p,'ending-stage');
  assert.equal(await button(p,'返回目录').count(),1);
  // On a short screen the page says that there is more, and shows all of it.
  await p.setViewportSize({width:844,height:300});
  for(let i=0;i<5&&await p.locator('.sr-ending-more').count();i++){await p.locator('.sr-ending-more').tap();await p.waitForTimeout(600);}
  await p.locator('.sr-ending-more').waitFor({state:'detached'});
  const quote=await p.locator('.sr-ending-saved').boundingBox(),foot=await p.locator('.sr-ending-next').boundingBox();
  assert(quote.y+quote.height<=foot.y,'saved lines end above the next chapter');
  await p.setViewportSize({width:844,height:390});
  await button(p,'回到最后一句').tap();
  await at(p,'a106','immersive');
  assert.equal(await p.locator(ending).count(),0);
  await p.waitForFunction(()=>!PGRReaderEngine.dialogue.inspect().held);
  await p.evaluate(async()=>{
    // The tap that follows at once, without the delay of a remote click.
    while(!document.querySelector('.sr-ending')){
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
      await new Promise(requestAnimationFrame);
    }
    document.querySelector('.sr-ending').click();
  });
  await p.waitForTimeout(settle);
  assert.equal(await p.locator(ending).count(),1,'a quick second tap stays on the closing page');
  await p.waitForTimeout(settle);
  await p.touchscreen.tap(80,360);
  await p.locator(card).waitFor();
  assert.match(await p.locator(card).innerText(),/往何处逃离/);
  for(let i=0;i<10;i++){await p.touchscreen.tap(80,360);await p.waitForTimeout(40);}
  await p.locator(card).waitFor({state:'detached'});
  assert.equal(new URL(p.url()).pathname,'/movie/JZ10201BB','ten taps stay in the next chapter');
  await p.waitForFunction(()=>!PGRReaderEngine.dialogue.inspect().held);
  // 序章的影片在另一本书里：0-3 的影片后面还有正文，不算章末；地图最后的合集读完接第 01 章。
  await novelEnd(p,'ZX00003CG');
  assert.doesNotMatch(await p.locator('.sr-book').innerText(),/本章完/,'the film of 0-3 is not the end of the prologue');
  await p.locator('.sr-book-controls button').last().tap();
  await p.waitForURL(/ZX00003EA/);
  await novelEnd(p,'MC00001BA');
  assert.match(await p.locator('.sr-ending-next').innerText(),/涂鸦艺术/);
  await novelEnd(p,'ZX07231BA');
  assert.match(await p.locator('.sr-ending-next').innerText(),/没有章节/);
  // Someone the client has not drawn is still named; nameless speakers are not.
  assert.match(await p.locator('.sr-ending-cast').innerText(),/莉莉丝[^]*欧内斯特$/);
  await box.evaluate(a=>{a.scrollTop=a.scrollHeight;});
  await p.waitForTimeout(300);
  await stageEnd(p);
  await p.waitForTimeout(settle);
  await p.touchscreen.tap(195,640);
  assert.equal(await p.locator(ending).count(),1);
  await p.locator('.sr-ending-next').tap();
  await p.locator('#pgr-home .gd-shell').waitFor();
  // Following one person adds that person's next chapter, unless the directory's next one is the same.
  const follow=p.locator('.sr-ending-follow'),person=name=>p.evaluate(n=>localStorage.setItem('pgr-following-person',n),name);
  await person('露娜');
  await novelEnd(p,'ZX00112EA');
  await p.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>/\/pgr\/app-/.test(r.name)));
  await p.locator('.sr-ending-next').scrollIntoViewIfNeeded();
  await p.waitForTimeout(settle);
  assert.match(await p.locator('.sr-ending-next').innerText(),/往何处逃离/);
  assert.equal(await follow.count(),0,'the same chapter is offered once');
  await person('罗兰');
  await novelEnd(p,'ZX00112EA');
  await follow.waitFor();
  assert.equal(await follow.innerText(),'接着读罗兰的故事：《03 终末展览》');
  assert.match(await p.locator('.sr-ending-next').innerText(),/^接着读：往何处逃离/);
  assert((await follow.boundingBox()).height>=44);
  await stageEnd(p);
  await follow.waitFor();
  await p.waitForTimeout(settle);
  await follow.tap();
  await p.waitForFunction(()=>PGRHome.selection().book.id==='pgr-1003');
  await p.waitForFunction(()=>!PGRReaderEngine.inspect().loading);
  assert.equal(await p.locator(ending).count(),0);
  assert.equal(await p.evaluate(()=>PGRHome.positions[JSON.stringify(['pgr-1001','ZX00112EA'])]?.readToEnd??Object.entries(PGRHome.positions).find(([k])=>k.includes('ZX00112EA'))?.[1].readToEnd),true);
  report.endings={novel:true,stage:true,card:true,last:true};
  await p.close();
}

// 书签页是一张张摘抄卡，移除后可以撤销。
async function bookmarks(browser) {
  const p=await page(browser,390,844,true);
  const panel=async()=>{
    await menu(p,'常用','书签与最近');
  };
  const quotes=()=>p.locator('.library-quote q').allInnerTexts();
  const strokes=()=>p.locator('.sr-book mark').allInnerTexts();
  await goto(p,'ZX07130BA','a955','novel');
  await panel();
  await p.locator('.sr-drawer').getByText('还没有书签').waitFor();
  await close(p);
  await markHere(p);
  await goto(p,'ZX07101BA','a298','novel');
  await markHere(p);

  // 移除第二张，再撤销：位置、续读和正文笔迹都与移除前相同。
  await goto(p,'ZX07130BA','a955','novel');
  await panel();
  const before=await quotes();
  assert.equal(before.length,2);
  await p.locator('.library-quote .library-still img').first().waitFor({state:'attached'});
  const [art,card]=await p.locator('.library-quote').first().evaluate(n=>[n.querySelector('.library-quote-art'),n].map(x=>x.clientWidth));
  assert.equal(art,card,'a few bookmarks keep the wide picture');
  await resumeKey(p.locator('.library-quote').nth(1)).click();
  await button(p.locator('.library-quote').nth(1),'移除书签').click();
  assert.deepEqual(await quotes(),before.slice(0,1));
  assert.deepEqual(await strokes(),[]);
  await button(p.locator('.pgr-notice'),'撤销').click();
  await p.locator('.library-quote').nth(1).waitFor();
  assert.deepEqual(await quotes(),before);
  assert.equal(await resumeKey(p.locator('.library-quote').nth(1)).getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('.sr-book mark').count(),1);
  await shot(p,'bookmarks');
  await p.reload();await at(p,'a955','novel');
  await panel();
  assert.deepEqual(await quotes(),before,'an undone removal is saved');
  await p.locator('.library-quote-open').first().click();
  await at(p,'a298','novel');
  // 去看书签会换掉原来的位置，提示里有回去的键。
  await button(p.locator('.pgr-notice'),'回到刚才那里').click();
  await at(p,'a955','novel');
  assert.equal(await p.evaluate(()=>Object.entries(PGRHome.positions).find(([key])=>key.includes('ZX07101BA'))[1].line),'a298');
  await panel();await p.locator('.library-quote-open').first().click();await at(p,'a298','novel');
  // 从“下次从这里读”打开时说一声，读得更远的那句也过得去。
  await p.evaluate(()=>{
    const row=JSON.parse(localStorage.getItem('pgr:story:v1:history')).find(r=>r.scene==='zx07130ba');
    localStorage.setItem('pgr:story:v1:history',JSON.stringify([{...row,index:row.index+1,node:958}]));
  });
  await p.goto(url+'/movie/ZX07130BA?mode=novel');await at(p,'a955','novel');
  await button(p.locator('.pgr-notice'),'去上次读到的那句').click();
  await at(p,'a958','novel');
  await goto(p,'ZX07101BA','a298','novel');

  // 旧版书签仍在同一页。超过三张时按章归拢，新的在前；撤销后画面和存储的顺序都不变。
  const stored=()=>p.evaluate(()=>localStorage.getItem('pgr:story:v1:pins'));
  await p.evaluate(()=>{
    const other=PGRCatalog.books.find(b=>b.chapters.some(c=>c.movie==='ZX00101BA')).id.replace('pgr-','');
    localStorage.setItem('pgr:story:v1:pins',JSON.stringify([
      {chapter:'1044',scene:'zx07101ba',label:'44-1',quote:'旧书签一',node:299,read:'novel'},
      {chapter:other,scene:'zx00101ba',label:'1-1',quote:'别章书签',node:4,read:'novel'},
      {chapter:'1044',scene:'zx07130ba',label:'44-30',quote:'旧书签二',node:958,read:'novel'}]));
  });
  const original=await stored();
  await panel();
  const rows=()=>p.locator('.library-quotes li').evaluateAll(list=>list.map(n=>n.querySelector('h4,q')?.textContent));
  const all=await rows();
  await p.locator('.sr-drawer').getByText('共 5 张书签，来自 2 章').waitFor();
  assert.deepEqual((await quotes()).slice(2),['旧书签一','旧书签二','别章书签']);
  assert.equal(await p.locator('.library-quotes h4').count(),2);
  const sizes=await p.locator('.library-quote-foot button').evaluateAll(list=>list.map(n=>n.getBoundingClientRect()).map(r=>Math.min(r.width,r.height)));
  assert(Math.min(...sizes)>=44);
  for(const at of [3,4]){
    await button(p.locator('.library-quote').nth(at),'移除书签').click();
    assert.equal((await quotes()).length,4);
    await button(p.locator('.pgr-notice'),'撤销').click();
    await p.locator('.library-quote').nth(4).waitFor();
    assert.deepEqual(await rows(),all);
    assert.equal(await stored(),original);
  }
  await shot(p,'bookmarks-many');
  await p.locator('.library-quote-open').nth(3).click();
  await at(p,'a958','novel');
  // 早先版本的书签一样有笔迹，一样能在正文里移除和撤销。
  assert.equal((await strokes()).length,2);
  await markHere(p);
  assert.equal((await strokes()).length,1);
  await button(p.locator('.pgr-notice'),'撤销').click();
  assert.equal((await strokes()).length,2);
  assert.equal(await stored(),original);

  // 目录里的书签是同一页：点得开、移除能撤销，备份在最下面。
  await p.goto(url+'/book/pgr-1044?view=section');
  await p.locator('[data-gd=favorites]').first().click();
  const desk=p.locator('#dialog');
  await desk.getByText('共 5 张书签，来自 2 章').waitFor();
  assert.deepEqual(await rows(),all);
  await button(desk.locator('.library-quote').first(),'移除书签').click();
  await desk.getByText('共 4 张书签').waitFor();
  await button(p.locator('.pgr-notice'),'撤销').click();
  await desk.getByText('共 5 张书签').waitFor();
  assert.deepEqual(await rows(),all);
  await button(desk,'备份和转移').click();
  await desk.getByText('转移书签').waitFor();
  assert.doesNotMatch(await desk.innerText(),/收藏/);
  await shot(p,'bookmarks-desk');
  const target=await p.evaluate(()=>PGRHome.favorites[0].lineId);
  await desk.locator('.library-quote-open').first().click();
  await at(p,target,'novel');
  report.bookmarks={undo:true,old:true,back:true,desk:true};
  await p.close();
}

// 把本机记录写成“读完这些节，停在某一节，隔了几个小时”。只在目录页写，阅读器离开时会存自己的进度。
async function reads(p,finished,{at,line='',hours=8,favorites=[],node,confirmed=[]}={}) {
  await p.goto(url+'/');
  await p.waitForFunction(()=>window.PGRCatalog?.books&&document.querySelector('.gd-shell'));
  await p.evaluate(({finished,at,line,hours,favorites,node,confirmed})=>{
    const spot=movie=>{for(const b of PGRCatalog.books)for(const c of b.chapters)if(c.movie===movie)return [b.id,c.id];};
    const pos={},mark=(movie,value)=>{const [b,c]=spot(movie);pos[JSON.stringify([b])]={chapter:c};pos[JSON.stringify([b,c])]=value;return b;};
    for(const movie of finished)mark(movie,{line:'',choices:{},readToEnd:true});
    for(const book of confirmed)pos[JSON.stringify([book])]={chapter:'',readConfirmed:true};
    const current=at?mark(at,{line,choices:{}}):'';
    const edition=JSON.parse(document.getElementById('published-library').textContent).edition;
    localStorage.setItem('folio-reader-state-v1'+edition,JSON.stringify({settings:{},pos,favorites,current}));
    localStorage.setItem('pgr:story:v1:history',JSON.stringify(at?[{chapter:current.slice(4),scene:at.toLowerCase(),label:at,index:0,node,read:'novel',
      ...(hours==null?{}:{at:Date.now()-hours*3600000})}]:[]));
  },{finished,at,line,hours,favorites,node,confirmed});
}
const PROLOGUE=['ZX00000BA','ZX00001BA','ZX00002BA','ZX00003BA','ZX00003EA'];

// 隔了一阵子回来，先用三句话接上故事。只说读完的部分，连着读和跳着读的人都看不到。
async function recap(browser) {
  const p=await page(browser,390,844,true);
  const note='.sr-recap',card='.sr-recap-card',read=[...PROLOGUE,'ZX00101BA','ZX00101EA','ZX00102BA'];
  const open=async(scene,mode='novel')=>{
    await p.goto(url+'/movie/'+scene+'?mode='+mode);
    await p.locator('.sr-page[data-mode='+(mode==='novel'?'novel':'immersive')+']').waitFor();
  };
  await reads(p,read,{at:'ZX00103BA',line:'a12'});
  await open('ZX00103BA');
  await at(p,'a12','novel');
  assert.match(await p.locator(note).innerText(),/前情[^]*幸存的补给兵[^]*从这里接着读/);
  assert.equal(await p.locator(note+' li').count(),3);
  const place=()=>p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    return {bar:box('.sr-bar').bottom,recap:box('.sr-recap').top,end:box('.sr-recap').bottom,line:box('.sr-book [aria-current=true] p').top,foot:box('.sr-book-controls').top};
  });
  const spot=await place();
  assert(spot.recap>=spot.bar&&spot.line>=spot.end&&spot.line<spot.foot,'the recap and the line to go on from share the screen');
  await shot(p,'recap-novel');
  const percent=()=>p.locator('.sr-read-progress').getAttribute('aria-valuenow'),withRecap=await percent();
  await p.locator(note+' summary').tap();
  assert.equal(await p.locator(note+' li').first().isVisible(),false);
  await at(p,'a12','novel');
  await p.reload();await at(p,'a12','novel');
  assert.equal(await p.locator(note).count(),0,'reading on without a break');
  assert.equal(withRecap,await percent(),'the recap does not count as reading');

  // 矮屏手机先只露第一句，接着读的那一句下面还看得到至少 6 行正文。
  await p.setViewportSize({width:390,height:664});
  await reads(p,read,{at:'ZX00103BA',line:'a12'});
  await open('ZX00103BA');await at(p,'a12','novel');
  assert.equal(await p.locator(note+' li').first().isVisible(),false);
  await p.locator(note+' summary').getByText('小队赶到集合点').waitFor();
  const lines=await p.evaluate(()=>{
    const foot=document.querySelector('.sr-book-controls').getBoundingClientRect().top,tops=new Set();
    for(let row=document.querySelector('.sr-book [aria-current=true]').nextElementSibling;row;row=row.nextElementSibling){
      const range=document.createRange();range.selectNodeContents(row);
      for(const box of range.getClientRects())if(box.height&&box.bottom<=foot)tops.add(Math.round(box.bottom/8));
    }
    return tops.size;
  });
  assert(lines>=6,'lines below the resumed sentence: '+lines);
  await shot(p,'recap-short');
  await p.locator(note+' summary').tap();
  assert.equal(await p.locator(note+' li').last().isVisible(),true);
  await p.setViewportSize({width:390,height:844});

  const told=async(finished,options,scene=options.at,mode)=>{
    await reads(p,finished,options);await open(scene,mode);
    return p.locator(note+','+card).count();
  };
  assert.equal(await told(read,{at:'ZX00103BA',hours:1}),0,'one hour is not a break');
  assert.equal(await told(read,{at:'ZX00103BA',hours:null}),1,'a record from before the time was kept');
  assert.equal(await told(read.slice(1),{at:'ZX00103BA'}),0,'the prologue was skipped');
  assert.equal(await told(read,{at:'ZX00108BA'}),0,'the reader jumped ahead');
  assert.equal(await told([...read,'ZX00103BA'],{at:'ZX00103BA'},'ZX00104BA'),1,'the next section from its first line');
  await reads(p,read,{at:'ZX00102BA'});
  await p.goto(url+'/movie/ZX00103BA?line=a12&mode=novel');await at(p,'a12','novel');
  assert.equal(await p.locator(note).count(),0,'a link to one sentence');
  // 同一节里，回到停下的那一句才说前情，去找另一句时不说。
  for(const [node,count] of [[12,1],[30,0]]){
    await reads(p,read,{at:'ZX00103BA',line:'a'+node,node});
    await p.goto(url+'/movie/ZX00103BA?line=a12&mode=novel');await at(p,'a12','novel');
    assert.equal(await p.locator(note).count(),count,'stopped at a'+node+', opened a12');
  }

  // 沉浸式：开演前显示，演出等着，碰一下就开始。
  await p.setViewportSize({width:844,height:390});
  await reads(p,read,{at:'ZX00103BA',line:'a12'});
  await open('ZX00103BA','theater');
  await p.locator(card).waitFor();
  assert.match(await p.locator(card).innerText(),/幸存的补给兵/);
  await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
  assert.equal(await p.evaluate(()=>PGRReaderEngine.dialogue.inspect().held),true,'the stage waits');
  await p.waitForTimeout(500);
  await shot(p,'recap-stage');
  await p.touchscreen.tap(195,200);
  await p.locator(card).waitFor({state:'detached'});
  await at(p,'a12','immersive');
  await p.waitForFunction(()=>!PGRReaderEngine.dialogue.inspect().held);
  await p.locator('.vn-client-actions').waitFor();
  await reads(p,read,{at:'ZX00103BA',line:'a12'});
  await open('ZX00103BA','theater');
  await p.locator(card).getByText('点任意处开始').waitFor();
  await button(p.locator(card),'返回本章').tap();
  await p.locator('#pgr-home .gd-shell').waitFor();
  report.recap={novel:true,stage:true};
  await p.close();
}

// 读到呼应前文的句子，点一下去看前面那一句，再回到原来那一行。去看的这段时间，进度和续读都不变。
async function echoes(browser) {
  const p=await page(browser,390,844,true);
  const mark='.sr-echo',back='.sr-echo-back';
  const saved=()=>p.evaluate(()=>{
    const edition=JSON.parse(document.getElementById('published-library').textContent).edition;
    const {pos,current}=JSON.parse(localStorage.getItem('folio-reader-state-v1'+edition));
    const recent=JSON.parse(localStorage.getItem('pgr:story:v1:history')).map(item=>item.scene+' '+item.node);
    return {pos,current,recent};
  });
  const settled=async()=>{await p.waitForTimeout(500);return saved();};
  const start=async finished=>{
    await reads(p,finished,{at:'ZX00501BA',line:'a13',hours:1});
    await p.goto(url+'/movie/ZX00501BA?mode=novel');await at(p,'a13','novel');
  };
  await start(['ZX00108BA']);
  assert.equal(await p.locator(mark).count(),0,'the earlier section was not read');

  await start(['ZX00107BA']);
  const before=await settled();
  assert.equal(await p.locator(mark).count(),1);
  const box=await p.locator(mark).boundingBox();
  assert(box.width>=44&&box.height>=44);
  await markHere(p);
  assert.equal(await p.locator('.sr-book mark').count(),1);
  assert(await p.locator(mark).isVisible(),'the stroke and the echo share one sentence');
  assert.equal(await p.locator('.sr-echo-note').count(),0);
  await p.locator(mark).tap();
  assert.match(await p.locator('.sr-echo-note').innerText(),/第 01 章：她们在这家商店挑了玩偶[^]*去看那一句/);
  await button(p.locator('.sr-book'),'收起').tap();
  assert.equal(await p.locator('.sr-echo-note').count(),0);
  await p.locator(mark).tap();
  await shot(p,'echo-novel');
  await button(p,'去看那一句').tap();
  await at(p,'a71','novel');
  assert.match(await p.locator('.sr-book [aria-current=true]').innerText(),/你想要哪只/);
  await p.locator('.sr-book-scroll').evaluate(a=>{a.scrollTop-=400;});
  assert.deepEqual(await settled(),before,'looking back is not reading on');
  await p.reload();
  await p.locator(back).waitFor();
  assert.deepEqual(await settled(),before,'a refresh keeps the way back');
  await shot(p,'echo-there');
  await p.locator(back).tap();
  await at(p,'a13','novel');
  assert.equal(await p.locator(back).count(),0);
  assert(await p.locator(mark).evaluate(n=>{const {top,bottom}=n.getBoundingClientRect();return top>=50&&bottom<=innerHeight-50;}),'back on the same line');
  assert.deepEqual(await settled(),before);

  // 不点“回到”，直接去目录：续读仍在原来那一句。
  await p.locator(mark).tap();await button(p,'去看那一句').tap();await at(p,'a71','novel');
  await button(p,'返回本章').tap();
  await p.locator('#pgr-home .gd-shell').waitFor();
  assert.equal(await p.evaluate(()=>PGRHome.selection().chapter.movie),'ZX00501BA');
  await p.goto(url+'/movie/ZX00501BA?mode=novel');await at(p,'a13','novel');
  assert.deepEqual(await settled(),before);

  // 从前面那一节往下读，就是正常阅读。
  await p.locator(mark).tap();await button(p,'去看那一句').tap();await at(p,'a71','novel');
  await button(p.locator('.sr-book-controls'),'下一节').tap();
  await p.waitForURL(u=>u.pathname==='/movie/ZX00108BA');
  assert.equal(await p.locator(back).count(),0);
  const onward=await settled(),target='["pgr-1001","100107-ZX00107BA"]';
  assert.equal(onward.current,'pgr-1001');
  assert.equal(onward.pos['["pgr-1001"]'].chapter,'100108-ZX00108BA');
  assert.deepEqual(onward.pos[target],before.pos[target]);
  assert.equal(onward.recent[0].split(' ')[0],'zx00108ba');

  // 沉浸式的画面上没有记号，在回顾里看。
  await start(['ZX00107BA']);
  await p.locator('.sr-mode').tap();await at(p,'a13','immersive');await p.setViewportSize({width:844,height:390});
  assert.equal(await p.locator(mark).count(),0);
  await button(p.locator('.vn-client-actions'),'回顾').tap();
  const beside=await p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect(),said=box('.rv-list [aria-current=step] > p'),hint=box('.rv-note'),list=box('.rv-list');
    return {gap:hint.top-said.bottom,shown:hint.bottom<=list.bottom+1};
  });
  assert(beside.gap>-1&&beside.gap<30&&beside.shown,'the hint sits under the sentence');
  await button(p.locator('.rv'),'去看那一句').tap();
  await at(p,'a71','immersive');
  await p.locator(back).tap();
  await at(p,'a13','immersive');
  // 读得更远以后再从回顾里跳，回来的是读到的那一句，不是有呼应的那一句。
  await p.goto(url+'/movie/ZX00501BA?line=a22&mode=immersive');await at(p,'a22','immersive');
  const further=await settled();
  await button(p.locator('.vn-client-actions'),'回顾').tap();
  await button(p.locator('.rv'),'去看那一句').tap();await at(p,'a71','immersive');
  await p.locator(back).tap();await at(p,'a22','immersive');
  assert.deepEqual((await settled()).pos,further.pos);

  // 前面那一章只标过“已读”，没打开过。看前文时在那里设的续读要留下，读到的位置不留。
  await p.setViewportSize({width:390,height:844});
  await reads(p,[],{at:'ZX00501BA',line:'a13',hours:1,confirmed:['pgr-1001']});
  await p.goto(url+'/movie/ZX00501BA?mode=novel');await at(p,'a13','novel');
  await p.locator(mark).tap();await button(p,'去看那一句').tap();await at(p,'a71','novel');
  await p.evaluate(target=>{PGRHome.positions[target]={...PGRHome.positions[target],resumePin:'pin'};},target);
  await p.locator(back).tap();await at(p,'a13','novel');
  assert.deepEqual((await settled()).pos[target],{line:'',choices:{},resumePin:'pin'});
  report.echoes={novel:true,saved:true,stage:true};
  await p.close();
}

// 返回在哪一页都一样：同一个角、一样大、一样的字。Esc 先关面板，再返回。
async function backKey(browser) {
  const places=[['小说','/movie/ZX07125EA?line=a396&mode=novel','返回本章'],['沉浸式','/movie/ZX07125EA?line=a396&mode=immersive','返回本章'],
    ['年表','/?view=timeline','返回目录'],['地图','/book/pgr-1001','返回目录'],['角色剧情','/?view=roles','返回目录'],
    ['前情','/movie/ZX00103BA?mode=theater','返回本章']];
  const away=p=>reads(p,[...PROLOGUE,'ZX00101BA','ZX00101EA','ZX00102BA'],{at:'ZX00103BA',line:'a12'});
  report.back={};
  for(const [width,height,touch] of [[1280,800,false],[390,844,true],[844,390,true]]){
    const seen=await Promise.all(places.map(async([place,address,name])=>{
      const p=await page(browser,width,height,touch);
      if(place==='前情')await away(p);
      await p.goto(url+address);
      if(place==='前情')await p.locator('.sr-recap-card').waitFor();
      // 只算上方点得到的。量手指真正点得到的范围，它可以比画出来的大。
      const found=await p.waitForFunction(()=>{
        const keys=[...document.querySelectorAll('button')].filter(n=>/^返回/.test(n.getAttribute('aria-label')||n.innerText)).map(node=>{
          const box=node.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
          const hit=(dx,dy)=>node.contains(document.elementFromPoint(x+dx,y+dy));
          const reach=(dx,dy)=>{let n=0;while(hit(dx*(n+1),dy*(n+1)))n++;return n;};
          return y<innerHeight/3&&hit(0,0)&&{name:node.getAttribute('aria-label'),text:node.innerText.replace(/\s/g,''),
            left:x-reach(-1,0),top:y-reach(0,-1),right:x+reach(1,0),bottom:y+reach(0,1)};
        }).filter(Boolean);
        return keys.length&&keys;
      }).then(result=>result.jsonValue());
      assert.deepEqual(found.map(key=>key.name),[name],place+' has one way back');
      await p.close();
      return {place,...found[0]};
    }));
    for(const one of seen){
      const where=JSON.stringify([width,height,one,seen[0]]);
      // 手机上只留图标，把地方让给章名；电脑上阅读页的按键比地图小，左上角仍对齐。
      const reader=['小说','沉浸式','前情'],like=seen.find(other=>other.place===(reader.includes(one.place)?'沉浸式':'地图'));
      assert.equal(one.text.replace('Esc',''),touch?'':'返回',where);
      for(const side of ['left','top','right','bottom'])assert(Math.abs(one[side]-like[side])<=10,side+' '+where);
      // 目录这几页四周留的边比阅读页宽，电脑上差一格以内。
      const off=touch?6:24;assert(Math.abs(one.left-seen[0].left)<=off&&Math.abs(one.top-seen[0].top)<=off,where);
      if(touch)assert(one.right-one.left>=43&&one.bottom-one.top>=43,where);
    }
    report.back[width+'x'+height]=seen;
  }
  const p=await page(browser,1280,800);
  await goto(p,'ZX07125EA','a396','novel');
  await menu(p);await p.locator('.sr-drawer').waitFor();
  await p.keyboard.press('Escape');await p.locator('.sr-drawer').waitFor({state:'detached'});
  assert.equal(await p.locator('.sr-page').count(),1);
  await p.keyboard.press('Escape');await p.locator('#pgr-home .gd-shell').waitFor();
  // 按住 Esc 只退一层。
  const home=await p.locator('#pgr-home .gd-shell').getAttribute('data-view');
  await goto(p,'ZX07125EA','a396','novel');
  for(let i=0;i<8;i++){await p.keyboard.down('Escape');await p.waitForTimeout(120);}
  await p.keyboard.up('Escape');
  assert.notEqual(home,'tree');assert.equal(await p.locator('#pgr-home .gd-shell').getAttribute('data-view'),home,'one step for one press');
  await away(p);await p.goto(url+'/movie/ZX00103BA?mode=theater');await p.locator('.sr-recap-card').waitFor();
  await p.keyboard.press('Escape');await p.locator('#pgr-home .gd-shell').waitFor();
  // 点过空白处，焦点不在任何按键上，Esc 仍然返回。
  await p.goto(url+'/?view=timeline');await p.locator('.lt-era').waitFor();
  await p.locator('.lt-era-bar h2').click();
  await p.keyboard.press('Escape');await p.locator('.lt-era').waitFor({state:'detached'});
  // 大屏上地图的按键会放大，小说的顶栏不跟着变高。
  await p.setViewportSize({width:1920,height:950});await goto(p,'ZX07125EA','a396','novel');
  const bar=await p.locator('.sr-bar').boundingBox();assert(bar.height<=56,'the bar leaves room for the text: '+bar.height);
  await p.close();
}

// 沉浸式不强制横屏：手机竖着直接播，底部一张卡说横过来看和安装为应用（PhoneGuide.tsx）；横着进来弹安装提示条；安装引导走 pwa-install。
async function landscape(browser) {
  const stage=url+'/movie/ZX07125EA?line=a396&mode=theater';
  const safari=n=>'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/'+n+' Mobile/15E148 Safari/604.1';
  const android='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
  const open=async({width=390,height=844,touch=true,agent=touch?android:undefined,full=true,guide=false,lang='zh'}={})=>{
    const context=await browser.newContext({locale:'zh-CN',viewport:{width,height},screen:{width,height},isMobile:touch,hasTouch:touch,userAgent:agent}),p=await context.newPage();
    p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
    await newsTold(p,{guide});await p.addInitScript(()=>{if(window===top&&!window.name){sessionStorage.removeItem('pgr-install-ask');window.name='asked';}});await p.addInitScript(full=>{window.held=[];ScreenOrientation.prototype.lock=way=>{held.push(way);return Promise.resolve();};ScreenOrientation.prototype.unlock=()=>{held.push('free');};
      // 安装组件看触点数认 iPhone，模拟的只有 1 个。
      if(!full){Object.defineProperty(Document.prototype,'fullscreenEnabled',{get:()=>false});Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:()=>5});}},full);
    await p.goto(stage+(lang==='zh'?'':'&lang='+lang));await p.locator('.sr-page[data-mode=immersive][data-reading-line=a396]').waitFor();return p;
  };
  const notice=p=>p.locator('.pgr-notice:not([data-leaving])'),blockedBy=p=>p.locator('.sr-page').getAttribute('data-paused');
  const offer=(p,outcome)=>p.evaluate(outcome=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.asked=(window.asked||0)+1;};e.userChoice=Promise.resolve({outcome});dispatchEvent(e);},outcome);
  // 1) 手机竖着进沉浸式：不拦、不暂停，底部出卡；点卡片不翻句，点画面照常往下读，卡片留着；不盖住对白。
  const card=p=>p.locator('.sr-guide:not([data-ending-style])'),lineOf=p=>p.locator('.sr-page').getAttribute('data-reading-line');
  let p=await open({guide:true});assert.equal(await blockedBy(p),'false');await card(p).waitFor();await p.waitForTimeout(600);
  let was=await lineOf(p);await card(p).locator('p').first().tap();await p.waitForTimeout(300);assert.equal(await lineOf(p),was,'点卡片翻了句');
  await p.touchscreen.tap(195,300);await p.waitForTimeout(400);await p.touchscreen.tap(195,300);await p.waitForFunction(was=>document.querySelector('.sr-page').dataset.readingLine!==was,was);assert.equal(await card(p).count(),1);
  // 翻到下一节，没关的卡还在。
  const from=new URL(p.url()).pathname;
  for(let i=0;i<1500&&new URL(p.url()).pathname===from;i++){await p.evaluate(()=>{const next=document.querySelector('.sr-ending-next');if(next)next.click();else document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));});await p.waitForTimeout(15);}
  assert.notEqual(new URL(p.url()).pathname,from);await p.locator('.sr-page[data-mode=immersive][data-reading-line]').waitFor();await card(p).waitFor();
  // 关了以后，翻句、回目录再进来、重新打开都不再出。
  await card(p).getByRole('button',{name:'关闭'}).tap();await p.locator('.sr-guide').waitFor({state:'detached'});
  await p.locator('.vn-client-actions .pgr-back').click();await p.waitForFunction(()=>document.body.dataset.pgrView==='home');await p.waitForTimeout(1200);await p.locator('.sd-node').first().evaluate(n=>n.click());await p.locator('.sd-play').first().click();
  await p.locator('.sr-page[data-mode=immersive][data-reading-line]').waitFor();await p.waitForTimeout(1500);assert.equal(await card(p).count(),0);assert.equal(await notice(p).filter({hasText:/安装为应用|添加到桌面/}).count(),0);
  await p.context().close();
  // “横屏看”全屏并锁横屏，卡片收起；30 天后再出一次，再关就不再出。
  p=await open({guide:true});await card(p).getByRole('button',{name:'横屏看'}).tap();
  await p.waitForFunction(()=>document.fullscreenElement&&held.includes('landscape'));await p.locator('.sr-guide').waitFor({state:'detached'});
  await p.evaluate(()=>document.exitFullscreen());
  await p.waitForFunction(()=>!document.fullscreenElement&&held.at(-1)==='free');
  const later=()=>p.evaluate(()=>localStorage.setItem('pgr-phone-guide',JSON.stringify({...JSON.parse(localStorage['pgr-phone-guide']),until:1})));
  await later();await p.reload();await card(p).getByRole('button',{name:'关闭'}).tap();await p.locator('.sr-guide').waitFor({state:'detached'});
  await later();await p.reload();await p.locator('.sr-page[data-mode=immersive][data-reading-line]').waitFor();await p.waitForTimeout(1500);assert.equal(await card(p).count(),0,'第三次又出了');
  // 2) 顶栏“全屏”按钮只全屏，不强制锁横屏。
  await p.evaluate(()=>{held.length=0;});
  await p.locator('.vn-dock-keys button[aria-label="全屏"]').click();
  await p.waitForFunction(()=>!!document.fullscreenElement);
  assert.equal(await p.evaluate(()=>held.includes('landscape')),false,'顶栏全屏不应强制锁横屏');
  await p.evaluate(()=>document.exitFullscreen());
  await p.context().close();
  // 3) 横过来，卡片就收起，装的事刚说过，不再弹提示条；横着进来才弹，点“怎么装”弹出 pwa-install。
  p=await open({guide:true});await card(p).waitFor();await p.setViewportSize({width:844,height:390});await p.locator('.sr-guide').waitFor({state:'detached'});await p.waitForTimeout(1800);
  assert.equal(await notice(p).filter({hasText:/安装为应用|添加到桌面/}).count(),0);await p.context().close();
  p=await open({width:844,height:390});
  const installToast=notice(p).filter({hasText:/安装为应用|添加到桌面/});
  await installToast.waitFor();
  await installToast.locator('.pgr-notice-more').click();
  await p.waitForFunction(()=>{const el=document.querySelector('pwa-install');return !!(el&&!el.isDialogHidden);});
  await p.waitForTimeout(1000);assert.equal(await p.evaluate(()=>document.querySelector('pwa-install').isDialogHidden),false,'安装引导头一次打开就自己关了');
  // 点旁边就关，剧情不跟着往下走。
  const line=await p.locator('.sr-page').getAttribute('data-reading-line');await p.mouse.click(20,200);
  assert.deepEqual([await p.evaluate(()=>document.querySelector('pwa-install').isDialogHidden),await p.locator('.sr-page').getAttribute('data-reading-line')],[true,line]);
  // 浏览器支持直装时，阅读选项里的“安装为应用”直接弹原生安装窗。
  await offer(p,'accepted');await menu(p);await p.locator('.so-actions button',{hasText:'安装为应用'}).click();
  await p.waitForFunction(()=>window.asked===1);
  await p.context().close();
  // 4) iPhone Safari（不支持全屏）：卡片不带“横屏看”，说怎么关掉方向锁定；微信内置浏览器横着进来，提示条带“复制网址”。
  p=await open({agent:safari('26.0'),full:false,guide:true});await card(p).waitFor();
  assert.equal(await card(p).getByRole('button',{name:'横屏看'}).count(),0);await card(p).getByText('竖排方向锁定').waitFor();
  await card(p).getByRole('button',{name:'怎么装'}).tap();await p.waitForFunction(()=>document.querySelector('pwa-install')?.isDialogHidden===false);await p.getByText('点击导航栏中的“分享”按钮').waitFor();await p.waitForTimeout(4000);assert.equal(await notice(p).count(),0,'提示条盖住了安装步骤');
  await p.context().close();
  // 装过的，卡里只剩横过来这一行。
  p=await open({guide:true});await card(p).waitFor();await offer(p,'accepted');await card(p).getByRole('button',{name:'安装',exact:true}).waitFor();await p.evaluate(()=>dispatchEvent(new Event('appinstalled')));await p.evaluate(()=>localStorage.removeItem('pgr-phone-guide'));await p.reload();await card(p).waitFor();assert.equal(await card(p).locator('section').count(),1);
  await p.context().close();
  // 短屏和两种画幅都不盖住对白；选项出来时卡片让开。
  for(const [width,height] of [[390,844],[390,664],[320,568]])for(const upright of ['wide','fill']){
    p=await open({width,height,guide:true});await p.evaluate(upright=>{document.body.dataset.upright=upright;},upright);
    await card(p).waitFor();await p.waitForTimeout(700);
    const fit=await p.evaluate(()=>({text:document.querySelector('.rs-stage-dialogue').getBoundingClientRect().bottom,card:document.querySelector('.sr-guide').getBoundingClientRect().top}));assert(fit.text<=fit.card,'卡片盖住对白 '+[width,height,upright,JSON.stringify(fit)]);
    if(upright==='wide'){await shot(p,'guide-'+width+'x'+height);await p.goto(url+'/movie/ZX00101BA?line=a8&mode=theater');await p.locator('.rs-stage-option').last().waitFor();await p.waitForTimeout(700);assert.equal(await card(p).count(),0);}
    await p.context().close();
  }
  p=await open({width:844,height:390,agent:safari('26.0')+' MicroMessenger/8.0.50',full:false});
  await notice(p).getByRole('button',{name:'复制网址'}).waitFor();
  await p.context().close();
  // 竖屏默认原比例（整张 16:9），横屏默认铺满，各记各的。不管哪种，一个人、三个人、只有背景的画面都一样大、在同一个地方，文字和选项留在屏幕里。
  const pick=async(p,name)=>{await menu(p);await part(p,'画面');await p.waitForTimeout(500);const group=p.getByRole('group',{name:'画幅'}),was=await group.locator('[aria-pressed=true]').innerText();if(name)await group.getByRole('button',{name}).click();await close(p);await p.locator('.sr-drawer').waitFor({state:'detached'});return was;};
  for(const [width,height] of [[390,844],[390,664],[320,568]]){
    p=await open({width,height});
    for(const wide of [true,false]){
      const at=[],name=(wide?'原比例 ':'铺满 ')+width+'x'+height;
      if(!wide)assert.equal(await pick(p,'铺满'),'原比例');
      for(const [movie,line] of [['ZX07125EA','a396'],['ZX02301BA','a29'],['ZX02301BA','a184']]){
        await p.goto(url+'/movie/'+movie+'?line='+line+'&mode=theater');await p.locator('.sr-page[data-reading-line='+line+']').waitFor();await p.locator('.rs-stage-art[data-follow-line='+line+']~.rs-stage-speech .rs-stage-dialogue').waitFor();await p.waitForTimeout(600);
        at.push(await p.evaluate(()=>{const box=e=>document.querySelector(e).getBoundingClientRect(),art=box('.rs-stage-art'),text=box('.rs-stage-dialogue');return {art:[art.x,art.y,art.width,art.height].map(Math.round).join(),whole:Math.abs(art.width/art.height-16/9)<.02,tall:art.height>innerHeight*.5,inside:text.top>=art.bottom&&text.bottom<=innerHeight};}));
      }
      assert.deepEqual(at,at.map(()=>({art:at[0].art,whole:wide,tall:!wide,inside:true})),name+' '+JSON.stringify(at));
      await p.goto(url+'/movie/ZX00101BA?line=a8&mode=theater');await p.locator('.rs-stage-option').last().waitFor();await p.waitForTimeout(300);
      const room=await p.locator('.rs-stage-option').last().evaluate(e=>[Math.round(e.getBoundingClientRect().bottom),innerHeight]);assert(room[0]<=room[1],'选项 '+name+' '+room);
    }
    if(height===844){await p.goto(stage);await p.locator('.sr-page[data-reading-line=a396]').waitFor();await p.setViewportSize({width:height,height:width});await p.waitForTimeout(1500);assert.equal(await pick(p,'原比例'),'铺满','横屏默认铺满');await p.setViewportSize({width,height});await p.waitForTimeout(1500);assert.equal(await pick(p),'铺满','横屏改了不动竖屏');}
    await p.context().close();
  }
  // 横着出选项时，文字后面的黑影和平时一样浓。
  p=await open({width:844,height:390});const shade=()=>p.evaluate(()=>getComputedStyle(document.querySelector('.rs-stage-body'),'::after').backgroundImage.match(/linear-gradient\(to top.*?96%/)?.[0]);const usual=await shade();
  await p.goto(url+'/movie/ZX00101BA?line=a8&mode=theater');await p.locator('.rs-stage-option').first().waitFor();assert(usual);assert.equal(await shade(),usual,'选项出来黑影变了');await p.context().close();
  // 5) 安卓从桌面图标打开（standalone）不再出安装提示。
  p=await open({width:844,height:390});
  const inApp=await p.context().newPage();await newsTold(inApp);await inApp.addInitScript(()=>{const ask=window.matchMedia;window.matchMedia=text=>ask.call(window,text.replace('(display-mode:fullscreen)','all'));});
  await inApp.goto(stage);await inApp.locator('.sr-page[data-mode=immersive]').waitFor();await inApp.waitForTimeout(1600);
  assert.equal(await inApp.evaluate(()=>PGRScreen.app),true);assert.equal(await notice(inApp).filter({hasText:/安装为应用|添加到桌面/}).count(),0);
  await inApp.close();await p.context().close();
  // 6) 应用信息和图标齐全，浏览器才肯装。
  const app=await (await fetch(url+'/app.webmanifest')).json();assert.deepEqual([app.name,app.short_name,app.start_url,app.display,app.icons.map(i=>i.sizes)],['战双阅读器','战双阅读器','/','standalone',['192x192','512x512']]);
  for(const icon of app.icons){const got=await fetch(url+icon.src),png=Buffer.from(await got.arrayBuffer());assert.equal(got.headers.get('content-type'),'image/png');assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);}
  report.landscape={toast:true,pwaInstall:true};
}

(async()=>{
  const active=await openRelease(release,await buildReader());
  const server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  url='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try{
    const runs=process.argv.includes('--particles')?[particleFrames]:
      process.argv.includes('--phonetic')?[phonetic]:
      process.argv.includes('--first-sound')?[firstSound]:
      process.argv.includes('--voice-sides')?[voiceSides]:
      process.argv.includes('--rainfall')?[rainfall]:
      process.argv.includes('--dialogue-alignment')?[dialogueAlignment]:
      process.argv.includes('--advance-controls')?[advanceControls]:
      process.argv.includes('--films')?[films,battleFilms]:
      process.argv.includes('--actor-tap')?[actorTap]:
      process.argv.includes('--dock')?[dock]:
      process.argv.includes('--address')?[address]:
      process.argv.includes('--back')?[backKey]:
      process.argv.includes('--phone-line')?[phoneLine]:
      process.argv.includes('--phone-choices')?[phoneChoices]:
      process.argv.includes('--voice-wave')?[voiceWave]:
      process.argv.includes('--endings')?[endings]:
      process.argv.includes('--recap')?[recap]:
      process.argv.includes('--echoes')?[echoes]:
      process.argv.includes('--line-marks')?[lineMarks]:
      process.argv.includes('--bookmarks')?[bookmarks]:
      process.argv.includes('--landscape')?[landscape]:
      fixture?[voices,alternate,interrupted,damaged]:[delay,firstSound,voices,voiceSides,films,battleFilms,catalogue,theater,particleFrames,advanceControls,actorTap,dock,branches,dialogueAlignment,phonetic,novel,voiceWave,phoneLine,phoneChoices,penStrokes,lineMarks,endings,bookmarks,rainfall,address,backKey,recap,echoes,landscape];
    // 各组互不依赖。--part=1/2 只跑其中一份，几份可以同时跑，输出目录要分开。
    const [part,parts]=(process.argv.find(arg=>arg.startsWith('--part='))||'--part=1/1').slice(7).split('/').map(Number);
    assert(part>=1&&part<=parts,'--part=第几份/共几份');
    for(const run of runs.filter((_,i)=>i%parts===part-1)){
      console.log('Run',run.name);
      await run(browser);
      assert.deepEqual(errors,[]);
    }
    console.log(JSON.stringify(report));
  }catch(e){
    for(const context of browser.contexts())for(const p of context.pages()){
      console.error(p.url(),(await p.locator('body').innerText()).slice(-220));
      await shot(p,'failure');
    }
    throw e;
  }finally{
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({report,errors},null,2));
    await browser.close();server.closeAllConnections();server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
