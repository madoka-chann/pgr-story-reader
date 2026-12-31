// 听小说时放大的那句和屏幕位置跟着声音走：每一句都轮到，轮到时放的是它自己的录音，停在屏幕中间偏上。
//   node scripts/test-listen-follow.cjs    需要 Edge、Playwright 和逐章配音
// 第 01 章 1-6 有一条录音原来连念两句，高亮停在前一句（用户 2026-12-27 在 iPhone 上发现）。
const assert=require('node:assert/strict'),{once}=require('node:events');
const {chromium,devices}=require('playwright');
const {plain}=require('./test-phone.cjs'),{resolveRelease}=require('./release.cjs'),{openRelease}=require('./site-server.cjs'),{buildReader}=require('./assemble.cjs');
const MOVIE='ZX00106BA',FROM=2,TO=6;
let base,browser;

/** 听书时，选中的回应也出声：有录音就放；没有录音的句子不出声，底栏说一声，停一会儿接着往下。设备自带的语音一次都不用。高亮停在回应上，念完接着往下。不听书时，“听这句”照旧不念选项。 */
async function replies(movie,recorded){
  const {defaultBrowserType,...phone}=devices['iPhone 14'],context=await browser.newContext(phone),p=await context.newPage(),errors=[];
  await plain(p);p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(()=>{
    localStorage.setItem('pgr:story:v1:1044:listen-rate','3');
    window.heard=[];
    const at=()=>document.querySelector('.sr-paper[data-listening] [data-row][aria-current]')?.dataset.row;
    const {play}=HTMLMediaElement.prototype,seen=new WeakSet();
    HTMLMediaElement.prototype.play=function(...args){
      if(!seen.has(this)){seen.add(this);this.addEventListener('ended',()=>heard.push({how:'recording',row:Number(at())}));}
      return play.apply(this,args);
    };
    // 没有录音的：底栏写着没有录音时，记下停在哪句、停了多久。
    let last;setInterval(()=>{
      const info=document.querySelector('.sr-listener-details span')?.innerText.trim(),row=info==='这句没有录音'?at():undefined;
      if(row!==last?.row){if(last?.row)heard.push({how:'none',row:Number(last.row),ms:performance.now()-last.from});last={row,from:performance.now()};}
    },15);
    window.device=0;Object.defineProperty(window,'speechSynthesis',{get(){device++;return {getVoices:()=>[],cancel(){},speak(){}}}});
  });
  await p.goto(base+'/movie/'+movie+'?mode=novel');
  await p.getByRole('button',{name:'听小说',exact:true}).first().click();
  await p.locator('.sr-listener').waitFor();
  const spoken=await p.waitForFunction(how=>{
    const choices=[...document.querySelectorAll('.sr-paper .sr-book-choice[data-row]')].map(row=>Number(row.dataset.row));
    const hit=heard.findIndex(x=>x.how===how&&choices.includes(x.row));
    return hit>=0&&heard.length>hit+1&&{...heard[hit],next:heard[hit+1].row};
  },recorded?'recording':'none',{timeout:55000}).then(x=>x.jsonValue());
  if(process.env.PGR_TEST_SHOTS){await p.locator('[data-row="'+spoken.row+'"] button').first().waitFor();await p.evaluate(row=>document.querySelector('.sr-paper [data-row="'+row+'"]').scrollIntoView({block:'center'}),spoken.row);await p.screenshot({path:process.env.PGR_TEST_SHOTS+'/reply-'+movie+'.png'});}
  assert(spoken.next>spoken.row,'念完回应没有接着往下 '+JSON.stringify(spoken));
  if(!recorded)assert(spoken.ms>330&&spoken.ms<3000,'停的时间不对 '+JSON.stringify(spoken));
  assert.equal(await p.evaluate(()=>device),0,'用了设备自带的语音');
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS',recorded?'回应出声':'没有录音的回应停一会儿',movie,JSON.stringify(spoken));
}

async function run(rate){
  const {defaultBrowserType,...phone}=devices['iPhone 14'],context=await browser.newContext(phone),p=await context.newPage(),errors=[];
  await plain(p);p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(rate=>{
    localStorage.setItem('pgr:story:v1:1044:listen-rate',String(rate));
    const {play}=HTMLMediaElement.prototype,seen=new WeakSet();window.heard=[];
    const now=()=>document.querySelector('.sr-paper[data-listening] [data-row][aria-current]');
    HTMLMediaElement.prototype.play=function(...args){
      if(!seen.has(this)){seen.add(this);this.addEventListener('ended',()=>{
        // 念完那一刻，高亮还应该在这一句。
        const row=now(),box=document.querySelector('.sr-book-scroll').getBoundingClientRect(),r=row?.querySelector('p').getBoundingClientRect();
        heard.push({row:Number(row?.dataset.row),long:this.duration,rate:this.playbackRate,middle:r&&(r.top+r.height/2-box.top)/box.height,letters:row?.querySelector('p').innerText.length});
      });}
      return play.apply(this,args);
    };
  },rate);
  await p.goto(base+'/movie/'+MOVIE+'?mode=novel');
  await p.getByRole('button',{name:'听小说',exact:true}).first().click();
  await p.locator('.sr-listener').waitFor();
  assert.equal(await p.getByLabel('听书语速').inputValue(),String(rate));
  await p.locator('[data-row="'+FROM+'"] > p').click();
  await p.waitForFunction(to=>heard.some(x=>x.row===to),TO,{timeout:50000});
  const heard=(await p.evaluate(()=>window.heard)).filter(x=>x.row>=FROM&&x.row<=TO);
  assert.deepEqual(heard.map(x=>x.row),Array.from({length:TO-FROM+1},(_,i)=>FROM+i),rate+' 倍：有的句子没轮到');
  for(const x of heard){
    assert.equal(x.rate,rate);
    // 一句里连念了别的，每个字摊到的时间会长得多。
    assert(x.long<1+x.letters*.32,rate+' 倍：第 '+x.row+' 句的录音太长 '+JSON.stringify(x));
    assert(x.middle>.25&&x.middle<.65,rate+' 倍：第 '+x.row+' 句没有移到中间 '+JSON.stringify(x));
  }
  if(process.env.PGR_TEST_SHOTS){await p.locator('[data-row="4"] > p').click();await p.waitForTimeout(700);await p.screenshot({path:process.env.PGR_TEST_SHOTS+'/listen-'+rate+'.png'});}
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS',rate+' 倍',heard.map(x=>x.row+' 句 '+x.long.toFixed(1)+' 秒，在 '+Math.round(x.middle*100)+'%').join('；'));
}

(async()=>{
  const server=(await openRelease(resolveRelease(),await buildReader())).server().listen(0,'127.0.0.1');await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
  try{await Promise.all([...[1,1.5,2,3].map(run),replies('ZX00106BA',true),replies('BJ00112EA',false)]);}
  finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
