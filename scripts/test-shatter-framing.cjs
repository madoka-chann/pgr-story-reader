// Regression for the 44-25 shattered-screen effect on non-16:9 viewports.
const assert=require("node:assert/strict");
const {once}=require("node:events");
const {chromium}=require("playwright");
const {resolveRelease}=require("./release.cjs");
const {openRelease}=require("./site-server.cjs");
const {buildReader}=require("./assemble.cjs");

async function test(){
  const release=await openRelease(resolveRelease(),await buildReader());
  const server=release.server().listen(0,"127.0.0.1");
  await once(server,"listening");
  let browser;
  try{
    browser=await chromium.launch({channel:"msedge",headless:true});
    const page=await browser.newPage({viewport:{width:1200,height:1030}});
    await page.goto("http://127.0.0.1:"+server.address().port+"/movie/ZX07125EA?line=a125&mode=theater");
    await page.waitForFunction(()=>window.PGRReaderEngine?.inspect().line==="a125"&&!PGRReaderEngine.inspect().loading);
    async function check(width,height){
      await page.waitForFunction(([w,h])=>{
        const art=document.querySelector(".rs-stage-art");
        return art?.clientWidth===w&&art.clientHeight===h;
      },[width,height]);
      const result=await page.evaluate(()=>{
        PGRReaderEngine.pause();
        PGRReaderEngine.seek(1000);
        const canvas=document.querySelector('.rs-stage-art [data-pgr-performance="full"]');
        const ctx=canvas.getContext("2d");
        return {
          active:PGRReaderEngine.inspect().effects.some(e=>e.preset==="fxuistorysuipingtongyong"),
          alpha:[.05,.5,.95].map(y=>ctx.getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height*y),1,1).data[3])
        };
      });
      assert.equal(result.active,true);
      assert.ok(result.alpha.every(alpha=>alpha>240),"Capture must fill the viewport: "+JSON.stringify(result));
      console.log("Shatter framing passed",width,height,result.alpha);
    }
    await check(1200,1030);
    await page.setViewportSize({width:1200,height:675});
    await check(1200,675);
  }finally{
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
}
test().catch(error=>{console.error(error);process.exitCode=1});
