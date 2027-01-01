// node scripts/test-voice-languages.cjs
// 配音语言：录音对得上目录；选了以后真的放那种语言，没录的句子放中文；刷新记得；影片跟着选；没有安装时不出现这一项。
// 看的是播放器放了哪个文件，不是真人听。资源没有安装时跳过。
const assert=require('node:assert/strict'),{once}=require('node:events'),{createHash}=require('node:crypto');
const {openVoiceLanguages}=require('./voice-languages.cjs'),{openRelease}=require('./site-server.cjs'),{resolveRelease}=require('./release.cjs');
const {buildReader}=require('./assemble.cjs'),{plain,soundNames}=require('./test-phone.cjs');
const FIELD={301:18,304:5,310:3,708:4};

async function main(){
  const pack=await openVoiceLanguages();
  if(!pack.files.length)return console.log('SKIP 没有安装其他语言的配音');
  const reader=await buildReader(),servers=[];
  async function serve(){
    const server=(await openRelease(resolveRelease(),reader)).server().listen(0,'127.0.0.1');
    await once(server,'listening');servers.push(server);return 'http://127.0.0.1:'+server.address().port;
  }
  const base=await serve();process.env.PGR_VOICE_LANGUAGES='off';const bare=await serve();delete process.env.PGR_VOICE_LANGUAGES;
  const {chromium,devices}=require('playwright');
  const browser=await chromium.launch({channel:process.env.PGR_TEST_BROWSER||'msedge',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
  try{
    for(const lang of ['ja','en']){
      const {file}=Object.values(pack.voices).find(clips=>clips[lang])[lang],answer=await fetch(base+'/'+file),body=Buffer.from(await answer.arrayBuffer());
      assert.equal(answer.status,200);assert.equal(answer.headers.get('content-type'),'audio/mp4');
      assert.equal(createHash('sha256').update(body).digest('hex').slice(0,24),file.slice(-28,-4));
    }
    assert.equal((await fetch(base+'/voice-languages/'+'0'.repeat(24)+'.m4a')).status,404);

    async function visit(address,options={}){
      const context=await browser.newContext(options),p=await context.newPage(),errors=[];
      p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));await plain(p);await soundNames(p);
      await p.addInitScript(()=>{const all=window.played=[],play=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){const src=soundName(this.src);if(!all.includes(src))all.push(src);return play.call(this)}});
      await p.goto(address);
      const plays=file=>p.waitForFunction(file=>played.some(src=>src.endsWith('/'+file)),file).catch(()=>assert.fail('没有放 '+file));
      const options_=async()=>{await p.locator('.vn-client-actions button[title="设置"]:visible,.sr-gear:visible').click();await p.locator('.so-tabs').getByRole('button',{name:'声音',exact:true}).click()};
      const pick=async name=>{await options_();await p.getByRole('group',{name:'配音语言'}).getByRole('button',{name,exact:true}).click();
        const note=await p.locator('.so-row',{hasText:'配音语言'}).locator('small').innerText();await p.locator('.sr-drawer header button:visible').first().click();return note};
      return {p,plays,pick,options:options_,done:async()=>{await context.close();assert.deepEqual(errors,[])}};
    }
    // 一节里找一句有这种语言的，和一句游戏只录了中文的。
    async function lines(movie){
      const scene=await (await fetch(base+'/api/v1/movies/'+movie)).json(),assets=await (await fetch(base+'/api/v1/scene-assets/'+movie)).json();
      return scene.nodes.flatMap(node=>{const id=node.params?.[FIELD[node.type]],record=node.line!=null&&!scene.lines[node.line].choices&&assets.audio.voices[id];
        return record?[{line:scene.lines[node.line].id,record}]:[]});
    }
    const dubbed=(await lines('HG16807EA')).filter(l=>l.record.dubs?.en&&l.record.dubs.ja);
    assert.ok(dubbed.length>3);
    const at=(movie,line,mode='immersive')=>base+'/movie/'+movie+'?line='+line+'&mode='+mode;
    for(const [label,options] of [['电脑',{viewport:{width:1280,height:760}}],['手机横屏',(({defaultBrowserType,...rest})=>rest)(devices['iPhone 14 landscape'])]]){
      const [one,two]=dubbed,v=await visit(at('HG16807EA',one.line),options);
      await v.plays(one.record.file);
      assert.match(await v.pick('英文'),/这一节有 \d+ 句/);await v.plays(one.record.dubs.en.file);
      await v.p.reload();await v.plays(one.record.dubs.en.file);
      await v.pick('日文');await v.plays(one.record.dubs.ja.file);
      await v.p.goto(at('HG16807EA',two.line));await v.plays(two.record.dubs.ja.file);
      await v.pick('中文');await v.plays(two.record.file);await v.done();
      console.log('PASS',label,'中、英、日来回换，刷新记得');
    }
    // 没另选时跟着第一语言；自己选过的以选的为准，选回来又跟着走。
    const [one]=dubbed,r=await visit(at('HG16807EA',one.line)+'&lang=en',{viewport:{width:1280,height:760}});
    await r.plays(one.record.dubs.en.file);
    await r.done();
    for(const [lang,file] of [['ja',one.record.dubs.ja.file],['ko',one.record.file],['tw',one.record.file]]){
      const w=await visit(at('HG16807EA',one.line)+'&lang='+lang);await w.plays(file);await w.done();
    }
    console.log('PASS 打开时配音跟着第一语言：英、日、韩、繁');
    // 换第一语言会重开页面，界面的字也变了，所以按那种语言的字来找。
    const words=require('./interface-words.cjs').tables(),w=await visit(at('HG16807EA',one.line)),{p}=w;await w.plays(one.record.file);
    let ui='zh';const say=text=>ui==='zh'?text:words[ui][text]??text;
    const tab=async name=>{if(!await p.locator('.so').isVisible())await p.locator('.vn-client-actions button[title="'+say('设置')+'"]:visible').first().click();
      await p.locator('.so-tabs').getByRole('button',{name:say(name),exact:true}).click()};
    const read=async(lang,name)=>{await tab('声音');await p.locator('.so-tabs button').nth(1).click();await p.locator('.so-language .so-row').first().getByRole('button',{name,exact:true}).click();
      await p.waitForFunction(lang=>window.PGRText?.lang===lang&&document.querySelector('.vn-client-actions')&&window.PGRHome.settings.lang===lang,lang);ui=lang;await p.waitForTimeout(500)};
    const voice=async name=>{await tab('声音');await p.getByRole('group',{name:say('配音语言')}).getByRole('button',{name:say(name),exact:true}).click();await p.locator('.sr-drawer header button:visible').first().click()};
    const now=()=>p.evaluate(()=>window.PGRIntegration.wantedVoice());
    await read('ja','日本語');assert.equal(await now(),'ja');await w.plays(one.record.dubs.ja.file);
    await voice('英文');await w.plays(one.record.dubs.en.file);
    await read('zh','简体中文');assert.equal(await now(),'en');
    await voice('中文');assert.equal(await now(),'zh');
    await read('ja','日本語');assert.equal(await now(),'ja');await w.done();
    console.log('PASS 在阅读选项里换第一语言，配音跟着换；另选的不变，选回来又跟着走');
    // 第 43 章游戏只录了中文。
    const only=(await lines('ZX06914BA')).find(l=>l.record.file&&!l.record.dubs),b=await visit(at('ZX06914BA',only.line));
    assert.match(await b.pick('英文'),/没有这种配音/);await b.plays(only.record.file);await b.done();
    console.log('PASS 没录英文的句子放中文');
    // 影片：选了英文就先放英文，影片自己的键还能换。
    const f=await visit(at('HG16807EA',dubbed[0].line));await f.pick('英文');await f.p.goto(at('ZX04315BA','battle-10290115-film-10118'));
    const video=await f.p.waitForFunction(()=>document.querySelector('.pgr-voice-menu')&&played.findLast(src=>/voice-languages\//.test(src))).then(h=>h.jsonValue());
    assert.ok(video.endsWith('/'+pack.films['10118']),video);
    // 影片自己的菜单：换中文放中文那份，换日文放影片里的声音，再换回英文；画面一直在走。
    const film=await f.p.locator('video').first().elementHandle(),runs=async()=>{const from=await film.evaluate(v=>v.currentTime);await f.p.waitForFunction(([v,from])=>!v.paused&&v.currentTime!==from,[film,from])};
    const change=async name=>{await f.p.mouse.move(400+Math.random()*200,300);await f.p.locator('.pgr-voice-menu [role=combobox]').click();await f.p.getByRole('option',{name,exact:true}).click()};
    await runs();
    await change('中文');await f.p.waitForFunction(()=>/video-voices\//.test(played.at(-1)));assert.equal(await film.evaluate(v=>v.muted),true);await runs();
    await change('日文');await f.p.waitForFunction(v=>!v.muted,film);await runs();
    await change('英文');await f.p.waitForFunction(v=>v.muted,film);await runs();
    await f.done();
    console.log('PASS 影片跟着放英文，中、日、英来回换');
    const n=await visit(bare+'/movie/HG16807EA?mode=immersive');await n.options();
    assert.equal(await n.p.getByRole('group',{name:'配音语言'}).count(),0);await n.done();
    console.log('PASS 没有安装时不出现这一项');
  }finally{await browser.close();for(const server of servers){server.closeAllConnections();server.close()}}
}
main().catch(error=>{console.error(error);process.exitCode=1});
