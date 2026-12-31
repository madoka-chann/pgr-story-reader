// 逐章 AI 配音和 Opus 音乐：目录、哈希、分段读取，以及手机和平板大小的窗口里能不能放。资源没有安装时直接跳过。
//   node scripts/test-story-voices.cjs [--browser]    浏览器部分需要 Edge 和 Playwright
const assert = require("node:assert/strict");
const {once} = require("node:events"), {createHash} = require("node:crypto");
const {openStoryVoices} = require("./story-voices.cjs"), {openRelease} = require("./site-server.cjs");
const {resolveRelease} = require("./release.cjs"), {buildReader} = require("./assemble.cjs"), {plain} = require("./test-phone.cjs");
const short = data => createHash("sha256").update(data).digest("hex").slice(0,24);
const screens = {
  "Android 手机":{device:"Pixel 7 landscape"}, "iPhone":{device:"iPhone 14 landscape"}, "iPad":{device:"iPad Pro 11"},
  "旧 iPhone（放不了 Ogg）":{device:"iPhone 12 landscape",old:true}, "竖屏听小说":{device:"iPhone 14",novel:true}
};

async function main() {
  const voices = await openStoryVoices(), chapters = Object.entries(voices.chapters);
  if (!chapters.length) return console.log("SKIP 没有安装逐章 AI 配音");
  const release = await openRelease(resolveRelease(),await buildReader()), server = release.server().listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = "http://127.0.0.1:"+server.address().port;
  const get = async name => { const answer = await fetch(base+"/"+name); assert.equal(answer.status,200,name); return Buffer.from(await answer.arrayBuffer()); };
  let browser;
  try {
    // 从头到尾均匀取几章，中间换成录音来路不同的第 44 章；每章取中间一节的第一句旁白：旁白没有游戏原声，默认设置下就放 AI 配音
    const cases = [];
    for (let i=0; i<5; i++) {
      const [chapter,key] = i===2 && chapters.find(([code])=>code==="1044") || chapters[Math.floor(i*(chapters.length-1)/4)];
      const scenes = Object.entries(JSON.parse(await get("story-data/dialogue/"+key+".json")).scenes);
      const [movie,file] = scenes[scenes.length>>1], body = await get("story-data/dialogue/"+file+".json");
      assert.equal(short(body),file);
      const {clips,audio} = JSON.parse(body), {lines} = JSON.parse(await get("api/v1/movies/"+movie));
      const {id:line} = lines.find(l=>clips[l.id]&&!l.speaker) || lines.find(l=>clips[l.id]), clip = clips[line];
      assert.equal(audio.source,"voices");
      const [pack,start,size] = audio.clips[clip.replace(/\.\w+$/,"")], [name,bytes] = audio.packs[pack];
      const bin = await get("story-data/voices/"+name+".bin");
      assert.equal(bin.length,bytes); assert.equal(short(bin),name);
      assert.equal(bin.toString("latin1",start,start+4),"OggS"); assert(start+size<=bytes);
      cases.push({chapter,movie,line});
    }
    const [music] = Object.values(voices.music);
    if (music) {
      const part = await fetch(base+"/"+music,{headers:{Range:"bytes=0-3"}});
      assert.equal(part.status,206); assert.equal(part.headers.get("content-type"),"audio/ogg"); assert.equal(await part.text(),"OggS");
    }
    assert.equal((await fetch(base+"/story-data/voices/"+"0".repeat(24)+".bin")).status,404);
    console.log("PASS",chapters.length,"章目录，抽查",cases.map(c=>c.chapter+"/"+c.movie).join("、"));
    if (!process.argv.includes("--browser")) return;

    const {chromium,devices} = require("playwright");
    browser = await chromium.launch({headless:true,channel:"msedge",args:["--autoplay-policy=no-user-gesture-required","--mute-audio"]});
    await Promise.all(Object.entries(screens).map(async([label,{device,old,novel}],i)=>{
      const {movie,line} = cases[i], {defaultBrowserType,...options} = devices[device];
      const context = await browser.newContext(options), page = await context.newPage(), errors = [], asked = new Set();
      page.on("pageerror",error=>errors.push(error.message));
      page.on("request",request=>asked.add(new URL(request.url()).pathname));
      await plain(page);
      await page.addInitScript(old=>{
        const seen = window.seenAudio = new Set(), {play} = HTMLMediaElement.prototype, can = HTMLMediaElement.prototype.canPlayType;
        HTMLMediaElement.prototype.play = function(...args) { seen.add(this); return play.apply(this,args); };
        if (old) HTMLMediaElement.prototype.canPlayType = function(type) { return /ogg/.test(type)?"":can.call(this,type); };
        const make = URL.createObjectURL; window.blobs = [];
        URL.createObjectURL = blob => { if (/audio/.test(blob.type)) window.blobs.push(blob); return make.call(URL,blob); };
        window.playing = test => [...seen].some(a=>new RegExp(test).test(a.currentSrc||a.src)&&!a.paused&&a.currentTime>.04);
      },old);
      await page.goto(base+"/movie/"+movie+"?mode="+(novel?"novel":"theater")+"&line="+line);
      await page.locator('.sr-page[data-mode="'+(novel?"novel":"immersive")+'"]').waitFor({timeout:45000});
      if (novel) await page.getByRole("button",{name:"听小说",exact:true}).first().click({timeout:20000});
      if (old) {
        // 桌面浏览器放不了 CAF，这里只确认换成了 CAF、音乐用回 MP3
        await page.waitForFunction(()=>window.blobs.length>0,undefined,{timeout:20000});
        assert.equal(await page.evaluate(async()=>new TextDecoder().decode((await window.blobs[0].arrayBuffer()).slice(0,4))),"caff");
        assert(![...asked].some(name=>name.endsWith(".ogg")),"旧浏览器不该取 Ogg 音乐");
      } else await page.waitForFunction(()=>window.playing("^blob:"),undefined,{timeout:30000});
      assert([...asked].some(name=>name.startsWith("/story-data/voices/")));
      assert.deepEqual(errors,[]);
      const tune = [...asked].filter(name=>Object.entries(voices.music).some(pair=>pair.some(file=>name==="/"+file)));
      if (!old) for (const name of tune) assert(name.endsWith(".ogg"),name);
      if (!old && !novel && tune.length) await page.waitForFunction(()=>window.playing("\\.ogg$"),undefined,{timeout:20000});
      console.log("PASS",label,movie,line,"配音",old?"换成 CAF":"在放","，音乐",tune.join(" ")||"这句没有");
      await context.close();
    }));
  } finally { await browser?.close(); server.closeAllConnections(); server.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1});
