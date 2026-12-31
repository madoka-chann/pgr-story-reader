// Drives the installed debug APK: node clients/android/test-app.cjs <adb serial> [evidence folder] [part,…]
// Parts: start, read, back, turn, full, away, computer, folder, economy. Clears the test app's data first. Sound is judged by the media clock.
'use strict';
const assert=require('node:assert/strict');
const {execFileSync,fork}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const {gunzipSync}=require('node:zlib');
const {root,main,tools,builds}=require('../tools.cjs');
const load=()=>{for(const folder of [root,main])try{return createRequire(path.join(folder,'package.json'))('playwright')}catch{}throw Error('Playwright not found')};
const {_android}=load();
const APP='local.pgrstory.reader', ORIGIN='https://pgr.localhost';
const [serial,folder='reports/android-client',only]=process.argv.slice(2);
if(!serial)throw Error('Name the device, see adb devices');
const out=path.resolve(folder), site=path.join(builds,'android/assets/site');
const began=Date.now(), wanted=name=>{const run=!only||only.split(',').includes(name);if(run)console.error(((Date.now()-began)/1000).toFixed(1)+' s '+name);return run};
setTimeout(()=>{console.error('Stopped: longer than four minutes');console.error(JSON.stringify(report),errors);process.exit(1)},240_000).unref();
const adb=(...args)=>execFileSync(path.join(tools,'android/sdk/platform-tools/adb.exe'),['-s',serial,...args],{maxBuffer:64<<20,timeout:30_000});
const shell=text=>adb('shell',text).toString().trim();
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const report={device:shell('getprop ro.product.model')+', Android '+shell('getprop ro.build.version.release'),
  webview:/\((?:[\w.]+), ([\d.]+)\)/.exec(shell('dumpsys webviewupdate'))?.[1]};
const shot=name=>fs.writeFileSync(path.join(out,name+'.png'),adb('exec-out','screencap','-p'));
const errors=[];
let device;

async function launch(){
  report.launchMs??=[];
  report.launchMs.push(+/TotalTime: (\d+)/.exec(shell(`am start -W -n ${APP}/.MainActivity`))?.[1]);
  return attach();
}
async function attach(){
  // Playwright keeps the entry of an ended process for a while.
  const pid=+shell('pidof '+APP), view=await until('the page',()=>device.webViews().find(item=>item.pid()===pid)), page=await view.page();
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(String(error).slice(0,300)));
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url())});
  return page;
}
async function until(what,test,ms=12000){
  for(const end=Date.now()+ms;Date.now()<end;await sleep(250)){const value=await test();if(value)return value}
  throw Error('Waited for: '+what);
}
const prefs=values=>{
  const rows=Object.entries(values).map(([key,value])=>`<string name="${key}">${value}</string>`).join('');
  const file=path.join(out,'client.xml');
  fs.writeFileSync(file,`<?xml version="1.0" encoding="utf-8" standalone="yes" ?><map>${rows}</map>`);
  adb('push',file,'/data/local/tmp/pgr-client.xml');fs.rmSync(file);
  shell(`run-as ${APP} mkdir -p shared_prefs; run-as ${APP} cp /data/local/tmp/pgr-client.xml shared_prefs/client.xml; rm /data/local/tmp/pgr-client.xml`);
};
const reset=values=>{shell(`am force-stop ${APP}; pm clear ${APP}`);prefs({warned:report.webview,...values})};
// Resident memory of the app and of the page's own process. dumpsys meminfo would crash the latter: its sandbox forbids the call.
const memory=()=>{const rows=shell('ps -A -o RSS,NAME').split('\n').map(row=>row.trim().split(/\s+/)), most=test=>Math.round(Math.max(...rows.filter(row=>test(row[1]||'')).map(row=>+row[0]))/1024);
  return {app:most(name=>name===APP),page:most(name=>name.includes('webview:sandboxed'))}};
const at=page=>page.url().slice(ORIGIN.length);

