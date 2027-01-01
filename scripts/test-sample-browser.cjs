// node scripts/test-sample-browser.cjs [截图目录]   用示例章在真的浏览器里走一遍：目录、沉浸式、选项、小说、设置。不用素材。
// 电脑和手机（触屏是模拟的）各走一遍，页面报错、请求失败、按钮点不到、左右溢出都算不过。
// GitHub 上用 Playwright 自带的 Chromium；本机默认用 Edge，PGR_TEST_BROWSER=chromium 换成 Playwright 自带的。
// 自带的那个没有显卡可用，立体目录会慢到点不准，所以关掉立体，查的是平面目录；立体的由 test-life-tree.cjs 在有素材的电脑上查。
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{once}=require("node:events");
const {chromium}=require("playwright"),{seen}=require("./test-phone.cjs"),{buildSample}=require("./sample-release.cjs"),{openRelease}=require("./site-server.cjs"),{buildReader}=require("./assemble.cjs");
const SIZES={电脑:{viewport:{width:1280,height:800}},手机:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}};
(async()=>{
  const out=process.argv[2]&&path.resolve(process.argv[2]),home=fs.mkdtempSync(path.join(os.tmpdir(),"pgr-sample-browser-"));let server,browser;if(out)fs.mkdirSync(out,{recursive:true});
  try{
    const release=await openRelease(buildSample(home),await buildReader(),{placeholders:true});server=release.server().listen(0,"127.0.0.1");await once(server,"listening");
    const url="http://127.0.0.1:"+server.address().port,name=process.env.PGR_TEST_BROWSER||(process.env.CI?"chromium":"msedge");
    browser=await chromium.launch({channel:name==="chromium"?undefined:name,args:["--mute-audio",...name==="chromium"?["--disable-3d-apis"]:[]]});
    const failed=[];
    await Promise.all(Object.entries(SIZES).map(async([size,options])=>{
      const context=await browser.newContext({locale:"zh-CN",...options}),p=await context.newPage(),errors=[];p.setDefaultTimeout(20000);await seen(context);
      await p.addInitScript(()=>{try{localStorage.setItem("pgr-music-told","1")}catch{}});
      p.on("pageerror",error=>errors.push(String(error.stack||error).slice(0,400)));
      p.on("console",message=>{if(message.type()==="error")errors.push(message.text().slice(0,300));});
      p.on("response",answer=>{if(answer.status()>=400)errors.push(answer.status()+" "+answer.url());});
      p.on("request",request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(url+"/"))errors.push("连到了站外："+request.url());});
      let step="";
      // 画面里的按钮：在屏幕内、点得到；页面不能左右溢出。
      const sound=async bar=>{
        const look=()=>p.evaluate(bar=>{const wrong=[];if(document.documentElement.scrollWidth>innerWidth+1)wrong.push("左右溢出 "+document.documentElement.scrollWidth);
          for(const key of document.querySelectorAll(bar)){const r=key.getBoundingClientRect(),name=key.getAttribute("aria-label")||key.title||key.innerText;if(!key.checkVisibility({visibilityProperty:true,opacityProperty:true})||r.width<2)continue;
            if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1){wrong.push(name+" 出了屏幕");continue;}const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!hit||!key.contains(hit))wrong.push(name+" 点不到");}
          return wrong;},bar);
        // 动作没做完就再量，五秒还不对才算错
        let wrong=await look();for(let i=0;wrong.length&&i<20;i++){await p.waitForTimeout(250);wrong=await look();}assert.deepEqual(wrong,[]);
        assert((await p.evaluate(bar=>document.querySelectorAll(bar).length,bar))>0,"找不到 "+bar);if(out)await p.screenshot({path:path.join(out,size+"-"+step+".png")});
      };
      try{
        step="目录";await p.goto(url+"/");await p.locator(".lt-first-ok").click();await p.locator(".lt-first").waitFor({state:"detached"});await sound(".lt-bar button");
        step="从目录进入";await p.locator(".lt-current").click();const first=p.getByRole("button",{name:/雾港来信 · 上/});await first.waitFor();await sound(".gd-top button");await first.click();await p.locator(".sr-page").waitFor();assert.match(p.url(),/\/movie\/SAMPLE01/);
        step="沉浸式";await p.goto(url+"/movie/SAMPLE01?mode=immersive");await p.locator(".rs-stage-primary",{hasText:"雾从海面上来"}).waitFor();await sound(".vn-client-actions button");
        step="选项";const pier=p.locator(".rs-stage-option",{hasText:"先去码头问问"});
        for(let i=0;i<30&&!await pier.isVisible();i++){await p.keyboard.press("ArrowRight");await p.waitForTimeout(250);}
        await pier.waitFor();if(out)await p.screenshot({path:path.join(out,size+"-"+step+".png")});await pier.click();await p.locator(".rs-stage-primary",{hasText:"码头上只剩一盏马灯"}).waitFor();
        step="小说";await p.goto(url+"/movie/SAMPLE02?mode=novel");await p.locator(".sr-book",{hasText:"光扫过海面"}).waitFor();await sound(".sr-bar button,.sr-book-controls button");
        step="设置";await p.locator(".sr-gear:visible").click();await p.locator(".so-tabs").waitFor();await p.keyboard.press("Escape");await p.locator(".so-tabs").waitFor({state:"detached"});
        step="回目录";await p.getByRole("button",{name:/^返回/}).first().click();await p.locator(".gd-shell").waitFor();
        step="页面报错";assert.deepEqual(errors,[]);console.log("PASS "+size);
      }catch(error){
        failed.push(size);console.error("FAIL "+size+"，"+step+"："+String(error.message).slice(0,900)+(errors.length?"\n页面报错：\n"+errors.join("\n"):""));
        if(out)await p.screenshot({path:path.join(out,size+"-没过.png")}).catch(()=>{});
      }
      await context.close();
    }));
    assert.deepEqual(failed,[]);
  }finally{await browser?.close();server?.close();server?.closeAllConnections();fs.rmSync(home,{recursive:true,force:true});}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
