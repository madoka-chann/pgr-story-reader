// 浏览器本地缓存（site-worker.mjs）：再开、断网、换新版、停用。需要 Edge 和 Playwright。
//   node scripts/test-site-worker.cjs
const assert = require("node:assert/strict"), {once} = require("node:events");
const {openRelease} = require("./site-server.cjs"), {resolveRelease} = require("./release.cjs"), {buildReader} = require("./assemble.cjs");
const MOVIE = "ZX00103BA";

async function main() {
  const reader = await buildReader(), release = resolveRelease();
  const [first,second,plain] = await Promise.all([openRelease(release,reader,{online:true}),
    openRelease(release,{...reader,js:Buffer.concat([Buffer.from(reader.js),Buffer.from("\n;window.PGRNext=1;")])},{online:true}),openRelease(release,reader)]);
  let server, port = 0;
  async function serve(next) {
    if (server) { server.closeAllConnections(); server.close(); await once(server,"close"); }
    server = next?.server();
    if (server) { server.listen(port,"127.0.0.1"); await once(server,"listening"); port = server.address().port; }
  }
  await serve(first);
  const base = "http://127.0.0.1:"+port, {chromium} = require("playwright");
  const browser = await chromium.launch({headless:true,channel:"msedge"});
  try {
    const context = await browser.newContext(), errors = [];
    const open = async path => {
      const page = await context.newPage();
      page.on("pageerror",error=>errors.push(error.message));
      await page.goto(base+path,{waitUntil:"commit"}).catch(error=>{ if (!/interrupted|ERR_ABORTED/.test(error.message)) throw error; });
      return page;
    };
    const home = page => page.waitForFunction(()=>window.PGRCatalog?.books&&document.querySelector("#pgr-home")&&!document.querySelector("#pgr-home [role=status]"));
    const line = page => page.waitForSelector(".sr-page[data-reading-line]");

    let page = await open("/");
    await home(page);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.close();
    page = await open("/movie/"+MOVIE+"?mode=theater");
    await line(page);
    await page.waitForTimeout(1500);
    const text = await page.locator(".sr-page[data-reading-line]").first().getAttribute("data-reading-line");
    await page.close();

    await serve(null);
    page = await open("/");
    await home(page);
    await page.close();
    page = await open("/movie/"+MOVIE+"?mode=theater");
    await line(page);
    assert.equal(await page.locator(".sr-page[data-reading-line]").first().getAttribute("data-reading-line"),text);
    await page.close();
    console.log("PASS 断网时，首页和读过的一节照常打开");

    await serve(second);
    page = await open("/");
    await home(page);
    await page.evaluate(async()=>{ const now = await navigator.serviceWorker.getRegistration(); await now.update(); while (!now.waiting) await new Promise(done=>setTimeout(done,100)); });
    assert.equal(await page.evaluate(()=>window.PGRNext),undefined);
    const other = await open("/movie/"+MOVIE+"?mode=theater");
    await line(other);
    assert.equal(await other.evaluate(()=>window.PGRNext),undefined,"另一页还开着旧版，不能换");
    await other.close();
    await page.close();
    page = await open("/movie/"+MOVIE+"?mode=theater");
    await page.waitForFunction(()=>window.PGRNext===1&&document.querySelector(".sr-page[data-reading-line]"));
    const caches_ = await page.evaluate(()=>caches.keys());
    assert.equal(caches_.filter(name=>name.startsWith("pgr-data-")).length,1,"旧版的数据没有清掉");
    console.log("PASS 新版下完后，下次打开整套换新，旧数据清掉");

    // Cloudflare 留着的旧网页：程序已经不在了，它要自己换成新版，而且只换一次。
    const old = await (await fetch(base+"/")).text(), stale = await browser.newContext({serviceWorkers:"block"}), late = await stale.newPage();
    let visits = 0;
    await late.route(url=>url.pathname==="/",route=>{ visits++; return route.request().url().includes("fresh=") ? route.continue()
      : route.fulfill({contentType:"text/html; charset=utf-8",body:old.replace(/app-[a-f0-9]{24}\.js/g,"app-"+"0".repeat(24)+".js")}); });
    await late.goto(base+"/",{waitUntil:"commit"});
    await late.waitForURL(/fresh=/);
    await home(late);
    await late.waitForTimeout(500);
    assert.equal(visits,2);
    await stale.close();
    const shared = async path => (await fetch(base+path)).headers.get("cloudflare-cdn-cache-control");
    assert(await shared("/") && await shared("/movie/"+MOVIE));
    assert.deepEqual([await shared("/index.html"),await shared("/movie/none"),await shared("/worker.js")],[null,null,null]);
    console.log("PASS 就近存着的旧网页会自己换成新版");

    await serve(plain);
    await page.evaluate(async()=>{ await (await navigator.serviceWorker.getRegistration()).update().catch(()=>{}); });
    await page.waitForFunction(async()=>!(await navigator.serviceWorker.getRegistration())&&!(await caches.keys()).length);
    await page.close();
    page = await open("/");
    await home(page);
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller),null);
    console.log("PASS 停用后，浏览器里的旧缓存自己清掉");
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); if (server) { server.closeAllConnections(); server.close(); } }
}
main().catch(error=>{console.error(error);process.exitCode=1});