async function test(){
  fs.mkdirSync(out,{recursive:true});
  device=(await _android.devices()).find(item=>item.serial()===serial);
  const index=JSON.parse(fs.readFileSync(path.join(builds,'android/assets/chapters/index.json'))), book=index.included.at(-1);
  const catalog=JSON.parse(fs.readFileSync(path.join(site,'api/v1/catalog')));
  const movie=catalog.books.find(row=>row.id===book).chapters[0].movie;
  const scene=JSON.parse(gunzipSync(fs.readFileSync(path.join(site,'api/v1/movies',movie+'.gzz'))));
  const spoken=scene.nodes.filter(node=>node.type===301&&node.params[18]).slice(0,3).map(node=>'a'+node.id);

  reset();
  let page=await launch();
  await page.locator('.lt-dock:visible').first().waitFor();
  await sleep(5000);shot('1-directory');
  assert(await page.locator('canvas').count()>0,'No 3D directory');
  report.directoryMB=memory();
  if(wanted('start')){
    // No network for the page, and a film must start in the middle: compare a range with the file itself.
    assert.equal(await page.evaluate(()=>fetch('https://example.com/').then(r=>r.ok,()=>false)),false);
    const film=fs.readdirSync(site,{recursive:true}).map(String).filter(name=>/\.(mp4|webm)$/.test(name)).map(name=>name.replaceAll('\\','/'))
      .sort((a,b)=>fs.statSync(path.join(site,b)).size-fs.statSync(path.join(site,a)).size)[0];
    const bytes=fs.readFileSync(path.join(site,film)), from=bytes.length-5000;
    const part=await page.evaluate(async([url,from])=>{const r=await fetch(url,{headers:{Range:`bytes=${from}-${from+999}`}});
      return {status:r.status,range:r.headers.get('content-range'),body:[...new Uint8Array(await r.arrayBuffer())]}},['/'+film,from]);
    assert.equal(part.status,206);assert.equal(part.range,`bytes ${from}-${from+999}/${bytes.length}`);
    assert(Buffer.from(part.body).equals(bytes.subarray(from,from+1000)),`A range holds the wrong bytes: ${part.body.length} from ${bytes.indexOf(Buffer.from(part.body))}, not 1000 from ${from}`);
    report.seek=await page.evaluate(async url=>{const v=document.createElement('video');v.muted=true;v.src=url;
      const event=name=>new Promise((yes,no)=>{v.addEventListener(name,yes,{once:true});v.addEventListener('error',()=>no(Error('video '+v.error?.message)),{once:true});setTimeout(()=>no(Error('no '+name)),9000)});
      await event('loadedmetadata');const to=v.duration*.8;v.currentTime=to;await event('seeked');await v.play();await new Promise(r=>setTimeout(r,700));
      const result={film:url,length:v.duration,asked:to,at:v.currentTime,width:v.videoWidth};v.remove();return result},'/'+film);
    assert(report.seek.at>report.seek.asked);
  }
  // Into the chapter without a new document, the way the reader's own links go.
  await page.evaluate(()=>{const play=HTMLMediaElement.prototype.play;window.heard=[];
    HTMLMediaElement.prototype.play=function(...args){if(!window.heard.includes(this))window.heard.push(this);return play.apply(this,args)}});
  await page.evaluate(address=>{history.pushState(null,'',address);dispatchEvent(new PopStateEvent('popstate'))},`/movie/${movie}?line=${spoken[0]}&mode=theater`);
  await page.locator('.sr-page[data-mode]').waitFor();
  if(wanted('read')){
    report.voice=await until('the voice',()=>page.evaluate(()=>{const files=new Set(Object.values(PGRAudio.voices).flatMap(v=>[v.file,v.languages?.zh?.file]));
      const voice=window.heard.find(a=>a.src&&files.has(new URL(a.src).pathname.slice(1))&&a.currentTime>.3);return voice&&{file:voice.src,at:voice.currentTime,length:voice.duration}}));
    shot('2-theater');report.theaterMB=memory();
    await page.goto(`${ORIGIN}/movie/${movie}?line=${spoken[1]}&mode=novel`);
    await page.locator('.sr-page[data-mode="novel"]').waitFor();
    await sleep(1200);shot('3-novel');
  }
  if(wanted('back')){
    await page.goto(ORIGIN+'/');await page.locator('.lt-dock:visible').first().waitFor();
    await page.goto(`${ORIGIN}/movie/${movie}?line=${spoken[1]}&mode=novel`);await page.locator('.sr-page').waitFor();
    shell('input keyevent BACK');
    await until('back to the directory',()=>at(page)==='/');
    await page.locator('.lt-dock:visible').first().waitFor();
    await page.locator('.lt-search-open').click();await page.locator('.lt-search input').waitFor();await sleep(800);
    // The first press belongs to the keyboard when it is up.
    if(shell('dumpsys input_method | grep mInputShown').includes('mInputShown=true')){shell('input keyevent BACK');await sleep(600);assert(await page.locator('.lt-search input').isVisible())}
    shell('input keyevent BACK');
    await page.locator('.lt-search input').waitFor({state:'hidden'});
    assert.equal(at(page),'/','Back closed the panel and left the page');
    report.back='page → directory, panel → closed';
  }
  if(wanted('turn')){
    // Turning the pretend cutout on rebuilds a running app, which no real phone does: turn it on first.
    shell('am force-stop '+APP+'; cmd overlay enable com.android.internal.display.cutout.emulation.tall');
    try{
      await sleep(1500);page=await launch();
      await page.goto(`${ORIGIN}/movie/${movie}?line=${spoken[1]}&mode=theater`);await page.locator('.sr-page[data-mode]').waitFor();
      await sleep(1500);shot('4-cutout');
      shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
      await until('landscape',()=>page.evaluate(()=>innerWidth>innerHeight));
      await sleep(1200);shot('5-landscape');
      report.landscape=await page.evaluate(()=>({view:innerWidth+'x'+innerHeight,line:new URLSearchParams(location.search).get('line')}));
      assert.equal(report.landscape.line,spoken[1]);
      shell('settings put system user_rotation 0');
      await until('portrait',()=>page.evaluate(()=>innerWidth<innerHeight));
    }finally{shell('settings put system user_rotation 0; am force-stop '+APP+'; cmd overlay disable com.android.internal.display.cutout.emulation.tall')}
    await sleep(1500);page=await launch();
  }
  if(wanted('full')){
    await page.goto(ORIGIN+'/book/'+index.included[1]);await page.locator('.sd-node').first().waitFor();await sleep(2500);shot('9-stage-map');
    report.stages=await page.locator('.sd-node').count();
    // The reader's own button: fullscreen turns the phone, back turns it upright again and stays on the line.
    shell('settings put system accelerometer_rotation 0; settings put system user_rotation 0');
    await page.goto(`${ORIGIN}/movie/${movie}?line=${spoken[1]}&mode=theater`);await page.locator('.sr-page[data-mode]').waitFor();await sleep(1000);
    await page.getByRole('button',{name:/全屏/}).first().click();
    await until('fullscreen',()=>page.evaluate(()=>!!document.fullscreenElement));
    await sleep(2000);shot('10-fullscreen');
    report.fullscreen=await page.evaluate(()=>innerWidth+'x'+innerHeight);
    // What the reader's 横屏全屏 button asks for.
    await page.evaluate(()=>screen.orientation.lock('landscape'));
    await until('locked landscape',()=>page.evaluate(()=>innerWidth>innerHeight));await sleep(1000);shot('11-fullscreen-landscape');
    shell('input keyevent BACK');
    await until('fullscreen left',()=>page.evaluate(()=>!document.fullscreenElement&&innerWidth<innerHeight));
    assert.equal(new URL(page.url()).searchParams.get('line'),spoken[1]);
  }
  if(wanted('away')){
    await page.goto(`${ORIGIN}/movie/${movie}?line=${spoken[2]}&mode=novel`);await page.locator('.sr-page[data-mode="novel"]').waitFor();await sleep(800);
    const left=at(page), pid=shell('pidof '+APP);
    shell('input keyevent HOME');await sleep(2500);
    await launch();assert.equal(shell('pidof '+APP),pid,'The app was restarted');assert.equal(at(page),left);
    // The system ends the app in the background; the next start goes on at the same line.
    shell('input keyevent HOME');await sleep(1500);shell('am kill '+APP);shell('am force-stop '+APP);
    page=await launch();await page.locator('.sr-page[data-mode="novel"]').waitFor();
    const line=url=>new URL(url,ORIGIN).searchParams.get('line');
    assert.equal(line(at(page)),line(left));report.resumed=at(page);
    await sleep(1000);shot('6-resumed');
    // The page process dies alone, as on a phone without memory.
    const crashed=attachAfterCrash(page);
    page=await crashed;await page.locator('.sr-page[data-mode="novel"]').waitFor();
    assert.equal(line(at(page)),line(left));report.pageProcessLost='came back at the same line';
  }
  if(wanted('computer')){
    // The desktop client's own server, reached through adb instead of Wi-Fi.
    const key='12345678', port=8961, server=await share(key,port);
    try{
      adb('reverse','tcp:'+port,'tcp:'+port);
      const other=catalog.books.find(row=>!index.included.includes(row.id)&&index.chapters.some(chapter=>chapter.id===row.id&&chapter.files>20)).id;
      const files=JSON.parse(fs.readFileSync(path.join(builds,'android/assets/chapters',other+'.json'))).map(row=>row[0]).filter(name=>!fs.existsSync(path.join(site,name))&&!name.endsWith('.gz'));
      const statuses=()=>page.evaluate(list=>Promise.all(list.map(name=>fetch('/'+name).then(r=>r.status))),files.slice(0,6));
      reset();page=await launch();await page.locator('.lt-dock:visible').first().waitFor();
      assert((await statuses()).every(status=>status===404),'The sample chapter is not alone in the APK');
      errors.length=0;
      reset({address:'127.0.0.1:'+port,key});page=await launch();await page.locator('.lt-dock:visible').first().waitFor();
      assert((await statuses()).every(status=>status===200),'The computer did not answer');
      // By chapter, through the client menu: the smallest near the top of the list.
      const rows=index.chapters.filter(row=>!index.included.includes(row.id)&&row.files>0).slice(0,12), small=rows.reduce((a,b)=>b.bytes<a.bytes?b:a);
      const list=JSON.parse(fs.readFileSync(path.join(builds,'android/assets/chapters',small.id+'.json'))), sum=()=>+shell(`ls -lR /sdcard/Android/data/${APP}/files/resources | grep -c '^-' || true`);
      const before=sum();
      shell(`am start -n ${APP}/.MainActivity -a ${APP}.MENU`);
      await tap('下载章节');await tapListed(small.title);await until('the download',()=>screen().includes('下载完成'),60000);
      shot('8-download');shell('input keyevent BACK');
      report.download={chapter:small.id,files:list.length,megabytes:+(small.bytes/1e6).toFixed(1),newFiles:sum()-before};
      server.kill();await sleep(500);
      const missing=await page.evaluate(names=>Promise.all(names.map(name=>fetch('/'+name).then(r=>r.ok?'':name))).then(all=>all.filter(Boolean)),list.map(row=>row[0]));
      assert.deepEqual(missing,[],'The chapter is not whole without the computer');
      assert((await statuses()).every(status=>status===200),'Files read once were not kept');
      shell(`am start -n ${APP}/.MainActivity -a ${APP}.MENU`);
      await tap('清空已下载的资源');await tap('清空');await until('an empty folder',()=>sum()===0);
      report.cleared=true;
      report.computer=other+': '+files.length+' files come from the computer, 6 checked, kept after it left';
    }finally{server.kill();adb('reverse','--remove','tcp:'+port)}
  }
  if(wanted('folder')){
    const other=catalog.books.find(row=>!index.included.includes(row.id)&&index.chapters.some(chapter=>chapter.id===row.id&&chapter.files>20)).id;
    const names=JSON.parse(fs.readFileSync(path.join(builds,'android/assets/chapters',other+'.json'))).map(row=>row[0]).filter(name=>!fs.existsSync(path.join(site,name))&&!name.startsWith('official-')).slice(0,8);
    const {release}=require('../shared/resources.cjs').finder(root).search([process.env.PGR_RELEASE,root,main]);
    const base='/sdcard/Download/'+index.release;
    try{
      for(const name of ['pgr/story-spine-art/index.js',...names]){shell(`mkdir -p ${base}/site/${path.posix.dirname(name)}`);adb('push',path.join(release,'site',name),`${base}/site/${name}`)}
      reset();page=await launch();await page.locator('.lt-dock:visible').first().waitFor();
      const statuses=()=>page.evaluate(list=>Promise.all(list.map(name=>fetch('/'+name).then(res=>res.status))),names);
      const menu=item=>{shell(`am start -n ${APP}/.MainActivity -a ${APP}.MENU`);return tap(item)};
      assert((await statuses()).every(status=>status===404));errors.length=0;
      await menu('从手机文件夹读取资源');
      if(await until('the folder picker',()=>place(index.release)?'there':place('Download')&&'above',20000)==='above')await tap('Download');
      await tap(index.release);await tap(/^(使用此文件夹|USE THIS FOLDER|Use this folder)$/);await tap(/^(允许|ALLOW|Allow)$/);
      await sleep(1500);await page.locator('.lt-dock:visible').first().waitFor();
      assert((await statuses()).every(status=>status===200),'The folder is not read');
      report.folder=names.length+' files read from the chosen folder';
      // Progress to a file and back.
      await page.evaluate(()=>localStorage.setItem('client-test','kept'));
      await menu('导出阅读进度');await tap(/^(保存|SAVE|Save)$/);await sleep(1500);
      await page.evaluate(()=>localStorage.setItem('client-test','lost'));
      await menu('导入阅读进度');await sleep(1500);await tap(/^剧情阅读进度-.*\.json$/);await tap('导入');
      await until('the progress',()=>page.evaluate(()=>localStorage.getItem('client-test')==='kept').catch(()=>false));
      report.progress='exported and read back';
    }finally{shell('am force-stop '+APP)}   // The files stay: deleting there over adb hangs the storage of the MuMu emulator.
  }
  if(wanted('economy')){
    reset({quality:'low'});page=await launch();await page.locator('.lt-dock:visible').first().waitFor();await sleep(3000);
    report.economy=await page.evaluate(()=>({ratio:devicePixelRatio,still:matchMedia('(prefers-reduced-motion: reduce)').matches,canvas:document.querySelector('.lt-canvas, canvas').width}));
    assert.equal(report.economy.ratio,1);assert.equal(report.economy.still,true);
    report.economyMB=memory();shot('7-economy');
  }
  report.errors=errors;assert.deepEqual(errors,[]);
}
// Android's own dialogs, read the way a screen reader does. uiautomator itself crashes on leaving in this emulator, after writing the file.
const screen=()=>{shell('uiautomator dump /data/local/tmp/pgr-ui.xml >/dev/null 2>&1; true');return shell('cat /data/local/tmp/pgr-ui.xml; rm /data/local/tmp/pgr-ui.xml')};
const place=text=>{const m=[...screen().matchAll(/text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].find(m=>m[1].split('&#10;')[0]===text||text.test?.(m[1]));return m&&[(+m[2]+ +m[4])/2,(+m[3]+ +m[5])/2].map(Math.round)};
async function tap(text){const [x,y]=await until(text,()=>place(text),20000);shell(`input tap ${x} ${y}`);await sleep(600)}
async function tapListed(text){
  for(let i=0;i<60&&!place(text);i++){shell('input swipe 540 1500 540 700 120');await sleep(150)}
  await tap(text);
}
async function attachAfterCrash(page){
  await page.goto('chrome://crash',{timeout:3000}).catch(()=>{});
  await sleep(3500);
  await device.close();device=(await _android.devices()).find(item=>item.serial()===serial);
  return attach();
}
function share(key,port){
  return new Promise((ready,failed)=>{
    const child=fork(path.join(__dirname,'share-for-test.cjs'),[key,String(port)],{stdio:'inherit'});
    child.once('message',()=>ready(child));child.once('exit',code=>failed(Error('The computer side ended: '+code)));
  });
}
test().then(()=>console.log(JSON.stringify(report,null,1)),error=>{console.error(error);console.error(JSON.stringify(report,null,1),errors);process.exitCode=1})
  .finally(async()=>{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await device?.close().catch(()=>{});process.exit()});
