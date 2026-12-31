// iPhone 只让读者点过的播放器出声。这里在 Edge 里照 WebKit 的规则拦（MediaElementSession.cpp、Document::mediaUserGestureReason），
// 查没有录音的句子隔得再久，后面有录音的也放得出来；再查 audio.volume 不管用时，音量滑块照样管用。不是真 iPhone，真机要另外听。
//   node scripts/test-ios-sound.cjs [网址]    需要 Edge、Playwright 和资源包
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright'),{plain}=require('./test-phone.cjs');
// 赛琳娜·希声：只录了赛琳娜的台词，旁白没有录音。第 21 章几乎句句有录音。
const cases=[['HG15501BA','novel',5],['HG15502BA','novel',1],['ZX02101BA','novel',5],['HG15501BA','theater',4],['HG15503BA','theater',5],['ZX02101BA','theater',6]];

function policy(){
  localStorage.setItem('pgr:story:v1:1044:listen-rate','2');
  // 点过以后 5 秒内，或点过的声音放完 1 秒内，新播放器才能出声；在这段时间里新建、load 或播放过的，以后都能。
  let tap=-1e9,ended=-1e9;const {Audio:Native}=window,P=HTMLMediaElement.prototype,{play,load}=P,free=new WeakSet(),touched=new WeakSet();
  for(const type of ['click','keydown'])addEventListener(type,()=>{tap=performance.now()},true);
  const active=()=>performance.now()-tap<5000||performance.now()-ended<1000;
  window.tried=[];
  window.Audio=function(...from){const audio=new Native(...from);if(active())free.add(audio);audio.addEventListener('ended',()=>{if(touched.has(audio))ended=performance.now()});return audio};
  window.Audio.prototype=Native.prototype;
  P.load=function(){if(active()){free.add(this);touched.add(this)}return load.call(this)};
  P.play=function(){
    const one={line:document.querySelector('.sr-page')?.dataset.readingLine,loop:this.loop};
    if(this.tagName==='AUDIO'&&!free.has(this)&&!active()){tried.push({...one,refused:true});return Promise.reject(new DOMException('','NotAllowedError'))}
    if(active()){free.add(this);touched.add(this)}
    const result=play.call(this);result.then(()=>tried.push(one),()=>{});return result;
  };
}

/** 照 iPhone 的样子：写 audio.volume 没有反应。heard() 是正在放的那句配音真正放出来有多响。 */
function deaf(){
  Object.defineProperty(HTMLMediaElement.prototype,'volume',{get:()=>1,set(){}});
  const to=new Map(),from=new Map(),{connect,disconnect}=AudioNode.prototype,wrap=AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource=function(audio){const node=wrap.call(this,audio);from.set(audio,node);window.outs??=[];outs.push(this);return node};
  AudioNode.prototype.connect=function(next,...rest){to.set(this,next);return connect.call(this,next,...rest)};
  AudioNode.prototype.disconnect=function(...rest){to.delete(this);return disconnect.apply(this,rest)};
  window.heard=()=>{
    const audio=PGRReaderEngine.dialogue.request?.audio;if(!audio||audio.paused||!audio.src)return null;
    if(audio.muted)return 0;let node=from.get(audio),level=1;if(!node)return 1;
    if(node.context.state!=='running')return 0;
    for(;node;node=to.get(node)){if(node===node.context.destination)return +level.toFixed(3);if(node instanceof GainNode)level*=node.gain.value}
    return 0;
  };
}
async function volume(browser,url){
  const {defaultBrowserType,...phone}=devices['iPhone 14 landscape'],context=await browser.newContext({...phone,locale:'zh-CN'}),p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));await plain(p);await p.addInitScript(policy);await p.addInitScript(deaf);
  await p.goto(url+'/movie/ZX07125EA?line=a396&mode=theater');await p.locator('.sr-page').waitFor({timeout:45000});await p.waitForTimeout(2500);
  const speak=async()=>{for(let i=0;i<8;i++){await p.keyboard.press('ArrowRight');if(await p.waitForFunction(()=>heard()!==null,null,{timeout:2500}).then(()=>true,()=>false))break}await p.waitForTimeout(300);return p.evaluate(()=>heard())};
  await p.touchscreen.tap(400,200);
  const normal=await speak();assert.ok(normal>0&&normal<.7,'滑块在中间时不该按最响放：'+normal);
  // 拖滑块：最右、最左、再回来。
  const set=async(value,sides)=>{
    await p.locator('.vn-dock-keys button').last().tap();await p.locator('.so-tabs').getByRole('button',{name:'声音',exact:true}).tap();
    await p.locator('input[type=range][aria-label*="人声"],.so-row:has-text("人声") input[type=range]').first().fill(String(value));
    if(sides)await p.getByRole('group',{name:'人声跟着站位',exact:true}).getByRole('button',{name:sides,exact:true}).tap();
    await p.locator('.sr-drawer header button:visible').first().tap();await p.locator('.sr-drawer').waitFor({state:'detached'});
  };
  const got=[];for(const value of [100,0,20]){await set(value);got.push(await speak())}
  assert.ok(got[0]>normal*1.5,'拉到最右要更响：'+normal+' → '+got[0]);assert.equal(got[1]??0,0,'拉到最左没有声音');assert.ok(got[2]>0&&got[2]<normal,'拉低要更轻：'+got[2]);
  await set(20,'增强');const side=await speak();assert.ok(side>0&&side<=.2,'跟着站位时也要听滑块的：'+side);
  // 来电话、切出去再回来：Web Audio 停着时，下一句也要有声音。
  await set(50,'关');await p.evaluate(()=>{for(const one of new Set(outs)){one.resume=()=>Promise.reject(Error('interrupted'));one.suspend()}});await p.waitForTimeout(200);
  const cut=await speak();assert.ok(cut>0,'Web Audio 停着时没有声音：'+cut);
  assert.deepEqual(errors,[]);console.log('PASS 音量滑块',JSON.stringify({中间:normal,最右:got[0],最左:got[1],二成:got[2],跟着站位:side,中断后:cut}));await context.close();
}

