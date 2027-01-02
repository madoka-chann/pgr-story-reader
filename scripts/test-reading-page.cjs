// node scripts/test-reading-page.cjs
// 阅读页：小说正文的样子、选回应、听书、沉浸式的回顾和几项小改动。
// PGR_TEST_ONLY=book,review,voice,answers,listen,small,feedback,keep,onward,battle 只跑一部分。
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {plain}=require('./test-phone.cjs');
const {resolveRelease}=require('./release.cjs');
const {openRelease}=require('./site-server.cjs');
const {buildReader}=require('./assemble.cjs');
let url,browser;

async function visit({width=1440,height=810,touch=false}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch}),p=await context.newPage(),errors=[];
  await plain(p);
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,300)));
  const open=async address=>{
    await p.goto(url+address);
    await p.locator('.sr-page').waitFor();
    await p.waitForFunction(()=>document.body.dataset.pgrView==='reader');
  };
  // 版面不能比屏幕宽。
  const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'页面比屏幕宽');
  const close=async()=>{await context.close();assert.deepEqual(errors,[]);};
  return {p,open,fits,close};
}
// 阅读选项里先点到要用的那一类。
const part=(p,name)=>p.locator('.so-tabs').getByRole('button',{name,exact:true}).click();
const NOVEL='/movie/ZX00101BA?mode=novel',STAGE='/movie/HD04901BA?mode=theater&line=a146';
const SCREENS=[{},{width:844,height:390,touch:true}],BOOKS=[...SCREENS,{width:390,height:844,touch:true}];
const bottom=p=>p.locator('.sr-book-scroll').evaluate(async area=>{for(let i=0;i<3;i++){area.scrollTop=area.scrollHeight;await new Promise(requestAnimationFrame);}});

// 小说正文的样子：在排版里选，马上换，刷新还在；换回“文字”以后什么都不剩。
async function book(){
  await Promise.all(BOOKS.map(async screen=>{
    const v=await visit(screen),{p}=v;
    const choose=async name=>{
      await p.locator('button[aria-label="字号与纸色"]').click();await p.locator('.sr-drawer').waitFor();await part(p,'画面');const key=p.locator('.so-pick').getByRole('button',{name,exact:true});await key.click();
      assert.equal(await key.getAttribute('aria-pressed'),'true');await p.keyboard.press('Escape');await p.locator('.sr-drawer').waitFor({state:'detached'});
    };
    for(const [look,name] of [['picture','沉浸'],['chat','对话']]){
      await v.open('/movie/ZX07125EA?mode=novel');await choose(name);await p.locator(`.sr-paper[data-look=${look}]`).waitFor();
      await p.reload();await p.locator(`.sr-paper[data-look=${look}]`).waitFor();await v.fits();
      if(look==='chat'){
        assert.ok(await p.locator('[data-talk=them] .sb-face img').count());
        assert.ok(!(await p.locator('[data-talk=them] > p').first().innerText()).startsWith('“'));
      }else{
        const box=await p.locator('.sb-picture .pgr-scene-layers').boundingBox();
        assert.ok(box.width>=screen.width*.45||box.width>600,'画面太小');
        await p.waitForFunction(()=>[...document.querySelectorAll('.sb-picture img')].some(image=>image.naturalWidth>0));
      }
      // 往下读，进度照常往前走。
      const first=await p.locator('.sr-page').getAttribute('data-reading-line');
      await p.locator('.sr-book-scroll').evaluate(area=>area.scrollBy(0,area.clientHeight));
      await p.waitForFunction(line=>document.querySelector('.sr-page').dataset.readingLine!==line,first);
    }
    await choose('文字');assert.equal(await p.locator('.sb-picture,[data-look],[data-talk]').count(),0);
    await v.close();
  }));
}

