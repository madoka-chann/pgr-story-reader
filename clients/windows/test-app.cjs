// Drives the built program: node clients/windows/test-app.cjs [evidence folder] [program]
// Start, directory, chapter, voice, fullscreen, quit, start again at the same line. Uses its own data folder and a silent
// audio device; sound is judged by the media clock.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createRequire}=require('node:module');
const {gunzipSync}=require('node:zlib');
const {root,main,tools,builds}=require('../tools.cjs');
const {finder}=require('../shared/resources.cjs');
const {scenePacket}=require('../shared/chapter-files.cjs');
const {NAME}=require('./build.cjs');
const load=()=>{for(const folder of [root,main,path.join(tools,'windows')])try{return createRequire(path.join(folder,'package.json'))('playwright')}catch{}throw Error('Playwright not found')};
const {_electron}=load();
const out=path.resolve(process.argv[2]||'reports/windows-client');
const program=path.resolve(process.argv[3]||path.join(builds,'windows',NAME+'-win32-x64',NAME+'.exe'));
const report={program};

async function test(){
  fs.mkdirSync(out,{recursive:true});
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'pgr-client-data-')),errors=[];
  const {release}=finder(root).search([process.env.PGR_RELEASE,root,main]);
  const env={...process.env,PGR_CLIENT_DATA:data};
  delete env.PGR_RELEASE;   // the program has to find the resources by itself
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  async function start(){
    const from=Date.now();
    app=await _electron.launch({executablePath:program,args:['--mute-audio'],env,timeout:30000});
    const page=await app.firstWindow();
    page.on('pageerror',error=>errors.push(String(error).slice(0,300)));
    page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url())});
    page.setDefaultTimeout(15000);
    return {page,from};
  }
  const shot=(page,name)=>page.screenshot({path:path.join(out,name+'.png')});
  const memory=()=>app.evaluate(({app})=>app.getAppMetrics().map(p=>({type:p.name||p.type,mb:Math.round(p.memory.workingSetSize/1024)})));
  const total=rows=>rows.reduce((sum,row)=>sum+row.mb,0);
  try{
    let {page,from}=await start();
    await page.locator('.lt-dock:visible').first().waitFor();
    report.firstStartMs=Date.now()-from;
    assert.equal(new URL(page.url()).origin,'https://pgr.localhost');
    await page.waitForTimeout(6000);
    assert(await page.locator('canvas').count()>0,'No 3D directory');
    report.renderer=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl2'),info=gl?.getExtension('WEBGL_debug_renderer_info');return info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL)});
    await shot(page,'1-directory');
    report.directoryMemory=await memory();

    // The page has no network of its own.
    assert.equal(await page.evaluate(()=>fetch('https://example.com/').then(()=>'open',()=>'closed')),'closed');

    await page.goto('https://pgr.localhost/book/pgr-1021');
    await page.locator('.sd-node').first().waitFor();
    await page.waitForTimeout(3000);await shot(page,'1b-stage-map');
    assert.equal(new URL(page.url()).pathname,'/book/pgr-1021');
    report.stages=await page.locator('.sd-node').count();
    report.mapMemory=await memory();

    const catalog=await page.evaluate(()=>fetch('/api/v1/catalog').then(r=>r.json()));
    const movie=catalog.books.find(book=>book.id==='pgr-6033').chapters[0].movie;
    const scene=JSON.parse(gunzipSync(scenePacket(path.join(release,'site'),movie)));
    const spoken=scene.nodes.filter(node=>node.type===301&&node.params[18]).slice(0,2).map(node=>'a'+node.id);
    await page.evaluate(()=>{const play=HTMLMediaElement.prototype.play;window.heard=[];
      HTMLMediaElement.prototype.play=function(...args){if(!window.heard.includes(this))window.heard.push(this);return play.apply(this,args)}});
    // Into the chapter without a new document, the way the reader's own links go.
    await page.evaluate(address=>{history.pushState(null,'',address);dispatchEvent(new PopStateEvent('popstate'))},'/movie/'+movie+'?line='+spoken[0]+'&mode=theater');
    await page.locator('.sr-page[data-mode]').waitFor();
    await page.waitForFunction(()=>{
      const files=new Set(Object.values(PGRAudio.voices).flatMap(v=>[v.file,v.languages?.zh?.file]));
      const voice=window.heard.find(a=>a.src&&files.has(new URL(a.src).pathname.slice(1))&&a.currentTime>.3);
      return voice&&(window.voiceHeard={file:voice.src,at:voice.currentTime,length:voice.duration});
    });
    report.voice=await page.evaluate(()=>window.voiceHeard);
    await shot(page,'2-theater-voice');
    report.readingMemory=await memory();

    await page.goto('https://pgr.localhost/movie/'+movie+'?line='+spoken[1]+'&mode=novel');
    await page.locator('.sr-page[data-mode="novel"]').waitFor();
    await page.waitForTimeout(1000);await shot(page,'3-novel');

    const window=await app.browserWindow(page);
    await window.evaluate(w=>w.setFullScreen(true));
    await page.waitForFunction(()=>innerHeight===screen.height);
    report.fullscreen=await page.evaluate(()=>innerWidth+'x'+innerHeight);
    await window.evaluate(w=>w.setFullScreen(false));
    await page.waitForFunction(()=>innerHeight<screen.height);
    await window.evaluate(w=>w.setSize(1100,760));
    await page.waitForTimeout(500);

    const left={url:page.url(),store:await page.evaluate(()=>localStorage.length),size:await window.evaluate(w=>w.getSize())};
    const closed=app.waitForEvent('close');
    await window.evaluate(w=>w.close()).catch(()=>{});
    await closed;
    ({page,from}=await start());
    await page.locator('.sr-page[data-mode="novel"]').waitFor();
    report.resumeMs=Date.now()-from;
    assert.equal(new URL(page.url()).pathname,new URL(left.url).pathname);
    assert.equal(new URL(page.url()).searchParams.get('line'),new URL(left.url).searchParams.get('line'));
    assert((await page.evaluate(()=>localStorage.length))>=left.store,'Progress was lost');
    assert.deepEqual(await(await app.browserWindow(page)).evaluate(w=>w.getSize()),left.size);
    report.resumed=page.url();
    await page.waitForTimeout(800);await shot(page,'4-resumed');
    await app.close();app=null;
    report.log=fs.readFileSync(path.join(data,'client.log'),'utf8').trim().split('\n').map(line=>line.slice(25));
    report.memoryMB={directory:total(report.directoryMemory),map:total(report.mapMemory),reading:total(report.readingMemory)};
    report.errors=errors;
    assert.deepEqual(errors.filter(e=>!e.includes('example.com')),[]);
  }finally{
    await app?.close().catch(()=>{});
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
    fs.rmSync(data,{recursive:true,force:true,maxRetries:5,retryDelay:300});
  }
}
test().then(()=>console.log(JSON.stringify(report,null,1)),error=>{console.error(error);console.error(JSON.stringify(report));process.exitCode=1});
