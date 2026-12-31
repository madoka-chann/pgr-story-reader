// Checks an Android export in Edge with a simulated phone: node clients/shared/check-export.cjs <export> [screenshots]
// 1. The chapter lists hold what the page's own player asks for (all branches of a spread of scenes).
// 2. The directory, both reading modes, sound and progress work from the export alone.
// Playwright comes from this repository, the main checkout or <tools>/windows.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const {root,main,tools}=require('../tools.cjs');
const {staticServer}=require('./static-server.cjs');
const load=()=>{for(const folder of [root,main,path.join(tools,'windows')])try{return createRequire(path.join(folder,'package.json'))('playwright')}catch{}throw Error('Playwright not found')};
const out=path.resolve(process.argv[2]),shots=process.argv[3]&&path.resolve(process.argv[3]);
const every=Number(process.env.PGR_CHECK_EVERY||12);

async function check(){
  const index=JSON.parse(fs.readFileSync(path.join(out,'chapters/index.json')));
  const catalog=JSON.parse(fs.readFileSync(path.join(out,'site/api/v1/catalog')));
  const misses=new Set(),errors=[];
  const server=staticServer(out,{misses,bridge:'window.PGRClient=null;'});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const browser=await load().chromium.launch({channel:process.env.PGR_BROWSER||'msedge'});
  if(shots)fs.mkdirSync(shots,{recursive:true});
  try{
    const phone=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const page=await phone.newPage();
    page.on('pageerror',error=>errors.push(String(error).slice(0,200)));
    const shot=name=>shots&&page.screenshot({path:path.join(shots,name+'.png')});

    const scenes=catalog.books.flatMap(book=>book.chapters.filter(c=>c.movie).map((c,i)=>({book:book.id,movie:c.movie,i})))
      .filter(({book,i})=>index.included.includes(book)||i%every===0);
    async function lists(first){
      const page=await phone.newPage(),missing=[];
      await page.goto(url+'/movie/ZX07125EA');
      await page.waitForFunction(()=>window.PGRIntegration&&window.PGRCatalog?.books&&window.PGRStoryGraph);
      await page.evaluate(()=>PGRLocal.movieAssets());
      for(let i=first;i<scenes.length;i+=3){
        const {book,movie}=scenes[i];
        const used=await page.evaluate(async movie=>{
          const scene=await PGRLocal.scene(movie),found=new Set(),add=value=>{if(value)found.add(new URL(value,document.baseURI).pathname.slice(1))};
          const picks=[{}];
          for(const line of scene.lines)for(const [n] of (line.choices||[]).entries())if(n)picks.push(Object.fromEntries(scene.lines.filter(l=>l.choices?.length).map(l=>[l.id,l.choices[Math.min(n,l.choices.length-1)].id])));
          for(const pick of picks.slice(0,4))for(const line of PGRIntegration.enrich(scene,pick,'zh')){
            for(const layer of [...line.backgrounds||[],...line.inserts||[],...line.overlays||[]])add(PGRActors.media(layer.path,PGRArt,'art/manifest.js')?.src);
            for(const cast of line.cast||[]){const role=PGRActors.actor(cast,PGRArt,'art/manifest.js');add(role?.body?.src);add(role?.face?.src)}
            for(const sound of line.audioEvents||[])add(sound.file);
            add(line.bgm);for(const film of line.videos||[])add(film.file);
          }
          PGRLocal.evict('s/'+movie);
          return [...found];
        },movie);
        const own=chapter(book);
        for(const name of used)if(!own.has(name)&&!fs.existsSync(path.join(out,'site',name)))missing.push(movie+' '+name);
      }
      await page.close();return missing;
    }
    const cache=new Map();
    function chapter(id){
      if(!cache.has(id))cache.set(id,new Set(JSON.parse(fs.readFileSync(path.join(out,'chapters',id+'.json'))).map(row=>row[0])));
      return cache.get(id);
    }
    const missing=(await Promise.all([0,1,2].map(lists))).flat();
    console.log('Chapter lists: '+scenes.length+' scenes compared, '+missing.length+' files missing');
    if(missing.length)console.log(missing.slice(0,12).join('\n'));
    misses.clear();

    await page.goto(url+'/');
    await page.locator('.lt-dock:visible').first().waitFor();
    await page.waitForTimeout(2500);await shot('directory');
    const first=catalog.books.find(book=>book.id==='pgr-1000').chapters[0].movie;
    const voiced=catalog.books.find(book=>book.id===index.included.at(-1)).chapters[0].movie;
    for(const mode of ['novel','theater']){
      await page.goto(url+'/movie/'+first+'?mode='+mode);
      await page.locator('.sr-page').waitFor();await page.waitForTimeout(1200);await shot(mode);
    }
    await page.goto(url+'/movie/'+voiced+'?mode=theater');
    await page.locator('.sr-page').waitFor();
    await page.waitForTimeout(800);
    const saved=await page.evaluate(()=>Object.keys(localStorage).length);
    assert(saved>0,'Progress was not stored');
    await shot('voiced');
    console.log('Pages: '+misses.size+' files not in the export'+(misses.size?'\n'+[...misses].join('\n'):''));
    assert.deepEqual(errors,[]);
    assert.equal(missing.length,0);
    assert.equal(misses.size,0);
  }finally{await browser.close();server.close();server.closeAllConnections()}
}
check().then(()=>console.log('Export check passed.'),error=>{console.error(error);process.exitCode=1});
