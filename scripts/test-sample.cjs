// 没有正式素材时网站也要能用：示例章打得开，缺图有占位，缺声音不出错，位置写错要报错而不是悄悄换成示例章。不用素材和浏览器。
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process"),{once}=require("node:events"),{gunzipSync}=require("node:zlib");
const {buildSample}=require("./sample-release.cjs"),{openRelease}=require("./site-server.cjs"),{buildReader}=require("./assemble.cjs"),story=require("../sample/story.cjs");
const root=path.resolve(__dirname,"..");
(async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pgr-sample-"));let server;
  try{
    const folder=buildSample(home);assert.equal(buildSample(home),folder,"内容没变就不重做");
    const release=await openRelease(folder,await buildReader(),{placeholders:true});
    assert.deepEqual([release.books,release.movies],[1,story.sections.length]);
    server=release.server().listen(0,"127.0.0.1");await once(server,"listening");
    const at="http://127.0.0.1:"+server.address().port,get=url=>fetch(at+url);
    for(const url of ["/","/movie/SAMPLE01?mode=theater","/movie/SAMPLE02?mode=novel"]){const page=await get(url);assert.equal(page.status,200,url);assert.match(await page.text(),/<script/);}
    const html=await(await get("/")).text();
    for(const [,url] of html.matchAll(/(?:src|href)="((?!data:|https?:|#)[^"]+\.(?:js|css)[^"]*)"/g)){const file=await fetch(new URL(url,at+"/"));assert.equal(file.status,200,url);assert((await file.arrayBuffer()).byteLength,url);}
    // 每个分支都走得到结尾，说过的话都在正文里。
    for(const {id,steps} of story.sections){
      const packed=fs.readFileSync(path.join(folder,"site/scenes",id+".js"),"utf8"),scene=JSON.parse(gunzipSync(Buffer.from(packed.slice(packed.indexOf('","')+3,packed.lastIndexOf('")')),"base64")));
      const nodes=new Map(scene.nodes.map(node=>[node.id,node]));
      (function walk(at,deep){assert(deep<999,id+" 走不到结尾");const node=nodes.get(at);assert(node,id+" 指向不存在的一步");if(node.isEnd)return;
        const choices=node.type===302?scene.lines[node.line].choices:null;for(const next of choices?choices.map(one=>one.target):[node.next])walk(next,deep+1);})(scene.entry,0);
      assert.deepEqual(scene.lines.filter(line=>!line.choices).map(line=>line.text.zh),steps.filter(step=>step.say).map(step=>step.say[1]),id);
    }
    // 素材：有的照常给，缺的图给占位，缺的声音是 404，都不是 500。
    const routes=JSON.parse(fs.readFileSync(path.join(folder,"routes.json"),"utf8")),own=JSON.parse(fs.readFileSync(path.join(folder,"sha256.json"),"utf8"));
    assert(routes["catalog.js"]);
    const picture=Object.keys(own).find(name=>name.startsWith("art/media/")),sound=Object.keys(own).find(name=>name.endsWith(".wav"));
    for(const name of [picture,sound])assert.equal((await get("/"+name)).status,200,name);
    const missing=await get("/art/media/00/"+"0".repeat(24)+".png");assert.equal(missing.status,200);assert.match(missing.headers.get("content-type"),/svg/);assert.match(await missing.text(),/缺图/);
    assert.equal((await get("/audio/"+"0".repeat(24)+".wav")).status,404);
  }finally{server?.close();server?.closeAllConnections();fs.rmSync(home,{recursive:true,force:true});}
  // 位置写错时停下来说清楚。
  const wrong=spawnSync(process.execPath,["scripts/serve.cjs","--build"],{cwd:root,encoding:"utf8",env:{...process.env,PGR_RELEASE:path.join(root,"no-such-folder")}});
  assert.equal(wrong.status,1);assert.match(wrong.stderr,/没有素材包/);
  // 游戏文字不进仓库。
  assert(Object.values(require("../src/data/story44Stage.json").scenes).every(scene=>!Object.keys(scene.ink).length),"舞台题字要放在 private/text/");
  assert(!fs.existsSync(path.join(root,"engine/i18n/names.json")),"名字表要放在 private/text/");
  console.log("PASS 示例章：2 节、每个选项都走得到结尾；缺图有占位，缺声音不出错；位置写错会报错");
})().catch(error=>{console.error(error);process.exitCode=1;});
