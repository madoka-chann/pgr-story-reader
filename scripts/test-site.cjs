const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {once} = require("node:events");
const {openRelease} = require("./site-server.cjs");
const {resolveRelease} = require("./release.cjs");
const {buildReader} = require("./assemble.cjs");
const lock = require("../assets.lock.json");

async function test() {
  const directory = resolveRelease();
  const original = await fs.readFile(path.join(directory,"site/index.html"));
  const release = await openRelease(directory,await buildReader());
  const server = release.server().listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = "http://127.0.0.1:"+server.address().port;
  try {
    const request = (url,options) => fetch(base+url,options);
    const state = await request("/api/v1/health").then(r=>r.json());
    assert.equal(state.books,lock.books);
    assert.equal(state.movies,lock.movies);
    const page = await request("/").then(r=>r.text());
    assert.match(page,/data-visitor="true"/);
    assert.doesNotMatch(page,/\{\{\w+\}\}/);
    assert.match(page,/<title>战双剧情文库 · 剧情目录<\/title>/);
    assert.match(page,/<base href="\/">/);
    assert.equal(await request("/index.html").then(r=>r.text()),page);
    const routes=JSON.parse(await fs.readFile(path.join(directory,"routes.json"),"utf8"));
    const deferred=page.match(/data-movie-assets="([^"]+)"/)[1].split(" ");
    assert.equal(deferred.length,2);
    assert.equal(deferred[0],routes["art/reader-art.js"]);
    // Rebuilt under an app-*.js name when the Opus tracks are installed.
    if(!/^app-[a-f0-9]{24}\.js$/.test(deferred[1]))assert.equal(deferred[1],routes["audio-manifest.js"]);
    assert.match(await request("/"+deferred[1]).then(r=>r.text()),/^window\.PGRAudio=\{/);
    for(const name of [...deferred,routes["catalog.js"],routes["pgr/story-special-data.js"]].filter(Boolean)){
      assert.ok(!page.includes('src="'+name+'"'),name);
    }
    const chapter=await request("/movie/ZX07125EA").then(r=>r.text());
    const title=chapter.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(title.endsWith(" · 战双剧情文库"));
    assert.ok(chapter.includes('property="og:title" content="'+title+'"'));
    for (const [,name] of page.matchAll(/(?:src|href)="((?:pgr\/)?app-[a-f0-9]{24}\.(?:js|css))"/g)) {
      const response = await request("/"+name);
      assert.equal(response.status,200,name);
      const body=await response.text();
      assert.ok(!body.includes("location.assign('/portal/#home')"),name);
      assert.ok(!body.includes("location.replace('/portal/'"),name);
    }
    for (const url of ["/book/pgr-1044","/movie/ZX07125EA?mode=novel&line=a396","/movie/ZX07125EA?mode=theater"]) {
      assert.equal((await request(url)).status,200,url);
    }
    const movie = await request("/api/v1/movies/ZX07125EA").then(r=>r.json());
    assert.ok(movie.lines.length>0);
    assert.ok(movie.nodes.length>0);
    // No page may be framed.
    for (const [url,option,ancestors] of [["/movie/ZX07125EA","DENY","'none'"],["/","DENY","'none'"]]) {
      const {headers} = await request(url);
      assert.equal(headers.get("x-frame-options"),option,url);
      assert.ok(headers.get("content-security-policy").includes("frame-ancestors "+ancestors),url);
    }
    for (const url of ["/portal/","/portal/index.html","/character/85/","/forum/","/_next/static/test.js"]) {
      assert.equal((await request(url)).status,404,url);
    }
    for (const [url,accept,want,langTag,varyLang] of [
      ["/app.webmanifest","","战双阅读器","zh-CN",true],
      ["/app.webmanifest","en-US,en;q=0.9","PGR Reader","en",true],
      ["/app.webmanifest","zh-HK,zh;q=0.9","戰雙閱讀器","zh-Hant",true],
      ["/app.webmanifest","zh-Hans-HK,zh-HK;q=0.9","战双阅读器","zh-CN",true],
      ["/app.webmanifest?lang=ja","en-US","パニグレリーダー","ja",false],
      ["/app.webmanifest?lang=ko","","퍼니싱 리더","ko",false],
      ["/app.webmanifest?lang=tw","","戰雙閱讀器","zh-Hant",false],
      ["/app.webmanifest?lang=xx","ja-JP","战双阅读器","zh-CN",false],
    ]) {
      const res = await request(url,accept?{headers:{"Accept-Language":accept}}:{});
      assert.equal(res.status,200,url);
      assert.equal(res.headers.get("vary").includes("Accept-Language"),varyLang,url);
      const app = await res.json();
      assert.deepEqual([app.id,app.name,app.short_name,app.lang],["/",want,want,langTag],url+" "+accept);
    }
    assert.equal((await request("/story/?chapter=1044",{redirect:"manual"})).status,302);
    assert.equal((await request("/movie/ZX07125EA/?line=a396",{redirect:"manual"})).headers.get("location"),"/movie/ZX07125EA?line=a396");
    assert.deepEqual(await fs.readFile(path.join(directory,"site/index.html")),original);
    console.log("PASS catalogue, both reading modes, scene API, compatibility links and portal isolation passed.");
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
test().catch(error=>{console.error(error);process.exitCode=1});
