// 逐节核对：只带自己那份素材目录时，页面算出来的台词、声音、图片、头像，和带全站目录时一模一样。需要 Edge 和 Playwright。
//   node scripts/test-scene-assets.cjs [每隔几节查一节，默认 1 全查；或直接写几节的编号]
const assert = require("node:assert/strict"), {once} = require("node:events");
const {openRelease} = require("./site-server.cjs"), {resolveRelease} = require("./release.cjs"), {buildReader} = require("./assemble.cjs");

async function main() {
  const release = await openRelease(resolveRelease(),await buildReader(),{online:true}), server = release.server().listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = "http://127.0.0.1:"+server.address().port, {chromium} = require("playwright");
  const browser = await chromium.launch({headless:true,channel:"msedge"});
  try {
    const named = process.argv.slice(2).filter(v=>!/^\d+$/.test(v)), {books} = await (await fetch(base+"/api/v1/catalog")).json(), every = Number(process.argv[2])||1;
    const movies = [...new Set(books.flatMap(b=>b.chapters.map(c=>c.movie)).filter(Boolean))].filter((id,i)=>named.length ? named.includes(id) : i%every===0);
    const width = 6, totals = await Promise.all(Array.from({length:width},async(_,lane)=>{
      const page = await browser.newPage();await require('./test-phone.cjs').told(page);
      await page.goto(base+"/");
      await page.waitForFunction(()=>window.PGRLocal&&window.PGRIntegration&&window.PGRReaderControls&&window.PGRCatalog?.books);
      return page.evaluate(async movies=>{
        await PGRLocal.movieAssets();
        const full = {art:window.PGRArt,audio:window.PGRAudio}, wrong = [], bytes = [];
        const use = part => { window.PGRArt = part.art; window.PGRAudio = part.audio; };
        // 每一段文字都当成图片路径查一遍，每个登场角色连表情一起查。
        const look = lines => {
          const found = [];
          (function walk(value,key) {
            if (value && typeof value === "object") {
              if ("roleId" in value) { const role = PGRActors.actor(value,window.PGRArt,"art/manifest.js"); found.push(value.roleId,role?.body?.src,role?.face?.src,role?.role.name,PGRActors.spineClip?.(value,false,window.PGRArt,"art/manifest.js")?.src); }
              for (const [k,v] of Object.entries(value)) walk(v,k);
            } else if (typeof value === "string") for (const path of value.split("|")) { const image = PGRActors.media(path,window.PGRArt,"art/manifest.js"); if (image) found.push(image.src); }
          })(lines);
          return JSON.stringify([lines,found,lines.map(line=>PGRReaderControls.avatar(line)?.src)]);
        };
        let routes = 0;
        for (const movie of movies) {
          const [scene,text] = await Promise.all([fetch("/api/v1/movies/"+movie).then(r=>r.json()),fetch("/api/v1/scene-assets/"+movie).then(r=>r.text())]);
          bytes.push(text.length);
          const {art,audio} = JSON.parse(text), most = Math.max(1,...scene.lines.map(l=>l.choices?.length||0));
          for (let pick=0; pick<most; pick++) {
            const choices = {};
            for (let pass=0; pass<4; pass++) { use(full); const before = Object.keys(choices).length;
              for (const line of PGRIntegration.enrich(structuredClone(scene),choices,"zh","male")) if (line.choices?.length) choices[line.id] ??= (line.choices[pick]??line.choices[0]).id;
              if (Object.keys(choices).length===before) break; }
            const run = () => look(PGRBattleReader.append(PGRIntegration.enrich(structuredClone(scene),choices,"zh","male"),movie,choices,"zh"));
            use(full); const a = run(); use({art,audio}); const b = run();
            routes++;
            if (a!==b) { let i = 0; while (a[i]===b[i]) i++; wrong.push(movie+" "+a.slice(Math.max(0,i-80),i+100)+" ≠ "+b.slice(i,i+60)); break; }
          }
        }
        return {wrong,routes,bytes};
      },movies.filter((_,i)=>i%width===lane));
    }));
    const wrong = totals.flatMap(t=>t.wrong), bytes = totals.flatMap(t=>t.bytes).sort((a,b)=>a-b);
    assert.deepEqual(wrong.slice(0,5),[],wrong.length+" 节不一致");
    console.log("PASS",movies.length,"节、",totals.reduce((n,t)=>n+t.routes,0),"条路线一致；目录中位",bytes[bytes.length>>1],"字节，最大",bytes.at(-1));
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1});
