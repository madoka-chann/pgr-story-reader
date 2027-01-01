// node scripts/test-design.cjs   全站的“细线”设计（PGR_TEST_ONLY=maps,kits 只跑这几项，名字见最后的 RUNS）。在电脑和手机上都放得下、点得到、看得清，控件是同一家。
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{seen}=require('./test-phone.cjs');
// 自己另开一份网站来查，不动正在看的那一份。
let url=process.env.PGR_TEST_URL,release;const servers=[],open=async()=>{release??=await require('./site-server.cjs').openRelease(process.env.PGR_TEST_RELEASE||require('./release.cjs').resolveRelease(),await require('./assemble.cjs').buildReader());const server=release.server();servers.push(server);await new Promise(done=>server.listen(0,'127.0.0.1',done));return server.address().port;};
const SIZES={pc:{viewport:{width:1344,height:756}},upright:{viewport:{width:360,height:740},isMobile:true,hasTouch:true},sideways:{viewport:{width:780,height:360},isMobile:true,hasTouch:true}};
const {LOOK}=require('./site-server.cjs');
(async()=>{
  url??='http://127.0.0.1:'+await open();
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
  // 头一次看会自己出来的教程先记成看过，不然盖住整个画面
  const newContext=browser.newContext.bind(browser);browser.newContext=async options=>{const context=await newContext(options);await seen(context);return context;};
  // 刚启动时头几页要从硬盘现读，打开网页多等一会儿；别的等待照旧
  const fresh1=browser.newContext.bind(browser);browser.newContext=async options=>{const context=await fresh1(options);context.on('page',page=>page.setDefaultNavigationTimeout(30000));return context;};
  async function size(name){
    const context=await browser.newContext(SIZES[name]),p=await context.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
    const top=()=>p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
    for(const [mode,address,gear] of [['novel','/movie/ZX02301BA?mode=novel','.sr-gear'],['immersive','/movie/ZX07125EA?line=a396&mode=immersive','.vn-client-actions button[title="设置"]']]){
      if(mode==='immersive'&&name==='upright')continue;
      await p.goto(url+address);const f=top();await f.locator(gear).click();await f.locator('.so-actions').waitFor();
      assert.deepEqual(await f.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,document.documentElement.dataset[k]])),Object.keys(LOOK)),LOOK,'一打开就是细线');
      for(let part=0;part<5;part++){
        await f.locator('.so-tabs button').nth(part).click();
        const wrong=await f.evaluate(()=>{
          for(const a of document.getAnimations())try{a.finish()}catch{}
          const box=document.querySelector('.sr-drawer').getBoundingClientRect(),body=document.querySelector('.so-body'),out=[];
          if(box.left<-1||box.top<-1||box.right>innerWidth+1||box.bottom>innerHeight+1)out.push('drawer '+[box.left,box.top,box.right,box.bottom].map(Math.round));
          const seen=e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit&&(e===hit||e.contains(hit))};
          for(const e of document.querySelectorAll('.sr-drawer .sr-close,.so-tabs button'))if(!seen(e))out.push('covered '+(e.title||e.innerText));
          const strip=body.scrollWidth>body.clientWidth+1&&getComputedStyle(body).overflowX==='auto'&&getComputedStyle(body).display==='flex';
          for(const e of body.querySelectorAll('button,input,a,summary')){
            if(!e.checkVisibility())continue;e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect(),v=body.getBoundingClientRect(),n=e.getAttribute('aria-label')||e.innerText;
            if(r.left<v.left-1||r.right>v.right+1)out.push('cut '+n);
            if(!e.disabled&&e.type!=='color'&&!seen(e))out.push('covered '+n);
            if(matchMedia('(pointer:coarse)').matches&&r.height<(e.closest('.so-papers')?35.5:43.5))out.push('small '+n+' '+Math.round(r.height));
          }
          if(!strip&&body.scrollWidth>body.clientWidth+1)out.push('sideways');body.scrollTo(0,0);return out;
        });
        assert.deepEqual(wrong,[],`${name} ${mode} part ${part}`);
      }
      await f.locator('.sr-drawer .sr-close').click();await f.locator('.sr-drawer').waitFor({state:'detached'});
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  async function maps(){
    const wrong=[];
    await Promise.all([[390,844],[360,740],[768,1024]].map(async([width,height])=>{
      const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
      // 头一次放音乐时会说一声，量排版时先当作听过
      await p.addInitScript(()=>{localStorage.setItem('pgr-music-told','1');});
      const top=()=>p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      for(const id of ['pgr-1001','pgr-1010','pgr-1031','pgr-1042']){
        await p.goto(url+'/book/'+id);await p.waitForTimeout(600);let f=top();await f.locator('.sd-original .sd-heading h2').waitFor();await p.waitForTimeout(700);f=top();
        {
          const {lay}=LOOK;await p.waitForTimeout(260);
          if(lay==='b'){await f.locator('.gd-more').click();await p.waitForTimeout(260);assert.equal(await f.locator('.gd-tools .gd-tool:visible').count(),4);assert.equal(await f.locator('.gd-more').getAttribute('aria-expanded'),'true');await f.locator('.gd-top').click({position:{x:width/3,y:height-90}});await p.waitForTimeout(260);assert.equal(await f.locator('.gd-more').getAttribute('aria-expanded'),'false');}
          const look=()=>f.evaluate(()=>{
            const seen=e=>e.checkVisibility({visibilityProperty:true})&&e.getBoundingClientRect().width>1,list=s=>[...document.querySelectorAll(s)].filter(seen),box=e=>e.getBoundingClientRect();
            const name=e=>e.getAttribute('aria-label')||e.innerText||e.className,all=[...list('.gd-top button'),...list('.sd-original :is(.sd-group,.sd-actions>*,.sd-achievements>*,.so-jump)')],out=[];
            const range=document.createRange();range.selectNodeContents(document.querySelector('.sd-heading h2'));
            const boxes=[...all.map(e=>({n:name(e),r:box(e)})),{n:'章节名',r:range.getBoundingClientRect()}];
            for(const {n,r} of boxes)if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)out.push(n+' 出屏');
            boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>{if(Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>2&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>2)out.push(a.n+' 压住 '+b.n)}));
            for(const e of all.filter(e=>e.matches('button'))){const r=box(e),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!hit||!(e===hit||e.contains(hit)))out.push(name(e)+' 点不到');if(e.closest('.gd-top')&&Math.min(r.width,r.height)<43.5)out.push(name(e)+' 太小');}
            for(const s of ['.sd-group','.sd-actions>*']){const l=list(s).map(box);if(l.length){const a=Math.min(...l.map(r=>r.left)),b=innerWidth-Math.max(...l.map(r=>r.right));if(Math.abs(a-b)>3)out.push(s+' 左右不一样 '+Math.round(a)+'/'+Math.round(b));}}
            return out;
          });
          // 电脑忙的时候菜单收得慢，没摆好就再量；三秒还不对才算错
          let found=await look();for(let i=0;found.length&&i<12;i++){await p.waitForTimeout(250);found=await look();}
          if(found.length)wrong.push(width+' '+id+' '+lay+': '+found.join('、'));
          // 提示条出来时，底下那排键都还点得到
          const hidden=await f.evaluate(async()=>{const close=window.PGRNotice.show('背景音乐已开启，点右上角的声音图标可以关掉。');await new Promise(done=>setTimeout(done,350));const own=document.querySelector('.pgr-notice:not([data-leaving])').getBoundingClientRect(),out=[...document.querySelectorAll('.gd-top button')].filter(e=>{const r=e.getBoundingClientRect();return e.checkVisibility()&&r.width>1&&r.left<own.right&&r.right>own.left&&r.top<own.bottom&&r.bottom>own.top}).map(e=>e.getAttribute('aria-label')||e.innerText);close(true);return out;});
          if(hidden.length)wrong.push(width+' '+id+' 提示条压住 '+hidden.join('、'));
        }
      }
      assert.deepEqual(errors,[]);await context.close();
    }));
    assert.deepEqual(wrong,[]);
  }
  async function kits(){
    const context=await browser.newContext(SIZES.pc),p=await context.newPage(),wrong=[];p.setDefaultTimeout(12000);await p.goto(url+'/movie/ZX02301BA?mode=novel');await p.locator('.sr-gear').click();await p.locator('.so-tabs').waitFor();
    {const id='细线';
      const found=await p.evaluate(async set=>{const {opt}=set;
        const d=document.documentElement.dataset,out=[],$=s=>document.querySelector(s),turn=async n=>{[...document.querySelectorAll('.so-tabs button')].find(e=>e.textContent.includes(n)).click();await new Promise(r=>setTimeout(r,40));for(const a of document.getAnimations())try{a.finish()}catch{}};
        Object.assign(d,set);await turn('声音');
        const drawer=getComputedStyle($('.sr-drawer')),paint=c=>{const e=document.body.appendChild(document.createElement('i'));e.style.color=c;const v=getComputedStyle(e).color;e.remove();return v},on=paint(drawer.getPropertyValue('--on'));
        const lit=e=>{const c=getComputedStyle(e);return [c.backgroundColor,c.backgroundImage,c.boxShadow].join(' ').includes(on)};
        const sw=$('.so-toggle[aria-checked=true] i'),knob=getComputedStyle(sw,'::before'),off=$('.so-toggle[aria-checked=false] i');
        if(!lit(sw))out.push('开关颜色');if(off&&lit(off))out.push('关着的开关颜色');if(knob.borderTopColor!==on)out.push('开关的钮');
        const size=getComputedStyle(document.documentElement).getPropertyValue('--u-knob').trim();if(knob.height!==size||set.kit!=='b'&&knob.width!==size)out.push('钮的大小 '+knob.width+' '+knob.height+'，写的是 '+size);
        if(!lit($('.so-tabs [aria-pressed=true]')))out.push('分类颜色');
        const right=[...document.querySelectorAll('.so-toggle i,.so-slide output')].map(e=>Math.round(e.getBoundingClientRect().right));if(opt!=='b'&&new Set(right).size>1)out.push('右边不齐 '+[...new Set(right)]);
        await turn('文字');for(const e of document.querySelectorAll('.so-pick [aria-pressed=true]'))if(!lit(e))out.push(e.innerText+' 颜色');
        const edge=new Set([...document.querySelectorAll('.so-pick,.so-step')].filter(e=>e.checkVisibility()).map(e=>Math.round(e.getBoundingClientRect().right)));if(opt!=='b'&&(edge.size>1||!edge.has(right[0])))out.push('两类右边不齐 '+[...edge]+' '+right[0]);
        return out;
      },LOOK);
      if(found.length)wrong.push(id+': '+found.join('、'));
    }
    await context.close();assert.deepEqual(wrong,[]);
  }
  async function words(){
    const wrong=[],places=[['/',async p=>{await p.locator('.lt-info:visible').first().click();await p.evaluate(()=>window.PGRNotice.show('《序章》记为读过。',{undo(){}}))},'.lt-drawer,.lt-first,.pgr-notice,.lt-bar'],['/',async p=>{await p.locator('.lt-about-open:visible').click();await p.locator('.lt-about').waitFor()},'dialog.lt-page .so-who,.lt-page-head,.lt-about .so-go'],
      ['/',async p=>{await p.locator('.lt-search-open:visible').first().click();await p.locator('.sfd-box').waitFor()},'.sfd-box'],['/movie/ZX02301BA?mode=novel',async p=>{await p.locator('.sr-gear').click();await p.locator('.so-tabs button:has-text("语言")').click()},'.sr-drawer .so'],['/movie/ZX02301BA?mode=novel',async p=>{await p.locator('.sr-gear').click();await p.locator('.so-tabs button:has-text("文字")').click()},'.sr-bar,.sr-book-controls,.sr-book-banner,.sr-drawer .so'],
      ['/movie/ZX07125EA?line=a396&mode=immersive',async p=>{await p.locator('.vn-client-actions button[title="设置"]').click();await p.locator('.so-tabs button:has-text("声音")').click()},'.sr-drawer .so'],['/book/pgr-1010',async p=>{await p.locator('.sd-original .sd-heading h2').waitFor()},'.gd-top,.sd-groups,.sd-actions']];
    const context=await browser.newContext(SIZES.pc);
    const work=async()=>{for(let place;place=places.shift();){
      const [address,go,where]=place,p=await context.newPage();p.setDefaultTimeout(12000);await p.goto(url+address);await p.waitForTimeout(500);await go(p);await p.waitForTimeout(400);
      {const id='细线';await p.waitForTimeout(350);
        const found=await p.evaluate(where=>{
          for(let i=0;i<6;i++)for(const a of document.getAnimations())if(a instanceof CSSTransition)a.finish();
          const rgba=c=>{const x=document.createElement('canvas').getContext('2d',{willReadFrequently:true});x.fillStyle=c;x.fillRect(0,0,1,1);const d=x.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255]},light=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
          const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])),out=[];
          for(const box of document.querySelectorAll(where))for(const e of [box,...box.querySelectorAll('*')]){
            if(![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())||!e.checkVisibility({visibilityProperty:true,opacityProperty:true})||e.closest('.so-papers,.so-try,:disabled,.sfd-face,kbd,.key-face')||e.getBoundingClientRect().width<2||getComputedStyle(e).fontSize==='0px')continue;
            // 半透明的底要接着往下找，到不透明的那层为止；垫着图片就按中灰算
            const stack=[];let solid=false;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n),b=rgba(s.backgroundColor);if(b[3]>.02)stack.push(b);solid||=b[3]>.6;if(b[3]>.98||s.backgroundImage!=='none')break}
            if(!solid)continue;let back=[90,90,90];for(const b of stack.reverse())back=over(b,back);
            const ink=over(rgba(getComputedStyle(e).color),back),[x,y]=[light(ink),light(back)].sort((a,b)=>b-a),ratio=(x+.05)/(y+.05);if(ratio<4)out.push(e.textContent.trim().slice(0,10)+' '+ratio.toFixed(1));
          }
          return [...new Set(out)].slice(0,8);
        },where);
        if(found.length)wrong.push(id+' '+address+' '+where.slice(0,14)+': '+found.join('、'));}
      await p.close();}};
    await Promise.all([work(),work()]);await context.close();assert.deepEqual(wrong,[]);
  }
  async function moves(){
    const context=await browser.newContext(SIZES.pc),p=await context.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
    const time=s=>p.locator(s).first().evaluate(e=>{const c=getComputedStyle(e);return c.animationName+' '+c.animationDuration});
    // 页面自己记下收起的那一块，不靠测试掐时间
    await p.addInitScript(()=>{window.left=[];new MutationObserver(list=>{for(const {target} of list)if('leaving' in target.dataset){const c=getComputedStyle(target.matches('.sfd')?target.firstElementChild:target);left.push([target.classList[0],c.animationName,c.animationDuration,target.inert].join(' '))}}).observe(document,{subtree:true,attributeFilter:['data-leaving']})});
    const gone=async(s,by='0.16s',also=[])=>{await p.locator(s).waitFor({state:'detached'});const got=await p.evaluate(()=>left.splice(0));assert.deepEqual(got.filter(x=>!also.includes(x)).map(x=>x.replace(/^\S+ /,'')),['ul-go '+by+' true'],s+' '+got);assert.equal(got.length,1+also.length,s+' '+got)};
    {const id='细线';
      await p.goto(url+'/');await p.locator('.lt-search-open:visible').first().click();assert.equal(await time('.sfd-box'),'ul-come 0.2s',id);await p.keyboard.press('Escape');await gone('.sfd');
      await p.goto(url+'/movie/ZX02301BA?mode=novel');await p.locator('.sr-gear').click();assert.equal(await time('.sr-drawer'),'ul-come 0.2s',id);await p.keyboard.press('Escape');await gone('.sr-drawer','0.16s',['sr-dismiss ul-hide 0.272s true']);
    }
    // 手机：贴边的整块滑进来，按原路退回去；停下来严丝合缝，外框没被带偏；连着点也不留东西
    {
      const context=await browser.newContext(SIZES.upright),q=await context.newPage();q.setDefaultTimeout(12000);q.on('pageerror',e=>errors.push(e.message));
      const slides=async(s,from)=>{const got=await q.locator(s).first().evaluate(e=>{const c=getComputedStyle(e),a=e.getAnimations()[0];if(!a)return 'none';const by=c.animationName+' '+c.animationDuration;a.pause();a.currentTime=0;const r=e.getBoundingClientRect(),out=r.top>=innerHeight-1?'下':r.bottom<=1?'上':r.left>=innerWidth-1?'右':'屏幕里';a.finish();return by+' '+out});assert.equal(got,'ul-slide 0.34s '+from,s)};
      const still=async where=>assert.deepEqual(await q.evaluate(()=>[...document.querySelectorAll('.sd-screen,.gd-shell,.story-reader,.sr-page')].filter(e=>e.scrollLeft||getComputedStyle(e).overflowY==='hidden'&&e.scrollTop).map(e=>e.className)),[],where+'外框被带偏');
      const clear=()=>q.waitForFunction(()=>!document.querySelector('[data-leaving]'));
      await q.goto(url+'/movie/ZX02301BA?mode=novel');await q.locator('.sr-gear').tap();await slides('.sr-drawer','上');await q.locator('.sr-close').first().tap();await clear();
      await q.locator('.sr-part').tap();await slides('.sr-drawer','右');await still('目录');await q.locator('.sr-close').first().tap();await clear();
      // 收放工具栏：退到屏幕外才藏，放回来就在原位
      const bars=()=>q.evaluate(()=>['.sr-bar','.sr-controls'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return r.bottom<=1||r.top>=innerHeight-1?'外':r.top>=-1&&r.bottom<=innerHeight+1?'里':'半截'}).join());
      assert.equal(await bars(),'里,里');await q.touchscreen.tap(180,370);await q.waitForTimeout(450);assert.equal(await bars(),'外,外');await q.touchscreen.tap(180,370);await q.waitForTimeout(450);assert.equal(await bars(),'里,里');
      for(let i=0;i<3;i++){await q.evaluate(()=>document.querySelector('.sr-gear').click());await q.evaluate(()=>document.querySelector('.sr-drawer:not([data-leaving]) .sr-close').click())}await clear();assert.equal(await q.locator('.sr-drawer,.sr-dismiss').count(),0);
      await q.goto(url+'/book/pgr-1000');await q.locator('[data-sd-stage]').first().tap();await slides('.sd-drawer','下');await still('关卡');
      // 换看另一关不再滑一次，也不留两张
      await q.evaluate(()=>document.querySelectorAll('[data-sd-stage]')[1].click());assert.equal(await q.locator('.sd-drawer').count(),1);assert.equal(await q.locator('.sd-drawer').evaluate(e=>getComputedStyle(e).animationName),'none');
      await q.locator('.sd-close').tap();await clear();assert.equal(await q.locator('.sd-drawer').count(),0);await context.close();
      const side=await browser.newContext(SIZES.sideways),w=await side.newPage();w.setDefaultTimeout(12000);await w.goto(url+'/book/pgr-1000');await w.locator('[data-sd-stage]').first().tap();await w.waitForTimeout(500);
      assert.equal(await w.evaluate(()=>document.querySelector('.sd-screen').scrollLeft),0,'横屏打开关卡，地图被带偏');await side.close();
    }
    // 公共数值改了，动画跟着变
    await p.goto(url+'/');await p.evaluate(()=>{const e=document.documentElement;e.style.setProperty('--u-show','400ms');e.style.setProperty('--u-hide','300ms');});
    await p.locator('.lt-search-open:visible').first().click();assert.equal(await time('.sfd-box'),'ul-come 0.4s');assert.match(await p.locator('.sfd-box').evaluate(e=>getComputedStyle(e).animationTimingFunction),/0\.2, 0\.8/);await p.keyboard.press('Escape');await gone('.sfd','0.3s');
    assert.deepEqual(errors,[]);await context.close();
  }
  async function finds(){
    for(const [width,height] of [[390,844],[844,390]]){
      const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[],tall=height>width;p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'/');await p.waitForTimeout(1200);const f=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      const turn=sea=>f.evaluate(sea=>Object.assign(document.documentElement.dataset,{sea,sew:sea}),sea);
      // 面板里没有关闭键，点外面的空白就收起
      const shut=async()=>{await f.locator('.sfd-blank').tap({position:{x:20,y:20}});await f.locator('.sfd-sheet').waitFor({state:'hidden'})};
      // 面板滑完、淡完再量，不按固定时间等：电脑忙的时候会慢
      const still=()=>f.evaluate(async()=>{await new Promise(go=>requestAnimationFrame(()=>requestAnimationFrame(go)));await Promise.all(document.querySelector('.sfd').getAnimations({subtree:true}).filter(a=>a.playState==='running'&&a.effect.getComputedTiming().endTime<Infinity).map(a=>a.finished.catch(()=>{})));});
      const fit=async where=>{await still();const out=await f.evaluate(()=>{const seen=n=>n.checkVisibility()&&!n.closest('.sfd-live'),box=document.querySelector('.sfd-box').getBoundingClientRect();return [...[...document.querySelectorAll('.sfd button')].filter(seen).filter(n=>{const r=n.getBoundingClientRect();return r.height<43.5}).map(n=>'矮 '+(n.innerText||n.title)),...[...document.querySelectorAll('.sfd-top *,.sfd-bar,.sfd-bar>*,.sfd-sheet *')].filter(seen).filter(n=>{const r=n.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1}).map(n=>'出屏 '+n.className),...document.querySelector('.sfd-scroll').scrollWidth>document.querySelector('.sfd-scroll').clientWidth?['结果横着能滑']:[]]});assert.deepEqual(out,[],where);};
      await f.locator('.lt-search-open:visible').first().tap();await f.locator('.sfd-person').first().waitFor();
      for(const sea of 'abc'){
        const where=sea+width;await turn(sea);await f.locator('.sfd-filter').waitFor();await fit(where);
        // 打开就能看到的结果有多高。原来竖着 548、横着 211。
        const room=await f.locator('.sfd-scroll').evaluate(n=>n.getBoundingClientRect().height);assert(room>=(tall?690:285),where+' 结果只有 '+room);
        await f.locator('.sfd-filter').tap();await f.locator('.sfd-sheet').waitFor();await fit(where+' 筛选');
        const knob=await f.evaluate(()=>{const s=getComputedStyle(document.querySelector('.sfd-sheet .sfd-read i'),'::before');return s.width+' '+s.height});assert.equal(knob,'18px 18px',where+' 开关和阅读选项里的一样');await f.locator('.sfd-sheet .sfd-read').tap();await f.locator('.sfd-used',{hasText:'1'}).waitFor();await f.locator('.sfd-reset').tap();assert(await f.locator('.sfd-used').isHidden());
        await f.locator('.sfd-looks button').last().tap();await shut();assert.equal(await f.locator('.sfd').getAttribute('data-look'),'cards');
        await f.locator('.sfd-filter').tap();await f.locator('.sfd-looks button').first().tap();await p.keyboard.press('Escape');await f.locator('.sfd-sheet').waitFor({state:'hidden'});assert(await f.locator('.sfd-box').isVisible(),'Esc 先收筛选');
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'人物'}).tap();await f.locator('.sfd-sheet').waitFor({state:'hidden'});if(sea==='c')assert.match(await f.locator('.sfd-filter').innerText(),/人物/);await fit(where+' 人物');
        await f.locator('.sfd-person',{hasText:'露西亚'}).first().tap();await f.locator('.sfd-chip span',{hasText:'露西亚'}).waitFor();await fit(where+' 选了人');
        await f.locator('.sfd-chip').tap();await f.locator('.sfd-chip').waitFor({state:'detached'});
        // 点一句以后的几个键、选章节的单子：浮在内容上面，所以底不能透；窄屏放得下；点外面只收起，不会点开下面那句
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'台词'}).tap();await f.locator('.sfd-sheet').waitFor({state:'hidden'});await f.locator('.sfd-input').fill('露西亚');await f.locator('.sfd-say button.sfd-line').nth(3).waitFor();await f.locator('.sfd-say button.sfd-line').nth(1).tap();await f.locator('.sfd-tools').waitFor();await fit(where+' 几个键');
        const solid=s=>f.locator(s).first().evaluate(e=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(e).backgroundColor;x.fillRect(0,0,1,1);return x.getImageData(0,0,1,1).data[3]});assert(await solid('.sfd-tools')>245,where+' 几个键的底透了');
        const keys=await f.locator('.sfd-tools').evaluate(e=>{const r=e.getBoundingClientRect(),l=e.previousElementSibling.getBoundingClientRect();return [r.left-l.left,l.bottom-r.top,innerWidth-r.right]});assert(Math.abs(keys[0])<1&&keys[1]<=0&&keys[2]>=0,where+' 几个键没和气泡对齐 '+keys);
        await f.locator('.sfd-jump:visible').first().tap();await f.locator('.sfd-index').waitFor();await p.waitForTimeout(350);assert(await solid('.sfd-index')>245,where+' 单子的底透了');const side=await f.locator('.sfd-index').evaluate(async e=>{await Promise.all(e.getAnimations().map(a=>a.finished));const r=e.getBoundingClientRect();return [r.left,innerWidth-r.right,innerHeight-r.bottom,r.top]});assert(side[1]===0&&side[2]===0&&(tall?side[0]===0&&side[3]>60:side[0]>200&&side[3]===0),where+' 单子的位置 '+side);
        await p.touchscreen.tap(30,30);await f.locator('.sfd-index').waitFor({state:'detached'});assert(await f.locator('.sfd-box').isVisible());assert.equal(await f.locator('.sfd-input').inputValue(),'露西亚');await f.locator('.sfd-input').fill('');
        // 键盘：盖住下面一截
        const kb=tall?330:200,cover=on=>p.evaluate(([on,kb])=>{const v=visualViewport;if(on)Object.defineProperty(v,'height',{get:()=>innerHeight-kb,configurable:true});else delete v.height;v.dispatchEvent(new Event('resize'))},[on,kb]);
        await cover(true);const field=await f.locator('.sfd-input').boundingBox();assert(field.y>=0&&field.y+field.height<=height-kb,where+' 键盘盖住了输入框');assert(await f.locator('.sfd-scroll').evaluate(n=>n.getBoundingClientRect().height)>=(tall?380:130),where+' 打字时');await cover(false);
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'全部'}).tap();
      }
      assert.deepEqual(errors,[]);await context.close();
    }
    const page=await browser.newPage({viewport:{width:1280,height:800}});await page.goto(url+'/');await page.waitForTimeout(1200);await page.locator('.lt-search-open:visible').first().click();await page.locator('.sfd-box').waitFor();
    assert.equal(await page.evaluate(()=>document.querySelector('.sfd').dataset.phone),undefined);assert.equal(await page.locator('.sfd-filter').count(),1);
    // 电脑上，浮着的三样也都不透
    await page.locator('.sfd-input').fill('露西亚');await page.locator('.sfd-tabs button',{hasText:'台词'}).click();await page.locator('.sfd-say button.sfd-line').nth(3).waitFor();const clear=(what,s)=>page.evaluate(s=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(document.querySelector(s)).backgroundColor;x.fillRect(0,0,1,1);return x.getImageData(0,0,1,1).data[3]},s).then(a=>assert.equal(a,255,what+' 的底透了'));
    {const id='细线';await page.locator('.sfd-say button.sfd-line').nth(1).click();await page.locator('.sfd-tools').waitFor();await clear(id+' 几个键','.sfd-tools');await page.locator('.sfd-jump:visible').first().click();await page.locator('.sfd-index').waitFor();await clear(id+' 单子','.sfd-index');await page.keyboard.press('Escape');await page.locator('.sfd-index').waitFor({state:'detached'});
      await page.locator('.sfd-filter').click();await page.locator('.sfd-sheet').waitFor();await clear(id+' 筛选','.sfd-sheet-in');await page.locator('.sfd-cond [data-slot=select-trigger]').first().click();await page.locator('[data-slot=select-content]').waitFor();await clear(id+' 下拉','[data-slot=select-content]');await page.keyboard.press('Escape');await page.locator('[data-slot=select-content]').waitFor({state:'hidden'});}
    await page.close();
  }
  async function dock(){
    const wrong=[],LABELS=['听小说','查找','字号与纸色','夜间','地图：043号城市','上一节','下一节'];
    const work=async([width,height,phone])=>{
      const context=await browser.newContext({viewport:{width,height},isMobile:phone,hasTouch:phone}),p=await context.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'/movie/ZX02301BA?mode=novel&line=a3');await p.waitForTimeout(600);const f=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();await f.locator('.sr-book-controls').waitFor();
      const look=(id,state)=>f.evaluate(([state,labels])=>{
        for(let i=0;i<6;i++)for(const a of document.getAnimations())if(a instanceof CSSTransition)a.finish();
        const out=[],bar=document.querySelector('.sr-book-controls,.sr-listener'),keys=[...bar.querySelectorAll('button')],top=getComputedStyle(document.querySelector('.sr-gear')),rows=state==='听书'?[[...bar.querySelectorAll('.sr-listener-actions button')]]:[keys];
        for(const e of [...document.querySelectorAll('.sr-bar-actions button'),...keys]){const r=e.getBoundingClientRect(),s=getComputedStyle(e),n=e.getAttribute('aria-label')||e.innerText.trim();
          const lined=/ 0px -[\d.]+px 0px 0px inset$/.test(s.boxShadow);if(lined&&s.borderTopLeftRadius!=='0px')out.push(n+' 下划线带了圆角，两头会弯');
          for(const k of ['borderTopLeftRadius','clipPath','height'])if(s[k]!==top[k]&&!(lined&&k==='borderTopLeftRadius'))out.push(n+' '+k+' '+s[k]+'，顶栏是 '+top[k]);
          if(Math.min(r.width,r.height)<43.9)out.push(n+' 太小');if(r.left<0||r.right>innerWidth||r.bottom>innerHeight)out.push(n+' 出屏');if(e.scrollWidth>e.clientWidth+1)out.push(n+' 字放不下');
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!hit||!e.contains(hit))out.push(n+' 点不到');}
        for(const row of rows){const boxes=row.map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);if(new Set(boxes.map(r=>Math.round(r.top))).size>1)out.push('折行');if(boxes.some((r,i)=>i&&r.left<boxes[i-1].right+3.9))out.push('挨得太近');
          if(state!=='听书'){const a=boxes[0].left,b=innerWidth-boxes.at(-1).right;if(Math.abs(a-b)>1)out.push('两边不一样宽 '+a+'/'+b);}}
        for(const e of keys.filter(e=>e.matches('.sr-key,.sr-book-controls .sr-listen'))){const icon=e.querySelector('.sr-key-icon');if(!e.getAttribute('aria-label')||icon?.title!==e.getAttribute('aria-label')||!icon.checkVisibility()||e.innerText.trim())out.push('图标键 '+e.ariaLabel);}
        if(state!=='听书'&&keys.map(e=>e.getAttribute('aria-label')||e.innerText.trim()).join()!==labels.join().replace('夜间',state==='夜间'?'日间':'夜间'))out.push('名字 '+keys.map(e=>e.ariaLabel||e.innerText));
        // 开着的和没开的，底色或下划线要不一样
        const face=e=>{const s=getComputedStyle(e);return s.backgroundColor+s.boxShadow},on=keys.filter(e=>'on' in e.dataset),off=keys.filter(e=>!('on' in e.dataset));if(on.length!==(state?1:0)||on.some(a=>off.some(b=>face(a)===face(b))))out.push('看不出开没开');
        return out;
      },[state,LABELS]).then(out=>{if(out.length)wrong.push([width,id,state,out.join('、')].join(' '))});
      const each=state=>look('细线',state),spot=css=>f.locator(css).evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.width].map(Math.round).join()});
      await each('');
      await f.evaluate(()=>document.documentElement.style.setProperty('--u-gap','20px'));await look('空拉到最大','');await f.evaluate(()=>document.documentElement.style.removeProperty('--u-gap'));
      await f.getByRole('button',{name:'夜间',exact:true}).click();await each('夜间');await f.getByRole('button',{name:'日间',exact:true}).click();
      const was=await spot('.sr-book-controls .sr-listen');await f.getByRole('button',{name:'听小说',exact:true}).click();await f.locator('.sr-listener').waitFor();await each('听书');if(phone&&width<height)assert.equal(await spot('.sr-listener .sr-key'),was,'退出听书和听小说在同一个位置');
      await f.getByRole('button',{name:'退出听书',exact:true}).click();await f.locator('.sr-book-controls').waitFor();
      assert.deepEqual(errors,[]);await context.close();
    };
    const sizes=[[360,740,true],[390,844,true],[568,320,true],[780,360,true],[1344,756,false]];await Promise.all([1,2].map(async()=>{for(let one;one=sizes.shift();)await work(one);}));
    assert.deepEqual(wrong,[]);
  }
  // 提示条正好出在停着的鼠标底下，到时候照样走；鼠标移上去才留住。
  async function tips(){
    const context=await browser.newContext(SIZES.pc),p=await context.newPage(),tip=p.locator('.pgr-notice:not([data-leaving])');p.setDefaultTimeout(12000);
    await p.addInitScript(()=>{localStorage.setItem('pgr-music-told','1');});await p.goto(url+'/');await p.locator('.lt-current').waitFor();
    const show=()=>p.evaluate(()=>{window.PGRNotice.show('试一试这条提示',{ms:1500});});await show();const k=await tip.boundingBox(),x=k.x+k.width/2,y=k.y+k.height/2;
    await p.mouse.move(x,y);await tip.waitFor({state:'detached'});await show();await tip.waitFor({state:'detached',timeout:4000});
    await p.mouse.move(5,300);await show();await p.mouse.move(x-20,y);await p.mouse.move(x,y);await p.waitForTimeout(2500);assert.equal(await tip.count(),1,'鼠标在上面时要留住');
    await p.mouse.move(5,300);await tip.waitFor({state:'detached',timeout:4000});
    // 同时只看得见一条：能撤销的被“已复制”盖住时还在走时间，说完再露出来，Ctrl+Z 也能用；新的能撤销的换掉旧的。
    const seen=()=>p.locator('.pgr-notice:not([data-leaving],[data-limited])').allInnerTexts(),undo=words=>p.evaluate(words=>{window.PGRNotice.show(words,{undo(){(window.undone??=[]).push(words);}});},words);
    await undo('第一件');await undo('第二件');await show();assert.deepEqual(await seen(),['试一试这条提示']);assert(!await p.locator('.pgr-notice[data-limited]').isVisible());
    await p.waitForFunction(()=>/第二件/.test(document.querySelector('.pgr-notice:not([data-leaving],[data-limited])')?.innerText));await show();await p.keyboard.press('Control+z');assert.deepEqual(await p.evaluate(()=>window.undone),['第二件']);
    // 换了页就收起；刚说完那一下的地址变化不算。
    await undo('第三件');await p.waitForTimeout(700);await p.evaluate(()=>history.pushState(null,'','?view=roles'));await tip.waitFor({state:'detached',timeout:1500});
    await context.close();
    // 手指往下、往旁边滑就收起，往上滑不收；点一下不收，也不点到下面的页面。
    const hand=await browser.newContext(SIZES.upright),q=await hand.newPage(),one=q.locator('.pgr-notice:not([data-leaving])');q.setDefaultTimeout(12000);await q.addInitScript(()=>{localStorage.setItem('pgr-music-told','1');});await q.goto(url+'/');await q.locator('.lt-current').waitFor();
    const cdp=await hand.newCDPSession(q),swipe=async(dx,dy)=>{const r=await one.boundingBox(),x=r.x+60,y=r.y+r.height/2,at=(type,k)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx*k,y:y+dy*k}]});await at('touchStart',0);for(const k of [.25,.5,.75,1]){await at('touchMove',k);await q.waitForTimeout(16);}await at('touchEnd');};
    for(const [dx,dy,goes] of [[0,70,true],[120,0,true],[-120,0,true],[0,-60,false],[0,0,false]]){await q.evaluate(()=>{window.PGRNotice.show('滑一下试试',{undo(){}});});await one.waitFor();await q.waitForTimeout(350);await swipe(dx,dy);if(goes)await one.waitFor({state:'detached',timeout:1500});else{await q.waitForTimeout(400);assert.equal(await one.count(),1,'不该收起 '+[dx,dy]);}}
    await hand.close();
  }
  const RUNS={dock,tips,pc:()=>size('pc'),upright:()=>size('upright'),sideways:()=>size('sideways'),kits,finds,words,maps,moves},only=process.env.PGR_TEST_ONLY?.split(','),queue=Object.entries(RUNS).filter(([name])=>!only||only.includes(name));
  await Promise.all([1,2].map(async()=>{for(let next;next=queue.shift();)await next[1]().then(()=>console.log('ok',next[0]),e=>{process.exitCode=1;console.error('FAIL',next[0],e.message.slice(0,1500),e.stack.match(/test-design.cjs:\d+:\d+/g)?.slice(0,3).join(' '))});}));
  await browser.close();for(const server of servers){server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