// 沉浸式的回顾：打开是官方样子的台词，右上角换成画面；两边来回换，各自停在对得上的地方。
async function review(){
  await Promise.all(SCREENS.map(async screen=>{
    const v=await visit(screen),{p}=v,press=(name,within=p)=>{const key=within.getByRole('button',{name,exact:true});return screen.touch?key.tap():key.click();};
    const show=async()=>{await p.waitForTimeout(500);if(screen.touch)await p.locator('#story-reader button[title=回顾]').tap();else await p.keyboard.press('r');await p.locator('.rv').waitFor();};
    const gone=()=>p.locator('.rv').waitFor({state:'detached'}),on=name=>p.locator('.rv-pane[data-on]:has(.rv-'+name+')').waitFor(),list=p.locator('.rv-list');
    // 小图长成大图、左右淡入淡出，都等走完再量。
    const rest=()=>p.waitForFunction(()=>document.querySelector('.rv').getAnimations({subtree:true}).every(a=>a.playState!=='running'||a.effect.getComputedTiming().iterations===Infinity));
    await v.open(STAGE);await show();await v.fits();
    // 打开就在最底下；还没选的那一题不列；最新一句是客户端的橙色；词条能点开。
    assert.ok(await list.evaluate(area=>area.scrollHeight-area.clientHeight-area.scrollTop<4));
    const last=list.locator('.rv-row').last();
    assert.ok(!(await last.innerText()).includes('请选择回应'));assert.equal(await last.getAttribute('aria-current'),'step');
    assert.equal(await last.evaluate(row=>getComputedStyle(row).color),'rgb(255, 143, 117)');
    const term=p.locator('.rv-term').first();await term.waitFor();
    assert.equal(await term.evaluate(node=>getComputedStyle(node).color),'rgb(52, 175, 248)');
    await term.click();await p.locator('.rv-tip p').waitFor();await press('知道了');
    await press('查找已读台词');await p.getByLabel('查找已读人名或台词').fill('科任托斯');assert.ok(await list.locator('.rv-row').count()<6);await v.fits();await press('收起查找');
    // 滚到中间再换：墙上停在那一段的画面；换回来台词没动。
    await list.evaluate(area=>{area.scrollTop=area.scrollHeight*.4;});const at=await list.evaluate(area=>area.scrollTop);
    const views=p.getByRole('group',{name:'回顾的样子'});
    await press('画面',views);await on('wall');const all=await p.locator('.rv-wall button').count();assert.ok(all>2);await v.fits();
    await press('台词',views);await on('list');assert.equal(await list.evaluate(area=>area.scrollTop),at,'台词还在原来的地方');
    await press('画面',views);await on('wall');
    await p.locator('.rv-wall button').nth(1).click();await on('scene');await rest();await v.fits();
    const shot=await p.locator('.rv-shot > div').boundingBox();assert.ok(Math.abs(shot.width/shot.height-16/9)<.05&&shot.width>screen.width*.4||shot.width>560,'画面太小');
    const nav=await p.locator('.rv-shot nav').boundingBox();assert.ok(nav.y+nav.height<=(screen.height||810),'换画面的按键露在外面');
    await press('下一幅');const first=await p.locator('.rv-words .rv-row').first().getAttribute('data-line');
    await press('台词',views);await on('list');await p.waitForTimeout(100);
    const place=await list.locator(`[data-line="${first}"]`).evaluate(row=>{const box=row.getBoundingClientRect(),area=row.parentElement.getBoundingClientRect();return box.bottom>area.top&&box.top<area.bottom;});assert.ok(place,'换回台词要停在那幅画面的第一句');
    await press('画面',views);await on('wall');assert.equal(await p.locator('.rv-wall button').count(),all);
    // 收起来的那几层，键盘走不到。
    if(!screen.touch)for(let i=0;i<8;i++){await p.keyboard.press('Tab');assert.ok(await p.evaluate(()=>!!document.activeElement.closest('.rv')&&!document.activeElement.closest('[inert]')));}
    if(screen.touch)await press('关闭回顾');else await p.keyboard.press('Escape');
    await gone();
    if(!screen.touch){
      await show();
      const row=list.locator('.rv-row').nth(-4),line=await row.getAttribute('data-line');
      await row.hover();await row.getByRole('button',{name:/从这里继续|回到回应/}).click();await gone();
      assert.equal(await p.evaluate(()=>PGRLocal.scene('HD04901BA').then(scene=>scene.lines.findIndex(item=>item.id===document.querySelector('.sr-page').dataset.readingLine))),Number(line));
    }
    await v.close();
  }));
}

async function voice(){
  const v=await visit(),{p}=v;
  await v.open(STAGE);await p.waitForTimeout(600);await p.keyboard.press('r');
  const button=p.locator('.rv-list button.rv-voice').last();await button.waitFor();
  assert.equal(await p.locator('.rv button.rv-voice[data-state]').count(),0,'打开时不该自己出声');
  await button.click();await p.locator('.rv button.rv-voice[data-state=playing]').waitFor();
  await button.click();await p.locator('.rv button.rv-voice[data-state=paused]').waitFor();
  await v.close();
}

