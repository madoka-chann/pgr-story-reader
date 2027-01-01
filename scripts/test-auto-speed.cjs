// node scripts/test-auto-speed.cjs [网址] [只跑名字里带这几个字的] [--shots=存图的目录]
// 自动播放的倍速：翻句、画面、出字和对白配音一起变快，配音不变调、不重放，音乐和音效照原速；听书的语速也到 3 倍；停下自动就回到 1 倍；选过的记得住；手机放得下。
// PGR_TEST_BROWSER 可以换浏览器，默认 Edge。各项同时跑。
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright'),{plain}=require('./test-phone.cjs');
const spoken='/movie/ZX07125EA?line=a396&mode=immersive',quiet='/movie/ZX00101BA?line=a4&mode=immersive';
const NAME={zh:'自动播放速度',tw:'自動播放速度',ja:'オート再生の速度',ko:'자동 재생 속도',en:'Auto-play speed'};

async function main(){
  const args=process.argv.slice(2),shots=args.find(a=>a.startsWith('--shots='))?.slice(8);
  let [url,only='']=args.filter(a=>!a.startsWith('--')),server;
  if(!/^http/.test(url||'')){
    only=url||'';
    const {openRelease}=require('./site-server.cjs'),{resolveRelease}=require('./release.cjs'),{buildReader}=require('./assemble.cjs');
    server=(await openRelease(resolveRelease(),await buildReader())).server().listen(0,'127.0.0.1');
    await new Promise(done=>server.once('listening',done));url='http://127.0.0.1:'+server.address().port;
  }
  const browser=await chromium.launch({channel:process.env.PGR_TEST_BROWSER||'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});

  async function visit(address,{size=[1280,760],touch=false,rate,muted,novel,choose}={}){
    const context=await browser.newContext({viewport:{width:size[0],height:size[1]},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
    p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
    await plain(p);
    await p.addInitScript(([rate,muted,choose])=>{
      if(choose)localStorage.setItem('pgr:story:v1:type',JSON.stringify({autoRate:3,autoChoose:true}));
      if(rate&&!localStorage.getItem('pgr:story:v1:type:1044'))localStorage.setItem('pgr:story:v1:type:1044',JSON.stringify({autoRate:rate}));
      if(muted)localStorage.setItem('pgr:story:v1:1044:quiet','1');
      const all=window.played=new Set(),play=HTMLMediaElement.prototype.play;window.starts=[];
      HTMLMediaElement.prototype.play=function(){all.add(this);if(this===window.PGRReaderEngine?.dialogue.request?.audio)starts.push(this.src);return play.call(this)};
      window.others=()=>[...all].filter(a=>a.src&&a!==PGRReaderEngine.dialogue.request?.audio).map(a=>a.playbackRate);
      // 每一句是什么时候翻到的。
      window.turns=[];let line;
      const watch=()=>{const now=document.querySelector('.sr-page')?.dataset.readingLine;if(now&&now!==line){line=now;turns.push([now,performance.now()])}requestAnimationFrame(watch)};watch();
    },[rate,muted,choose]);
    await p.goto(url+address);await p.locator(novel?'.sr-bar':'.vn-dock-keys').waitFor();
    await p.waitForFunction(()=>window.PGRReaderEngine&&!PGRReaderEngine.inspect().loading);
    const key=title=>p.locator('.vn-dock-keys button[title="'+title+'"]');
    return {p,key,rate:p.locator('.vn-rate'),auto:()=>p.keyboard.press('a'),
      /** 从第 1 次翻句到第 n+1 次，每句用了多久（毫秒）。 */
      paces:async n=>{await p.waitForFunction(n=>turns.length>=n,n+2,{timeout:55000}).catch(async()=>assert.fail('没有往下翻：'+JSON.stringify(await p.evaluate(()=>({turns,auto:document.querySelector('.vn-rate')?.textContent,paused:document.querySelector('.sr-page').dataset.paused,typing:PGRTypewriter.remaining(),leaving:!!document.querySelector('.rs-stage-body.dialog-leaving'),hidden:document.hidden,engine:PGRReaderEngine.inspect().dialogue})))));const t=await p.evaluate(()=>turns);return t.slice(1,n+2).map(([id,at],i,all)=>all[i+1]&&[id,Math.round(all[i+1][1]-at)]).filter(Boolean)},
      done:async()=>{assert.deepEqual(errors,[]);await context.close()}};
  }
  const compare=(slow,fast,want,why)=>{
    assert.deepEqual(slow.map(x=>x[0]),fast.map(x=>x[0]),why+'：读到的是同样几句');
    const sum=list=>list.reduce((s,x)=>s+x[1],0),got=sum(slow)/sum(fast);
    console.log(why,JSON.stringify(slow),JSON.stringify(fast),'快了 '+got.toFixed(2)+' 倍');
    assert.ok(got>want*.82&&got<want*1.12,`${why}：该快 ${want} 倍，实际 ${got.toFixed(2)}`);
  };
  /** 每句多久是按真实时间量的，电脑忙会偏，所以没过就重新量，最多三次。真的不够快，三次都过不了。 */
  const measured=async run=>{for(let left=2;;left--)try{return await run();}catch(error){if(!left||!/该快/.test(error.message))throw error;console.log('重新量一次：'+error.message);}};
  /** 一小段真实时间里，画面的时钟和配音各走了多少。 */
  const flow=p=>p.evaluate(async()=>{
    const read=()=>({at:performance.now(),scene:PGRReaderEngine.inspect().elapsed,voice:PGRReaderEngine.dialogue.request?.audio.currentTime*1000,line:PGRReaderEngine.inspect().line,running:PGRReaderEngine.inspect().running});
    const a=read();await new Promise(done=>setTimeout(done,700));const b=read(),t=b.at-a.at;
    return {line:a.line===b.line,running:a.running&&b.running,scene:(b.scene-a.scene)/t,voice:(b.voice-a.voice)/t};
  });
  const speaking=p=>p.waitForFunction(()=>PGRReaderEngine.dialogue.state()==='playing'&&PGRReaderEngine.dialogue.request.audio.currentTime>.15);

  const runs={
    async 有配音的句子(){await measured(async()=>{
      const [slow,fast,top]=await Promise.all([1,2,3].map(async rate=>{const v=await visit(spoken,{rate});await v.auto();const got=await v.paces(2);
        assert.ok((await v.p.evaluate(()=>others())).every(r=>r===1),'音乐和音效照原速');await v.done();return got}));
      compare(slow,fast,2,'有配音 2 倍');compare(slow,top,3,'有配音 3 倍');
    });},
    async 没声音的句子(){await measured(async()=>{
      const [slow,fast,top]=await Promise.all([1,2,3].map(async rate=>{const v=await visit(quiet,{rate,muted:true});await v.auto();const got=await v.paces(2);await v.done();return got}));
      compare(slow,fast,2,'没声音 2 倍');compare(slow,top,3,'没声音 3 倍');
    });},
    async 中途换倍速(){
      const v=await visit(spoken);await v.auto();await speaking(v.p);
      assert.equal(await v.rate.textContent(),'1×');
      const before=await v.p.evaluate(()=>({n:starts.length,t:PGRReaderEngine.dialogue.request.audio.currentTime,ms:PGRReaderEngine.inspect().elapsed}));
      for(const want of ['1.25×','1.5×','2×','3×']){await v.rate.click();assert.equal(await v.rate.textContent(),want)}
      const after=await v.p.evaluate(()=>{const a=PGRReaderEngine.dialogue.request.audio;return {n:starts.length,t:a.currentTime,ms:PGRReaderEngine.inspect().elapsed,rate:a.playbackRate,pitch:a.preservesPitch}});
      assert.equal(after.n,before.n,'同一句不重放');assert.ok(after.t>=before.t&&after.ms>=before.ms,'配音和画面都不往回跳');
      assert.equal(after.rate,3);assert.equal(after.pitch,true,'不变调');
      const go=await flow(v.p);console.log('3 倍时每毫秒走',JSON.stringify(go));
      assert.ok(go.line);assert.ok(go.voice>2.6&&go.voice<3.4,'配音走得有三倍快');if(go.running)assert.ok(go.scene>2.8&&go.scene<3.2,'画面走得有三倍快');
      await v.rate.click();assert.equal(await v.rate.textContent(),'1×','转一圈回到 1 倍');
      await v.done();
    },
    async 画面和配音同一个钟(){
      // 这一节前几句里挑画面一直在动的那句量。
      const v=await visit(spoken,{rate:1.5}),right=go=>go.scene>1.4&&go.scene<1.6;await v.auto();let seen;
      // 电脑忙时画面会停一下再追上，那一小段量不准，所以量到准的为止。
      for(let i=0;i<12&&!(seen&&right(seen));i++){await v.p.waitForTimeout(150);const go=await flow(v.p);if(go.line&&go.running)seen=go}
      assert.ok(seen,'没有找到画面在动的句子');console.log('1.5 倍时每毫秒走',JSON.stringify(seen));
      assert.ok(right(seen),'画面走得有 1.5 倍快');await v.done();
    },
    async 换句时重画也不停(){
      // 对白收起的那一下，外层重画会把这次翻句丢掉。这里正好在那时加书签。
      const v=await visit('/movie/ZX06901BA?line=a14&mode=immersive',{muted:true});
      await v.p.evaluate(()=>{window.hits=0;const watch=()=>{if(!hits&&document.querySelector('.rs-stage-body.dialog-leaving')){hits++;document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'b',bubbles:true}))}requestAnimationFrame(watch)};watch()});
      await v.auto();await v.p.waitForFunction(()=>turns.length>=3,null,{timeout:30000}).catch(()=>assert.fail('停住了'));
      assert.equal(await v.p.evaluate(()=>hits),1);await v.done();
    },
    async 字刚出完也不停(){
      // 出字的钟已经走完、最后一帧还没画时翻句，只会把字补全。这里让它总碰上。
      const v=await visit(quiet,{muted:true,rate:2});
      await v.p.evaluate(()=>{PGRTypewriter.remaining=()=>0});
      await v.auto();await v.p.waitForFunction(()=>turns.length>=4,null,{timeout:20000}).catch(()=>assert.fail('停住了'));
      assert.deepEqual(await v.p.evaluate(()=>turns.slice(0,4).map(t=>t[0])),['a4','a5','a6','a7'],'一句不漏');await v.done();
    },
    async 听书的语速(){
      const v=await visit('/movie/ZX07125EA?line=a396&mode=novel',{novel:true}),pick=v.p.getByLabel('听书语速'),sound=()=>v.p.evaluate(()=>{const a=[...played].filter(a=>!a.paused&&!a.ended&&a.currentTime>.1).at(-1);return a&&{src:a.src,t:a.currentTime,at:performance.now(),rate:a.playbackRate,pitch:a.preservesPitch}});
      const open=()=>v.p.getByRole('button',{name:'听小说',exact:true}).click(),heard=()=>v.p.waitForFunction(()=>[...played].some(a=>!a.paused&&!a.ended&&a.currentTime>.1));
      await open();await heard();assert.equal(await pick.inputValue(),'1','默认 1 倍');
      assert.deepEqual(await pick.locator('option').allTextContents(),['0.75×','0.9×','1×','1.15×','1.25×','1.5×','2×','3×']);
      await pick.selectOption('3');await v.p.waitForTimeout(400);let a,b;
      // 量一小段，正好换句就再量。
      for(let i=0;i<12;i++){a=await sound();await v.p.waitForTimeout(600);b=await sound();if(a&&b&&a.src===b.src&&b.t>a.t)break}
      const pace=(b.t-a.t)*1000/(b.at-a.at);console.log('听书 3 倍时走',pace.toFixed(2));
      assert.equal(b.rate,3);assert.equal(b.pitch,true,'不变调');assert.ok(pace>2.6&&pace<3.4,'听书走得有三倍快');
      const line=()=>v.p.locator('.sr-page').getAttribute('data-reading-line'),from=await line();
      await v.p.waitForFunction(from=>document.querySelector('.sr-page').dataset.readingLine!==from,from);await heard();assert.equal((await sound()).rate,3,'下一句还是 3 倍');
      await v.p.reload();await v.p.locator('.sr-bar').waitFor();await open();assert.equal(await pick.inputValue(),'3','刷新后记得');
      await v.done();
    },
    async 停下就回到原速(){
      const v=await visit(spoken,{rate:2});assert.equal(await v.rate.count(),0,'没开自动时顶栏和原来一样');
      await speaking(v.p);assert.equal(await v.p.evaluate(()=>PGRReaderEngine.rate),1,'手动时照原速');
      const place=()=>v.key('回顾').locator('xpath=../button[last()-2]').boundingBox(),at=await place();
      await v.auto();await v.rate.waitFor();assert.equal(await v.p.evaluate(()=>PGRReaderEngine.dialogue.request.audio.playbackRate),2);
      assert.deepEqual(await place(),at,'“自动”没有挪动');
      await v.auto();await v.rate.waitFor({state:'detached'});
      assert.deepEqual(await v.p.evaluate(()=>[PGRReaderEngine.rate,PGRReaderEngine.dialogue.request?.audio.playbackRate??1]),[1,1]);
      await v.auto();await v.key('快进').click();assert.equal(await v.p.evaluate(()=>PGRReaderEngine.rate),1,'快进照原来的快慢');
      await v.done();
    },
    async 遇到选项(){
      // 这一节 a8 是三选一，会反复问；a13 之后往下走。
      const lines=p=>p.evaluate(()=>turns.map(t=>t[0])),options=p=>p.locator('.rs-stage-option');
      await Promise.all([
        (async()=>{const v=await visit(quiet,{muted:true});await v.auto();await v.p.waitForFunction(()=>document.querySelectorAll('.rs-stage-option').length>=3,null,{timeout:40000});
          await v.p.waitForTimeout(3000);assert.equal((await lines(v.p)).at(-1),'a8','没开时停下来等');assert.equal(await v.key('停止自动播放').count(),1,'自动还开着');assert.equal(await v.key('快进').isDisabled(),true,'快进不越过选项');
          await options(v.p).first().click();await v.p.waitForFunction(()=>turns.at(-1)[0]!=='a8'&&turns.at(-1)[0]!=='a9',null,{timeout:20000}).catch(()=>assert.fail('选完没有接着播'));await v.done();})(),
        (async()=>{const v=await visit(quiet,{muted:true,choose:true});await v.auto();await v.p.waitForFunction(()=>turns.some(t=>t[0]==='a16'),null,{timeout:50000}).catch(async()=>assert.fail('没有自己选：'+await lines(v.p)));await v.done();})(),
        (async()=>{const v=await visit(quiet,{muted:true});await v.key('设置').click();await v.p.locator('.so-tabs').getByRole('button',{name:'文字',exact:true}).click();
          const pick=v.p.getByRole('switch',{name:'自动选择选项'}).or(v.p.getByRole('checkbox',{name:'自动选择选项'})).or(v.p.getByRole('button',{name:'自动选择选项'})).first(),on=()=>pick.evaluate(e=>e.getAttribute('aria-checked')??e.getAttribute('aria-pressed')??String(e.checked));
          assert.equal(await on(),'false','默认关');await pick.click();assert.equal(await on(),'true');
          assert.ok(await v.p.evaluate(()=>Object.values(localStorage).some(text=>text.includes('"autoChoose":true'))),'记在这台设备上');await v.done();})(),
      ]);
    },
    async 记得住(){
      const v=await visit(spoken);await v.key('设置').click();await v.p.locator('.so-tabs').getByRole('button',{name:'文字',exact:true}).click();
      const pick=v.p.getByRole('group',{name:'自动播放速度',exact:true});
      assert.deepEqual(await pick.getByRole('button').allTextContents(),['1×','1.25×','1.5×','2×','3×']);assert.equal(await pick.locator('[aria-pressed=true]').textContent(),'1×','默认 1 倍');
      await pick.getByRole('button',{name:'1.5×',exact:true}).click();await v.p.reload();await v.p.locator('.vn-dock-keys').waitFor();
      await v.auto();assert.equal(await v.rate.textContent(),'1.5×');
      // 暂停再接着放，还是原来的倍速。
      await speaking(v.p);await v.key('设置').click();await v.p.locator('.so').waitFor();await v.p.locator('.sr-drawer header button:visible').first().click();
      await speaking(v.p);assert.equal(await v.p.evaluate(()=>PGRReaderEngine.dialogue.request.audio.playbackRate),1.5);
      await v.done();
    },
    async 手机和五种语言(){
      const sizes=[[844,390],[667,375],[568,320],[932,430],[740,360]],all=Object.entries(NAME);
      // 每种语言一种大小，最窄的那种五种语言都看。
      await Promise.all([...all.map(([lang,name],i)=>[lang,name,sizes[i]]),...all.filter(([lang])=>lang!=='ja').map(([lang,name])=>[lang,name,sizes[2]])].map(async([lang,name,size])=>{
        const v=await visit(spoken+'&lang='+lang,{size,touch:true,rate:1.25});
        const auto=v.p.locator('.vn-dock-keys button[aria-pressed]:not(.vn-rate)').nth(1);await auto.tap();await v.rate.waitFor();
        assert.equal(await v.rate.getAttribute('aria-label'),name+' 1.25×');
        const boxes=await v.p.locator('.vn-client-actions button').evaluateAll(list=>list.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.width,r.height]}).sort((a,b)=>a[0]-b[0]));
        assert.ok(boxes.length===10&&boxes.every(([l,r,w,h],i)=>l>=0&&r<=size[0]&&(i===0||w>=44&&h>=44)&&(!i||l>=boxes[i-1][1]-1)),lang+JSON.stringify(boxes));
        assert.ok(await v.rate.evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect().width<=e.clientWidth}),'最长的数也放得下');
        if(shots)await v.p.screenshot({path:path.join(shots,'phone-'+lang+'-'+size[0]+'.png')});
        await v.p.locator('.vn-dock-keys button').last().tap();await v.p.locator('.so-tabs button').nth(2).tap();
        const row=v.p.getByRole('group',{name,exact:true});await row.scrollIntoViewIfNeeded();
        assert.ok(await row.evaluate(e=>[...e.children].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&b.scrollWidth<=b.clientWidth+1})),lang+' 选项放得下'+JSON.stringify(await row.evaluate(e=>[...e.children].map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,r.height,b.scrollWidth-b.clientWidth]}))));
        assert.deepEqual(await v.p.locator('.so-body').evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollLeft]),[0,0],lang+' 选项不往旁边滚');
        if(shots)await v.p.screenshot({path:path.join(shots,'options-'+lang+'-'+size[0]+'.png')});
        await v.done();
      }));
      const tall=await visit(quiet,{size:[360,740]});await tall.auto();await tall.rate.waitFor();
      assert.ok(await tall.p.locator('.vn-client-actions button').evaluateAll(list=>{const r=list.map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);return r.every((x,i)=>x.left>=0&&x.right<=innerWidth&&(!i||x.left>=r[i-1].right-1))}),'很窄的窗口里不重叠');
      if(shots){await tall.p.screenshot({path:path.join(shots,'narrow.png')});const desk=await visit(spoken,{size:[1440,900],rate:1.5});await desk.auto();await desk.rate.hover();await desk.p.screenshot({path:path.join(shots,'desk.png')});await desk.done()}
      await tall.done();
    },
  };
  try{
    const results=await Promise.allSettled(Object.entries(runs).filter(([name])=>name.includes(only)).map(async([name,run])=>{try{await run();console.log('过',name)}catch(e){console.error('没过',name,e.message);throw e}}));
    if(results.some(r=>r.status==='rejected'))process.exitCode=1;
  }finally{await browser.close();if(server){server.closeAllConnections();server.close()}}
}
main().catch(e=>{console.error(e);process.exitCode=1});
