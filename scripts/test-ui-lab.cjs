// node scripts/test-ui-lab.cjs   样片：全站的“细线”设计和工作台（PGR_TEST_ONLY=maps,kits 只跑这几项，名字见最后的 RUNS）。在电脑和手机上都放得下、点得到、看得清，控件是同一家。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{chromium}=require('playwright'),{seen}=require('./test-phone.cjs');
// 自己另开一份网站来查：样片服务会让开着的网页一起变，不能动用户正在看的那一份。
let url=process.env.PGR_TEST_URL,release;const servers=[],open=async wrap=>{release??=await require('./site-server.cjs').openRelease(process.env.PGR_TEST_RELEASE||require('./release.cjs').resolveRelease(),await require('./assemble.cjs').buildReader());const server=wrap(release.server());servers.push(server);await new Promise(done=>server.listen(0,'127.0.0.1',done));return server.address().port;};
const scrap=()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ui-lab-marks-'));scraps.push(dir);return dir},scraps=[];
const SIZES={pc:{viewport:{width:1344,height:756}},upright:{viewport:{width:360,height:740},isMobile:true,hasTouch:true},sideways:{viewport:{width:780,height:360},isMobile:true,hasTouch:true}};
// 选了哪几种样子，和网站一样从 ui-harness.json 读
const {sets:{c:CHOSEN},choices:KINDS}=require('../ui-harness.json'),PARTS=Object.fromEntries(Object.entries(CHOSEN.choices).map(([id,value])=>[KINDS[id][2]?.data??id,value])),LOOK={sys:'c',...PARTS};
(async()=>{
  url??='http://127.0.0.1:'+await open(server=>server);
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
            if(matchMedia('(pointer:coarse)').matches&&r.height<35.5)out.push('small '+n+' '+Math.round(r.height));
          }
          if(!strip&&body.scrollWidth>body.clientWidth+1)out.push('sideways');body.scrollTo(0,0);return out;
        });
        assert.deepEqual(wrong,[],`${name} ${mode} part ${part}`);
      }
      await f.locator('.sr-drawer .sr-close').click();await f.locator('.sr-drawer').waitFor({state:'detached'});
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  // 竖屏地图的四种排法：键、章节名、进度、章节任务、相邻剧情都在屏幕里，点得到，谁也不压谁；左右两边的空一样宽。
  async function maps(){
    const wrong=[];
    await Promise.all([[390,844],[360,740],[768,1024]].map(async([width,height])=>{
      const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
      const top=()=>p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      for(const id of ['pgr-1001','pgr-1010','pgr-1031','pgr-1042']){
        await p.goto(url+'/book/'+id);await p.waitForTimeout(600);let f=top();await f.locator('.sd-original .sd-heading h2').waitFor();await p.waitForTimeout(700);f=top();
        {
          const {lay}=PARTS;await p.waitForTimeout(260);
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
        }
      }
      assert.deepEqual(errors,[]);await context.close();
    }));
    assert.deepEqual(wrong,[]);
  }
  // 选项里的控件成套：开着的开关、拉到的滑块、选中的分类和几选一是同一个颜色；开关和滑块的钮一样大；右边对齐。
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
  // 每一套的面板上，字和它后面的底色对比够不够。画面和半透明底后面的画不算，只看有底色的地方。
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
            const stack=[];let solid;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n),b=rgba(s.backgroundColor);if(b[3]>.02)stack.push(b);if(b[3]>.6){solid=true;break}if(s.backgroundImage!=='none')break}
            if(!solid)continue;let back=[90,90,90];for(const b of stack.reverse())back=over(b,back);
            const ink=over(rgba(getComputedStyle(e).color),back),[x,y]=[light(ink),light(back)].sort((a,b)=>b-a),ratio=(x+.05)/(y+.05);if(ratio<4)out.push(e.textContent.trim().slice(0,10)+' '+ratio.toFixed(1));
          }
          return [...new Set(out)].slice(0,8);
        },where);
        if(found.length)wrong.push(id+' '+address+' '+where.slice(0,14)+': '+found.join('、'));}
      await p.close();}};
    await Promise.all([work(),work()]);await context.close();assert.deepEqual(wrong,[]);
  }
  // 自己调：改一样，网站上那一样就变；换套、刷新还在；能还原、能撤销；复制的文字和 Claude Design 的 tokens.json 都贴得回来。
  async function tune(){
    const {files,numbers}=require('./ui-lab-design.cjs'),design=JSON.parse((await files())['tokens.json']),raw=numbers();
    const context=await browser.newContext({...SIZES.pc,permissions:['clipboard-read','clipboard-write']}),p=await context.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
    const look=(s,k)=>p.locator(s).first().evaluate((e,k)=>{for(const a of document.getAnimations())if(a instanceof CSSTransition)a.finish();return getComputedStyle(e)[k]},k),fold=name=>p.locator('.ul-tune summary',{hasText:name}).click(),slide=(name,v)=>p.locator('.ul-tune input[type=range][aria-label="'+name+'"]').fill(String(v));
    const kept=()=>p.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned')),drawer='.sr-drawer',accent=()=>p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--u-accent').trim());
    await p.goto(url+'/movie/ZX02301BA?mode=novel&lab');await p.locator('.sr-gear').click();await p.locator('.so-tabs button:has-text("声音")').click();await p.locator('.ul-open').click();
    {const id='c';for(const [name,value] of Object.entries(raw[id]))assert.equal(await p.evaluate(n=>getComputedStyle(document.documentElement).getPropertyValue('--u-'+n).trim(),name),value,id+' '+name);}
    assert.equal(await kept(),'','looking at a set changes nothing');
    await fold('选中和开着');await p.locator('input[aria-label="强调色"]').fill('#ffb000');assert.equal(await accent(),'#ffb000');assert.match(await look('.so-tabs [aria-pressed=true]','boxShadow'),/255, 176, 0/);
    await fold('按钮');await slide('按钮圆角',4);assert.equal(await look('.sr-gear','borderTopLeftRadius'),'4px');await slide('右下斜切',12);assert.match(await look('.sr-gear','clipPath'),/polygon/);
    await fold('面板和弹窗');await p.locator('input[aria-label="面板的底"]').fill('#203040');assert.match(await look(drawer,'backgroundColor'),/^(rgba?\(32, 48, 64|color\(srgb 0\.125)/);
    await fold('开关和滑块');await p.locator('[data-part=kit-a]').click();assert.equal(await p.evaluate(()=>document.documentElement.dataset.kit),'a');assert.equal(await p.locator('.so-toggle i').first().evaluate(e=>getComputedStyle(e,'::before').width),'26px');
    await fold('摆在哪里');await p.locator('[data-part=opt-a]').click();assert.equal(await p.evaluate(()=>document.documentElement.dataset.opt),'a');
    await fold('拿走，拿回来');await p.getByRole('button',{name:'复制数值'}).click();await p.locator('.ul-said',{hasText:'复制好了'}).waitFor();const copied=await p.evaluate(()=>navigator.clipboard.readText().then(t=>t.replaceAll('\r','')));assert.match(copied,/细线 c: .*accent=#ffb000.*key-round=4/);
    // 刷新后还在；能整套还原，也能撤销
    await p.goto(url+'/movie/ZX02301BA?mode=novel&lab');await p.locator('.sr-gear').waitFor();assert.equal(await accent(),'#ffb000');
    await p.locator('.ul-open').click();await fold('拿走，拿回来');await p.getByRole('button',{name:'整套还原'}).click();assert.equal(await accent(),raw.c.accent);assert.equal(await kept(),'');
    await p.locator('.ul-said button').click();assert.equal(await accent(),'#ffb000');await p.getByRole('button',{name:'整套还原'}).click();
    const paste=async text=>{await p.getByLabel('贴数值').fill(text);await p.getByRole('button',{name:'用这些数值'}).click();return p.locator('.ul-said').innerText()};
    assert.match(await paste('你好'),/没认出来/);assert.match(await paste('{"color":{}}'),/没认出来/);assert.equal(await kept(),'');
    assert.match(await paste(copied),/用上了，有 \d+ 处/);assert.equal(await kept(),copied);await p.getByRole('button',{name:'整套还原'}).click();
    assert.match(await paste(JSON.stringify(design)),/和原来的数值一样/);assert.equal(await kept(),'','the library starts out equal to the site');
    design.color.tokens.find(t=>t.name==='accent').value.c='rgb(255 0 0)';design.radius.tokens.find(t=>t.name==='key-round-c').value='6px';design.duration.tokens.find(t=>t.name==='show-c').value='320ms';design.color.tokens.push({name:'evil',value:'url(x)'});
    assert.match(await paste(JSON.stringify(design)),/有 3 处/);assert.equal(await accent(),'rgb(255 0 0)');assert.match(await kept(),/key-round=6; show=320/);
    // 手机：小条占半屏，能挪到上面，每个键够手指点
    const phone=await browser.newContext(SIZES.upright),q=await phone.newPage();q.setDefaultTimeout(12000);await q.goto(url+'/movie/ZX02301BA?mode=novel&lab');await q.waitForTimeout(800);const f=q.frames().find(f=>f!==q.mainFrame()&&f.url().startsWith(url))||q.mainFrame();
    await f.locator('.ul-open').click();const box=()=>f.locator('.ul-panel').evaluate(e=>{const r=e.getBoundingClientRect();return [r.left,r.right-innerWidth,r.top/innerHeight,r.bottom/innerHeight,e.scrollWidth-e.clientWidth].map(v=>Math.round(v*100)/100)});
    let at=await box();assert(at[0]===0&&at[1]===0&&at[2]>.5&&at[3]===1&&at[4]===0,at.join());await f.locator('.ul-side').click();at=await box();assert(at[2]===0&&at[3]<.5,at.join());await phone.close();
    assert.deepEqual(errors,[]);await context.close();
  }
  // 动画：同一类面板同样快慢，收起时真的收，收完什么都不留下；改了数就照新的来；系统里要求少动时不动。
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
    // 自己调
    await p.goto(url+'/?lab');await p.locator('.ul-open').click();await p.locator('.ul-tune summary',{hasText:'动画'}).click();const slide=(name,v)=>p.locator('.ul-tune input[type=range][aria-label="'+name+'"]').fill(String(v));
    await slide('打开要多久',400);await slide('收起要多久',300);await slide('滑动的距离',60);await p.locator('.ul-try-card').waitFor();await p.locator('[data-part=move-c]').click();await p.locator('.ul-open').click();
    await p.locator('.lt-search-open:visible').first().click();assert.equal(await time('.sfd-box'),'ul-come 0.4s');assert.match(await p.locator('.sfd-box').evaluate(e=>getComputedStyle(e).animationTimingFunction),/0\.3, 1\.5/);await p.keyboard.press('Escape');await gone('.sfd','0.3s');
    assert.deepEqual(errors,[]);await context.close();
  }
  // 手机上的搜索：结果占大头，每颗键够手指点，筛选里样样都在，打字时键盘不盖住输入框；电脑上还是原来那几排。
  async function finds(){
    for(const [width,height] of [[390,844],[844,390]]){
      const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[],tall=height>width;p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'/');await p.waitForTimeout(1200);const f=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      const turn=sea=>f.evaluate(sea=>Object.assign(document.documentElement.dataset,{sea,sew:sea}),sea);
      // 面板里没有关闭键，点外面的空白就收起
      const shut=async()=>{await f.locator('.sfd-blank').tap({position:{x:20,y:20}});await f.locator('.sfd-sheet').waitFor({state:'hidden'})};
      const fit=async where=>{const out=await f.evaluate(()=>{const seen=n=>n.checkVisibility()&&!n.closest('.sfd-live'),box=document.querySelector('.sfd-box').getBoundingClientRect();return [...[...document.querySelectorAll('.sfd button')].filter(seen).filter(n=>{const r=n.getBoundingClientRect();return r.height<43.5}).map(n=>'矮 '+(n.innerText||n.title)),...[...document.querySelectorAll('.sfd-top *,.sfd-bar,.sfd-bar>*,.sfd-sheet *')].filter(seen).filter(n=>{const r=n.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1}).map(n=>'出屏 '+n.className),...document.querySelector('.sfd-scroll').scrollWidth>document.querySelector('.sfd-scroll').clientWidth?['结果横着能滑']:[]]});assert.deepEqual(out,[],where);};
      await f.locator('.lt-search-open:visible').first().tap();await f.locator('.sfd-person').first().waitFor();
      for(const sea of 'abc'){
        const where=sea+width;await turn(sea);await f.locator('.sfd-filter').waitFor();await fit(where);
        // 打开就能看到的结果有多高。原来竖着 548、横着 211。
        const room=await f.locator('.sfd-scroll').evaluate(n=>n.getBoundingClientRect().height);assert(room>=(tall?690:285),where+' 结果只有 '+room);
        await f.locator('.sfd-filter').tap();await f.locator('.sfd-sheet').waitFor();await p.waitForTimeout(300);await fit(where+' 筛选');
        const knob=await f.evaluate(()=>{const s=getComputedStyle(document.querySelector('.sfd-sheet .sfd-read i'),'::before');return s.width+' '+s.height});assert.equal(knob,'18px 18px',where+' 开关和阅读选项里的一样');await f.locator('.sfd-sheet .sfd-read').tap();await f.locator('.sfd-used',{hasText:'1'}).waitFor();await f.locator('.sfd-reset').tap();assert(await f.locator('.sfd-used').isHidden());
        await f.locator('.sfd-looks button').last().tap();await shut();assert.equal(await f.locator('.sfd').getAttribute('data-look'),'cards');
        await f.locator('.sfd-filter').tap();await f.locator('.sfd-looks button').first().tap();await p.keyboard.press('Escape');await f.locator('.sfd-sheet').waitFor({state:'hidden'});assert(await f.locator('.sfd-box').isVisible(),'Esc 先收筛选');
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'人物'}).tap();await f.locator('.sfd-sheet').waitFor({state:'hidden'});if(sea==='c')assert.match(await f.locator('.sfd-filter').innerText(),/人物/);await fit(where+' 人物');
        await f.locator('.sfd-person',{hasText:'露西亚'}).first().tap();await f.locator('.sfd-chip span',{hasText:'露西亚'}).waitFor();await p.waitForTimeout(300);await fit(where+' 选了人');
        await f.locator('.sfd-chip').tap();await f.locator('.sfd-chip').waitFor({state:'detached'});
        // 点一句以后的几个键、选章节的单子：浮在内容上面，所以底不能透；窄屏放得下；点外面只收起，不会点开下面那句
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'台词'}).tap();await f.locator('.sfd-sheet').waitFor({state:'hidden'});await f.locator('.sfd-input').fill('露西亚');await f.locator('.sfd-say button.sfd-line').nth(3).waitFor();await f.locator('.sfd-say button.sfd-line').nth(1).tap();await f.locator('.sfd-tools').waitFor();await fit(where+' 几个键');
        const solid=s=>f.locator(s).first().evaluate(e=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(e).backgroundColor;x.fillRect(0,0,1,1);return x.getImageData(0,0,1,1).data[3]});assert(await solid('.sfd-tools')>245,where+' 几个键的底透了');
        const keys=await f.locator('.sfd-tools').evaluate(e=>{const r=e.getBoundingClientRect(),l=e.previousElementSibling.getBoundingClientRect();return [r.left-l.left,l.bottom-r.top,innerWidth-r.right]});assert(Math.abs(keys[0])<1&&keys[1]<=0&&keys[2]>=0,where+' 几个键没和气泡对齐 '+keys);
        await f.locator('.sfd-jump:visible').first().tap();await f.locator('.sfd-index').waitFor();await p.waitForTimeout(350);assert(await solid('.sfd-index')>245,where+' 单子的底透了');const side=await f.locator('.sfd-index').evaluate(e=>{const r=e.getBoundingClientRect();return [r.left,innerWidth-r.right,innerHeight-r.bottom,r.top]});assert(side[1]===0&&side[2]===0&&(tall?side[0]===0&&side[3]>60:side[0]>200&&side[3]===0),where+' 单子的位置 '+side);
        await p.touchscreen.tap(30,30);await f.locator('.sfd-index').waitFor({state:'detached'});assert(await f.locator('.sfd-box').isVisible());assert.equal(await f.locator('.sfd-input').inputValue(),'露西亚');await f.locator('.sfd-input').fill('');
        // 键盘：盖住下面一截
        const kb=tall?330:200,cover=on=>p.evaluate(([on,kb])=>{const v=visualViewport;if(on)Object.defineProperty(v,'height',{get:()=>innerHeight-kb,configurable:true});else delete v.height;v.dispatchEvent(new Event('resize'))},[on,kb]);
        await cover(true);const field=await f.locator('.sfd-input').boundingBox();assert(field.y>=0&&field.y+field.height<=height-kb,where+' 键盘盖住了输入框');assert(await f.locator('.sfd-scroll').evaluate(n=>n.getBoundingClientRect().height)>=(tall?380:130),where+' 打字时');await cover(false);
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'全部'}).tap();
      }
      assert.deepEqual(errors,[]);await context.close();
    }
    const page=await browser.newPage({viewport:{width:1280,height:800}});await page.goto(url+'/');await page.waitForTimeout(1200);await page.locator('.lt-search-open:visible').first().click();await page.locator('.sfd-box').waitFor();
    assert.equal(await page.evaluate(()=>document.querySelector('.sfd').dataset.phone),undefined);assert.equal(await page.locator('.sfd-filter').count(),0);
    // 电脑上，浮着的三样也都不透
    await page.locator('.sfd-input').fill('露西亚');await page.locator('.sfd-tabs button',{hasText:'台词'}).click();await page.locator('.sfd-say button.sfd-line').nth(3).waitFor();const clear=(what,s)=>page.evaluate(s=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(document.querySelector(s)).backgroundColor;x.fillRect(0,0,1,1);return x.getImageData(0,0,1,1).data[3]},s).then(a=>assert.equal(a,255,what+' 的底透了'));
    {const id='细线';await page.locator('.sfd-say button.sfd-line').nth(1).click();await page.locator('.sfd-tools').waitFor();await clear(id+' 几个键','.sfd-tools');await page.locator('.sfd-jump:visible').first().click();await page.locator('.sfd-index').waitFor();await clear(id+' 单子','.sfd-index');await page.keyboard.press('Escape');await page.locator('.sfd-index').waitFor({state:'detached'});
      await page.locator('.sfd-cond [data-slot=select-trigger]').first().click();await page.locator('[data-slot=select-content]').waitFor();await clear(id+' 下拉','[data-slot=select-content]');await page.keyboard.press('Escape');await page.locator('[data-slot=select-content]').waitFor({state:'hidden'});}
    await page.close();
  }
  // 手机搜索的每一样随意搭配：横竖两种屏幕、三种摆法，各配四组，每种选项都轮到；放得下、点得到、谁也不压谁。
  async function mixes(){
    const MIXES=[{cat:'b',hid:'a',per:'b',act:'b',pan:'b',tip:'b',fil:'a',fat:'a'},{cat:'a',hid:'b',per:'a',act:'c',pan:'c',tip:'a',fil:'c',fat:'a'},{cat:'b',hid:'b',per:'b',act:'a',pan:'d',tip:'b',fil:'b',fat:'b'},{cat:'a',hid:'a',per:'b',act:'b',pan:'a',tip:'a',fil:'d',fat:'c'}];
    await Promise.all([[360,740],[780,360]].map(async([width,height])=>{
      const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[],tall=height>width;p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'/');await p.waitForTimeout(1000);const f=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      {const id='细线';const out=await f.evaluate(()=>[...document.querySelectorAll('.lt-overview,.lt-info,.lt-era-open')].filter(n=>n.checkVisibility()&&(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)).map(n=>n.className));assert.deepEqual(out,[],width+' '+id+' 地图上的键挤了字');}
      await f.locator('.lt-search-open:visible').first().tap();await f.locator('.sfd-person').first().waitFor();
      const box=s=>f.locator(s).first().evaluate(e=>{for(const a of document.getAnimations())if(!a.effect.target.closest('.pgr-notice-time'))try{a.finish()}catch{}const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom}}),inside=(b,what)=>assert(b.l>=-1&&b.t>=-1&&b.r<=width+1&&b.b<=height+1,what+' 出屏 '+JSON.stringify(b)),apart=(a,b)=>a.r<=b.l+1||b.r<=a.l+1||a.b<=b.t+1||b.b<=a.t+1;
      const small=what=>f.evaluate(()=>[...document.querySelectorAll('.sfd button')].filter(n=>n.checkVisibility()&&!n.closest('.sfd-live')&&n.getBoundingClientRect().height<43.5).map(n=>n.innerText||n.title)).then(out=>assert.deepEqual(out,[],what+' 太矮'));
      for(const sea of 'abc')for(const [i,mix] of MIXES.entries()){
        const where=[width,sea,i].join(' ');await f.evaluate(o=>Object.assign(document.documentElement.dataset,o),{...mix,sea,sew:sea});await f.locator('.sfd[data-phone='+sea+']').waitFor();await small(where);
        const people=await f.locator('.sfd-persons').first().evaluate(e=>[e.scrollWidth>e.clientWidth+1,new Set([...e.children].map(n=>Math.round(n.getBoundingClientRect().top))).size]);if(mix.per==='b')assert(people[1]===1&&(!tall||people[0]),where+' 人物该在一行 '+people);else if(tall)assert(people[1]>1,where+' 人物该有几行');
        assert(await f.locator('.sfd-scroll').evaluate(e=>e.scrollWidth<=e.clientWidth),where+' 整页横着能滑');
        if(mix.cat==='b'&&sea!=='c'&&tall){const wide=await f.locator('.sfd-bar .sfd-tabs').evaluate(e=>{const w=[...e.children].map(n=>n.getBoundingClientRect().width);return [Math.max(...w)-Math.min(...w),e.scrollWidth-e.clientWidth]});assert(wide[0]<1.5&&wide[1]<=1,where+' 分类没平分 '+wide);}
        // 往下滑收起分类，往上滑再出来
        const bar=()=>f.locator('.sfd').evaluate(e=>e.hasAttribute('data-tucked')),slide=to=>f.locator('.sfd-scroll').evaluate((e,to)=>e.scrollTop=to,to);await p.waitForTimeout(320);await slide(100);await p.waitForTimeout(40);await slide(mix.per==='b'&&!tall?130:180);await p.waitForTimeout(350);const room=await f.locator('.sfd-scroll').evaluate(e=>e.scrollHeight-e.clientHeight);if(room>300)assert.equal(await bar(),mix.hid==='b',where+' 往下滑');await slide(90);await p.waitForTimeout(60);assert.equal(await bar(),false,where+' 往上滑');await slide(0);
        // 筛选面板
        await f.locator('.sfd-filter').tap();await f.locator('.sfd-sheet').waitFor();let at=await box('.sfd-sheet-in');inside(at,where+' 筛选');await small(where+' 筛选');
        const edge={a:tall?at.b>=height-1&&at.t>60:at.r>=width-1&&at.l>100,b:at.b>=height-1&&at.t>20,c:at.t>10&&at.b<height-10,d:at.t<=1&&at.b<height-20}[mix.pan];assert(edge,where+' 筛选不在说好的那边 '+JSON.stringify(at));
        await p.touchscreen.tap(...mix.pan==='d'?[8,height-8]:[8,8]);await f.locator('.sfd-sheet').waitFor({state:'hidden'});
        // 点一句：键在说好的地方，点得到，不压着分类和搜索框，也不把这句盖住
        if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'台词'}).tap();await f.locator('.sfd-input').fill('露西亚');const line=f.locator('.sfd-say button.sfd-line').nth(3);await line.waitFor();await line.evaluate(e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(350);await line.tap();await f.locator('.sfd-tools').waitFor();at=await box('.sfd-tools');inside(at,where+' 几个键');await small(where+' 几个键');
        const own=await line.evaluate(e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom}});if(mix.act==='a')assert(at.t>=own.b-1,where+' 键该在下面');if(mix.act==='c')assert(at.b<=own.t+1,where+' 键该在上面');if(mix.act==='b')assert(at.b>=height-110,where+' 键该贴底');if(mix.act!=='b'||at.t>own.b)assert(apart(at,own),where+' 键盖住了这句');
        for(const part of ['.sfd-field','.sfd-bar'])if(await f.locator(part).isVisible())assert(apart(at,await box(part)),where+' 键压着 '+part);
        for(const key of await f.locator('.sfd-tools button:visible').all())assert(await key.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&e.scrollWidth<=e.clientWidth+1}),where+' 键点不到或挤了字');
        // 提示条
        await f.locator('.sfd-tools button',{hasText:'设为已读'}).tap();await f.locator('.pgr-notice-undo').last().waitFor();at=await box('.pgr-notice:last-child');inside(at,where+' 提示条');assert(mix.tip==='b'?at.t<height/2:at.b>height/2,where+' 提示条的位置');assert(apart(at,await box('.sfd-field')),where+' 提示条压着搜索框');if(mix.act==='b'&&await f.locator('.sfd-tools').isVisible())assert(apart(at,await box('.sfd-tools')),where+' 提示条压着几个键');
        await f.locator('.pgr-notice:not([inert]) .pgr-notice-undo').tap();await f.locator('.pgr-notice-undo').first().waitFor({state:'detached'});
        // 选章节的单子
        await f.locator('.sfd-jump:visible').first().tap();await f.locator('.sfd-index').waitFor();at=await box('.sfd-index');inside(at,where+' 单子');await p.touchscreen.tap(...mix.pan==='d'?[8,height-8]:[8,8]);await f.locator('.sfd-index').waitFor({state:'detached'});
        await f.locator('.sfd-input').fill('');if(sea==='c')await f.locator('.sfd-filter').tap();await f.locator('.sfd-tabs button',{hasText:'全部'}).tap();await f.locator('.sfd-person').first().waitFor();
      }
      assert.deepEqual(errors,[]);await context.close();
    }));
  }
  // 选组件：点一个，旁边出框写要什么；同一种的都亮出来；换到别处能点几处；小窗口里点名字也能选。
  async function parts(){
    const port=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap()})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async to=>{const p=await desk.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p},shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    const post=task=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:JSON.stringify(task)}),all=async()=>(await(await post({op:'all'})).json()).marks,until=async test=>{for(let i=0;i<100;i++){const now=await all();if(test(now))return now;await new Promise(done=>setTimeout(done,80));}throw Error('没等到 '+JSON.stringify((await all()).map(({state,note,want,to,part})=>[state,note,want,to?.length,part?.name])));};
    const pc=await page(here+'/?sys=c'),win=await page(here+'/__lab');const seen=win.frameLocator('[data-view=tall] iframe');await seen.locator('.sfd-person').first().waitFor();
    await win.getByRole('button',{name:'选组件'}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});
    // 预览里点一个：框在旁边、放得下、看得清；同一种的都亮着；查得到用在哪
    const many=await seen.locator('.sfd-person:visible').count();await seen.locator('.sfd-person').nth(1).hover();await seen.locator('.um-tag',{hasText:`人物头像`}).filter({hasText:`这一页有 ${many} 个`}).waitFor();assert.equal(await seen.locator('.um-peer').count(),many-1);
    await seen.locator('.sfd-person').nth(1).click();const need=seen.locator('.um-need');await need.waitFor();await need.getByText(/用在 \d+ 处：.*搜索/).waitFor();await shot(win,'part-need');const fit=await need.evaluate(e=>{const r=e.getBoundingClientRect(),t=e.querySelector('textarea');return [r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,document.activeElement===t]});assert.deepEqual(fit,[true,true]);
    // 框放大过，按真实位置点（playwright 不认里面的放大）
    const press=async name=>{const r=await need.getByRole('button',{name}).evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}),[x,y,scale]=await win.locator('[data-view=tall] iframe').evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});await win.mouse.click(x+r[0]*scale,y+r[1]*scale);};
    // 加一个功能，马上交
    await press('加一个功能');await win.keyboard.type('长按能多选');await press('马上交给 Claude');let [one]=await until(m=>m[0]?.state==='sent'&&m[0].want==='add');assert.equal(one.note,'长按能多选');assert.equal(one.part.name,'Avatar 人物头像');
    // 电脑的网页上：换到别处，点两处，再点一次就去掉；网页自己不动
    await pc.bringToFront();await pc.locator('.lt-search-open:visible').first().click();const box=pc.locator('.um-need');await box.waitFor();assert.equal(await pc.locator('.sfd-box').count(),0);await box.getByRole('button',{name:'换到别处'}).click();const cycles=pc.locator('.lt-cycle:visible');await cycles.nth(0).click();await cycles.nth(1).click();await box.getByText('要换 2 处').waitFor();await cycles.nth(0).click();await box.getByText('要换 1 处').waitFor();await shot(pc,'part-swap');
    await box.getByRole('button',{name:'放进单子'}).click();const two=(await until(m=>m[1]?.want==='swap'))[1];assert.equal(two.state,'new');assert.equal(two.to.length,1);assert.match(two.to[0].at,/lt-cycle/);assert.equal(two.part.name,'Button 按钮');
    // 组件专区里点摆着的那个：在旁边写字，单子上记的是它原来在的那一页
    await win.bringToFront();await win.locator('[data-to=parts]').click();const shelf=win.frameLocator('.ub-gallery iframe'),ask=shelf.locator('.um-need');await shelf.locator('[data-part=toggle] .ug-live').click({timeout:60000});await ask.locator('b',{hasText:'开关'}).waitFor();const [,,third]=await until(m=>m.length===3&&m[2].part.name==='Switch 开关');assert.deepEqual([third.place,third.path],['options','/movie/ZX02301BA']);await shot(win,'part-stock');await ask.getByRole('button',{name:'补齐状态'}).click();await ask.getByRole('button',{name:'放进单子'}).click();await until(m=>m[2].want==='states');await win.locator('[data-to=tasks]').click();await win.locator('.ub-wish',{hasText:'补齐状态'}).waitFor();
    // 只展开最新一条的滑块，点别的名字换过去
    const wide=()=>win.locator('.ub-split:visible').count();assert.equal(await wide(),1);assert(await win.locator('.ub-list li').nth(2).locator('.ub-split').isVisible());
    await win.locator('.ub-marks .ub-give').click();await until(m=>m.every(one=>one.state==='sent'));await win.waitForFunction(()=>document.activeElement===document.body);await win.keyboard.press('Escape');await seen.locator('html:not([data-marking])').waitFor({state:'attached'});
    await win.locator('.ub-go').first().click();await win.locator('.ub-list li').first().locator('.ub-split').waitFor();assert.equal(await wide(),1);
    assert.equal((await post({op:'want',id:1,want:'x'})).status,400);assert.deepEqual(errors,[]);await desk.close();
  }
  // 小窗口不拖慢电脑：没人碰的预览里，被搜索盖住的地图几乎不画；鼠标过来马上恢复。深色扩展不碰小窗口。
  async function idle(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),desk=await browser.newContext({viewport:{width:1680,height:940}}),win=await desk.newPage();win.setDefaultTimeout(9000);await win.goto('http://127.0.0.1:'+port+'/__lab?sys=c');
    const frame=win.locator('[data-view=tall] iframe'),seen=win.frameLocator('[data-view=tall] iframe');await seen.locator('.sfd-person').first().waitFor();await win.mouse.move(1600,900);await win.waitForTimeout(2600);
    const drawn=()=>seen.locator('html').evaluate(()=>new Promise(done=>{let n=0;const id=setTimeout(()=>{cancelAnimationFrame(next);done(n)},1200),count=()=>{n++;next=requestAnimationFrame(count)};let next=requestAnimationFrame(count);}));
    let still=await drawn();for(let i=0;i<4&&still>5;i++)still=await drawn();assert(still<=5,'盖住了还在画 '+still);const box=await frame.boundingBox();await win.mouse.move(box.x+60,box.y+60);await win.mouse.move(box.x+90,box.y+90);const live=await drawn();assert(live>20,'鼠标来了要恢复 '+live);assert.equal(await win.locator('meta[name=darkreader-lock]').count(),1);
    // 三个全开：在面板上来回走，一个都不叫醒；一起醒着时各画各的，一次刷新只画一遍
    await win.evaluate(()=>localStorage.setItem('pgr-ui-lab-views','["tall","flat","pc"]'));await win.mouse.move(1600,900);await win.reload();const ids=['tall','flat','pc'],inner=id=>win.frameLocator(`[data-view=${id}] iframe`).locator('html'),all=act=>Promise.all(ids.map(id=>inner(id).evaluate(act)));
    for(const id of ids)await win.frameLocator(`[data-view=${id}] iframe`).locator('.sfd-person').first().waitFor();await win.waitForTimeout(2600);
    await all(()=>{window.ticks=[];const tick=now=>{ticks.push(now);requestAnimationFrame(tick)};requestAnimationFrame(tick)});const side=await win.locator('.ub-side').boundingBox();
    for(let i=0;i<90;i++){await win.mouse.move(side.x+20+(i*37)%(side.width-40),side.y+80+(i*23)%500);await win.waitForTimeout(16);}
    const calm=async(when,only=ids)=>{for(const [i,many] of (await all(()=>{const n=ticks.length,s=(performance.now()-ticks[0])/1000;ticks.length=0;return n/s})).entries())if(only.includes(ids[i]))assert(many<20,`${when}，${ids[i]} 却每秒画了 ${many}`);};await calm('鼠标在面板上');
    await all(()=>{dispatchEvent(new KeyboardEvent('keydown',{key:'Shift'}))});await win.waitForTimeout(900);
    for(const [i,[many,own]] of (await all(()=>[ticks.length,new Set(ticks).size])).entries()){assert(many>20,ids[i]+' 没醒');assert(many<own*1.2,`${ids[i]} 刷新 ${own} 次画了 ${many} 遍`);}
    // 停在地图上没人碰：故意画得慢，地图不能当成电脑太慢，把自己的画质降下去
    await win.locator('[data-place=home]').click();for(const id of ids)await win.frameLocator(`[data-view=${id}] iframe`).locator('.sfd').waitFor({state:'detached'});await win.mouse.move(1600,900);await win.waitForTimeout(1700);const wide=()=>all(()=>document.querySelector('canvas.lt-canvas').width),was=await wide();await win.waitForTimeout(4500);assert.deepEqual(await wide(),was,'放着不动，地图变糊了');
    await desk.close();
  }
  // 加东西：选一个词，点哪放哪，或拖进预览；先出示意，能换地方；同一套词能搜出来写进需求；Claude 收到词的意思和位置。
  async function terms(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async to=>{const p=await desk.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p},shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    const post=task=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:JSON.stringify(task)}),all=async()=>(await(await post({op:'all'})).json()).marks,until=async(read,test,what)=>{let now;for(let i=0;i<100;i++){now=await read();if(test(now))return now;await new Promise(done=>setTimeout(done,80));}throw Error('没等到'+what+' '+JSON.stringify(Array.isArray(now)?now.map(m=>[m.id,m.state,m.name,m.note,m.uses]):now).slice(0,600));};
    const pc=await page(here+'/?sys=c'),win=await page(here+'/__lab'),seen=win.frameLocator('[data-view=tall] iframe'),frame=win.locator('[data-view=tall] iframe'),sketch=seen.locator('pgr-sketch[data-live]:visible'),card=seen.locator('.um-card');await seen.locator('.sfd-person').first().waitFor();
    const spot=async(inner,x=.5,y=.5)=>{const [l,t,w,h]=await inner.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[a,b,s]=await frame.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});return [a+(l+w*x)*s,b+(t+h*y)*s]};
    const person=n=>seen.locator('.sfd-person:visible').nth(n),press=async name=>win.mouse.click(...await spot(card.getByRole('button',{name,exact:true})));
    // 一架子词：两套分法，每个都画得出；按别名也找得到
    const shelf=win.locator('.ub-shelf');await win.getByRole('button',{name:'加东西'}).click();await shelf.waitFor();const tiles=shelf.locator('.ub-tile');assert(await tiles.count()>40);assert.deepEqual(await tiles.evaluateAll(list=>list.filter(e=>{const face=e.querySelector('.ub-face').getBoundingClientRect(),r=e.querySelector('pgr-sketch').getBoundingClientRect();return !e.querySelector('pgr-sketch').shadowRoot.childElementCount||r.width<6&&r.height<1||r.width>face.width+1||r.height>face.height+1}).map(e=>e.textContent)),[]);
    await shelf.getByRole('button',{name:'按设计文档的标准分类'}).click();await tiles.filter({hasText:'骨架屏'}).first().waitFor();await shelf.getByLabel('找一个能加的东西').fill('弹窗');assert.equal((await tiles.first().innerText()).replace(/\s+/g,' '),'Dialog 对话框');await shelf.getByLabel('找一个能加的东西').fill('');await shelf.getByRole('button',{name:'按用途挑'}).click();await shot(win,'terms-shelf');
    // 点一个，指到哪一边就插在哪一边；网页自己不动，示意在两个预览和电脑网页里都有
    await shelf.locator('[data-term=segmented-control]').click();await seen.locator('html[data-marking]').waitFor({state:'attached'});const next=await spot(person(1),.8,.8);await win.mouse.move(next[0]-3,next[1]);await win.mouse.move(...next);await seen.locator('.um-tag',{hasText:/Segmented control 分段选择：插在.*丽芙.*后面/}).waitFor();await seen.locator('.um-line:visible').waitFor();await win.mouse.click(...next);await card.waitFor();
    let [one]=await until(all,m=>m.length===1,'加上去');assert.deepEqual([one.put.term,one.put.how],['segmented-control','after']);assert.equal(one.split.length,0);await win.frameLocator('[data-view=flat] iframe').locator('pgr-sketch').waitFor();assert(await sketch.evaluate(e=>{const p=e.previousElementSibling;return p.matches('.sfd-person')&&p.innerText.includes('丽芙')&&e.getBoundingClientRect().right<=innerWidth+1&&e.shadowRoot.firstElementChild.scrollWidth<=e.offsetWidth+1}),'示意伸出去了');assert.equal(await seen.locator('.sfd-line').count(),0,'点着放不该把这个人点开');await seen.locator('html:not([data-marking])').waitFor({state:'attached'});
    // 要问清楚的几句点一下写进去；搜一个词，回车也写进去
    await press('有哪几格');await win.keyboard.type('大中小');await win.mouse.click(...await spot(card.getByLabel('找一个网页术语')));await win.keyboard.type('sticky');await card.getByRole('button',{name:'吸顶',exact:true}).waitFor();assert(await card.evaluate(e=>{const box=e.querySelector('.uw-words').shadowRoot,[top,list]=[box.querySelector('.top'),box.querySelector('.list')].map(one=>one.getBoundingClientRect());return list.top>=top.bottom-1&&list.width>top.width-2}),'找到的词要排在下面');await shot(win,'terms-card');await win.keyboard.press('Enter');await press('马上交给 Claude');[one]=await until(all,m=>m[0].state==='sent','交出去');assert.match(one.note,/^有哪几格：大中小/);assert.deepEqual(one.uses.map(use=>use.term),['sticky-top']);
    // 按住示意拖到第一个前面：字和交没交都不变
    const from=await spot(sketch);await win.mouse.move(...from);await win.mouse.down();await win.mouse.move(from[0]+9,from[1]+9,{steps:3});await win.mouse.move(...await spot(person(0),.15,.5),{steps:4});await win.mouse.up();[one]=await until(all,m=>m[0].put.how==='before','挪动');assert.equal(one.state,'sent');assert.match(one.put.near,/露西亚/);await card.waitFor();await win.keyboard.press('Escape');await card.waitFor({state:'detached'});assert.equal((await all())[0].state,'sent','只看看不算改');
    // 从架子上直接拖进来：抽屉从近的那边出来，占满高；能不要
    const drawer=shelf.locator('[data-term=drawer]').first();await drawer.scrollIntoViewIfNeeded();const tile=await drawer.boundingBox(),box=await frame.boundingBox();await win.mouse.move(tile.x+20,tile.y+20);await win.mouse.down();await win.mouse.move(tile.x-60,tile.y,{steps:3});await win.mouse.move(box.x+box.width*.8,box.y+box.height*.5,{steps:5});await seen.locator('pgr-sketch[data-over]').waitFor();await win.mouse.up();await card.waitFor();await until(all,m=>m[1]?.put.edge==='right','拖进来');const drawn=seen.locator('pgr-sketch[data-over]');await until(()=>drawn.evaluate(e=>e.getAnimations().length),n=>!n,'演完');assert.deepEqual(await drawn.evaluate(e=>{const r=e.getBoundingClientRect();return [Math.round(r.right-innerWidth),Math.round(r.height-innerHeight)]}),[0,0]);await shot(win,'terms-drawer');assert.match(await win.locator('.ub-wish').last().innerText(),/放在画面右边/);
    await press('不要了');await drawn.waitFor({state:'detached'});await until(all,m=>m.length===1,'拿掉');
    // 地图上的键是自己定位的，角标贴在它身上；电脑的网页里也能放
    await shelf.locator('[data-term=badge]').first().click();await pc.bringToFront();await pc.locator('html[data-marking]').waitFor({state:'attached'});const key=await pc.locator('.lt-search-open:visible').first().boundingBox();await pc.mouse.move(key.x+6,key.y+6);await pc.mouse.click(key.x+8,key.y+8);await pc.locator('.um-card').waitFor();const tab=await pc.locator('pgr-sketch').boundingBox();assert(Math.abs(tab.x-key.x-key.width)<24&&Math.abs(tab.y-key.y)<24,'角标贴在右上角 '+JSON.stringify([tab,key]));assert.equal(await pc.locator('.sfd-box').count(),0);await pc.keyboard.type('有新的才出');await pc.keyboard.press('Enter');await until(all,m=>m[1]?.note==='有新的才出','角标');
    // 已有的东西也用这套词：选组件写“换成”，对比台带着编号
    await win.bringToFront();await win.getByRole('button',{name:'选组件'}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});await win.mouse.click(...await spot(person(2)));await card.waitFor();await win.mouse.click(...await spot(card.getByLabel('找一个网页术语')));await win.keyboard.type('卡片');await win.mouse.click(...await spot(card.getByRole('button',{name:'换成 Card 卡片',exact:true})));await until(all,m=>m.at(-1).uses?.[0]?.term==='card'&&m.at(-1).uses[0].as==='swap','换成卡片');await press('放到对比台');await win.locator('.ub-thing').waitFor();
    const tray=win.locator('.ub-tray'),say=tray.getByLabel('对这几样的意见');await tray.getByLabel('找一个网页术语').fill('加重');await tray.getByRole('button',{name:'加重',exact:true}).click();assert.equal(await say.inputValue(),'加重①，让人先看到它');
    // Claude 收到的
    const told=require('./ui-lab-marks.cjs').say(one,dir);assert.match(told,/加一个新东西，位置：插在它前面/);assert.match(told,/叠着用的词：\s*吸顶（Sticky）/);assert.match(told,/分段选择/);assert.equal((await post({op:'mode',on:'add:<x>'})).status,200);assert.equal((await post({op:'move',id:1,mark:{at:'x'}})).status,400);assert.deepEqual(errors,[]);await desk.close();
  }
  // 词叠着用：参数默认跟着这套设计，拉过才算自己的；改了当场演；排法当场穿上、不要了就还原；按打扰程度排。
  async function stacks(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async to=>{const p=await desk.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p},shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    const post=task=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:JSON.stringify(task)}),all=async()=>(await(await post({op:'all'})).json()).marks,until=async(read,test,what)=>{let now;for(let i=0;i<100;i++){now=await read();if(test(now))return now;await new Promise(done=>setTimeout(done,80));}throw Error('没等到'+what+' '+JSON.stringify(Array.isArray(now)?now.map(m=>[m.id,m.state,m.name,m.note,m.uses]):now).slice(0,600));};
    const pc=await page(here+'/?sys=c'),win=await page(here+'/__lab'),seen=win.frameLocator('[data-view=tall] iframe'),frame=win.locator('[data-view=tall] iframe'),sketch=seen.locator('pgr-sketch[data-live]:visible'),card=seen.locator('.um-card');await seen.locator('.sfd-person').first().waitFor();
    const spot=async(inner,x=.5,y=.5)=>{const [l,t,w,h]=await inner.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[a,b,s]=await frame.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});return [a+(l+w*x)*s,b+(t+h*y)*s]};
    const person=n=>seen.locator('.sfd-person:visible').nth(n),press=async name=>win.mouse.click(...await spot(card.getByRole('button',{name,exact:true})));
    const shelf=win.locator('.ub-shelf'),heads=()=>shelf.locator('h4').allInnerTexts();await win.getByRole('button',{name:'加东西'}).click();await shelf.locator('.ub-tile').first().waitFor();
    assert.deepEqual(await heads(),['只变样子','原地一小块','挤开旁边的内容','盖住一部分','盖住整屏，先处理完才能继续']);await shot(win,'stacks-shelf');await shelf.getByRole('button',{name:'按改起来难易'}).click();assert.equal((await heads())[0],'只改样子，最快');await shelf.getByRole('button',{name:'按打扰程度'}).click();
    // 加一个抽屉：自己带着参数，没拉过的跟着设置，设置变它也变
    await shelf.locator('[data-term=drawer]').first().click();await seen.locator('html[data-marking]').waitFor({state:'attached'});const view=await frame.boundingBox(),at=[view.x+view.width*.85,view.y+view.height*.5];await win.mouse.move(at[0]-4,at[1]);await win.mouse.click(...at);await card.waitFor();
    const uses=card.locator('.uw-uses'),row=(name,box=uses)=>box.locator('.row').filter({hasText:name}).first(),pull=(name,value,box)=>row(name,box).locator('input').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},value),drawn=seen.locator('pgr-sketch[data-over]');
    assert.deepEqual(await uses.locator('.row>span').allInnerTexts(),['打开多久','收起多久','缓急','占屏幕多少','后面盖不盖','点外面能关吗']);const now=await seen.locator('html').evaluate(e=>parseFloat(getComputedStyle(e).getPropertyValue('--u-show')));assert.equal(await row('打开多久').locator('output').innerText(),now+' 毫秒');assert(await uses.evaluate(e=>e.shadowRoot.querySelector('.use').offsetWidth>e.offsetWidth-24&&e.shadowRoot.querySelector('input').offsetWidth>60),'参数要占整行');await shot(win,'stacks-drawer');
    await pull('打开多久',620);let [one]=await until(all,m=>m[0]?.uses[0].set.time===620,'拉时长');await until(()=>drawn.evaluate(e=>e.getAnimations().map(a=>a.effect.getTiming().duration)),list=>list.includes(620),'照着动');await win.locator('.ub-tabs [data-to=tasks]').click();if(await win.locator('.ub-list .ub-head button[aria-expanded=false]').count())await win.locator('.ub-list .ub-head button[aria-expanded]').first().click();await win.locator('.ub-list .uw-uses output.own',{hasText:'620'}).waitFor();
    // 叠上“从旁边滑出”和“弹一下”：弹簧的曲线用上，方向当场变
    const find=card.getByLabel('找一个网页术语'),add=async word=>{await win.mouse.click(...await spot(find));await win.keyboard.type(word);await win.keyboard.press('Enter');};await add('从旁边滑出');await add('弹一下');[one]=await until(all,m=>m[0].uses.length===3,'叠三个');assert.deepEqual(one.uses.map(use=>use.term),['drawer','slide-side','spring']);
    await uses.locator('.play').evaluate(e=>e.click());await until(()=>drawn.evaluate(e=>e.getAnimations().map(a=>[a.effect.getTiming().easing,a.effect.getTiming().duration,a.effect.getKeyframes()[0].translate])),list=>list.some(([ease,time])=>ease.startsWith('linear(')&&time===620),'弹一下');assert(await uses.evaluate(e=>{const last=[...e.shadowRoot.querySelectorAll('.use')].at(-1).getBoundingClientRect(),box=e.getBoundingClientRect();return last.top<box.bottom&&last.bottom<=box.bottom+1}),'新加的词要看得见');await shot(win,'stacks-three');
    // 占多少、后面盖不盖当场看得到；还原就又跟着设置
    await pull('占屏幕多少',40);await until(()=>drawn.evaluate(e=>Math.round(e.offsetWidth/innerWidth*100)),n=>n===40,'占四成');assert(await drawn.evaluate(e=>e.hasAttribute('data-veil')));await row('后面盖不盖').locator('select').evaluate(e=>{e.value='none';e.dispatchEvent(new Event('change'))});await until(()=>drawn.evaluate(e=>e.hasAttribute('data-veil')),had=>!had,'不盖');await row('打开多久').locator('button').evaluate(e=>e.click());await until(all,m=>m[0].uses[0].set.time===undefined,'还原');assert.equal(await row('打开多久').locator('output').innerText(),now+' 毫秒');
    await press('放进单子');await card.waitFor({state:'detached'});
    // 已有的东西：排法当场穿上，不要了原样还回去
    await win.getByRole('button',{name:'选组件'}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});const old=await person(1).getAttribute('style');await win.mouse.click(...await spot(person(1)));await card.waitFor();await add('放大');await until(()=>person(1).evaluate(e=>e.style.zoom),zoom=>zoom==='1.15','放大');await pull('多大',150);await until(()=>person(1).evaluate(e=>e.style.zoom),zoom=>zoom==='1.5','拉大');await shot(win,'stacks-wear');await uses.getByLabel('不用“放大”').evaluate(e=>e.click());await until(()=>person(1).evaluate(e=>e.style.zoom),zoom=>!zoom,'还原样子');assert.equal(await person(1).getAttribute('style')||null,old||null);await add('按下有反应');await win.locator('.ub-brief',{hasText:'用到：抽屉＋从旁边滑出＋弹一下'}).waitFor();await press('马上交给 Claude');[,one]=await until(all,m=>m[1]?.state==='sent','交出去');
    // Claude 收到的：谁定的、跟着哪个设置、用什么写；乱来的参数不收
    const {say}=require('./ui-lab-marks.cjs'),told=say((await all())[0],dir);assert.match(told,/抽屉[\s\S]*打开多久 跟着设置（--u-show）[\s\S]*占屏幕多少 用户定的 40%[\s\S]*用户定的 不盖/);assert.match(told,/建议用 css 写：/);assert.match(say(one,dir),/按下有反应/);
    await post({op:'use',id:one.id,uses:[{term:'<b>'},{term:'fade',as:'x',set:{time:-1,far:'a b',ease:'b','__x':1}},...Array(12).fill({term:'gap'})]});assert.deepEqual((await all())[1].uses.slice(0,2),[{term:'fade',as:'',set:{ease:'b'}},{term:'gap',as:'',set:{}}].map(use=>use));assert((await all())[1].uses.length<=8);assert.deepEqual(errors,[]);await desk.close();
  }
  // 一次选几个；拖上对比台，换一套再拖一个来比；自由摆；差别列得出；一起交时每一样和摆法都在。
  async function table(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async to=>{const p=await desk.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p},shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    const post=task=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:JSON.stringify(task)}),all=async()=>(await(await post({op:'all'})).json()).marks,until=async(read,test,what)=>{let now;for(let i=0;i<100;i++){now=await read();if(test(now))return now;await new Promise(done=>setTimeout(done,80));}throw Error('没等到'+what+' '+JSON.stringify(Array.isArray(now)?now.map(m=>[m.id,m.state,m.name,m.note,m.uses]):now).slice(0,600));};
    const pc=await page(here+'/?sys=c'),win=await page(here+'/__lab'),seen=win.frameLocator('[data-view=tall] iframe'),frame=win.locator('[data-view=tall] iframe');await seen.locator('.sfd-person').first().waitFor();await win.getByRole('button',{name:'选组件'}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});
    const spot=async(inner,x=.5,y=.5)=>{const [l,t,w,h]=await inner.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[a,b,s]=await frame.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});return [a+(l+w*x)*s,b+(t+h*y)*s]},things=()=>win.locator('.ub-thing').evaluateAll(list=>list.map(e=>[e.querySelector('.ub-badge').textContent,parseInt(e.style.left),parseInt(e.style.top),e.querySelector('img').naturalWidth]));
    // Shift 接着点两个，再点一次去掉；拖框一次选一片
    const person=n=>seen.locator('.sfd-person:visible').nth(n),shift=async n=>{const at=await spot(person(n));await win.keyboard.down('Shift');await win.mouse.click(...at);await win.keyboard.up('Shift');};await shift(0);await seen.getByText('选了 1 个').waitFor();await shift(3);await seen.getByText('选了 2 个').waitFor();await seen.locator('.um-peer[data-in-batch]').nth(1).waitFor();await shot(win,'table-batch');
    await shift(3);await seen.getByText('选了 1 个').waitFor();await win.keyboard.press('Escape');await seen.locator('.um-card').waitFor({state:'detached'});
    const [ax,ay]=await spot(person(0),-.05,-.05),[bx,by]=await spot(person(1),1.03,1.03);await win.keyboard.down('Shift');await win.mouse.move(ax,ay);await win.mouse.down();await win.mouse.move(bx,by,{steps:6});await win.mouse.up();await win.keyboard.up('Shift');await seen.getByText('选了 2 个').waitFor();
    // 两个一起拖上台，落在松手的地方，图拍得到
    const from=await spot(person(0));await win.mouse.move(...from);await win.mouse.down();await win.mouse.move(from[0]+30,from[1]+10,{steps:3});await win.locator('.ub-tray[data-aim]').waitFor();const board=await win.locator('.ub-table').boundingBox();await win.mouse.move(board.x+60,board.y+40,{steps:8});await win.locator('.ub-ghost',{hasText:'2 样'}).waitFor();await shot(win,'table-drag');await win.mouse.up();
    let now=await until(things,list=>list.length===2&&list.every(one=>one[3]>20),'两样');assert.deepEqual(now.map(one=>one[0]),['①','②']);assert(Math.abs(now[0][1]-60)<4&&Math.abs(now[0][2]-40)<4,'落点 '+now[0]);assert.equal((await all()).length,0,'拖上台不进单子');
    // 换一套，另一扇窗口里再放一个；差别列得出来
    await pc.bringToFront();const open3=await pc.locator('.lt-search-open:visible').first().boundingBox();await pc.mouse.move(open3.x+9,open3.y+9);await pc.mouse.down();await pc.mouse.move(open3.x-60,open3.y+90,{steps:4});await pc.locator('.um-dock').waitFor();await pc.mouse.move(1640,400,{steps:4});await pc.locator('.um-dock[data-over]').waitFor();await pc.mouse.up();await pc.locator('.um-dock').waitFor({state:'hidden'});
    now=await until(things,list=>list.length===3&&list[2][3]>20,'第三样');await win.bringToFront();assert.match(await win.locator('.ub-diff').innerText(),/圆角|底色/);
    // 挪动、透着看、拿走再撤销
    const third=win.locator('.ub-thing').nth(2),at=await third.locator('img').boundingBox();await win.mouse.move(at.x+5,at.y+5);await win.mouse.down();await win.mouse.move(at.x-45,at.y+45,{steps:4});await win.mouse.up();const moved=await until(things,list=>Math.abs(list[2][1]-now[2][1]+50)<3,'挪动');assert(Math.abs(moved[2][2]-now[2][2]-40)<3);
    await third.hover();await third.getByRole('button',{name:'③ 透着看'}).click();await win.locator('.ub-thing[data-fade]').waitFor();await third.getByRole('button',{name:'拿走 ③'}).click();await until(things,list=>list.length===2,'拿走');await win.locator('.ub-tray header').getByRole('button',{name:'撤销'}).click();await until(things,list=>list.length===3,'拿回来');
    // 编号写进句子，一起交
    await win.locator('.ub-badge').nth(2).click();await win.keyboard.type('做成');await win.locator('.ub-badge').first().click();await win.keyboard.type('那样');assert.equal(await win.locator('.ub-tray>textarea').inputValue(),'③做成①那样');await shot(win,'table-full');await win.locator('.ub-tray .ub-give').click();
    const [one]=await until(all,list=>list[0]?.picture,'整张图');assert.equal(one.state,'sent');assert.equal(one.note,'③做成①那样');assert.equal(one.members.length,3);assert.equal(one.members[2].fade,1);assert.equal(one.members[0].look.sys,'c');assert.equal(one.members[2].look.sys,'c');assert(fs.statSync(path.join(dir,one.members[2].picture)).size>200&&fs.statSync(path.join(dir,one.picture)).size>2000);await win.locator('.ub-list li').first().waitFor();
    // Claude 收到的：每一样、那一套、摆在哪、图都写着
    const heard=require('./ui-lab-marks.cjs').say(one,dir);assert.match(heard,/③做成①那样/);assert.match(heard,/① Avatar 人物头像[\s\S]*那一套：c[\s\S]*③ Button 按钮[\s\S]*那一套：c[\s\S]*透着叠[\s\S]*摆在一起的图/);
    // 不上台，选几个写一句也行
    await win.bringToFront();await shift(0);await shift(1);await seen.getByText('选了 2 个').waitFor();await win.keyboard.type('都小一点');await win.keyboard.press('Enter');const list=await until(all,m=>m.length===2,'批量');assert.equal(list[1].note,'都小一点');assert.equal(list[1].members.length,2);assert.equal(list[1].state,'new');
    // 去向写在单子上；同一个文件不同时分给两边；单子只有一个主会话收
    await win.locator('.ub-way').getByRole('button',{name:'新会话'}).click();await win.locator('[data-way=session][aria-pressed=true]').waitFor();await win.locator('.ub-marks .ub-give').click();await until(all,m=>m[1].way==='session','去向');assert.equal((await all())[0].way,'here','先交的不跟着变');
    const give=async task=>(await post({op:'assign',...task})).json();assert.deepEqual(await give({id:list[1].id,who:'新会话甲',files:['a.css']}),{});await win.locator('.ub-state',{hasText:'新会话甲 在改'}).waitFor();assert.equal((await give({id:one.id,who:'助手',files:['b.css','a.css']})).clash,list[1].id);
    // 要用户点一下的写“等你”；卡住了能再交一次，换个去向也行，附的话里说清是第几次、上次给了谁；做完再提的不算重交
    const {openBook,say}=require('./ui-lab-marks.cjs'),card=win.locator('.ub-marks li').filter({hasText:list[1].id+'　'}),kept=()=>openBook(dir),told=()=>say(kept().run({op:'all'}).marks.find(m=>m.id===list[1].id),dir);assert.match(told(),/直接开/);assert.equal((await post({op:'hold',id:list[1].id,say:' '})).status,400);await post({op:'hold',id:list[1].id,say:'在对话里点卡片'});await card.locator('.ub-state',{hasText:'等你'}).waitFor();await card.getByText('在对话里点卡片').waitFor();if(process.env.PGR_TEST_SHOTS)await win.locator('.ub-marks').screenshot({path:path.join(process.env.PGR_TEST_SHOTS,'marks-hold.png')});
    await win.locator('[data-way=here]').click();await card.getByRole('button',{name:'再交一次'}).click();await card.locator('.ub-state',{hasText:'交出去了'}).waitFor();const over=(await all()).find(m=>m.id===list[1].id);assert.deepEqual([over.state,over.way,over.who,over.hold,over.note],['sent','here',undefined,undefined,'都小一点']);assert.match(told(),/第 2 次交了。上次交给了“新会话甲”/);
    assert.deepEqual(await give({id:one.id,who:'助手',files:['a.css']}),{clash:list[1].id,who:'新会话甲',files:['a.css']},'上次那边还没放手');await post({op:'take'});await card.locator('.ub-state',{hasText:'Claude 收到了'}).waitFor();await post({op:'done',id:list[1].id,reply:'好了'});await card.getByRole('button',{name:'再交一次'}).waitFor({state:'detached'});await post({op:'send',id:list[1].id});assert.doesNotMatch(told(),/次交了/);
    const ear=new AbortController(),events=here+'/__lab/events?claude';assert.equal((await fetch(events,{signal:ear.signal})).status,200);assert.equal((await fetch(events)).status,409);ear.abort();assert.equal((await post({op:'way',way:'x'})).status,400);
    // 图只给这台电脑看；重开还在
    assert.equal((await fetch('http://127.0.0.1:'+port+'/__lab/pic/'+one.members[0].id+'.webp')).status,200);assert.equal(require('./ui-lab-marks.cjs').openBook(dir).tray().length,3);assert.deepEqual(errors,[]);await desk.close();
  }
  // 右边一次只看一页；常用的话能连着选几个，不会一点就交；删掉的单子不占号；设置按名字找；组件都有英文名。
  async function desk3(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],win=await desk.newPage();win.setDefaultTimeout(9000);win.on('pageerror',e=>errors.push(e.message));await win.goto(here+'/__lab');
    const post=task=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:JSON.stringify(task)}),all=async()=>(await(await post({op:'all'})).json()).marks,until=async test=>{for(let i=0;i<80;i++){const now=await all();if(test(now))return now;await new Promise(done=>setTimeout(done,80));}throw Error('单子没变 '+JSON.stringify((await all()).map(m=>[m.id,m.state,m.note])));};
    const seen=win.frameLocator('[data-view=tall] iframe'),to=id=>win.locator('.ub-tabs [data-to='+id+']'),shows=async()=>{const out=[];for(const [id,css] of [['set','.ub-side>.ul-tune'],['tasks','.ub-marks'],['add','.ub-shelf']])if(await win.locator(css).isVisible())out.push(id);return out.join();};await seen.locator('.sfd-person').first().waitFor();
    for(const id of ['add','tasks','set']){await to(id).click();await win.locator('[data-to='+id+'][aria-pressed=true]').waitFor();assert.equal(await shows(),id);assert(await win.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    const hunt=win.getByLabel('找一个设置'),lines=()=>win.locator('.ul-line[data-id]:visible').count(),every=await lines();await hunt.fill('圆角');const few=await lines();assert(few>3&&few<every/4,'找圆角 '+few+' / '+every);assert.equal(await win.locator('.ul-line[data-id]:visible .ul-name').evaluateAll(list=>list.filter(e=>!e.textContent.includes('圆角')).length),0);await hunt.fill('没有这样的');await win.getByText('没有叫这个的设置').waitFor();await hunt.press('Escape');assert.equal(await lines(),every);
    // 点一块，自己翻到单子；连着选，相反的只留后一个，再点拿掉；一直没交
    const pick=async n=>{await win.getByRole('button',{name:'选元素',exact:true}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});const inner=await seen.locator('.sfd-person:visible').nth(n).evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}),outer=await win.locator('[data-view=tall] iframe').evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});await win.mouse.click(outer[0]+inner[0]*outer[2],outer[1]+inner[1]*outer[2]);};
    await pick(1);await until(m=>m.length===1);await win.locator('[data-to=tasks][aria-pressed=true]').waitFor();assert.equal(await shows(),'tasks');const tag=name=>win.locator('[data-open] .ub-quick').getByRole('button',{name,exact:true}),text=win.locator('[data-open] textarea');await win.waitForFunction(()=>document.activeElement.matches('.ub-list textarea'));await win.keyboard.type('头像');
    for(const name of ['太大了','没对齐','太小了','看不清'])await tag(name).click();assert.equal(await text.inputValue(),'头像，没对齐，太小了，看不清');await tag('没对齐').click();assert.equal(await tag('没对齐').getAttribute('aria-pressed'),'false');assert.equal(await tag('太小了').getAttribute('aria-pressed'),'true');const [one]=await until(m=>m[0].note==='头像，太小了，看不清');assert.equal(one.state,'new','只是写上，不该交出去');assert.equal(one.id,1);await tag('不好点到').click();await win.locator('.ub-marks .ub-give').click();await win.waitForTimeout(700);assert.deepEqual((await all()).map(m=>[m.state,m.note]),[['sent','头像，太小了，看不清，不好点到']],'点完马上交，字要跟着去');if(process.env.PGR_TEST_SHOTS)await win.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,'desk-tasks.png')});
    // 删了再加，还是 2 号；刚删的能撤销回来，图也还是它自己的；全删了从 1 开始
    const stop=async()=>{await win.getByRole('button',{name:'选元素',exact:true}).click();await seen.locator('html:not([data-marking])').waitFor({state:'attached'});await win.locator('.ul-lab:not([data-marking])').waitFor({state:'attached'});};await stop();for(const n of [2,3,4]){await pick(n);const now=await until(m=>m.length===2&&m[1].picture);assert.equal(now[1].id,2);await stop();if(n<4){await win.locator('.ub-list li').nth(1).getByRole('button',{name:'删掉'}).click();await until(m=>m.length===1);}}
    const files=()=>fs.readdirSync(dir).filter(name=>/webp$/.test(name)),had=fs.readFileSync(path.join(dir,'2.webp'));await post({op:'back'});const back=await until(m=>m.length===3);assert.deepEqual(back.map(m=>m.id),[1,2,3]);assert.deepEqual(fs.readFileSync(path.join(dir,'2.webp')),had);assert(files().includes('3.webp')&&back[2].picture==='3.webp');for(const {id} of back)await post({op:'drop',id});await win.getByText('还没有单子').waitFor();await pick(1);assert.equal((await until(m=>m.length===1))[0].id,1);
    // 交出去以后才删的，那边可能还在改：号先空着，改完了才还回来，不会记到新单子上
    const {openBook}=require('./ui-lab-marks.cjs'),own=openBook(scrap()),mark={at:'x',path:'/',point:[0,0]},more=()=>own.run({op:'add',mark}).id;assert.deepEqual([more(),more()],[1,2]);own.run({op:'send',ids:[2]});own.run({op:'take'});own.run({op:'drop',id:2});assert.equal(more(),3);own.run({op:'drop',id:3});assert.equal(own.run({op:'done',id:2}),null);assert.equal(more(),2);assert.equal(own.brief()[1].state,'new');
    // 刷新还在上次看的那页，不因为有旧单子就跳过去
    for(const id of ['set','add']){await to(id).click();await win.reload();await seen.locator('.sfd-person').first().waitFor();await win.waitForFunction(()=>/单子 1/.test(document.querySelector('.ub-tabs').textContent));await win.waitForTimeout(300);assert.equal(await shows(),id,'刷新后跳走了');}
    // 名字：英文在前，中文在后，都不重样
    const {COMPONENTS}=await import(require('node:url').pathToFileURL(path.join(__dirname,'../engine/runtime/ui-lab-components.mjs'))),names=Object.values(COMPONENTS).map(c=>c.name);assert.deepEqual(names.filter(name=>!/^[A-Z][a-z]+( [a-z]+)* [\u4e00-\u9fff]+$/.test(name)),[]);assert.equal(new Set(names).size,names.length);assert.deepEqual(errors,[]);await desk.close();
  }
  // 小窗口：里面改一样，电脑和手机上的网页当场跟着变；电脑的网页上没有样片按钮，手机上的小窗口开着时收起。别的网站改不了。
  async function live(){
    const port=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap()})),here='http://127.0.0.1:'+port,away='http://phone.localhost:'+port,desk=await browser.newContext(SIZES.pc),hand=await browser.newContext(SIZES.upright),errors=[],page=async(c,to)=>{const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p};
    const pc=await page(desk,here+'/'),q=await page(hand,away+'/');await q.waitForTimeout(1000);const phone=q.frames().find(f=>f!==q.mainFrame()&&f.url().startsWith(away))||q.mainFrame();
    const both=(set,css='')=>Promise.all([pc,phone].map(p=>p.waitForFunction(([set,css])=>{const e=document.documentElement;return Object.entries(set).every(([k,v])=>e.dataset[k]===v)&&e.style.cssText.replaceAll(' ','').includes(css)},[set,css])));
    await both(LOOK);assert(await pc.locator('.ul-lab').isHidden(),'电脑上不放样片按钮');assert(await phone.locator('.ul-open').isVisible());
    const win=await page(desk,here+'/__lab');await win.locator('.ub-top').waitFor();await phone.locator('.ul-open').waitFor({state:'hidden'});assert.equal(await win.locator('.ul-panel [data-sys=c]').getAttribute('aria-pressed'),'true');
    // 窗口大就全部展开、排成几栏，窄了收成一栏一次开一组；怎么拉，每组都还在，横着不用滑
    const folds=()=>win.evaluate(()=>{const all=[...document.querySelectorAll('.ul-panel details')];return [all.length,all.filter(e=>e.open).length,new Set([...document.querySelectorAll('.ul-tune .ul-line')].filter(e=>e.checkVisibility()).map(e=>Math.round(e.getBoundingClientRect().left))).size,document.documentElement.scrollWidth-innerWidth]}),{GROUPS,MOBILE}=await import('../engine/runtime/ui-lab-tokens.mjs'),groups=GROUPS.length+MOBILE.length+2;
    for(const [w,h,cols] of [[1900,1000,3],[1344,756,2],[760,860,2],[400,860,1],[1680,940,2]]){await win.setViewportSize({width:w,height:h});await win.waitForTimeout(250);const [many,opened,lanes,over]=await folds();assert.equal(many,groups,w+' 少了几组');assert.equal(opened,cols===1?1:groups,w+' 展开的组');assert(lanes>=cols,w+' 栏数 '+lanes);assert(over<=0,w+' 横着能滑 '+over);}
    // 改哪样，预览就翻到看得见它的那一页，并且跟着变
    const seen=win.frameLocator('[data-view=tall] iframe');await win.locator('[data-part=sew-b]').click();await win.locator('[data-part=act-c]').click();await seen.locator('.sfd-tools').waitFor();assert.equal(await win.locator('[data-place=lines]').getAttribute('aria-pressed'),'true');
    await win.locator('[data-part=pan-c]').click();await seen.locator('.sfd-sheet').waitFor();assert.equal(await seen.locator('html').getAttribute('data-pan'),'c');await win.locator('[data-part=pan-a]').click();
    const face=win.locator('input[type=range][aria-label="头像的大小"]');await face.evaluate(e=>{for(const v of [70,80]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}});await both({...LOOK,sew:'b',act:'c'},'--u-face:80px');await win.waitForTimeout(450);
    // 撤销、重做、按住看原来的
    if(await win.evaluate(()=>document.activeElement.localName!=='iframe'))await seen.locator('.sfd-input').focus(); // 预览把键盘接走了，撤销也要管用
    await win.keyboard.press('Control+z');await win.waitForFunction(()=>!document.documentElement.style.cssText.includes('--u-face'));await both({...LOOK,sew:'b',act:'c'});await win.getByRole('button',{name:'重做'}).click();await both({...LOOK,sew:'b',act:'c'},'--u-face:80px');
    await win.getByRole('button',{name:'按住看原来'}).hover();await win.mouse.down();await both(LOOK);await win.mouse.up();await both({...LOOK,sew:'b',act:'c'},'--u-face:80px');assert.match(await win.locator('.ub-count').innerText(),/改了/);
    await win.getByRole('button',{name:'整套还原'}).click();await both(LOOK);await win.waitForTimeout(450);await win.getByRole('button',{name:'撤销',exact:true}).first().click();await both({...LOOK,sew:'b',act:'c'},'--u-face:80px');
    await pc.goto(here+'/movie/ZX02301BA?mode=novel');await both({...LOOK,sew:'b',act:'c'},'--u-face:80px');
    // 手机上自己换，不会改到电脑
    await win.close();await phone.locator('.ul-open').waitFor({timeout:20000}); // 电脑忙时浏览器断得晚，服务每 15 秒查一次断没断
    await phone.locator('.ul-open').tap();await phone.getByRole('button',{name:'先藏起来'}).tap();assert(await phone.locator('.ul-lab').isHidden());
    const post=(origin,body)=>fetch(here+'/__lab/set',{method:'POST',headers:{origin},body}).then(r=>r.status);assert.equal(await post('http://evil.test','{"sys":"a","text":"","from":"x"}'),403);assert.equal(await post(here,'{"sys":1}'),400);assert.equal(await post(here,'x'.repeat(100001)),413);
    assert.deepEqual(errors,[]);await desk.close();await hand.close();
  }
  // 单子：点一下、拖一框都记在对的那一块上，网页自己不动；拆出来的几样当场能拉；勾选或一次全交给 Claude，放回来的几版能当场切换；手机跟着变，但看不到也改不了单子。指到哪提示哪，按 Ctrl 固定住。
  async function marks(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,desk=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async(c,to)=>{const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p};
    const post=(body,origin=here)=>fetch(here+'/__lab/marks',{method:'POST',headers:{origin},body:JSON.stringify(body)}).then(async r=>r.ok?r.json():r.status),all=async()=>(await post({op:'all'})).marks,until=async test=>{for(let i=0;i<60;i++){const now=await all();if(test(now))return now;await new Promise(done=>setTimeout(done,100))}throw Error('标记没到 '+JSON.stringify(await all()).slice(0,400))},shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    const pc=await page(desk,here+'/?sys=c'),win=await page(desk,here+'/__lab'),hand=await browser.newContext(SIZES.upright),q=await page(hand,'http://phone.localhost:'+port+'/');
    // 预览里点一下
    const seen=win.frameLocator('[data-view=tall] iframe');await seen.locator('.sfd-person').first().waitFor();await win.getByRole('button',{name:'选元素',exact:true}).click();await seen.locator('html[data-marking]').waitFor({state:'attached'});
    await seen.locator('.sfd-person').nth(1).hover();await seen.locator('.um-tag',{hasText:'「'}).waitFor();await seen.locator('.sfd-person').nth(1).click();let [one]=await until(m=>m.length===1);
    assert(await seen.locator('.sfd-person').first().isVisible(),'标的时候网页自己不该动');assert(one.place==='search'&&one.tokens.includes('face'),'头像该认出“头像的大小” '+one.tokens);
    await win.waitForFunction(()=>document.activeElement.matches('.ub-list textarea'));await win.keyboard.type('头像太大了');await until(m=>m[0].note==='头像太大了');await seen.locator('.um-pin').waitFor();
    await until(m=>m[0].picture);const file=path.join(dir,'1.webp');assert(fs.statSync(file).size>2000,'图是空的');
    // 拆出来的几样当场能拉，三个地方一起变；算一步，能撤销
    const face=(where,px)=>where.locator('.sfd-person .sfd-face').first().evaluate(async(e,px)=>{for(let i=0;i<50&&Math.round(e.getBoundingClientRect().width)!==px;i++)await new Promise(done=>setTimeout(done,60));return Math.round(e.getBoundingClientRect().width)},px),was=await seen.locator('.sfd-face').first().evaluate(e=>Math.round(e.getBoundingClientRect().width));
    const pull=win.locator('.ub-split input[type=range][aria-label$="，大小"]').first();await pull.evaluate(e=>{for(const v of [40,44]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}});assert.equal(await face(seen,44),44);await win.waitForTimeout(450);await shot(win,'marks-window');await win.locator('.ub-aim').click();await win.keyboard.press('Control+z');assert.equal(await face(seen,was),was);await win.keyboard.press('Control+y');assert.equal(await face(seen,44),44);await win.waitForTimeout(100);assert.deepEqual(Object.values((await all())[0].tune),[44]);
    // 只看它的设置：别的都收起，再按一下全出来
    const lines=()=>win.locator('.ul-tune .ul-line[data-id]:visible,.ub-under .ul-line[data-id]:visible').count(),turn=to=>win.locator('.ub-tabs [data-to='+to+']').click();await turn('set');const every=await lines();await turn('tasks');assert.equal(await lines(),0,'看单子时设置收起');await win.getByRole('button',{name:'只看它的设置'}).click();await win.locator('.ub-tabs [data-to=set][aria-pressed=true]').waitFor();const few=await lines();assert(few>2&&few<every/2,'只看它的 '+few+' / '+every);assert(await win.locator('.ul-line[data-id=face]').isVisible());await win.getByRole('button',{name:'放开，看全部'}).click();await win.locator('.ub-tabs [data-to=tasks][aria-pressed=true]').waitFor();await turn('set');assert.equal(await lines(),every);await turn('tasks');
    // 打开着的网页上拖一个框，字写在旁边
    await pc.locator('html[data-marking]').waitFor({state:'attached'});const at=await pc.locator('.lt-search-open:visible').first().boundingBox();await pc.mouse.move(at.x-4,at.y-4);await pc.mouse.down();await pc.mouse.move(at.x+at.width+4,at.y+at.height+4,{steps:5});await pc.mouse.up();
    await pc.locator('.um-card textarea').waitFor();assert.equal(await pc.locator('.sfd-box').count(),0,'拖的时候不该把搜索点开');await shot(pc,'marks-page');await pc.keyboard.type('离边再远一点');await pc.keyboard.press('Enter');let two=(await until(m=>m[1]?.note==='离边再远一点'))[1];assert(two.area[2]>at.width&&!two.preview&&/lt-search-open/.test(two.html),two.html.slice(0,200));
    // 交出去、收下、放回两版，当场切换，手机也变
    await win.getByRole('button',{name:'全部交给 Claude（2）'}).click();await until(m=>m.every(x=>x.state==='sent'));await win.locator('.ub-told',{hasText:'没在等'}).waitFor();
    const wait=require('node:child_process').execFile(process.execPath,[path.join(__dirname,'ui-lab-marks.cjs'),'wait','--port='+port]),heard=await new Promise((done,fail)=>{let out='';wait.stdout.on('data',d=>out+=d);wait.on('close',()=>done(out));setTimeout(()=>{wait.kill();fail(Error('没等到标记'))},8000).unref()});assert(heard.includes('头像太大了')&&heard.includes('离边再远一点')&&heard.includes('.webp'),heard);await until(m=>m.every(x=>x.state==='taken'));
    assert.equal(typeof await post({op:'done',id:1,reply:'小了一圈，做了两版',tries:[{name:'小一点',css:'.sfd-person{outline:3px solid rgb(1,2,3)!important}'},{name:'再小',css:'.sfd-person{outline:5px solid rgb(1,2,3)!important}'}]}),'object');
    const wide=(where,px)=>where.locator('.sfd-person').first().evaluate(async(e,px)=>{for(let i=0;i<50&&getComputedStyle(e).outlineWidth!==px;i++)await new Promise(done=>setTimeout(done,60));return getComputedStyle(e).outlineWidth},px);
    assert.equal(await wide(seen,'3px'),'3px');await win.locator('.ub-tries button',{hasText:'再小'}).click();assert.equal(await wide(seen,'5px'),'5px');const phone=q.frames().find(f=>f!==q.mainFrame()&&f.url().includes(':'+port))||q.mainFrame();assert(await phone.evaluate(()=>[...document.adoptedStyleSheets].some(s=>[...s.cssRules].some(r=>r.cssText.includes('5px')))),'手机没穿上');assert.equal(await phone.locator('.um-layer').count(),0);await win.locator('.ub-reply').first().hover();assert.equal(await seen.locator('.um-frame').isVisible(),false,'鼠标走了框还在');await shot(win,'marks-tries');
    await win.getByRole('button',{name:'原来',exact:true}).click();assert.notEqual(await wide(seen,'0px'),'5px');await win.locator('.ub-tries button',{hasText:'小一点'}).click();await win.getByRole('button',{name:'可以了'}).click();await until(m=>m[0].state==='kept');
    // Esc 停下；点单子上的名字，预览翻过去框出来；删掉能撤销；重开还在
    await pc.bringToFront();await pc.keyboard.press('Escape');await seen.locator('html:not([data-marking])').waitFor({state:'attached'});
    // 平常浏览：指到哪提示哪，不拦点击；按一下 Ctrl 固定，移开也还在；按住 Ctrl 点一下进单子
    const aim=win.locator('.ub-aim');await pc.locator('.lt-search-open:visible').first().hover();await win.locator('.ub-aim',{hasText:'搜索'}).waitFor();assert.match(await aim.innerText(),/按钮的/);await pc.keyboard.press('Control');await win.locator('.ub-aim[data-pinned]').waitFor();await pc.mouse.move(700,500);await pc.waitForTimeout(200);assert.match(await aim.innerText(),/搜索/);await pc.locator('.um-frame[data-pinned]').waitFor();await shot(win,'marks-pinned');
    await win.getByRole('button',{name:'放开，看全部'}).click();await pc.locator('.um-frame').waitFor({state:'hidden'});await pc.mouse.move(701,501);
    await pc.keyboard.down('Control');await pc.locator('.lt-search-open:visible').first().click();await pc.keyboard.up('Control');await until(m=>m.length===3);assert.equal(await pc.locator('.sfd-box').count(),0,'按着 Ctrl 点不该把搜索点开');assert(await win.locator('.ub-aim[data-pinned]').count()===0);await pc.locator('.um-card').waitFor();await pc.keyboard.press('Escape');
    await win.locator('.ub-list li').last().locator('input[type=checkbox]').uncheck();assert(await win.locator('.ub-marks .ub-give').isDisabled());await win.locator('.ub-list li').last().locator('input[type=checkbox]').check();await win.locator('.ub-marks .ub-give').click();await until(m=>m[2].state==='sent'&&m[2].note==='');await post({op:'drop',id:3});await until(m=>m.length===2);
    await pc.locator('.lt-search-open:visible').first().click();await pc.locator('.sfd-box').waitFor();
    await win.bringToFront();await win.locator('[data-place=home]').click();await seen.locator('.sfd-person').first().waitFor({state:'detached'});await win.locator('.ub-go').first().click();await seen.locator('.um-frame:visible').waitFor();
    await win.locator('.ub-list li').nth(1).getByRole('button',{name:'删掉'}).click();await until(m=>m.length===1);await win.locator('.ub-told button').click();await until(m=>m.length===2);assert.equal(require('./ui-lab-marks.cjs').openBook(dir).brief().length,2);
    await win.setViewportSize({width:400,height:860});await win.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth).catch(()=>assert.fail('窄窗口横着能滑'));await shot(win,'marks-narrow');
    assert.equal(await post({op:'drop',id:1},'http://evil.test'),403);assert.equal(await post({op:'constructor'}),400);assert.equal(await post({op:'add',mark:{at:1}}),400);
    await win.close();await pc.waitForFunction(()=>!document.documentElement.hasAttribute('data-marking'));assert.deepEqual(errors,[]);await desk.close();await hand.close();
  }
  // 预览拿到单独的窗口：拖开、按键、几种排法；窗口里照样能翻页、能标；关掉就回来。固定的话一点就交出去。
  async function windows(){
    const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,context=await browser.newContext({viewport:null}),errors=[],shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    context.setDefaultTimeout(9000);context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));const win=await context.newPage();await win.setViewportSize({width:1500,height:900});await win.goto(here+'/__lab?sys=c');await win.locator('.ul-panel [data-sys=c]').click();
    const popup=async(from,act)=>{const [p]=await Promise.all([from.waitForEvent('popup'),act()]);await p.waitForLoadState();return p},all=async()=>(await (await fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:'{"op":"all"}'})).json()).marks,until=async test=>{for(let i=0;i<120;i++){const now=await all();if(test(now))return now;await new Promise(done=>setTimeout(done,100))}throw Error('标记没到 '+JSON.stringify((await all()).map(m=>[m.state,m.note,m.name,m.picture])))};
    // 拖一点点不算，拖开才出去
    const bar=await win.locator('[data-view=tall] .ub-grip>span').boundingBox();await win.mouse.move(bar.x+20,bar.y+8);await win.mouse.down();await win.mouse.move(bar.x+30,bar.y+12);await win.mouse.up();assert.equal(context.pages().length,1,'碰一下不该拿出去');
    const tall=await popup(win,async()=>{await win.mouse.move(bar.x+20,bar.y+8);await win.mouse.down();await win.mouse.move(bar.x+200,bar.y+160,{steps:5});await win.locator('.ub-ghost').waitFor();await win.mouse.up()});
    await win.locator('[data-view=tall]').waitFor({state:'detached'});assert.equal(await tall.title(),'手机竖着');const seen=tall.frameLocator('iframe');await seen.locator('.sfd-person').first().waitFor();
    // 窗口里跟着翻页、跟着变
    await win.locator('[data-place=filter]').click();await seen.locator('.sfd-sheet').waitFor();await win.locator('[data-place=search]').click();await seen.locator('.sfd-sheet').waitFor({state:'hidden'});
    // 整个画面拍一张，写在旁边，点一句固定的话就交出去
    await tall.setViewportSize({width:390,height:876});await tall.getByRole('button',{name:'截图'}).click();await seen.locator('.um-card').waitFor();await shot(tall,'window-tall');await seen.locator('.um-quick button',{hasText:'太挤了'}).click();await seen.locator('.um-card').getByRole('button',{name:'马上交给 Claude'}).click();let [one]=await until(m=>m[0]?.state==='sent'&&m[0].picture);assert.equal(one.note,'太挤了');assert.equal(one.name,'整个画面');assert(fs.statSync(path.join(dir,one.picture)).size>4000);
    if(process.env.PGR_TEST_SHOTS)fs.copyFileSync(path.join(dir,one.picture),path.join(process.env.PGR_TEST_SHOTS,'window-picture.webp'));
    // 小窗口里：横着那个截一张，存一句常用的，下次一点就写上
    await win.locator('[data-view=flat]').waitFor({state:'visible',timeout:1500}).catch(()=>win.locator('[data-screen=flat]').click());await win.frameLocator('[data-view=flat] iframe').locator('.sfd-person').first().waitFor();await win.locator('[data-view=flat] .ub-grip button',{hasText:'截图'}).click();await until(m=>m.length===2);const last=win.locator('.ub-list li').last();await last.locator('textarea').fill('左边再窄一点');await last.getByRole('button',{name:'存成常用'}).click();await last.getByRole('button',{name:'左边再窄一点',exact:true}).waitFor();await until(m=>m[1].picture);await shot(win,'window-board');
    await last.locator('textarea').fill('');await last.getByRole('button',{name:'左边再窄一点',exact:true}).click();await until(m=>m[1].state==='new'&&m[1].note==='左边再窄一点');await win.locator('.ub-marks .ub-give').click();await until(m=>m[1].state==='sent');
    // 排法：普通标签页换成能挪的窗口，三个预览都单独开；都收回来；搬回来
    const count=()=>context.pages().filter(p=>!p.isClosed()).map(p=>new URL(p.url()).search.replace(/&?at=.*/,'')).sort().join(' ');
    await win.locator('.ub-layout',{hasText:'并排'}).click();await win.waitForURL('**/__lab?moved');for(let i=0;i<60&&context.pages().length!==5;i++)await win.waitForTimeout(100);assert.equal(count(),'? ?moved ?view=flat ?view=pc ?view=tall');
    const board=context.pages().find(p=>/__lab\?at=/.test(p.url()));await board.locator('.ub-top').waitFor();await board.waitForFunction(()=>document.querySelectorAll('[data-out]').length===3);assert(await board.locator('.ub-layout').first().isVisible());assert(await board.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await shot(board,'window-apart');
    await board.locator('.ub-layout',{hasText:'只看手机'}).click();for(let i=0;i<60&&context.pages().length!==4;i++)await win.waitForTimeout(100);assert.equal(count(),'? ?moved ?view=flat ?view=tall');
    await board.getByRole('button',{name:'都收回来'}).click();for(let i=0;i<60&&context.pages().length!==2;i++)await win.waitForTimeout(100);assert.equal(count(),'? ?moved');await board.waitForFunction(()=>!document.querySelector('[data-out]'));
    await win.getByRole('button',{name:'搬回这里'}).click();await win.locator('.ub-top').waitFor();for(let i=0;i<60&&context.pages().length!==1;i++)await win.waitForTimeout(100);assert.equal(context.pages().length,1);
    // 浏览器拦下时说清楚怎么办
    await win.evaluate(()=>{window.open=()=>null});await win.locator('[data-view] .ub-grip button',{hasText:'拿出去'}).first().click();await win.locator('.ub-trouble',{hasText:'始终允许'}).waitFor();assert(await win.locator('[data-view] iframe').first().isVisible());
    assert.deepEqual(errors,[]);await context.close();
  }
  // 手机分区：只对手机起作用的参数都得放在里面（新增的放错地方，这里会报出名字）；手机单独一份的只改手机；换手机大小，预览跟着变。
  async function phone(){
    const {TOKENS,PARTS,MOBILE,GROUPS}=await import('../engine/runtime/ui-lab-tokens.mjs'),context=await browser.newContext({viewport:{width:1680,height:940}}),bare=await context.newPage();
    await bare.setContent('<style>'+fs.readFileSync(path.join(__dirname,'../engine/runtime/ui-lab.css'),'utf8')+'</style>');
    const only=await bare.evaluate(([tokens,parts])=>{
      const uses={},small=text=>/max-width|max-height|orientation/.test(text),walk=(rules,hand)=>{for(const rule of rules){const pick=rule.selectorText??'',now=hand||rule.media&&small(rule.conditionText)||pick.includes('data-phone');
        if(rule.style)for(const id of [...tokens.filter(id=>new RegExp('var\\(--u-'+id+'[,)]').test(rule.style.cssText)),...parts.filter(id=>pick.includes('[data-'+id+'='))])(uses[id]??=[]).push(now);if(rule.cssRules)walk(rule.cssRules,now);}};
      walk(document.styleSheets[0].cssRules,false);return Object.keys(uses).filter(id=>uses[id].every(Boolean));
    },[Object.keys(TOKENS).filter(id=>!TOKENS[id].of),Object.keys(PARTS)]);
    const inside=new Set(MOBILE.flatMap(([,list,parts])=>[...Object.keys(list),...parts]));assert(only.length>=10,'没查到只管手机的参数 '+only);
    assert.deepEqual(only.filter(id=>!inside.has(id)),[],'这些只对手机起作用，要放进 ui-lab-tokens.mjs 的 MOBILE');for(const [title,list] of GROUPS)for(const id in list)assert(!inside.has(id),id+' 在手机分区和“'+title+'”里各有一份');
    const port=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap()})),win=await context.newPage(),errors=[];win.on('pageerror',e=>errors.push(e.message));win.setDefaultTimeout(12000);await win.addInitScript(()=>{if(location.pathname==='/__lab'&&!localStorage.getItem('pgr-ui-lab-views'))localStorage.setItem('pgr-ui-lab-views','["pc"]')});await win.goto('http://127.0.0.1:'+port+'/__lab?sys=c');
    const seen=id=>win.frameLocator('[data-view='+id+'] iframe').locator('html'),side=(id,want)=>seen(id).evaluate((e,want)=>new Promise((done,fail)=>{const end=Date.now()+5000,look=()=>{const now=getComputedStyle(e).getPropertyValue('--u-side').trim();if(now===want)done();else if(Date.now()>end)fail(Error('边距 '+now+'，要 '+want));else setTimeout(look,50)};look()}),want);
    await win.frameLocator('[data-view=pc] iframe').locator('.sfd-person').first().waitFor();for(const id of inside)assert.equal(await win.locator('.ul-hand .ul-line[data-id="'+id+'"]').count(),1,id+' 没摆进手机分区');
    // 只开着电脑时改手机的，自己把手机预览打开
    const pull=(name,v)=>win.locator('.ul-lab input[type=range][aria-label="'+name+'"]').fill(String(v));await pull('离边多远',20);await pull('手机上，离边多远',34);await win.locator('[data-view=tall]').waitFor();await side('tall','34px');await side('pc','20px');
    // 没单独调过的写着“跟电脑”，不变淡；调过的才有“还原”
    const again=win.locator('.ul-hand .ul-line[data-id=m-side] .ul-again'),solid=await win.locator('.ul-hand .ul-of').evaluateAll(all=>all.filter(e=>getComputedStyle(e.querySelector('input')).opacity!=='1').length);assert.equal(solid,0,'手机的滑块又变淡了');assert.equal(await win.locator('.ul-hand .ul-line[data-id=m-face] .ul-again').textContent(),'跟电脑');assert.equal(await again.textContent(),'还原');
    await pull('离边多远',24);await side('pc','24px');await side('tall','34px');await again.click();await side('tall','24px');assert.equal(await again.textContent(),'跟电脑');assert.equal(await win.locator('.ul-line[data-id=m-side] input[type=range]').inputValue(),'24','没单独调的，跟着电脑显示');
    // 指到地点图，就提示管它大小的那一样（图外面套着一层框，也要够得到）
    const tile=win.frameLocator('[data-view=tall] iframe').locator('.sfd-place .sf-picture').first();let place;for(let i=0;!place;i++)place=await tile.evaluate(e=>{if(!e.isConnected)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.width?[r.x,r.y,r.width,r.height]:null},null,{timeout:3000}).catch(error=>{if(i>5)throw error});const [l,t,w,h]=place,[a,b,s]=await win.locator('[data-view=tall] iframe').evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/390]});
    await win.mouse.move(a+(l+w/2)*s-3,b+(t+h/2)*s);await win.mouse.move(a+(l+w/2)*s,b+(t+h/2)*s);await win.locator('.ub-aim',{hasText:'竖着，图片大小'}).waitFor();assert.match(await win.locator('.ub-aim').innerText(),/样：竖着，图片大小、(?!.*、图片大小)/,'大小排最前，不提示电脑的那一样');if(process.env.PGR_TEST_SHOTS)await win.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,'hint.png')});
    const size=win.getByLabel('手机大小',{exact:true});assert(await size.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>60&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&getComputedStyle(e).opacity==='1'}),'手机大小看不见');
    await win.locator('[data-screen=flat]').click();await win.locator('[data-view=flat]').waitFor();for(const [id,w,h] of [['small',360,740],['large',430,932],['usual',390,844]]){await size.selectOption(id);for(const [view,x,y] of [['tall',w,h],['flat',h,w]]){await win.frameLocator('[data-view='+view+'] iframe').locator('.sfd-person').first().waitFor();assert.deepEqual(await seen(view).evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth-innerWidth]),[x,y,0],id+view);}assert(await win.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id+' 小窗口横着能滑');}
    assert.deepEqual(errors,[]);await context.close();
  }
  // 选取：指到就有看得清的提示，分得出组件和元素，按住 Ctrl 换成里面一块，选错一层能当场换。截图：在任何一个预览里按住再拖，框不出那个预览，拍得和眼前一样。反过来：停在一个设置上，它管的地方就亮。
  // 测工具本身时用固定的示例数值：正式的数值每次“定下来”都会变，写着具体数的检查不能跟着坏。查样子的几项照旧用正式的
  const SAMPLE=fs.readFileSync(path.join(__dirname,'ui-lab-design/test-sets.css'),'utf8'),steady=(context,sample='line')=>context.addInitScript(css=>{const sheet=window.testSets=new CSSStyleSheet();sheet.replaceSync(css);document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];},SAMPLE.split('\n').filter(line=>!line.includes('[data-sample=')||line.includes(`[data-sample=${sample}]`)).join('\n').replaceAll(`[data-sample=${sample}]`,'[data-sys=c]'));
  async function lab3(real=false,sample='line'){const dir=scrap(),port=await open(require('./ui-lab-serve.cjs').openLab({marks:dir})),here='http://127.0.0.1:'+port,context=await browser.newContext({viewport:{width:1680,height:940},acceptDownloads:true}),errors=[];if(!real)await steady(context,sample);const win=await context.newPage();win.setDefaultTimeout(9000);win.on('pageerror',e=>errors.push(e.message));await context.grantPermissions(['clipboard-read','clipboard-write']);
    await win.addInitScript(()=>{if(location.pathname.startsWith('/__lab'))localStorage.setItem('pgr-ui-lab-views','["tall","flat","pc"]')});await win.goto(here+'/__lab?sys=c');const W={tall:390,flat:844,pc:1280},f=id=>win.frameLocator('[data-view='+id+'] iframe');for(const id in W)await f(id).locator('.sfd-person').first().waitFor();
    // 预览是缩小的，playwright 会算错里面的位置，都按真实位置来
    const spot=async(id,loc,x=.5,y=.5)=>{const r=await loc.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),o=await win.locator('[data-view='+id+'] iframe').boundingBox(),k=o.width/W[id];return [o.x+(r[0]+r[2]*x)*k,o.y+(r[1]+r[3]*y)*k]},click=async(id,loc)=>win.mouse.click(...await spot(id,loc));
    const all=async()=>(await(await fetch(here+'/__lab/marks',{method:'POST',headers:{origin:here},body:'{"op":"all"}'})).json()).marks,until=async(test,what)=>{for(let i=0;i<100;i++){const now=await all();if(test(now))return now;await win.waitForTimeout(80)}throw Error('没等到'+what)};
    return {dir,context,win,errors,W,f,spot,click,all,until};
  }
  async function picks(){
    const {context,win,errors,W,f,spot,click,until}=await lab3();await win.getByRole('button',{name:'选组件',exact:true}).click();
    for(const id in W){const person=f(id).locator('.sfd-person:visible').nth(1),tip=f(id).locator('.um-tag');await f(id).locator('html[data-marking]').waitFor({state:'attached'});await win.mouse.move(...await spot(id,person,.5,.3));await tip.filter({hasText:'组件Avatar 人物头像'}).waitFor();
      const seen=await tip.evaluate(e=>{const r=e.getBoundingClientRect();return [parseFloat(getComputedStyle(e).fontSize),r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight]}),k=(await win.locator('[data-view='+id+'] iframe').boundingBox()).width/W[id];assert(seen[0]*k>12&&seen[1],id+' 提示看不清或出了屏幕 '+seen[0]*k);
      // 按住 Ctrl：换成里面的那张图
      await win.keyboard.down('Control');await win.mouse.move(...await spot(id,person,.52,.32));await tip.filter({hasText:'元素Image'}).filter({hasText:'在“Avatar 人物头像”组件里'}).waitFor();await win.keyboard.up('Control');await win.mouse.move(...await spot(id,person,.5,.3));await tip.filter({hasText:'组件Avatar 人物头像'}).waitFor();}
    // 选了组件，其实想要里面的图：点一下换过去，单子上只留一条
    const person=f('tall').locator('.sfd-person:visible').nth(1);await win.mouse.click(...await spot('tall',person,.5,.3));const layers=f('tall').locator('.um-layers');await layers.waitFor();assert.equal(await layers.locator('[aria-pressed=true]').innerText(),'组件Avatar 人物头像');await until(m=>m.length===1&&m[0].part?.name==='Avatar 人物头像','组件');
    await click('tall',layers.locator('button',{hasText:'元素'}));const [one]=await until(m=>m.length===1&&!m[0].part,'换成元素');assert.equal(one.within,'Avatar 人物头像');assert.match(one.like,/^img/);await win.locator('.ub-wish',{hasText:'元素，在“Avatar 人物头像”组件里'}).waitFor();
    assert.deepEqual(errors,[]);await context.close();
  }
  async function shots(){
    const {dir,context,win,errors,W,f,spot,click,until}=await lab3(),hold=async(id,from,to,wait=460)=>{await win.mouse.move(...from);await win.mouse.down();await win.waitForTimeout(wait);await win.mouse.move((from[0]+to[0])/2,(from[1]+to[1])/2,{steps:3});await win.mouse.move(...to,{steps:4});await win.mouse.up()},frame=id=>win.locator('[data-view='+id+'] iframe').boundingBox();
    for(const id in W){const o=await frame(id),k=o.width/W[id],bar=f(id).locator('.um-shot'),from=[o.x+40*k,o.y+o.height*.5];
      // 没按住就拖，是平常的拖；松手时已经不在那张图上，不算点开它
      await hold(id,from,[from[0]+60,from[1]-60],0);await win.waitForTimeout(150);assert.equal(await bar.count(),0,id+' 没按住也截了');
      // 往预览外面拖：框停在边上
      await hold(id,from,[o.x+o.width+80,o.y+o.height*.5+90]);await bar.locator('canvas').waitFor();const [,w]=/截图 (\d+)×/.exec(await bar.locator('b').innerText());assert(Math.abs(Number(w)-(W[id]-40))<=2,id+' 框的宽 '+w);const fit=await bar.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight});assert(fit,id+' 那一条出了屏幕');await win.keyboard.press('Escape');await bar.waitFor({state:'detached'});}
    assert(await f('tall').locator('.sfd-person').first().isVisible(),'截图时网页自己不该动');
    // 地图：背景是显卡画的，也要拍得到；复制出来两倍大
    await win.locator('[data-place=home]').click();await f('pc').locator('.sfd').waitFor({state:'detached'});await f('pc').locator('.lt-current').waitFor();await win.waitForTimeout(1500);let o=await frame('pc');await hold('pc',[o.x+4,o.y+o.height*.3],[o.x+o.width*.25,o.y+o.height*.7]);const bar=f('pc').locator('.um-shot');await bar.locator('canvas').waitFor();
    await click('pc',bar.getByRole('button',{name:'复制',exact:true}));await bar.locator('small',{hasText:'复制好了'}).waitFor();const [w,colours]=await win.evaluate(async()=>{const [one]=await navigator.clipboard.read(),map=await createImageBitmap(await one.getType('image/png')),c=document.createElement('canvas');c.width=c.height=24;const g=c.getContext('2d');g.drawImage(map,0,0,24,24);const d=g.getImageData(0,0,24,24).data,seen=new Set();for(let i=0;i<d.length;i+=4)seen.add([d[i]>>4,d[i+1]>>4,d[i+2]>>4].join());return [map.width,seen.size]});assert(w>600,'复制的图太小 '+w);assert(colours>12,'地图没拍到，只有 '+colours+' 种颜色');await bar.waitFor({state:'detached'});
    // 写一句给 Claude：进单子，带着这张图
    o=await frame('pc');await hold('pc',[o.x+o.width*.3,o.y+o.height*.3],[o.x+o.width*.7,o.y+o.height*.7]);await bar.locator('canvas').waitFor();await click('pc',bar.getByRole('button',{name:'写一句给 Claude'}));const [one]=await until(m=>m[0]?.picture,'截图进单子');assert(one.area[2]>400&&fs.statSync(path.join(dir,one.picture)).size>4000,'图是空的');await win.waitForFunction(()=>document.activeElement.matches('.ub-list textarea'));
    // 放到对比台
    await hold('pc',[o.x+o.width*.3,o.y+o.height*.3],[o.x+o.width*.5,o.y+o.height*.6]);await bar.locator('canvas').waitFor();await click('pc',bar.getByRole('button',{name:'放到对比台'}));await win.locator('.ub-thing').waitFor();
    assert.deepEqual(errors,[]);await context.close();
  }
  async function lights(){
    const {context,win,errors,W,f}=await lab3(),{TOKENS}=await import('../engine/runtime/ui-lab-tokens.mjs'),line=id=>win.locator('.ul-line[data-id="'+id+'"]'),lit=id=>f(id).locator('.um-lit:not([data-later])'),badge=id=>f(id).locator('.um-badge'),names=await win.locator('.ul-line[data-id]').evaluateAll(list=>list.map(e=>e.dataset.id));
    await line('face').hover();for(const id in W){await badge(id).filter({hasText:/头像的大小：这一页管 \d+ 处/}).waitFor();assert.equal(await lit(id).count(),Number(/管 (\d+) 处/.exec(await badge(id).innerText())[1]));const [a,b]=await f(id).locator('html').evaluate(()=>[document.querySelector('.um-lit'),document.querySelector('.sfd-face')].map(e=>Math.round(e.getBoundingClientRect().x)));assert.equal(a,b,id+' 亮错了地方');}
    await win.locator('.ub-aim',{hasText:/手机竖着 \d+ 处/}).waitFor();await line('m-side').hover();await badge('pc').filter({hasText:'只管手机，电脑不变'}).waitFor();await badge('tall').filter({hasText:/管 \d+ 处/}).waitFor();
    // 这一页看不到的，说清在哪；拖起来就翻过去、接着亮；移开就都收起
    await line('knob').hover();await badge('pc').filter({hasText:'这一页看不到，动一下会翻到“阅读选项”'}).waitFor();await line('face').hover();const pull=line('face').locator('input[type=range]');const was=await f('tall').locator('.sfd-face').first().evaluate(e=>e.getBoundingClientRect().width);await pull.evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}))});await lit('tall').first().and(f('tall').locator('[data-live]')).waitFor();await f('tall').locator('html').evaluate(async(_,was)=>{for(let i=0;i<40;i++){const [a,b]=[document.querySelector('.um-lit'),document.querySelector('.sfd-face')].map(e=>Math.round(e.getBoundingClientRect().width));if(a===b&&b>was+4)return;await new Promise(done=>setTimeout(done,100))}throw Error('框没跟着变大')},was);
    await win.mouse.move(840,20);for(const id in W)await lit(id).first().waitFor({state:'detached'});
    // 每个设置至少在一页上找得到它管的地方，不然亮不出来等于没说
    const left=new Set(names.filter(id=>!TOKENS[id]?.as).map(id=>TOKENS[id]?.of??id));for(const place of ['search','filter','lines','notice','home','options']){await win.locator('[data-place='+place+']').click();await win.waitForTimeout(place==='options'?2500:1300);for(const id in W){const found=await f(id).locator('html').evaluate(async(_,ids)=>{const {ruledBy}=await import('/__lab/ui-lab-marks.mjs');return ids.filter(id=>ruledBy(id).length)},[...left]);for(const id of found)left.delete(id);}}
    console.log('  亮不出来的设置：'+([...left].join()||'没有'));assert.deepEqual(errors,[]);await context.close();
  }
  // 一个设置还会影响哪些界面：列出来，点名字就翻过去。
  async function reach(){
    const {context,win,errors,f,spot}=await lab3(),line=id=>win.locator('.ul-line[data-id="'+id+'"]'),lit=id=>f(id).locator('.um-lit:not([data-later])'),badge=id=>f(id).locator('.um-badge');
    // 它还会影响哪些界面：没查过的不装作没有；停手以后自己逐页数；管一页的、管几页的、只管手机的
    const {TOKENS:ALL}=await import('../engine/runtime/ui-lab-tokens.mjs'),nameOf=async id=>ALL[id]?.label??await line(id).locator('.ul-name').innerText();
    const pages=win.locator('.ub-pages'),chips=async kind=>pages.locator('button[data-kind='+kind+']').allInnerTexts(),rest=async id=>{await line(id).scrollIntoViewIfNeeded();await win.mouse.move(840,20);await line(id).hover();await win.waitForFunction(name=>document.querySelector('.ub-aim b').textContent===name&&document.querySelector('.ub-pages').childElementCount,await nameOf(id));};
    await rest('face');await pages.locator('[data-reach=search][data-kind=now]').waitFor();assert.deepEqual(await chips('now'),['搜索']);assert((await chips('blank')).length>=3,'没查过的也说成没有');await win.mouse.move(840,20);
    const saved=()=>win.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('pgr-ui-lab-reach')??'{"map":{}}').map).reduce((n,one)=>n+Object.keys(one).length,0));for(let i=0;i<80&&await saved()<18;i++)await win.waitForTimeout(1000);assert.equal(await saved(),18);await win.locator('.ub-scout').waitFor({state:'detached'});
    // 只看这一页用到的：默认开着。确定只管别页的才藏，框不出来的照常列着；手还在设置上时不动；找设置、固定住一块时不受限制；关掉全列，刷新还记得
    const only=win.getByLabel('只看这一页用到的'),note=win.locator('.ub-hunt small'),there=async(list,hidden)=>{for(const id of list)await line(id).waitFor();for(const id of hidden)await line(id).waitFor({state:'hidden'});},lines=()=>win.locator('.ul-line[data-id]:visible').count(),every=await win.locator('.ul-line[data-id]').count(),turn=async id=>{await win.locator('[data-place='+id+']').click();await win.locator('[data-place='+id+'][aria-pressed=true]').waitFor();};
    assert.equal(await win.locator('.ub-side>.ul-tune>*').first().getAttribute('class'),'ul-all','“统一”要在最上面');
    assert(await only.isChecked());await win.mouse.move(840,20);await there(['face','round','side','row','m-side'],['slide']);const few=await lines();assert(few<every-10);assert(await win.getByRole('button',{name:'复制数值'}).isVisible(),'没有滑块的那组不能一起藏');assert.equal(await note.innerText().then(t=>t.match(/藏起了 (\d+) 样/)?.[1]),String(every-few));
    await turn('filter');await there(['slide','m-side','row'],['face']);await line('slide').hover();await win.evaluate(()=>document.querySelector('[data-place=search]').click());await win.waitForTimeout(500);assert(await line('slide').isVisible(),'手还在上面就藏掉了');await win.mouse.move(840,20);await there(['face'],['slide']);
    // 列表往下滑着时翻页，预览还是那么大
    const tall=()=>win.locator('[data-view=tall] iframe').evaluate(e=>Math.round(e.getBoundingClientRect().height)),high=await tall();await turn('filter');await there(['slide'],['face']);await win.evaluate(()=>scrollTo(0,150));await win.waitForTimeout(200);assert(await win.evaluate(()=>scrollY)>60);await turn('search');await there(['face'],['slide']);assert(Math.abs(await tall()-high)<3,'预览缩小了 '+high+' → '+await tall());await win.evaluate(()=>scrollTo(0,0));
    // 眼前看得见的，拉了也留在这一页
    await turn('home');await win.waitForTimeout(400);await there(['panel-round','row'],['face','slide']);await line('panel-round').locator('input[type=range]').fill('9');await win.waitForTimeout(600);assert.equal(await win.locator('[data-place=home]').getAttribute('aria-pressed'),'true','眼前就看得见，不该翻走');await line('panel-round').locator('.ul-again').click();await win.mouse.move(840,20);
    const hunt=win.getByLabel('找一个设置');await hunt.fill('滑多远');await line('slide').waitFor();await note.filter({hasText:'全部设置'}).waitFor();await hunt.press('Escape');await there([],['slide']);
    await turn('search');await win.waitForTimeout(500);await win.mouse.move(...await spot('tall',f('tall').locator('.sfd-person:visible').first()));await win.locator('.ub-aim button',{hasText:'固定住'}).waitFor();await win.evaluate(()=>document.querySelector('[data-view=tall] iframe').focus());await win.keyboard.press('Control');await win.locator('.ub-aim[data-pinned]').waitFor();await line('face').waitFor();await win.keyboard.press('Control');await win.locator('.ub-aim:not([data-pinned])').waitFor();await win.mouse.move(840,20);await there(['face'],['slide']);
    await only.uncheck();assert.equal(await lines(),every);assert.equal(await note.innerText(),'');await win.reload();await f('tall').locator('.sfd-person').first().waitFor();assert(!await only.isChecked());assert.equal(await lines(),every);
    await rest('face');assert.deepEqual([await chips('now'),await chips('blank')],[['搜索'],[]]);await rest('slide');assert.deepEqual([await chips('now'),await chips('blank')],[['筛选'],[]]);await rest('m-side');assert.deepEqual(await chips('now'),['搜索','筛选']);await rest('key-hover');assert.deepEqual([await chips('now'),await chips('later')],[[],['地图','阅读选项']]);
    // 平时没用强调色的不能用实线框；用虚线的写明什么时候才变
    await rest('accent');assert((await chips('now')).length>=5);await win.locator('.ub-aim',{hasText:/虚线框的，.*时才变/}).waitFor();assert.equal(await f('pc').locator('html').evaluate(()=>{const r=[...document.querySelectorAll('.um-lit:not([data-later])')].map(e=>e.getBoundingClientRect());return [...document.querySelectorAll('.sfd-person,.sfd-place')].filter(e=>{const a=e.getBoundingClientRect();return r.some(b=>Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2&&Math.abs(a.width-b.width)<2)}).length}),0,'头像和地点图没有用强调色');
    // 从设置慢慢移到名字上，路过别的设置，列表不变；点了翻过去，那里接着亮
    const at=await line('accent').boundingBox(),to=await pages.getByRole('button',{name:'地图',exact:true}).boundingBox();await win.mouse.move(at.x+30,at.y+at.height/2);await win.waitForTimeout(300);await win.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:30});await win.waitForTimeout(600);assert.match(await win.locator('.ub-aim b').innerText(),/^强调色$/);
    await pages.getByRole('button',{name:'地图',exact:true}).click();await f('tall').locator('.sfd-box').waitFor({state:'hidden'});await badge('tall').filter({hasText:/强调色：/}).waitFor();await lit('tall').first().waitFor();assert.equal(await win.locator('[data-place=home]').getAttribute('aria-pressed'),'true');
    await pages.getByRole('button',{name:'阅读选项',exact:true}).click();await f('tall').locator('.sr-drawer').waitFor();await badge('tall').filter({hasText:/强调色：/}).waitFor();await win.locator('.ub-pages [data-reach=options][aria-current=true]').waitFor();await win.mouse.move(840,20);
    assert.deepEqual(errors,[]);await context.close();
  }
  // 走一遍：只走刚改的那一项管到的界面，每处先原来、再现在；停、退、跳都行，走完什么也没留下
  async function walk(){
    const {context,win,errors,W,f,click,until}=await lab3(false,'even'),line=id=>win.locator('.ul-line[data-id="'+id+'"]'),pull=(id,v)=>line(id).locator('input[type=range]').first().fill(String(v)),bar=win.locator('.ub-walk'),go=name=>bar.getByRole('button',{name,exact:true}),count=bar.locator('span'),badge=id=>f(id).locator('.um-badge'),said=win.locator('.ub-names'),at=id=>win.locator('[data-place='+id+'][aria-pressed=true]').waitFor(),own=()=>win.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned')),token=(id,name)=>f(id).locator('html').evaluate((e,name)=>getComputedStyle(e).getPropertyValue('--u-'+name).trim(),name);
    const kept=id=>f(id).locator('html').evaluate(()=>{const real=Object.getOwnPropertyNames(localStorage).filter(k=>!k.startsWith('pgr-ui-lab')).sort();return JSON.stringify(real.map(k=>[k,localStorage[k]]));});
    await count.filter({hasText:'改一个设置'}).waitFor();assert(await go('播放').isDisabled());const before=await Promise.all(Object.keys(W).map(kept));
    // 改了一样：默认停着，等人点。先原来、再现在；只退这一项，别的改动还在；存着的数一直没动
    await pull('key-round',3);await pull('panel-round',30);await count.filter({hasText:/^面板圆角：第 \d 处，共 \d 处$/}).waitFor();await win.waitForTimeout(700);assert(await badge('tall').isHidden()||!/原来/.test(await badge('tall').innerText()),'没人点就自己走了');const tuned=await own();await win.mouse.move(840,20);
    await win.locator('.ub-pages [data-reach=search]').click();await badge('tall').filter({hasText:'面板圆角：原来 20'}).waitFor();assert.deepEqual([await token('tall','panel-round'),await token('tall','key-round')],['20px','3px'],'只该退这一项');await badge('tall').filter({hasText:'面板圆角：现在 30'}).waitFor();await said.filter({hasText:/搜索：.*变了 \d+ 处/}).waitFor();
    for(const id in W){await badge(id).filter({hasText:'现在 30'}).waitFor();assert.equal(await token(id,'panel-round'),'30px');const boxes=await f(id).locator('.um-lit').evaluateAll(list=>list.map(e=>{const r=e.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0}));assert(boxes.length>3&&boxes.some(Boolean),id+' 没框出来');}assert.equal(await own(),tuned);
    // 按一次播放走到最后一处停住；没有单独一页的、看不出变化的写明，不停在那里
    const seen=new Set(),steps=[];await go('播放').click();for(let i=0;i<700;i++){const text=await said.innerText(),now=/^(.+?)：/.exec(text)?.[1];if(now&&!text.startsWith('正在')&&!seen.has(now)){seen.add(now);steps.push(text);}if(await go('播放').count()&&i>5)break;await win.waitForTimeout(80);}
    assert.equal(await go('播放').count(),1,'没停');const [,n,all]=/第 (\d) 处，共 (\d) 处/.exec(await count.innerText());assert.equal(n,all);assert(steps.length>=4,steps.join());assert(steps.some(t=>/筛选：.*电脑没有单独的这一页/.test(t)),steps.join());assert(await go('下一处').isDisabled());assert.equal(await own(),tuned);
    // 提示条那处点过“设为已读”，离开就点回来；走完什么也没存下
    await win.locator('[data-place=notice]').click();await f('tall').locator('.pgr-notice').waitFor();const label=()=>f('tall').locator('.sfd-tools button',{hasText:/^设为/}).innerText();assert.equal(await label(),'设为未读');await win.locator('[data-place=lines]').click();await f('tall').locator('.sfd-tools button',{hasText:'设为已读'}).waitFor();await win.locator('[data-place=search]').click();await win.waitForTimeout(600);assert.deepEqual(await Promise.all(Object.keys(W).map(kept)),before,'翻页留下了东西');
    // 指到才用的，把那个样子摆出来；走开就收
    // 它只管地图和阅读选项。后台一查完，停在搜索时它就收起来了，先都列着
    await win.locator('.ub-hunt input[type=checkbox]').uncheck();await line('key-hover').locator('input[type=color]').fill('#ff0000');await count.filter({hasText:/^指到时的底：/}).waitFor();await win.locator('.ub-pages [data-reach=home]').click();await badge('pc').filter({hasText:/现在 #ff0000.*指到时/}).waitFor();await said.filter({hasText:'指到时才用到'}).waitFor();await win.waitForTimeout(500);const reds=await f('pc').locator('html').evaluate(()=>[...document.querySelectorAll('[data-um-pose~=hover],[data-um-pose~=hover] *')].filter(e=>['','::before','::after'].some(g=>/255, 0, 0/.test(getComputedStyle(e,g||null).backgroundColor+getComputedStyle(e,g||null).backgroundImage))).length);assert(reds>0,'指到时的样子没摆出来');
    await win.locator('[data-place=search]').click();await badge('pc').waitFor({state:'hidden'});assert.equal(await f('pc').locator('[data-um-pose]').count(),0);
    // 键盘：左右换一处，空格播放和暂停；正在打字、拉滑块时不抢
    await pull('panel-round',26);await win.locator('.ub-top').click({position:{x:4,y:4}});await win.keyboard.press('ArrowRight');await at('filter');await said.filter({hasText:/^筛选：/}).waitFor();await badge('tall').filter({hasText:'现在 26'}).waitFor();await win.keyboard.press('ArrowLeft');await at('search');await said.filter({hasText:/^搜索：/}).waitFor();
    const hunt=win.getByLabel('找一个设置');await hunt.fill('圆角');await hunt.press('ArrowLeft');await hunt.press('Space');await win.waitForTimeout(300);await at('search');assert.equal(await hunt.inputValue(),'圆 角');assert.equal(await go('暂停').count(),0);await hunt.press('Escape');const own0=line('panel-round').locator('input[type=range]');await own0.focus();await own0.press('ArrowRight');assert.equal(await own0.inputValue(),'27');await at('search');
    // 一碰预览、动设置、开始写字，就停
    const run=async()=>{await win.locator('.ub-pages [data-reach=search]').click();await go('播放').click();await go('暂停').waitFor();};await run();await said.filter({hasText:/^搜索：|^筛选：/}).waitFor();await click('tall',f('tall').locator('.sfd-field:visible').first());await go('播放').waitFor();await badge('tall').waitFor({state:'hidden'});assert.equal(await token('tall','panel-round'),'27px');
    await run();await pull('panel-round',25);await go('播放').waitFor();assert.equal(await token('tall','panel-round').then(async v=>{for(let i=0;i<20&&v!=='25px';i++){await win.waitForTimeout(100);v=await token('tall','panel-round');}return v;}),'25px');
    // 没改过的设置，指着它移到播放条上，也能走，写明还没改过
    await line('face').scrollIntoViewIfNeeded();await win.mouse.move(840,20);await line('face').locator('.ul-name').hover();await win.locator('.ub-aim b',{hasText:/^头像的大小$/}).waitFor();const p0=await line('face').boundingBox(),q0=await bar.boundingBox();await win.mouse.move(p0.x+20,p0.y+8);await win.mouse.move(q0.x+q0.width/2,q0.y+q0.height/2,{steps:12});await count.filter({hasText:/^头像的大小：/}).waitFor();await win.locator('.ub-pages [data-reach=search]').click();await said.filter({hasText:/搜索：.*还没改过/}).waitFor();await badge('tall').filter({hasText:'还没改过'}).waitFor();
    // 选一个组件：走有它的那几页，每页框出来。走着时照样能选一块写单子
    await win.locator('[data-to=parts]').click();await win.frameLocator('.ub-gallery iframe').locator('[data-part=field] .ug-live').click({timeout:60000});await until(m=>m.length===1,'单子');await count.filter({hasText:/^Search field 搜索框：/}).waitFor();
    await win.locator('.ub-pages [data-reach=search]').click();await said.filter({hasText:/搜索：有 1 个/}).waitFor();await badge('tall').filter({hasText:'这一页有 1 个'}).waitFor();await win.getByRole('button',{name:'选元素',exact:true}).click();await click('flat',f('flat').locator('.sfd-person:visible').nth(1));await until(m=>m.length===2,'第二条单子');await win.getByRole('button',{name:'选元素',exact:true}).click();await win.locator('.ul-lab:not([data-marking])').waitFor({state:'attached'});
    // 某一处打不开：写明是哪处，接着走
    await win.locator('[data-to=set]').click();await pull('panel-round',22);for(const id in W)await f(id).locator('html').evaluate(()=>{const s=document.createElement('style');s.textContent='.sfd-sheet{display:none!important}';document.head.append(s);});await win.locator('.ub-pages [data-reach=search]').click();await said.filter({hasText:/^搜索：/}).waitFor();await go('播放').click();await said.filter({hasText:/筛选：.*没打开/}).waitFor({timeout:20000});await at('lines');await said.filter({hasText:/^点一句：/}).waitFor({timeout:12000});await go('暂停').click();
    assert.deepEqual(errors,[]);await context.close();
  }
  // 定稿：把现在这一套和调过的数值存成一份文字并提交，只提交这一份；能看出差几处、退回、撤销；没进 Git 时照实说
  async function finals(){
    const repo=scrap(),dir=path.join(repo,'docs/ui-lab-finals'),{execFileSync}=require('node:child_process'),git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',env:Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')))}),put=(name,text)=>{fs.mkdirSync(path.dirname(path.join(repo,name)),{recursive:true});fs.writeFileSync(path.join(repo,name),text);};
    // 一个临时仓库，用和正式仓库一样的提交检查；里面有别人已暂存的、没提交的改动
    for(const name of ['.githooks/pre-commit','.gitattributes','scripts/commit-rules.cjs'])put(name,fs.readFileSync(path.join(__dirname,'..',name),'utf8').replaceAll('\r\n','\n'));
    git('init','-q','-b','sample');for(const [k,v] of [['user.name','test'],['user.email','test@example.com'],['commit.gpgsign','false']])git('config',k,v);put('a.txt','1\n');put('b.txt','1\n');git('add','.');git('commit','-q','-m','开头');git('config','core.hooksPath','.githooks');put('a.txt','别人已暂存\n');git('add','a.txt');put('b.txt','别人没提交\n');put('c.txt','别人新加\n');const others=()=>git('status','--porcelain').trim().split('\n').filter(l=>!l.includes('docs/')).join('|'),had=others(),logs=()=>git('log','--format=%s').trim().split('\n'),files=()=>fs.existsSync(dir)?fs.readdirSync(dir).sort():[],last=()=>fs.readFileSync(path.join(dir,files().at(-1)),'utf8');
    const serve=()=>open(require('./ui-lab-serve.cjs').openLab({marks:scrap(),finals:dir})),errors=[];let port=await serve(),context,win;const start=async query=>{await context?.close();context=await browser.newContext({viewport:{width:1680,height:940}});await steady(context,'even');win=await context.newPage();win.setDefaultTimeout(9000);win.on('pageerror',e=>errors.push(e.message));await win.goto('http://127.0.0.1:'+port+'/__lab'+query);await win.locator('.ub-keep button').waitFor();};
    const pull=(id,v)=>win.locator('.ul-line[data-id="'+id+'"] input[type=range]').first().fill(String(v)),said=t=>win.locator('.ul-said',{hasText:t}).waitFor(),keep=()=>win.locator('.ub-keep button').click(),count=t=>win.locator('.ub-count',{hasText:t}).waitFor(),rows=win0=>win.locator('.ub-finals li'),own=()=>win.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned'));
    await start('');await count('还没改过，还没定稿');assert.equal(await win.locator('.ub-bag summary').innerText(),'定稿');assert.deepEqual(files(),[]);
    // 第一份：带备注，手机的 19、6、0 原样存
    await pull('m-side',19);await pull('m-gap',6);await pull('m-head',0);await pull('panel-round',30);await win.getByLabel('定稿的备注').fill('先这样 c: side=1');await keep();await said('已定稿，调过 4 处。网站正式的样子不变。');await count('改了 4 处，和定稿一样');
    assert.equal(files().length,1);assert.match(files()[0],/^\d{4}-\d\d-\d\d-\d{6}-c\.txt$/);let text=last();assert.match(text,/^样片定稿 \d{4}-\d\d-\d\d \d\d:\d\d:\d\d\n哪一套：细线\n备注：先这样 c: side=1\n/);assert.match(text,/手机上，离边多远：16 → 19/);assert.match(text,/面板圆角：20 → 30/);assert(text.endsWith('\n数值：\n细线 c: m-side=19\n细线 c: m-gap=6\n细线 c: m-head=0\n细线 c: panel-round=30\n'),text);
    // 只提交了这一份，别人的一样没动
    assert.deepEqual(logs(),['chore(lab): 样片定稿细线，调过 4 处','开头']);assert.equal(git('show','--format=','--name-only','HEAD').trim(),'docs/ui-lab-finals/'+files()[0]);assert.equal(others(),had);assert.equal(git('status','--porcelain','docs').trim(),'');assert(!/先这样|co-authored/i.test(git('log','-1','--format=%B')));
    // 没变就不存；改了看得出差几处；第二份只写变了的
    await keep();await said('没有变化');assert.equal(files().length,1);await pull('panel-round',24);await pull('m-gap',0);await win.locator('.ul-line[data-id=pan]').getByRole('button',{name:'都从下面'}).click();await count('和定稿差 3 处');await keep();await said('已定稿，改了 3 处');text=last();assert.match(text,/^比上一份（.+）改了 3 处：$/m);assert.match(text,/  面板圆角：30 → 24\n/);assert.match(text,/筛选和选章节从哪出来：竖着从下，横着从右 → 都从下面/);assert.equal(files().length,2);assert.equal(logs().length,3);
    // 退回第一份：数值放回来，两份都还在；撤销回到刚才，工作台自己的撤销也管用
    const now=await own(),first=rows().last(),back=first.getByRole('button');assert.equal(await rows().count(),2);assert.equal(await rows().first().getByRole('button').innerText(),'就是现在');assert.match(await first.innerText(),/细线，调过 4 处/);await back.click();await said('已退回');await count('和定稿差 3 处');assert.match(await own(),/panel-round=30/);assert(!/pan=/.test(await own()));await win.locator('.ul-said button').click();await count('和定稿一样');assert.equal(await own(),now);
    await back.click();await said('已退回');await win.waitForTimeout(450);await win.locator('.ub-do').getByRole('button',{name:'撤销',exact:true}).click();await count('和定稿一样');assert.equal(files().length,2);assert.equal(logs().length,3);
    // Git 正被占用：文件留着，照实说；放开以后补上
    const lock=path.join(repo,'.git/index.lock');fs.writeFileSync(lock,'');await pull('panel-round',12);await keep();await said('存好了，还没进 Git，改了 1 处。Git 正被别处占用');await win.locator('.ub-late',{hasText:'有 1 份存好了，还没进 Git'}).waitFor();assert.equal(files().length,3);assert.equal(logs().length,3);fs.unlinkSync(lock);assert.equal(others(),had);await win.getByRole('button',{name:'补上'}).click();await said('补上了');await win.locator('.ub-late').waitFor({state:'hidden'});assert.equal(logs()[0],'chore(lab): 样片定稿细线，改了 1 处');assert.equal(others(),had);
    // 正合并到一半：不往里插；做完后下一次定稿连同上一份一起补
    const head=path.join(repo,'.git/MERGE_HEAD');fs.writeFileSync(head,git('rev-parse','HEAD'));await pull('panel-round',14);await keep();await said(/还没进 Git，改了 1 处。.*正在合并/);assert.equal(logs().length,4);assert.equal(others(),had);fs.unlinkSync(head);await pull('panel-round',9);await keep();await said('已定稿，改了 1 处');assert.deepEqual(logs().slice(0,2),['chore(lab): 样片定稿细线，改了 1 处','chore(lab): 样片定稿细线，改了 1 处']);assert.equal(git('status','--porcelain','docs').trim(),'');assert.equal(others(),had);
    // 换个空的浏览器、重开服务：放回最近一份；浏览器里有数值的不动
    port=await serve();await start('');await said('放回了');await count('改了 5 处，和定稿一样');assert.equal(await rows().count(),5);assert.match(await own(),/细线 c: .*panel-round=9/);await pull('panel-round',5);await win.waitForTimeout(400);await win.reload();await count('和定稿差 1 处');assert.match(await own(),/panel-round=5/);assert.equal(await win.locator('.ul-said').innerText(),'');
    // 只收工作台自己发来的，内容不对的整份不收
    const here='http://127.0.0.1:'+port,send=(body,headers={origin:here})=>fetch(here+'/__lab/final',{method:'POST',headers,body}).then(r=>r.status),good={op:'keep',sys:'c',values:{side:20}};for(const [body,headers] of [[good,{}],[good,{origin:'http://evil.test'}]])assert.equal(await send(JSON.stringify(body),headers),403);assert.equal(await fetch('http://preview-pc.localhost:'+port+'/__lab/final',{method:'POST',headers:{origin:'http://preview-pc.localhost:'+port},body:JSON.stringify(good)}).then(r=>r.status,()=>403),403);
    for(const bad of ['{',JSON.stringify({...good,sys:'now'}),JSON.stringify({...good,sys:'d'}),JSON.stringify({...good,sys:'__proto__'}),JSON.stringify({...good,values:{side:999}}),JSON.stringify({...good,values:{side:20,nothing:1}}),JSON.stringify({...good,values:{accent:'url(http://x)'}}),JSON.stringify({op:'rm'})])assert.equal(await send(bad),400,bad);assert.equal(files().length,5);assert.equal(logs().length,6);
    // 平常另开一份来测的服务没有定稿，不会往仓库里写
    const plain=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap()}));assert.equal(await fetch('http://127.0.0.1:'+plain+'/__lab/final',{method:'POST',headers:{origin:'http://127.0.0.1:'+plain},body:JSON.stringify(good)}).then(r=>r.status),404);
    assert.deepEqual(errors,[]);await context.close();
  }
  // “统一”：拉总数，跟着的几样按这一套原来的比例变；单独调过的不跟，还原后重新跟；不碰它时和原来一样。
  async function together(){
    // 正式的数值：没碰总数时就是样式里写的数，手机上另写了的用手机的；网页上什么也没盖
    {const {context,win,W,f}=await lab3(true),design=require('./ui-lab-design.cjs');{const id='c';await f('pc').locator('html[data-sys='+id+']').waitFor({state:'attached'});for(const view in W){const raw=design.numbers(W[view],view==='flat'?390:900)[id],[set,over]=await f(view).locator('html').evaluate((e,names)=>{const style=getComputedStyle(e);return [names.map(n=>style.getPropertyValue('--u-'+n).trim()),e.style.cssText.includes('--u-')]},Object.keys(raw));assert.deepEqual(Object.fromEntries(Object.keys(raw).map((n,i)=>[n,set[i]])),raw,id+view);assert.equal(over,false,id+' 没调就盖了数');}}await context.close();}
    let {context,win,errors,W,f}=await lab3();const design=require('./ui-lab-design.cjs'),line=id=>win.locator('.ul-line[data-id="'+id+'"]'),again=id=>line(id).locator('.ul-again'),pull=(id,v)=>line(id).locator('input[type=range]').fill(String(v));
    const want=async(view,list)=>{const names=Object.keys(list);let now;for(let i=0;i<60;i++){now=await f(view).locator('html').evaluate((e,names)=>{const style=getComputedStyle(e);return names.map(n=>parseFloat(style.getPropertyValue('--u-'+n)))},names);if(names.every((n,j)=>now[j]===list[n]))return;await win.waitForTimeout(80)}assert.deepEqual(Object.fromEntries(names.map((n,j)=>[n,now[j]])),list,view);},own=()=>win.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned')||'');
    // 细线原来全是 0，也拉得起来；看着哪页就留在哪页；搜索里地点的图跟着变，头像一直是圆的
    await line('round').hover();await f('tall').locator('.um-badge').filter({hasText:/圆角：这一页管 \d+ 处/}).waitFor();const both=await f('tall').locator('html').evaluate(async()=>{const {ruledBy}=await import('/__lab/ui-lab-marks.mjs');return ['key-round','panel-round','box-round','pic-round'].map(id=>ruledBy(id).length)}),lit=await f('tall').locator('.um-lit').count();assert(lit>=Math.max(...both)&&both.filter(Boolean).length>2,'总数没把几样都亮出来 '+both+'/'+lit);await win.locator('.ub-pages [data-reach=search][data-kind=now]').waitFor();
    await win.locator('[data-place=home]').click();await f('tall').locator('.sfd-box').waitFor({state:'hidden'});await pull('round',20);await win.waitForTimeout(500);assert.equal(await win.locator('[data-place=home]').getAttribute('aria-pressed'),'true','拉总数时自己翻走了');
    for(const view in W)await want(view,{'panel-round':20,'key-round':15,'box-round':15,'pic-round':15});await win.locator('[data-place=search]').click();await f('tall').locator('.sfd-face').first().waitFor();for(const [each,round] of [['.sfd-place>.sfd-pic','15px'],['.sfd-face','50%']])assert.equal(await f('tall').locator(each).first().evaluate(e=>getComputedStyle(e).borderRadius),round,each);
    // 手机单独调过的那一样不跟，别的照跟；电脑不受影响
    await pull('m-panel-round',4);await want('tall',{'panel-round':4,'pic-round':3,'key-round':15});await want('pc',{'panel-round':20,'pic-round':15});await pull('round',28);await want('tall',{'panel-round':4,'key-round':21});await want('pc',{'panel-round':28,'key-round':21,'pic-round':21});
    // 撤销一步，再重做
    await win.waitForTimeout(450);await win.getByRole('button',{name:'撤销',exact:true}).first().click();await want('pc',{'panel-round':20});await win.getByRole('button',{name:'重做'}).click();await want('pc',{'panel-round':28});
    // 换一份圆角各不相同的数：按比例一起变；单独调过的不跟，写明；还原就重新跟上
    assert.deepEqual(errors,[]);await context.close();({context,win,errors,W,f}=await lab3(false,'round'));await want('pc',{'panel-round':18});await pull('round',9);await want('pc',{'key-round':15,'panel-round':9,'box-round':11,'pic-round':6.75});assert.equal(await again('key-round').textContent(),'跟着统一');
    await pull('key-round',5);await pull('round',12);await want('pc',{'key-round':5,'panel-round':12});assert.equal(await again('key-round').textContent(),'还原');assert.match(await line('key-round').locator('.ul-name').evaluate(e=>getComputedStyle(e,'::after').content),/单独调过/);await again('key-round').click();await want('pc',{'key-round':20});assert.equal(await again('key-round').textContent(),'跟着统一');
    await pull('panel-round',30);await want('pc',{'panel-round':30,'pic-round':22.5,'key-round':20});assert.equal(await again('pic-round').textContent(),'跟着面板');await again('panel-round').click();await want('pc',{'pic-round':9});
    await pull('space',24);await want('tall',{side:24,part:39,head:12,cell:18,row:12,gap:12});await pull('pace',400);await want('tall',{show:400,hide:320,tap:320});
    // 间距收到最小、圆角拉到最大，手机上能点的地方也不小于 44
    await pull('space',6);await pull('round',32);await want('tall',{side:6,row:3,'panel-round':32,'key-round':30});await win.locator('[data-place=search]').click();const small=await f('tall').locator('html').evaluate(async()=>{await new Promise(done=>setTimeout(done,600));return [...document.querySelectorAll('.sfd button')].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>[e.innerText||e.ariaLabel,Math.round(e.getBoundingClientRect().height)]).filter(([,h])=>h&&h<44)});assert.deepEqual(small,[],'太小点不准');
    // 复制、整套还原、贴回来，和原来一样；以前存的数值照旧
    await win.getByRole('button',{name:'复制数值'}).click();await win.locator('.ul-said',{hasText:'复制好了'}).waitFor();const text=await win.evaluate(()=>navigator.clipboard.readText()),kept=await own();assert.match(text,/细线 c: .*round=32/);const paste=async text=>{await win.getByLabel('贴数值').fill(text);await win.getByRole('button',{name:'用这些数值'}).click();return win.locator('.ul-said').innerText()};
    await win.getByRole('button',{name:'整套还原'}).click();await want('tall',{side:16,'panel-round':18});assert.match(await paste(text),/用上了/);assert.equal(await own(),kept);await want('tall',{side:6,'panel-round':32,'key-round':30});
    // Claude Design 那份没有总数，样样都写着：照它的来，不留下拉过的总数
    assert.match(await paste(JSON.stringify(JSON.parse((await design.files())['tokens.json']))),/用上了/);{const real=design.numbers().c;await want('pc',Object.fromEntries(['panel-round','key-round','side','show'].map(id=>[id,parseFloat(real[id])])));}assert(!/ (round|space|pace)=/.test((await own()).split('\n').find(l=>l.includes(' c:'))??''),'拉过的总数还留着 '+await own());
    await win.getByRole('button',{name:'整套还原'}).click().catch(()=>{});await paste('细线 c: panel-round=10');await want('pc',{'panel-round':10,'pic-round':7.5,'key-round':30,'box-round':22});
    // 关卡地图上的菜单和键：不碰和原来一样，拉了一起变
    const phone=await context.newPage();await phone.setViewportSize({width:390,height:844});await phone.goto(win.url().replace(/\/__lab.*/,'/book/pgr-1001'));const frame=()=>phone.frames().find(x=>x!==phone.mainFrame()&&x.url().includes('127.0.0.1'))||phone.mainFrame();await phone.waitForTimeout(1500);const corner=()=>frame().locator('.gd-top [data-gd=back]').evaluate(async e=>{await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finish()));return parseFloat(getComputedStyle(e).borderTopLeftRadius)}),turn=async to=>{for(let i=0;i<60;i++){if(Math.abs(await corner()-to)<.1)return;await phone.waitForTimeout(80)}assert.equal(await corner(),to)};
    await win.bringToFront();await win.getByRole('button',{name:'整套还原'}).click();await phone.bringToFront();await turn(30);await win.bringToFront();await pull('round',6);await phone.bringToFront();await turn(10); // 跟着按钮的圆角走
    assert.deepEqual(errors,[]);await context.close();
  }
  // 组件专区：新组件自己出现，写死数值的不让用，点了“用它”才算、重开服务还在；已有的摆真的，用在哪里两边互跳。新组件只在临时文件夹里。
  async function gallery(){
    // 写死的数值认得出，用公共数值的不误报
    const {faultsOf}=require('./ui-rules.cjs'),what=css=>faultsOf('.a{'+css+'}',new Set(['gap','ink','key-round'])).map(one=>one.what).join();
    for(const [css,want] of [['color:#fff','颜色'],['background:rgb(0 0 0 / 50%)','颜色'],['border:1px solid white','颜色'],['--x:#abc','颜色'],['border-radius:8px','圆角'],['padding:0 12px','间距'],['gap:calc(var(--u-gap) + 4px)',''],['padding:8px var(--u-gap)','间距'],['transition:color .2s','快慢'],['color:var(--u-nope)','名字'],['border-radius:var(--u-key-round)',''],['border-radius:50%',''],['color:color-mix(in srgb,var(--u-ink) 20%,transparent)',''],['background:url(a.png#fff) transparent',''],['white-space:nowrap;margin:0 auto;color:currentColor','']])assert.equal(what(css),want,css);
    // 一份结构，普通脚本和 React 画出来一样
    const root=path.join(__dirname,'..'),both=(await require('esbuild').build({stdin:{contents:"import {h,make} from './src/components/ui/base';import {draw} from './src/components/ui/draw';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';window.both=()=>{let hits=0;const piece=()=>h('div',{class:'ui-x','aria-label':'甲','aria-pressed':false,'data-on':true,title:undefined},h('button',{type:'button',disabled:false,onClick:()=>{hits++}},'点'),h('button',{disabled:true},'停'),h('svg',{viewBox:'0 0 8 8'},h('path',{d:'M0 0h8'})),false&&'无','字');const a=document.createElement('p'),b=document.createElement('p');document.body.append(a,b);a.append(make(piece()));flushSync(()=>createRoot(b).render(draw(piece())));for(const p of [a,b])p.querySelector('button').click();return [a.innerHTML,b.innerHTML,hits,a.querySelector('path').namespaceURI]}",resolveDir:root,loader:'ts'},bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text;
    const blank=await browser.newPage();await blank.setContent('<body></body>');await blank.evaluate(both);const [plain,react,hits,ns]=await blank.evaluate(()=>window.both());assert.equal(plain,react);assert.equal(hits,2);assert.match(ns,/svg$/);assert.match(plain,/aria-pressed="false"/);await blank.close();

    const ui=scrap(),said=path.join(scrap(),'said'),dir=scrap(),write=(name,text)=>fs.writeFileSync(path.join(ui,name),text),css=round=>`.ui-rating{display:flex;gap:var(--u-gap);}\n.ui-rating button{min-width:44px;min-height:44px;border:0;border-radius:${round};background:var(--u-key);color:var(--u-ink);}\n`;
    fs.copyFileSync(path.join(root,'src/components/ui/base.ts'),path.join(ui,'base.ts'));write('rating.json',JSON.stringify({name:'Rating 评分',when:'读完一章打几颗星',why:'几选一看不出多和少',phone:'没有',states:{平常:{score:3},不能点:{score:0,disabled:true}}}));write('rating.css',css('8px'));
    write('rating.ts',"import {h} from './base';\nexport default ({score = 0, disabled = false}: {score?: number; disabled?: boolean}) => h('div', {class: 'ui-rating'}, ...[1, 2, 3].map(n => h('button', {type: 'button', disabled, 'aria-pressed': n <= score}, '★')));\n");
    let wrap,port;const serve=async()=>{wrap=require('./ui-lab-serve.cjs').openLab({marks:dir,ui,partsSaid:said});port=await open(wrap);};await serve();const context=await browser.newContext({viewport:{width:1680,height:940}}),errors=[];let win,shelf;
    const start=async()=>{win=await context.newPage();win.setDefaultTimeout(9000);win.on('pageerror',e=>errors.push(e.message));await win.goto('http://127.0.0.1:'+port+'/__lab');shelf=win.frameLocator('.ub-gallery iframe');},tab=()=>win.locator('[data-to=parts]'),post=(at,body)=>fetch(`http://127.0.0.1:${port}/__lab/${at}`,{method:'POST',headers:{origin:'http://127.0.0.1:'+port},body:JSON.stringify(body)});
    await start();await tab().filter({hasText:/^组件 1$/}).waitFor();await tab().click();const part=id=>shelf.locator(`[data-part="${id}"]`),mine=part('ui-rating'),yes=mine.getByRole('button',{name:'用它',exact:true});
    // 写死了圆角：写明，不能用；服务那边也不收
    await mine.getByText('圆角是写死的，调不了').waitFor({timeout:20000});await mine.getByText('已有的为什么不够：几选一看不出多和少').waitFor();assert(await yes.isDisabled());assert.equal(await mine.locator('.ui-rating').count(),2);assert.match((await(await post('parts',{id:'rating',say:'yes'})).json()).faults[0],/圆角是写死的/);assert(!fs.existsSync(said));
    for(const body of [{id:'none',say:'yes'},{id:'../base',say:'yes'},{id:'rating',say:'maybe'},null])assert.equal((await post('parts',body)).status,400);assert.equal(await mine.evaluate(()=>fetch('/__lab/parts',{method:'POST',body:'{"id":"rating","say":"no"}'}).then(r=>r.status)),403);
    // 补齐了就能用。“不要”和“用它”都能撤销，点了才写进文件
    write('rating.css',css('var(--u-key-round)'));await wrap.renew(['rating.css']);await mine.getByText('写死').waitFor({state:'detached'});await mine.getByRole('button',{name:'不要',exact:true}).click();await mine.getByText('等 Claude 删掉').waitFor();await tab().filter({hasText:/^组件$/}).waitFor();await mine.getByRole('button',{name:'还是留着看看'}).click();await yes.click();await shelf.getByText('算正式组件了').waitFor();const file=path.join(said,'rating.txt');assert.match(fs.readFileSync(file,'utf8'),/^用它\nRating 评分\n\d{4}-/);
    await shelf.getByRole('button',{name:'撤销'}).click();await tab().filter({hasText:/^组件 1$/}).waitFor();assert(!fs.existsSync(file));await yes.click();await tab().filter({hasText:/^组件$/}).waitFor();assert.equal(await shelf.getByText('等你看的').count(),0);
    // 圆角一拉，新组件和已有的都当场跟着变
    const round=css=>shelf.locator(css).first().evaluate(e=>getComputedStyle(e).borderTopLeftRadius);await shelf.locator('.ug-gap',{hasText:'还没查'}).waitFor({state:'detached',timeout:90000});await win.locator('[data-to=set]').click();await win.locator('.ul-line[data-id=key-round] input[type=range]').fill('3');await tab().click();await win.waitForTimeout(300);assert.equal(await round('.ui-rating button'),'3px');assert.equal(await round('[data-part=key] .lt-tool'),'3px');
    // 已有的都在；摆着的和网页上那个一样；到不了的界面写明，不写成没用到
    const {COMPONENTS}=await import(require('node:url').pathToFileURL(path.join(root,'engine/runtime/ui-lab-components.mjs')).href);assert.equal(await shelf.locator('.ug-item[data-part]').count(),Object.keys(COMPONENTS).length+1);assert.equal(await shelf.locator('.ug-gap').count(),0);await part('plate').getByRole('button',{name:/^小说.*章节牌/}).waitFor();for(const name of ['沉浸式','年表'])assert(await part('key').getByRole('button',{name:new RegExp('^'+name)}).count()||await part('key').getByRole('button',{name:/^还有/}).count(),name);await part('ui-rating').getByText('查过的几页上没看到它').waitFor();
    const tall=win.frameLocator('[data-view=tall] iframe'),face=e=>{const s=getComputedStyle(e);return ['width','height','color','backgroundColor','borderTopLeftRadius','fontSize'].map(k=>s[k])};{const [here,there]=[await part('spot').locator('.sfd-place').evaluate(face),await tall.locator('.sfd-place').first().evaluate(face)];for(const i of [0,1])assert(Math.abs(parseFloat(here[i])-parseFloat(there[i]))<=1,'摆着的大小不一样 '+here+' / '+there);assert.deepEqual(here.slice(2),there.slice(2));}
    // 点一处：预览翻过去框出来，要先打开面板、翻到哪一页的都替用户做；读过什么不变
    const store=()=>win.frames().find(f=>/preview-tall/.test(f.url())&&!/__lab/.test(f.url())).evaluate(()=>{const get=Object.getPrototypeOf(localStorage),out={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k.startsWith('pgr-ui-lab'))out[k]=localStorage[k]}return JSON.stringify(out)}),was=await store();
    await part('toggle').getByRole('button',{name:/声音.*个开关/}).click();await tall.locator('.so-tabs [aria-pressed=true]',{hasText:'声音'}).waitFor({timeout:15000});await tall.locator('.um-badge',{hasText:/^Switch 开关：“声音”那页/}).waitFor();const lit=await tall.locator('.um-lit').count();assert.equal(lit,await tall.locator('.so-toggle:visible').evaluateAll(list=>list.filter(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+20,r.y+r.height/2))}).length));assert(await tall.locator('.um-lit').first().evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.top<innerHeight}));assert(await tab().evaluate(e=>e.getAttribute('aria-pressed')==='true'));
    await part('person').getByRole('button',{name:/搜索.*人物头像/}).click();await tall.locator('.um-badge',{hasText:/^Avatar 人物头像：/}).waitFor({timeout:15000});assert.equal(await tall.locator('.um-lit').count(),await tall.locator('.sfd-person:visible').count());assert.equal(await store(),was);await win.screenshot({path:path.join(process.env.PGR_TEST_SHOTS||scrap(),'gallery.png')});
    // 反过来：预览里选中一个，点它的名字，跳到专区里的那一项
    await win.locator('[data-to=set]').click();await win.getByRole('button',{name:'选组件',exact:true}).click();await tall.locator('html[data-marking]').waitFor({state:'attached'});const press=async node=>{const r=await node.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}),o=await win.locator('[data-view=tall] iframe').boundingBox();await win.mouse.click(o.x+r[0]*o.width/390,o.y+r[1]*o.width/390)};await press(tall.locator('.sfd-person:visible').nth(1));await tall.locator('.um-need .um-name').waitFor();await press(tall.locator('.um-need .um-name'));await part('person').and(shelf.locator('[data-lit]')).waitFor();await win.getByRole('button',{name:'选组件',exact:true}).click();await win.locator('.ul-lab:not([data-marking])').waitFor({state:'attached'});
    // 预览单独拿出去以后也一样：点一处，那个窗口翻过去；点名字，工作台回到专区
    await win.locator('[data-to=parts]').click();const [solo]=await Promise.all([win.waitForEvent('popup'),win.locator('[data-view=tall] .ub-grip button',{hasText:'拿出去'}).click()]);solo.setDefaultTimeout(9000);const lone=solo.frameLocator('iframe');await lone.locator('.sfd-person').first().waitFor({timeout:20000});await part('field').getByRole('button',{name:/搜索.*搜索框/}).click();await lone.locator('.um-badge',{hasText:/^Search field 搜索框：/}).waitFor({timeout:15000});
    await win.locator('[data-to=set]').click();await win.getByRole('button',{name:'选组件',exact:true}).click();await lone.locator('html[data-marking]').waitFor({state:'attached'});await solo.bringToFront();await lone.locator('.sfd-person:visible').nth(1).evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth]}).then(async([x,y,w])=>{const o=await solo.locator('iframe').boundingBox(),k=o.width/w;await solo.mouse.click(o.x+x*k,o.y+y*k)});await lone.locator('.um-need .um-name').evaluate(e=>e.click());await part('person').and(shelf.locator('[data-lit]')).waitFor();await win.getByRole('button',{name:'选组件',exact:true}).click();await win.locator('.ul-lab:not([data-marking])').waitFor({state:'attached'});await solo.close();await win.bringToFront();await tall.locator('.sfd-person').first().waitFor({timeout:20000});
    // 新组件也能写单子，单子上点它回到专区
    await part('ui-rating').getByRole('button',{name:'改一改'}).click();const need=shelf.locator('.um-need');await need.locator('b',{hasText:'Rating 评分'}).waitFor();await need.locator('textarea').fill('星星大一点');await need.getByRole('button',{name:'放进单子'}).click();assert(await tab().evaluate(e=>e.getAttribute('aria-pressed')==='true'));
    const last=async()=>(await(await post('marks',{op:'all'})).json()).marks.at(-1);for(let i=0;i<50&&(await last()).note!=='星星大一点';i++)await win.waitForTimeout(80);const one=await last();assert.deepEqual([one.note,one.place,one.part.id,one.at],['星星大一点','parts','ui-rating','.ui-rating']);await win.locator('[data-to=tasks]').click();await win.locator('.ub-list .ub-go').last().click();await part('ui-rating').and(shelf.locator('[data-lit]')).waitFor();
    // 重开服务以后还是正式的；电脑上那一份另外查
    await win.close();await serve();await start();await win.locator('.ub-tabs').waitFor();await win.waitForTimeout(500);assert.equal(await tab().textContent(),'组件');await tab().click();await part('ui-rating').locator('.ui-rating').first().waitFor({timeout:20000});await win.locator('.ub-parts [data-kind=pc]').click();await shelf.locator('html').evaluate(()=>innerWidth).then(w=>assert(w>=1280,'电脑那份只有 '+w));await part('key').locator('.lt-tool').waitFor({timeout:90000});
    // 说明缺了、程序写错了：照实写出来，别的照常
    write('rating.json','{"name":"评分"}');write('other.ts','export default (');await wrap.renew(['other.ts']);await part('ui-other').getByText('还没有说明（other.json）').waitFor();await part('ui-other').getByText(/^画不出来：/).waitFor();await part('ui-rating').getByText('英文通用名在前').waitFor();
    // 没给存的地方（别处临时开的），不往仓库里写
    const loose=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap(),ui}));assert.equal(await fetch(`http://127.0.0.1:${loose}/__lab/parts`,{method:'POST',headers:{origin:'http://127.0.0.1:'+loose},body:'{"id":"rating","say":"no"}'}).then(r=>r.status),404);assert.deepEqual(errors,[]);await context.close();
  }
  // “组件”单独的窗口：跟着设置变，点一处工作台的预览就翻过去。小说、沉浸式、年表也去得了、回得来，不出声，读过什么不变。
  async function apart(){
    const port=await open(require('./ui-lab-serve.cjs').openLab({marks:scrap(),ui:scrap()})),context=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],watch=p=>{p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));return p},win=watch(await context.newPage());
    await win.addInitScript(()=>{if(location.pathname==='/__lab'&&!location.search.includes('view=')&&!localStorage['pgr-ui-lab-views'])localStorage['pgr-ui-lab-views']='["tall"]'});await win.goto('http://127.0.0.1:'+port+'/__lab');await win.locator('[data-to=parts]').click();
    const box=win.locator('.ub-parts'),f=id=>win.frameLocator('[data-view='+id+'] iframe'),place=id=>win.locator('[data-place='+id+']');await win.frameLocator('.ub-gallery iframe').locator('.ug-item').first().waitFor();
    // 拿出去：原来的地方只剩“放回来”
    const [solo]=await Promise.all([win.waitForEvent('popup'),box.getByRole('button',{name:'拿出去'}).click()]);watch(solo);const shelf=solo.frameLocator('iframe'),part=id=>shelf.locator('[data-part="'+id+'"]');await part('key').waitFor();await box.getByRole('button',{name:'放回来'}).waitFor();assert.deepEqual(await box.locator('button:visible').allTextContents(),['放回来']);assert.equal(await win.locator('.ub-gallery iframe').count(),0);assert.equal(await solo.title(),'组件');
    // 工作台照旧在后台一页页找，找齐九页
    await shelf.locator('.ug-gap').waitFor({state:'detached',timeout:90000});await win.locator('[data-to=set]').click();await win.locator('.ul-line[data-id=key-round] input[type=range]').fill('3');await solo.waitForTimeout(300);assert.equal(await part('key').locator('.lt-tool').evaluate(e=>getComputedStyle(e).borderTopLeftRadius),'3px');
    const more=part('key').getByRole('button',{name:/^还有/});// 窗口里那一页是放大摆的，按它在屏幕上真正的位置点
    const press=async node=>{await node.evaluate(e=>e.scrollIntoView({block:'center'}));const [x,y,w]=await node.evaluate(e=>{const r=e.getBoundingClientRect();return [r.x+Math.min(r.width/2,60),r.y+r.height/2,innerWidth]}),o=await solo.locator('iframe').boundingBox();await solo.mouse.click(o.x+x*o.width/w,o.y+y*o.width/w)};if(await more.count())await press(more);const use=(id,name)=>part(id).getByRole('button',{name:new RegExp('^'+name)}).first(),store=id=>win.frames().find(x=>x.url().includes('preview-'+id)&&!x.url().includes('__lab')).evaluate(()=>JSON.stringify(Object.entries(localStorage).filter(([k])=>!k.startsWith('pgr-ui-lab')).sort())),was=await store('tall');
    await press(use('plate','小说'));await f('tall').locator('.um-badge',{hasText:/^Banner 章节牌：/}).waitFor();assert.equal(await f('tall').locator('.um-lit').count(),1);
    // 沉浸式在手机上总是横着：自己打开横着的那个，竖着的写明，不翻过去
    await press(use('key','沉浸式'));await f('flat').locator('.um-badge',{hasText:/^Button 按钮：/}).waitFor({timeout:20000});assert(await f('flat').locator('.um-lit').count()>=1);await f('tall').locator('.um-badge',{hasText:'到“手机横着”里看'}).waitFor();const flat=win.frames().find(x=>x.url().includes('preview-flat'));assert.match(flat.url(),/mode=theater/);
    // 这几页不查设置：全列着，不说“还没查完”
    await win.locator('.ub-hunt small',{hasText:/^这一页不查设置，全列着。$/}).waitFor();assert.equal(await win.locator('.ul-line[data-away]').count(),0);
    // 自己翻过去的不出声，读过什么也不变
    assert.match(await flat.evaluate(()=>new Audio('data:,').play().then(()=>'响了',e=>e.message)),/没点过/);assert(!/pgr.*(recent|bookmark)/.test(await store('flat')),await store('flat'));
    await win.screenshot({path:path.join(process.env.PGR_TEST_SHOTS||scrap(),'apart.png')});await solo.screenshot({path:path.join(process.env.PGR_TEST_SHOTS||scrap(),'apart-window.png')});
    // 几个界面之间来回都到得了
    await place('options').click();await f('flat').locator('.sr-drawer').waitFor({timeout:20000});assert.match(win.frames().find(x=>x.url().includes('preview-flat')).url(),/mode=illustrated/);await press(use('plate','小说'));await f('tall').locator('.um-badge',{hasText:/^Banner 章节牌：/}).waitFor();assert.equal(await f('tall').locator('.sr-drawer:visible').count(),0);
    await press(use('key','年表'));await f('tall').locator('.um-badge',{hasText:/^Button 按钮：/}).waitFor({timeout:20000});assert(await f('tall').locator('.lt-era-bar').isVisible());await place('search').click();await f('tall').locator('.sfd-person').first().waitFor({timeout:20000});assert.equal(await store('tall'),was);
    // 窗口里也能写单子，工作台不翻页；工作台刷新，窗口还接得上
    await press(part('field').locator('.ug-live'));await shelf.locator('.um-need b',{hasText:'搜索框'}).waitFor();await win.locator('[data-to=tasks]',{hasText:'1'}).waitFor();assert.equal(await win.locator('[data-to=set]').getAttribute('aria-pressed'),'true');
    await win.reload();await win.locator('[data-to=parts]').click();await box.getByRole('button',{name:'放回来'}).waitFor();await part('key').locator('.lt-tool').waitFor({timeout:20000});await solo.getByRole('button',{name:'电脑'}).click();await solo.locator('[data-kind=pc][aria-pressed=true]').waitFor();await shelf.locator('html').evaluate(()=>innerWidth).then(w=>assert(w>=1280,'电脑那份只有 '+w));
    // 关掉就回来
    await solo.close();await win.frameLocator('.ub-gallery iframe').locator('.ug-item').first().waitFor({timeout:20000});await box.getByRole('button',{name:'拿出去'}).waitFor();assert.deepEqual(errors,[]);await context.close();
  }
  // Claude 改了源码：只动样式的当场换上，动了程序的提示刷新，改到一半出错就先用旧的；单子上写清交给 Claude 的是什么。
  async function fresh(){
    // 工作台自己的文件用一份抄来的改；网站那一份假装重新组过：样式多一句，或换一个程序
    const runtime=scrap(),from=path.join(__dirname,'../engine/runtime');for(const name of fs.readdirSync(from))if(/^ui-lab/.test(name))fs.copyFileSync(path.join(from,name),path.join(runtime,name));
    let turn=0,program='',broken=false;const rebuild=async()=>{if(broken)throw Error('写到一半');const at=++turn,js=program;return {version:'v'+at,server(){const [site]=release.server().listeners('request');return {listeners:()=>[(q,r)=>{delete q.headers['accept-encoding'];delete q.headers['if-none-match'];const sheet=/\.css\?n=/.test(q.url);if(!sheet&&!/text\/html/.test(q.headers.accept??'')&&q.url!=='/')return site(q,r);
      const head=r.writeHead,end=r.end,parts=[];let status=200,own={};r.writeHead=(code,h)=>{status=code;own={...h};return r};r.write=part=>{parts.push(Buffer.from(part));return true};r.end=part=>{if(part)parts.push(Buffer.from(part));let text=Buffer.concat(parts).toString();if(sheet)text+='\nhtml{--proof:'+at+'}';else{const last=[...text.matchAll(/app-[a-f\d]{24}\.css/g)].at(-1);if(last)text=text.replaceAll(last[0],last[0]+'?n='+at);if(js)text=text.replace('</head>','<script defer src="/'+js+'"></script></head>');}for(const k of Object.keys(own))if(/content-length|etag/i.test(k))delete own[k];r.writeHead=head;r.end=end;r.writeHead(status,own);r.end(text);};site(q,r);}]};}};};
    await open(server=>server);const wrap=require('./ui-lab-serve.cjs').openLab({marks:scrap(),runtime,rebuild}),port=await open(wrap),here='http://127.0.0.1:'+port,context=await browser.newContext({viewport:{width:1680,height:940}}),errors=[],page=async to=>{const p=await context.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(to);return p};
    const pc=await page(here+'/?sys=c'),win=await page(here+'/__lab'),tall=win.frameLocator('[data-view=tall] iframe'),bar=win.locator('.ub-fresh');await tall.locator('.sfd-person').first().waitFor();assert(await bar.isHidden());
    // 刚开的服务，第一次就只动工作台自己的程序，也要说刷新
    fs.appendFileSync(path.join(runtime,'ui-lab-mix.mjs'),'\n// 改了\n');await wrap.renew(['ui-lab-mix.mjs']);await bar.getByRole('button',{name:'刷新'}).waitFor();await win.reload();await tall.locator('.sfd-person').first().waitFor();assert(await bar.isHidden());
    const proof=(where,want)=>where.locator('html').evaluate(async(e,want)=>{for(let i=0;i<60;i++){if(getComputedStyle(e).getPropertyValue('--proof').trim()===want)return;await new Promise(done=>setTimeout(done,100))}throw Error('样式没换上 '+getComputedStyle(e).getPropertyValue('--proof'))},want),stay=()=>Promise.all([pc.evaluate(()=>{window.kept??=1}),win.evaluate(()=>{window.kept??=1})]),kept=async()=>[await pc.evaluate(()=>window.kept),await win.evaluate(()=>window.kept)];
    // 只动样式：两边都换上，谁也没刷新
    await stay();await wrap.renew(['ui-lab.css']);await proof(tall,'2');await pc.bringToFront();await proof(pc,'2');await win.bringToFront();assert.deepEqual(await kept(),[1,1]);
    fs.appendFileSync(path.join(runtime,'ui-lab-board.css'),'\n.ul-lab{--board-proof:7;}');await wrap.renew(['ui-lab-board.css']);await bar.filter({hasText:'不用刷新'}).waitFor();await win.waitForFunction(()=>getComputedStyle(document.querySelector('.ul-lab')).getPropertyValue('--board-proof').trim()==='7');await bar.waitFor({state:'hidden'});
    // 写到一半：先用旧的
    broken=true;await wrap.renew([]);await bar.filter({hasText:'还没改完'}).waitFor();await tall.locator('.sfd-person').first().waitFor();broken=false;
    // 动了网页的程序：提示刷新，点了才刷新，回到原来那一页
    await win.locator('[data-place=filter]').click();await tall.locator('.sfd-sheet').waitFor();program='pgr/none.js';await wrap.renew(['story-find.mjs']);await bar.getByRole('button',{name:'刷新'}).waitFor();assert.deepEqual(await kept(),[1,1]);await pc.bringToFront();await pc.locator('.pgr-notice',{hasText:'刷新后才看得到'}).waitFor();await win.bringToFront();
    await Promise.all([win.waitForEvent('load'),bar.getByRole('button',{name:'刷新'}).click()]);await tall.locator('.sfd-sheet').waitFor();assert(await bar.isHidden());
    // 动了工作台自己的程序
    fs.appendFileSync(path.join(runtime,'ui-lab-tray.mjs'),'\n// 改了\n');await wrap.renew(['ui-lab-tray.mjs']);await bar.getByRole('button',{name:'刷新'}).waitFor();
    // 停笔半秒才动手，只动一次
    const {follow}=require('./ui-lab-serve.cjs'),spot=scrap(),heard=[],stop=follow([spot],async names=>{heard.push(names.sort().join())});for(const name of ['a.css','b.mjs','c.txt']){fs.writeFileSync(path.join(spot,name),'1');await win.waitForTimeout(120);}await win.waitForTimeout(900);stop();assert.deepEqual(heard,['a.css,b.mjs']);
    // 框一片交出去：单子上有图、写着交了什么，认出来的几样先收着
    await win.locator('[data-place=search]').click();await win.waitForTimeout(700);await win.getByRole('button',{name:'选元素',exact:true}).click();const o=await win.locator('[data-view=tall] iframe').boundingBox();await win.mouse.move(o.x+15,o.y+o.height*.18);await win.mouse.down();await win.mouse.move(o.x+o.width-15,o.y+o.height*.45,{steps:5});await win.mouse.up();
    const gives=win.locator('.ub-gives');await gives.locator('img').waitFor();await gives.filter({hasText:/会交给 Claude：这张图、你写的话/}).waitFor();assert(await gives.locator('img').evaluate(async e=>{await e.decode();return e.naturalWidth>100}));assert.equal(await win.locator('.ub-split:visible').count(),0);await gives.getByRole('button',{name:/认出了 \d+ 样/}).click();await win.locator('.ub-split:visible').waitFor();
    assert.deepEqual(errors,[]);await context.close();
  }
  // 有会话在等单子时不能没完没了地互相通知；按住右 Ctrl 说话不当成选取
  async function voice(){
    const wrap=require('./ui-lab-serve.cjs').openLab({marks:scrap()});let posts=0;const port=await open(server=>{const own=wrap(server);own.prependListener('request',q=>{if(q.method==='POST')posts++});return own}),here='http://127.0.0.1:'+port,context=await browser.newContext({viewport:{width:1680,height:940}});await steady(context);const win=await context.newPage();win.setDefaultTimeout(9000);
    const waiter=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'ui-lab-marks.cjs'),'wait','--port='+port]);let out='';waiter.stdout.on('data',part=>{out+=part});
    try{
      await win.goto(here+'/__lab?sys=c');const tall=win.frameLocator('[data-view=tall] iframe'),aim=win.locator('.ub-aim');await tall.locator('.sfd-person').first().waitFor();await win.waitForFunction(()=>/Claude 在等/.test(document.querySelector('.ub-marks .ub-told').textContent));
      await win.waitForTimeout(500);posts=0;await win.waitForTimeout(1500);assert(posts<4,'没人动，却一直在互相通知：'+posts);
      const cdp=await context.newCDPSession(win),press=async(right,ms)=>{const key={key:'Control',code:right?'ControlRight':'ControlLeft',windowsVirtualKeyCode:17,location:right?2:1};await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',modifiers:2,...key});for(let i=0;i<ms/40;i++){await win.waitForTimeout(40);await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',modifiers:2,autoRepeat:true,...key})}await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',...key});await win.waitForTimeout(200)},pinned=()=>aim.evaluate(e=>e.hasAttribute('data-pinned'));
      const o=await win.locator('[data-view=tall] iframe').boundingBox(),k=o.width/390;await win.getByRole('button',{name:'选元素',exact:true}).click();await win.mouse.click(o.x+130*k,o.y+230*k);await win.waitForFunction(()=>document.activeElement.matches('.ub-list textarea'));
      await press(true,900);await cdp.send('Input.insertText',{text:'头像再大一点'});assert.equal(await win.locator('.ub-list textarea').inputValue(),'头像再大一点');assert.equal(await pinned(),false,'按住说话把面板固定住了');
      // 焦点在预览里也一样；左边的点一下照旧能固定
      await win.mouse.move(o.x+130*k,o.y+330*k);await win.evaluate(()=>document.querySelector('[data-view=tall] iframe').focus());await press(true,900);assert.equal(await pinned(),false);await press(false,0);await win.waitForFunction(()=>document.querySelector('.ub-aim').hasAttribute('data-pinned'));await press(false,0);await win.waitForFunction(()=>!document.querySelector('.ub-aim').hasAttribute('data-pinned'));
      await win.getByRole('button',{name:/^全部交给 Claude/}).click();for(let i=0;i<40&&!out;i++)await win.waitForTimeout(100);assert.match(out,/头像再大一点/);
    }finally{waiter.kill();await context.close();}
  }
  // 图片一组：四种现成搭配在三种屏幕上张数对、放得下、名字不截断、点得准；圆角没单独调就跟着面板；手机单独调的不动电脑。
  async function pictures(){
    const {LOOKS}=await import('../engine/runtime/ui-lab-tokens.mjs'),shot=(p,name)=>process.env.PGR_TEST_SHOTS&&p.screenshot({path:path.join(process.env.PGR_TEST_SHOTS,name+'.png')});
    await Promise.all([['cols',1440,900],['cols-up',390,844],['cols-flat',844,390]].map(async([id,width,height])=>{
      const phone=id!=='cols',context=await browser.newContext({viewport:{width,height},isMobile:phone,hasTouch:phone}),errors=[];await steady(context,'even');const p=await context.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'/?lab');await p.waitForTimeout(1200);const f=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();
      const press=name=>f.evaluate(name=>[...document.querySelectorAll('.ul-tune button')].find(b=>b.textContent===name).click(),name),pull=(name,v)=>f.evaluate(([name,v])=>{const e=document.querySelector('.ul-tune input[type=range][aria-label="'+name+'"]');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},[name,v]),on=()=>f.evaluate(()=>[...document.querySelectorAll('[aria-label="现成的搭配"] button[aria-pressed=true]')].map(b=>b.textContent).join()),kept=()=>f.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned')),corner=()=>f.locator('.sfd-place').first().evaluate(e=>{const own=getComputedStyle(e).borderTopLeftRadius;return own==='0px'?getComputedStyle(e.querySelector('.sfd-pic')).borderTopLeftRadius:own});
      await f.locator('.lt-search-open:visible').first().click();await f.locator('.sfd-place').first().waitFor();assert.equal(await on(),'','细线的字压在图上，不是哪一种现成的');assert.equal(await kept(),'');
      for(const [name,look] of Object.entries(LOOKS)){
        await press(name);assert.equal(await on(),name);await f.evaluate(()=>{testSets.disabled=true}); // 放不放得下，要看正式的数
        {
          const now=await f.evaluate(()=>{const list=document.querySelector('.sfd-places'),tiles=[...list.querySelectorAll('.sfd-place')],top=tiles[0].getBoundingClientRect().top,scroll=document.querySelector('.sfd-scroll');return {across:tiles.filter(e=>Math.abs(e.getBoundingClientRect().top-top)<2).length,low:Math.min(...tiles.map(e=>e.getBoundingClientRect().height)),cut:tiles.filter(e=>{const b=e.querySelector('b'),r=b.getBoundingClientRect(),o=e.getBoundingClientRect();return b.scrollWidth>b.clientWidth+1||r.bottom>o.bottom+1||r.right>o.right+1}).length,over:scroll.scrollWidth-scroll.clientWidth}}),many=await f.evaluate(id=>Number(getComputedStyle(document.documentElement).getPropertyValue('--u-'+id)),id);if(name!=='一张张卡片')assert.equal(many,look[id],name+' 没用上'); // 头一种就是没动过，用原来的
          assert.equal(now.across,many,[name,id].join(' '));assert(now.low>=44&&!now.cut&&now.over<=0,[name,id,JSON.stringify(now)].join(' '));
        }
        await f.evaluate(()=>{testSets.disabled=false});await shot(p,'pictures-'+id+'-'+Object.keys(LOOKS).indexOf(name));
      }
      await press('一张张卡片');assert.equal((await kept()).split('\n').at(-1),'细线 c: cap=c','只差字放在哪');
      // 图片大小一档一档选，只动这一种屏幕
      const wide=()=>f.locator('.sfd-place').first().evaluate(e=>e.getBoundingClientRect().width),step=many=>f.evaluate(at=>document.querySelector('[data-step="'+at+'"]').click(),id+'-'+many),sizes=[];
      for(const many of Object.keys((await import('../engine/runtime/ui-lab-tokens.mjs')).TOKENS[id].steps)){await step(many);sizes.push(await wide());assert.equal(await f.evaluate(()=>document.querySelector('.sfd-scroll').scrollWidth>document.querySelector('.sfd-scroll').clientWidth),false);}
      assert(sizes.every((w,i)=>!i||w<sizes[i-1]-8),'每一档要看得出大小 '+sizes);assert.match(await kept(),new RegExp(id+'=\\d'));await press('一张张卡片');
      assert.equal(await corner(),'15px');await pull('面板圆角',8);assert.equal(await corner(),'6px');if(phone){await pull('手机上，面板圆角',28);assert.equal(await corner(),'21px');}
      await pull('图的圆角',4);assert.equal(await corner(),'4px');await pull('手机上，图的圆角',10);assert.equal(await corner(),phone?'10px':'4px');
      const own=await kept();await p.reload();await p.waitForTimeout(800);const again=p.frames().find(f=>f!==p.mainFrame()&&f.url().startsWith(url))||p.mainFrame();assert.equal(await again.evaluate(()=>localStorage.getItem('pgr-ui-lab-tuned')),own);
      assert.deepEqual(errors,[]);await context.close();
    }));
  }
  // 在别的窗口的卡片上点常用句交出去时，小窗口的输入框还空着、停着光标：点到别处不能拿空的盖掉写好的字
  async function kept(){
    const {context,win,errors,f,spot,all}=await lab3(),post=task=>win.evaluate(task=>fetch('/__lab/marks',{method:'POST',body:JSON.stringify(task)}).then(r=>r.status),task),box=win.locator('.ub-list textarea').first(),leave=()=>win.locator('.ub-marks h3').click(),now=async()=>{await win.waitForTimeout(700);const [mark]=await all();return [mark.note,mark.state]};
    await win.getByRole('button',{name:'选元素',exact:true}).click();await win.mouse.click(...await spot('tall',f('tall').locator('.sfd-person:visible').nth(1)));await win.waitForFunction(()=>document.activeElement.matches('.ub-list textarea'));const [{id}]=await all();
    await post({op:'send',id,note:'和旁边统一'});await win.waitForTimeout(300);assert.equal(await box.inputValue(),'和旁边统一');await leave();assert.deepEqual(await now(),['和旁边统一','sent']);
    // 真打了字的照样存；打到一半别处来了新的，打的这份不能丢
    await box.fill('圆一点');await leave();assert.deepEqual(await now(),['圆一点','new']);await box.click();await box.press('End');await win.keyboard.type('，再大');await post({op:'play',id});await win.keyboard.type('一号');await leave();assert.deepEqual(await now(),['圆一点，再大一号','new']);
    // 正打着字，预览翻到搜索：那边的搜索框不能把光标接走；自己点进预览的照样进去
    await win.getByRole('button',{name:'选元素',exact:true}).click();await win.locator('.ul-lab:not([data-marking])').waitFor({state:'attached'});await win.locator('[data-to=set]').click();await win.locator('[data-place=home]').click();await f('tall').locator('.sfd-box').waitFor({state:'hidden'});const hunt=win.getByLabel('找一个设置'),long='1234567890'.repeat(4);await win.mouse.move(840,20);await hunt.click();await win.evaluate(()=>document.querySelector('[data-place=search]').click());for(const one of long){await win.keyboard.type(one);await win.waitForTimeout(40);}await f('tall').locator('.sfd-box').waitFor();assert.equal(await hunt.inputValue(),long);
    await win.mouse.click(...await spot('tall',f('tall').locator('.sfd-input')));await win.keyboard.type('露西亚');await win.waitForFunction(()=>document.activeElement.localName==='iframe');assert.equal(await f('tall').locator('.sfd-input').inputValue(),'露西亚');
    assert.deepEqual(errors,[]);await context.close();
  }
  // 小说页底栏：和顶栏的键圆角、斜切、高矮一样；听小说、查找、排版、夜间只留图标，都有名字和说明；放得下、不折行、两边的空一样宽；夜间和听书开着看得出来。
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
  const RUNS={dock,pc:()=>size('pc'),upright:()=>size('upright'),sideways:()=>size('sideways'),kits,finds,mixes,live,marks,parts,table,terms,stacks,idle,windows,tune,desk3,words,maps,moves,phone,pictures,picks,shots,lights,reach,together,walk,finals,gallery,apart,fresh,voice,kept},only=process.env.PGR_TEST_ONLY?.split(','),queue=Object.entries(RUNS).filter(([name])=>!only||only.includes(name));
  await Promise.all([1,2].map(async()=>{for(let next;next=queue.shift();)await next[1]().then(()=>console.log('ok',next[0]),e=>{process.exitCode=1;console.error('FAIL',next[0],e.message.slice(0,1500),e.stack.match(/test-ui-lab.cjs:\d+:\d+/g)?.slice(0,3).join(' '))});}));
  await browser.close();for(const server of servers){server.closeAllConnections();server.close();}for(const dir of scraps)fs.rmSync(dir,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exit(1)});