async function main(){
  let url=process.argv[2],server;
  if(!url){
    const {openRelease}=require('./site-server.cjs'),{resolveRelease}=require('./release.cjs'),{buildReader}=require('./assemble.cjs');
    server=(await openRelease(resolveRelease(),await buildReader())).server().listen(0,'127.0.0.1');
    await new Promise(done=>server.once('listening',done));url='http://127.0.0.1:'+server.address().port;
  }
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
  try{
    const results=await Promise.allSettled(cases.map(async([movie,mode,least])=>{
      const {defaultBrowserType,...phone}=devices[mode==='novel'?'iPhone 14':'iPhone 14 landscape'],context=await browser.newContext(phone),p=await context.newPage(),errors=[];
      p.on('pageerror',e=>errors.push(String(e)));await plain(p);await p.addInitScript(policy);
      await p.goto(url+'/movie/'+movie+'?mode='+mode);await p.locator('.sr-page').waitFor({timeout:45000});
      if(mode==='novel')await p.getByRole('button',{name:'听小说',exact:true}).first().click();
      else{await p.waitForTimeout(3000);await p.touchscreen.tap(400,200);await p.waitForTimeout(1200);await p.keyboard.press('a')}
      // 点过之后再也不碰，等到时限早就过了。
      const from=await p.evaluate(()=>performance.now()+6000);
      await p.waitForFunction(([from,least])=>performance.now()>from&&(tried.filter(t=>!t.loop&&!t.refused).length>=least||tried.some(t=>t.refused&&!t.loop&&performance.now()>from+34000)),[from,least],{timeout:50000}).catch(()=>{});
      const tried=await p.evaluate(()=>window.tried),said=tried.filter(t=>!t.loop&&!t.refused),refused=tried.filter(t=>t.refused&&t.line!==tried[0]?.line);
      assert.ok(said.length>=least,`${movie} ${mode}：只放出 ${said.length} 句，被拦 ${JSON.stringify(refused)}`);
      assert.deepEqual(refused,[],`${movie} ${mode}：被拦了`);assert.deepEqual(errors,[]);
      console.log('PASS',movie,mode,'放出',said.length,'句');await context.close();
    }));
    results.push(...await Promise.allSettled([volume(browser,url)]));
    const failed=results.filter(r=>r.status==='rejected');for(const {reason} of failed)console.error('没过',reason.message);
    assert.equal(failed.length,0);
  }finally{await browser.close();server?.closeAllConnections();server?.close()}
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
