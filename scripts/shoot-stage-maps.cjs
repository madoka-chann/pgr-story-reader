// node scripts/shoot-stage-maps.cjs <origin> <output directory> [now|plain] [ids]
// Pictures of the restored chapter maps for the comparison with the client: everything read, each map where it opens and
// with one stage in the middle, plus an open card. `now` withholds the client's data and so shows the page's own drawing;
// `plain` leaves out the site's own story pictures, which are not in the game.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const [url,out,mode,only]=process.argv.slice(2);
const MAPS=[[1001,10010103],[1012,10120109],[1021,10210106,10210116],[1040,10390105,10390121]].filter(([id])=>!only||only.split(',').includes(String(id)));
const VIEWS={desk:{viewport:{width:1920,height:1080}},land:{viewport:{width:844,height:390},deviceScaleFactor:1080/390,isMobile:true,hasTouch:true},port:{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}};
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']}),errors=[];
  const jobs=Object.entries(VIEWS).flatMap(([view,options])=>MAPS.map(([id,stage,second])=>async()=>{
    const context=await browser.newContext(options),p=await context.newPage();await require('./test-phone.cjs').told(p);p.setDefaultTimeout(25000);
    p.on('pageerror',e=>errors.push(id+' '+view+' '+e.message));
    if(mode==='now')await context.route('**/api/v1/stage-map-assets/**',r=>r.fulfill({status:204}));
    await p.goto(url+'/api/v1/health');
    await p.evaluate(async id=>{
      const edition=/id="published-library"[^>]*>\s*(\{[^<]*\})/.exec(await(await fetch('/')).text())?.[1],book=(await(await fetch('/api/v1/catalog')).json()).books.find(b=>b.id===id),pos={};
      for(const ch of book.chapters)pos[JSON.stringify([id,ch.id])]={line:'',choices:{},readToEnd:true};
      localStorage.setItem('folio-reader-state-v1'+(edition?JSON.parse(edition).edition||'':''),JSON.stringify({pos}));
    },'pgr-'+id);
    await p.goto(url+'/book/pgr-'+id);
    await p.locator(mode==='now'?'.sd-node':'.so-tile').first().waitFor();
    if(mode==='plain')await p.addStyleTag({content:'.sm-canvas,[class^="sm-"]{display:none!important}'});
    await p.waitForTimeout(3000);
    const shot=name=>p.screenshot({path:path.join(out,id+'-'+view+'-'+name+'.png')});
    await shot('a');
    const centre=stage=>p.evaluate(stage=>{const r=document.querySelector('.sd-rail'),a=r.getBoundingClientRect(),z=document.querySelector('.sd-node[data-sd-stages*="'+stage+'"]').getBoundingClientRect();
      r.scrollLeft+=z.left+z.width/2-a.left-a.width/2;r.scrollTop+=z.top+z.height/2-a.top-a.height/2;},stage);
    await centre(stage);await p.waitForTimeout(1300);await shot('b');
    await p.locator('.sd-node[data-sd-stages*="'+stage+'"]').click();await p.locator('.sd-detail').waitFor();await p.waitForTimeout(1200);await shot('c');
    await p.keyboard.press('Escape');
    if(second){await centre(second);await p.waitForTimeout(1300);await shot('e');}
    await p.evaluate(()=>{const r=document.querySelector('.sd-rail');r.scrollLeft=r.scrollWidth});await p.waitForTimeout(1000);await shot('d');
    await context.close();
  }));
  await Promise.all([0,1,2,3].map(async()=>{for(let job;(job=jobs.shift());)try{await job()}catch(e){errors.push(e.message.slice(0,300))}}));
  await browser.close();
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log('done');
})();