// 小说里的回应：选之前是几张靠右的小卡片；选了以后选中的在上，没选的缩小排在下面，都还能点。
// 正文从原来的位置滑到对应的回话，不跳；换一句时，原来的字淡出，新的字显出来。
async function answers(){
  await Promise.all(BOOKS.map(async screen=>{
    const v=await visit(screen),{p}=v;
    await v.open(NOVEL);await bottom(p);
    const waiting=p.locator('.sr-answers:not([data-answered]) .sr-answer'),group=p.locator('.sr-answers').first();await waiting.first().waitFor();
    const places=()=>group.locator('.sr-answer').evaluateAll(all=>all.map(card=>({text:card.innerText.trim(),x:card.offsetLeft+card.offsetWidth,y:card.offsetTop,size:parseFloat(getComputedStyle(card).fontSize),icon:!!card.querySelector('svg'),tall:card.offsetHeight})).sort((a,b)=>a.y-b.y));
    const level=all=>Math.max(...all.map(card=>card.x))-Math.min(...all.map(card=>card.x))<=1;
    // 字体载入后正文会变短一点，排好了再点。
    await p.evaluate(async()=>{await document.fonts.ready;const area=document.querySelector('.sr-book-scroll');for(let same=0,was=0;same<30;){await new Promise(requestAnimationFrame);same=area.scrollHeight===was?same+1:0;was=area.scrollHeight;}});await bottom(p);
    const words=(await waiting.allInnerTexts()).map(text=>text.trim()),cards=await places();
    assert.deepEqual(cards.map(card=>card.text),words,'从上到下一句一行');assert.ok(level(cards),'都靠右');
    assert.ok(cards.every(card=>!card.icon&&card.tall>=44));assert.equal((await group.innerText()).split('\n').filter(Boolean).length,words.length,'只有几句回应，没有别的提示');
    const settle=async pick=>{
      const where=p.locator('.sr-book-choice').first();
      await p.evaluate(()=>{const area=document.querySelector('.sr-book-scroll'),seen=window.__seen=[];window.__ghost=0;window.__fresh=0;
        const step=()=>{seen.push(Math.round(area.scrollTop));window.__ghost+=document.querySelectorAll('.sr-book-ghost [data-row]').length;window.__fresh+=[...area.querySelectorAll('[data-row]')].filter(row=>row.getAnimations().some(a=>a.id==='fresh')).length;if(seen.length<400)requestAnimationFrame(step);};document.addEventListener('click',()=>requestAnimationFrame(step),{capture:true,once:true});});
      await pick.click();
      await p.locator('[data-row][data-answered]').first().waitFor();
      await p.waitForFunction(()=>{const seen=window.__seen;return seen.length>=400||seen.length>60&&new Set(seen.slice(-25)).size===1;});
      const got=await where.evaluate(row=>{
        const area=document.querySelector('.sr-book-scroll').getBoundingClientRect(),bar=document.querySelector('.sr-bar').getBoundingClientRect(),reply=row.nextElementSibling.querySelector('p').getBoundingClientRect(),box=row.getBoundingClientRect();
        return {chosen:[...row.querySelectorAll('.sr-answer[aria-pressed=true]')].map(b=>b.innerText.trim()),lit:row.nextElementSibling.hasAttribute('data-answered'),reply:row.nextElementSibling.innerText,seen:[...new Set(window.__seen)],ghost:window.__ghost,fresh:window.__fresh,left:document.querySelectorAll('.sr-book-ghost').length,
          inside:box.top>=bar.bottom-1&&reply.bottom<=area.bottom+1,place:[box.top,reply.top,reply.bottom,area.bottom,bar.bottom].map(Math.round)};
      });
      assert.ok(got.lit,'对应的回话要亮一下');assert.ok(got.inside,screen.width+' 选项和回话要在同一屏：'+got.place);
      assert.ok(got.fresh>0,'新的字要显出来');assert.equal(got.left,0,'淡出的那份要收走');
      const after=await places();
      assert.deepEqual(after.map(card=>card.text).sort(),[...words].sort(),'几句都留着');assert.equal(after[0].text,got.chosen[0],'选中的在最上面');
      assert.ok(level(after),'都靠右');assert.ok(!after[0].icon&&after.slice(1).every(card=>card.icon&&card.size<after[0].size),'没选的字小一些，带一个转圈的符号');
      return got;
    };
    const first=await settle(waiting.first());assert.deepEqual(first.chosen,[words[0]]);
    const far=first.seen.at(-1)-first.seen[0],most=Math.max(...first.seen.slice(1).map((at,i)=>Math.abs(at-first.seen[i])));
    if(Math.abs(far)>40)assert.ok(first.seen.length>5,'要一路滑过去：'+first.seen);
    else assert.ok(screen.touch,'电脑上应该要滑：'+first.seen);
    assert.ok(first.seen.every((at,i)=>!i||(at-first.seen[i-1])*far>=0),'滑的时候不能来回跳：'+first.seen);
    if(Math.abs(far)>40)assert.ok(most<Math.abs(far)*.6,'中间不能猛跳一下：'+first.seen);
    await v.fits();
    const second=await settle(group.locator('.sr-answer').nth(1));
    // 还在滑的时候点下一处的回应，点哪句就是哪句，字不能从手指底下跳走。
    const group2=p.locator('.sr-answers').nth(1);
    if(!screen.touch){
      await bottom(p);await group.locator('.sr-answer').nth(0).evaluate(card=>card.click());await p.waitForTimeout(120);
      const held=await p.evaluate(async()=>{const area=document.querySelector('.sr-book-scroll'),at=area.scrollTop;area.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await new Promise(done=>setTimeout(done,150));return [at,area.scrollTop];});
      assert.ok(Math.abs(held[0]-held[1])<=1,'按下去时正文跳了：'+held);await group2.waitFor();
    }
    assert.deepEqual(second.chosen,[words[1]],'点另一句就改选它');assert.notEqual(second.reply,first.reply);assert.ok(second.ghost>0,'原来的字要淡出去，不能一下没了');
    await v.close();
  }));
}

