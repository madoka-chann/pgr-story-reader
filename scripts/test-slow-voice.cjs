// 手机信号不好时，连着放不会停死：node scripts/test-slow-voice.cjs    需要 Edge、Playwright 和资源包
// 请求断在半路的自动重来；后面的录音提前下好；有一句下载不了就接着往下，连着三句都不行才停。网络是模拟的，不是真手机。
const assert=require('node:assert/strict'),{once}=require('node:events');
const {chromium,devices}=require('playwright');
const {plain}=require('./test-phone.cjs'),{resolveRelease}=require('./release.cjs'),{openRelease}=require('./site-server.cjs'),{buildReader}=require('./assemble.cjs');
// 念过的和加载失败的句子。真正在记的是页面里 window 上的同名两项，这里写出来是为了查类型。
const heard=new Set(),lost=new Set();
const VOICE=/^\/(?:audio|voice-languages|story-data\/voices)\//;
// 第 72 章前几句都是游戏原声，第 21 章几乎全是逐章配音。
const ORIGINAL='ZX07206BA',SPOKEN='ZX02101BA';

(async()=>{
  const server=(await openRelease(resolveRelease(),await buildReader())).server(),serve=server.listeners('request');
  // 每一页自己说要怎么坏：hang 每个文件第一次都不回，one 第二个文件没有，all 全都没有。
  const seen=new Map();
  server.removeAllListeners('request');
  server.on('request',(req,res)=>{
    const how=String(req.headers['x-bad']??''),url=req.url.split('?')[0];
    if(how&&VOICE.test(url)){
      const urls=seen.get(how)??seen.set(how,[]).get(how),first=!urls.includes(url);urls.push(url);
      if(how.startsWith('hang')&&first)return;
      if(how==='all'||how==='one'&&[...new Set(urls)].indexOf(url)===1)return res.writeHead(404).end();
    }
    for(const one of serve)one.call(server,req,res);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+/** @type {import('node:net').AddressInfo} */(server.address()).port,browser=await chromium.launch({channel:process.env.PGR_TEST_BROWSER||'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
  async function listen(movie,how,mode='novel'){
    const {defaultBrowserType,...phone}=devices[mode==='novel'?'iPhone 14':'iPhone 14 landscape'],context=await browser.newContext({...phone,extraHTTPHeaders:{'x-bad':how}}),p=await context.newPage(),errors=[];
    p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));await plain(p);
    await p.addInitScript(()=>{
      localStorage.setItem('pgr:story:v1:1044:listen-rate','3');localStorage.setItem('pgr:story:v1:type:1044',JSON.stringify({autoRate:3}));
      const line=()=>document.querySelector('.sr-page')?.getAttribute('data-reading-line'),{play}=HTMLMediaElement.prototype;const heard=new Set(),lost=new Set();Object.assign(window,{heard,lost});
      HTMLMediaElement.prototype.play=function(){const at=line(),going=play.call(this);if(this.src.startsWith('blob:'))going.then(()=>heard.add(at),()=>{});return going};
      setInterval(()=>{if(document.querySelector('.sr-listener')?.getAttribute('data-state')==='error')lost.add(line())},15);
    });
    await p.goto(url+'/movie/'+movie+'?mode='+(mode==='novel'?'novel':'immersive'));await p.locator('.sr-page').waitFor();
    if(mode==='novel')await p.getByRole('button',{name:'听小说',exact:true}).first().click();
    else{await p.locator('.vn-dock-keys').waitFor();await p.keyboard.press('a')}
    return {p,count:()=>p.evaluate(()=>[heard.size,lost.size]),done:async()=>{assert.deepEqual(errors,[]);await context.close()}};
  }
  const runs={
    ...Object.fromEntries([[ORIGINAL,'novel'],[SPOKEN,'novel'],[ORIGINAL,'theater'],[SPOKEN,'theater']].map(([movie,mode])=>['断在半路 '+movie+' '+mode,async()=>{
      const v=await listen(movie,'hang-'+movie+mode,mode);
      await v.p.waitForFunction(()=>heard.size>=5,null,{timeout:40000}).catch(async()=>assert.fail('没有接着念 '+await v.count()));
      assert.equal((await v.count())[1],0,'重来就好了，不该算加载失败');await v.done();
    }])),
    async 提前下好(){
      const v=await listen(ORIGINAL,'count');await v.p.waitForFunction(()=>heard.size===1);await v.p.waitForTimeout(1000);
      assert.ok(new Set(seen.get('count')).size>=6,'念第一句时后面的没有提前下 '+new Set(seen.get('count')).size);await v.done();
    },
    async 有一句下载不了(){
      const v=await listen(ORIGINAL,'one');await v.p.waitForFunction(()=>lost.size===1&&heard.size>=3,null,{timeout:40000}).catch(async()=>assert.fail('没有往下 '+await v.count()));await v.done();
    },
    async 全都下载不了(){
      const v=await listen(ORIGINAL,'all');await v.p.waitForFunction(()=>lost.size===3);await v.p.waitForTimeout(6000);
      assert.deepEqual(await v.count(),[0,3],'连着三句不行就停');await v.p.getByRole('button',{name:'重试',exact:true}).waitFor();await v.done();
    },
  };
  try{
    const results=await Promise.allSettled(Object.entries(runs).map(async([name,run])=>{await run().catch(error=>{error.message=name+'：'+error.message;throw error});console.log('PASS',name)}));
    for(const {reason} of results.filter(r=>r.status==='rejected')){console.error('没过',reason.message);process.exitCode=1}
  }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