// 听书：碰到回应自己选第一句，反复问的挨个问完再往下；旁白一定念，设置里关不掉。
async function listen(){
  const v=await visit(),{p}=v;await v.open(NOVEL);
  await p.evaluate(()=>localStorage.setItem('pgr:story:v1:mix','{"narration":false}'));
  await v.open(NOVEL);const words=(await p.locator('.sr-answer').allInnerTexts()).map(text=>text.trim());
  await p.locator('.sr-book-controls .sr-listen').click();const player=p.locator('.sr-listener'),on=player.getByRole('button',{name:'下一句'});await player.waitFor();
  assert.equal(await player.getByRole('button',{name:/旁白/}).count(),0,'听书时旁白没有开关');
  // 一直按“下一句”，碰到回应时不按，等它自己选。
  const picks=()=>p.locator('.sr-answer[aria-pressed=true]').allInnerTexts();
  for(let i=0;i<60&&(await picks()).length<3;i++){
    if(await p.locator('.sr-listener-details span',{hasText:'自动选择回应'}).count()){const n=(await picks()).length;await p.waitForFunction(n=>document.querySelectorAll('.sr-answer[aria-pressed=true]').length>n,n);continue;}
    await on.click();
  }
  assert.deepEqual((await picks()).slice(0,3).map(text=>text.trim()),words,'从第一句开始，挨个问完');
  await p.locator('.sr-gear').click();await p.locator('.sr-drawer').waitFor();
  if(await p.locator('.so').count()===0)await p.getByRole('button',{name:'声音设置'}).click();
  await part(p,'声音');
  const told=p.getByRole('switch',{name:'AI 旁白'});await told.waitFor();
  assert.equal(await told.getAttribute('aria-checked'),'true');assert.ok(await told.isDisabled(),'听书时旁白关不掉');
  await v.close();
}

// 还要读多久、插图连着翻、上次读到这里、听书时正在念的那句在中间并能定时停。
async function small(){
  await Promise.all(BOOKS.map(async screen=>{
    const v=await visit(screen),{p}=v;
    await v.open('/movie/ZX00101BA?mode=novel');
    assert.match(await p.locator('.sr-part em').innerText(),/^约 \d+ 分钟$|^快读完了$/);assert.equal(await p.locator('.sr-left').count(),0,'第一次来没有这条线');
    await p.locator('button[aria-label="字号与纸色"]').click();await p.locator('.sr-drawer').waitFor();await part(p,'画面');await p.locator('.sr-drawer').getByText('显示插图',{exact:true}).click();await p.keyboard.press('Escape');await p.locator('.sr-drawer').waitFor({state:'detached'});
    await p.locator('.sr-inline-art').first().click();await p.locator('.sr-gallery img').waitFor();
    const src=()=>p.locator('.sr-gallery img').getAttribute('src'),next=p.getByRole('button',{name:'下一张插图'});
    if(await next.count()){
      const first=await src();await next.click();assert.notEqual(await src(),first);
      await p.keyboard.press('ArrowLeft');assert.equal(await src(),first);assert.equal(await p.getByRole('button',{name:'上一张插图'}).count(),0);
    }
    await v.fits();await p.keyboard.press('Escape');await p.locator('.sr-gallery').waitFor({state:'detached'});
    await v.open('/movie/ZX07125EA?mode=novel&line=a125');await p.waitForTimeout(600);
    await v.open('/movie/ZX07125EA?mode=novel');assert.equal(await p.locator('.sr-left').innerText(),'上次读到这里');
    await p.locator('.sr-book-controls .sr-listen').click();await p.locator('.sr-paper[data-listening]').waitFor();
    await p.getByLabel('定时停').selectOption('15');await v.fits();
    assert.equal(await p.locator('.sr-float-full').count(),0,'小说里不再浮着全屏按钮');
    const middle=await p.locator('[data-row][aria-current]').evaluate(row=>{const box=row.getBoundingClientRect(),area=row.closest('.sr-book-scroll').getBoundingClientRect();return (box.top+box.height/2-area.top)/area.height;});
    assert.ok(middle>.2&&middle<.75,'正在念的那句不在中间：'+middle);
    await v.close();
  }));
}

// 反馈窗口：从输入框里拖选文字，在窗口外面松手，窗口和写好的字都还在；点外面才关。
async function feedback(){
  const v=await visit(),{p}=v;await v.open(NOVEL);
  await p.locator('.sr-gear').click();await p.locator('.sr-drawer').waitFor();await part(p,'声音');await p.locator('.sr-drawer').getByRole('button',{name:/BUG反馈/}).click();
  const box=p.locator('dialog.sr-feedback'),note=box.locator('.sfb-note');await note.fill('这一句的配音对不上');
  const at=await note.boundingBox(),edge=await box.boundingBox();
  await p.mouse.move(at.x+60,at.y+16);await p.mouse.down();await p.mouse.move(edge.x-40,at.y+16,{steps:5});await p.mouse.up();await p.waitForTimeout(200);
  assert.equal(await box.count(),1,'拖选文字不关窗口');assert.equal(await note.inputValue(),'这一句的配音对不上');
  await p.mouse.click(edge.x-40,at.y+16);await box.waitFor({state:'detached'});
  await v.close();
}

async function keep(){
  const v=await visit(),{p}=v;await v.open(NOVEL);
  await p.locator('[data-row] > p').first().evaluate(line=>{const range=document.createRange();range.selectNodeContents(line);const chosen=getSelection();chosen.removeAllRanges();chosen.addRange(range);});
  await p.getByRole('button',{name:'存成图片'}).click();
  const save=p.getByRole('button',{name:'保存到本机'});await p.locator('.sr-keep button:enabled').waitFor();
  const got=p.waitForEvent('download');await save.click();assert.match((await got).suggestedFilename(),/\.png$/);
  await v.close();
}

// 从上一节接到下一节：没读过的从头，读到一半的接着读，读完的也从头，读完的记录还在。
async function onward(){
  await Promise.all(['novel','theater'].map(async mode=>{
    const v=await visit(),{p}=v,A='ZX00101BA',B='ZX00101EA',at=()=>p.evaluate(()=>[location.pathname.split('/').pop(),document.querySelector('.sr-page')?.dataset.readingLine]);
    const open=(movie,line)=>v.open('/movie/'+movie+'?mode='+mode+'&line='+line),on=(movie,line)=>p.waitForFunction(([movie,line])=>location.pathname.endsWith('/'+movie)&&(!line||document.querySelector('.sr-page')?.dataset.readingLine===line),[movie,line]);
    // 翻句的键有时只把字补全，所以翻到为止。
    const press=async done=>{for(let i=0;i<20&&!await done();i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(350);}};
    const next=async()=>{await open(A,'a139');if(mode==='theater')await press(async()=>(await at())[0]===B);else await p.locator('.sr-next').click();await on(B);};
    const ended=()=>p.evaluate(()=>{const {pos}=JSON.parse(Object.values(localStorage).find(text=>text.includes('"pos"')));return Object.values(pos).filter(one=>one.readToEnd).length;});
    await next();await on(B,'a4');
    await open(B,'a41');await next();await on(B,'a41');
    await open(B,await p.evaluate(async movie=>PGRIntegration.playbackScene(await PGRLocal.scene(movie)).lines.at(-3).id,B));
    if(mode==='theater')await press(async()=>(await at())[1]==='a88');else{await p.mouse.move(600,400);for(let i=0;i<20&&(await at())[1]!=='a88';i++){await p.mouse.wheel(0,600);await p.waitForTimeout(150);}}
    await on(B,'a88');await p.waitForTimeout(300);const before=await ended();
    await next();await on(B,'a4');assert.ok(await ended()>=before&&before>=2,'读完的记录不能丢');
    await v.close();
  }));
}

// 战斗台词：每一关只放一次，有战前放战前末尾，只有战后放战后开头；播放键不带框、点得到，也不撑高那一行。
async function battle(){
  await Promise.all(BOOKS.map(async screen=>{
    const v=await visit(screen),{p}=v;await v.open('/movie/ZX04103BA?mode=novel&line=a118');
    if(screen===BOOKS[0])assert.deepEqual(await p.evaluate(()=>{
      const {stages,movies}=PGRBattleDialogue,wrong=[];
      for(const stage of Object.values(stages))if(stage.mode==='records'){
        const homes=Object.keys(movies).filter(movie=>movies[movie].includes(stage.stageId)).flatMap(movie=>['start','end'].filter(place=>{const host=document.createElement('div');PGRBattleReader.recordsForMovie(host,movie,'zh',undefined,place);return [...host.children].some(e=>e.dataset.battleStage===String(stage.stageId));}));
        if((stage.before?.length||stage.after?.length)&&homes.join()!==(stage.before?.length?'end':'start'))wrong.push([stage.stageId,homes]);
      }
      return wrong;
    }),[]);
    const box=p.locator('.sr-battle .battle-records');assert.equal(await box.count(),1);assert.equal(await box.locator('article').count(),0,'默认收起');
    assert.ok(await p.evaluate(()=>{const top=q=>document.querySelector(q).getBoundingClientRect().top;return top('.sr-battle')<top('.sr-ending');}),'排在本节回顾前面');
    await box.locator('summary').click();const key=box.locator('.battle-voice-play').first();await key.scrollIntoViewIfNeeded();
    const size=await key.boundingBox(),rows=await box.locator('article').evaluateAll(list=>Math.min(...list.map(e=>e.offsetHeight)));
    assert.ok(size.width>=44&&size.height>=44);assert.equal(await key.evaluate(e=>e.closest('article').offsetHeight),rows,'有播放键的一行不更高');
    assert.equal(await key.evaluate(e=>getComputedStyle(e).borderTopWidth),'0px');await key.click();
    await p.waitForFunction(()=>document.querySelector('.battle-voice-play').getAttribute('aria-pressed')==='true');await v.fits();
    await v.open('/movie/ZX04103EA?mode=novel');assert.equal(await p.locator('.battle-records').count(),0,'战后不再放一次');
    await v.open('/movie/ZX03918EA?mode=novel');assert.equal(await p.locator('.sr-book > .sr-battle .battle-records').count(),1);
    await v.close();
  }));
}

(async()=>{
  const release=process.env.PGR_TEST_RELEASE||resolveRelease(),active=await openRelease(release,await buildReader()),server=active.server();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:'msedge',args:['--mute-audio']});
  try{
    const only=process.env.PGR_TEST_ONLY?.split(','),queue=[review,answers,listen,book,small,feedback,voice,keep,onward,battle].filter(run=>!only||only.includes(run.name));
    await Promise.all([1,2].map(async()=>{
      for(let run;run=queue.shift();)try{await run();console.log('ok',run.name);}
      catch(e){process.exitCode=1;console.error('FAIL',run.name,String(e.message||e).slice(0,500),String(e.stack).match(/test-reading-page\.cjs:\d+/g)?.slice(0,3).join(' '));}
    }));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
