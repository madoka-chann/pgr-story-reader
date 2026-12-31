// node scripts/test-map-tiles.cjs [map …] : every stage on every restored map, drawn by the page's own code (stage-original.js)
// and held against pictures composed straight from the client's prefabs (private/client-update/stage-maps/check.py).
// Playwright draws and photographs. Its own picture comparison is not used: it counts letter edges, which two text renderers
// never draw alike, higher than a missing mark. Here a pixel is wrong only when nothing like it lies within two pixels,
// and only in blocks of two by two: a hairline comes out lighter or darker with every way of scaling a picture.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {openStageMapAssets,root}=require('./stage-map-assets.cjs');
const RUNTIME=path.join(__dirname,'../engine/runtime'),REFS=path.join(root,'../check'),OUT=path.join(__dirname,'../reports/stage-maps/逐格差异.png');
// [how far a colour may be off, how many pixels may be]: drawings and letters misplaced; whole areas too light or dark.
const LIMITS=[[60,10],[40,40]];
const PAGE=`<!doctype html><meta charset=utf-8><style>body{margin:0;background:#808080}#sheet{position:relative;--so-u:1px}
.cell{position:absolute;overflow:hidden}.cell>button{position:absolute;left:50%;top:50%;translate:-50% -50%;padding:0;border:0}.cell .so-chosen{display:none}</style>
<div class="gd-shell"><div class="sd-original"><div id="sheet"></div></div></div>`;

// ---- in the page ----
async function draw([key,cells,[w,h],across]){
  const at=key.lastIndexOf('-'),own=PGRStageOriginal.map({prefab:key.slice(0,at),id:key.slice(at+1),stages:cells}),sheet=document.getElementById('sheet');
  if(!own)return false;
  sheet.style.width=across*w+'px';sheet.style.height=Math.ceil(cells.length/across)*h+'px';
  sheet.replaceChildren(...cells.map((c,i)=>{
    const cell=document.createElement('div'),b=document.createElement('button');cell.className='cell';b.className='sd-node';cell.append(b);
    cell.style.cssText=`left:${i%across*w}px;top:${Math.floor(i/across)*h}px;width:${w}px;height:${h}px`;
    const size=PGRStageOriginal.tile(b,own,c,{finished:c.done,marks:c.marks});b.style.width=size[0]+'px';b.style.height=size[1]+'px';return cell;
  }));
  await document.fonts.ready;await Promise.all([...sheet.querySelectorAll('img')].map(i=>i.decode()));return true;
}
async function compare([shot,ref,count,[w,h],across,limits]){
  const [a,b]=await Promise.all([shot,ref].map(async src=>{const i=new Image();i.src=src;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height)}));
  if(a.width!==b.width||a.height!==b.height)throw Error('sheet '+a.width+'×'+a.height+' against '+b.width+'×'+b.height);
  const W=a.width,off=(p,q,x,y,x0,y0,least)=>{ // how far p's pixel lies outside what q shows around the same place
    let worst=0;for(let k=0;k<3;k++){
      const v=p.data[(y*W+x)*4+k];if(Math.abs(v-q.data[(y*W+x)*4+k])<=least)continue;
      let lo=255,hi=0;for(let j=Math.max(y0,y-2);j<=Math.min(y0+h-1,y+2);j++)for(let i=Math.max(x0,x-2);i<=Math.min(x0+w-1,x+2);i++){const u=q.data[(j*W+i)*4+k];if(u<lo)lo=u;if(u>hi)hi=u;}
      worst=Math.max(worst,v-hi,lo-v);}
    return worst;};
  const least=Math.min(...limits.map(l=>l[0]));
  return Array.from({length:count},(_,n)=>{
    const x0=n%across*w,y0=Math.floor(n/across)*h,by=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)by[y*w+x]=Math.max(off(a,b,x0+x,y0+y,x0,y0,least),off(b,a,x0+x,y0+y,x0,y0,least));
    return limits.map(([t])=>{let sum=0;for(let y=1;y<h;y++)for(let x=1;x<w;x++){const i=y*w+x;if(by[i]>t&&by[i-1]>t&&by[i-w]>t&&by[i-w-1]>t)sum++;}return sum;});
  });
}
// Mistakes that were made once, or could be. The check has to see each of them.
const FAULTS={
  'tags spelled out':['fubennor40-1040',c=>c.style.endsWith('Boss'),"document.querySelectorAll('.so-title').forEach(t=>{t.textContent='40-21\\n<size=30>夙愿的回响</size>'})"],
  'lettering moved':['fubennor40-1040',()=>true,"document.querySelectorAll('.so-title').forEach(t=>{t.style.marginLeft='6px'})"],
  'marks left out':['fubennor40-1040',c=>c.done&&c.marks.length&&!c.style.endsWith('Boss'),"document.querySelectorAll('.cell').forEach(c=>{c.querySelector('.so-chosen').previousSibling.remove()})"],
  'wrong size':['fubennor03fw-2003',c=>c.style.startsWith('FwRectangle'),"document.querySelectorAll('.cell>button').forEach(b=>{b.style.scale=1.25})"],
  'too light':['fubennor01-1001',c=>c.style==='Rectangle',"document.querySelectorAll('.so-picture').forEach(i=>{i.style.opacity=.7})"],
};

(async()=>{
  const list=path.join(REFS,'index.json');
  if(!fs.existsSync(list)){console.log('No pictures to compare with on this computer: tiles are not checked.');return;}
  const {cell,across,maps}=JSON.parse(fs.readFileSync(list,'utf8')),assets=openStageMapAssets(),ask=process.argv.slice(2),started=Date.now();
  const data=JSON.parse((await assets.read('maps.json')).body);assert.deepEqual(Object.keys(maps).sort(),Object.keys(data.maps).sort(),'the export and the pictures are of the same maps');
  const queue=Object.keys(maps).filter(k=>!ask.length||ask.includes(k)),browser=await chromium.launch({channel:'msedge'}),wrong=[],missed=[],all=[];let tiles=0;
  async function sheet(){
    const p=await browser.newPage({viewport:{width:across*cell[0],height:600}});p.setDefaultTimeout(30000);
    await p.route('**/*',async r=>{
      const name=decodeURIComponent(new URL(r.request().url()).pathname);
      if(name==='/')return r.fulfill({contentType:'text/html',body:PAGE});
      if(name.startsWith('/check/'))return r.fulfill({contentType:'image/webp',body:fs.readFileSync(path.join(REFS,path.basename(name)))});
      const found=await assets.read(path.basename(name));return found?.body?r.fulfill({contentType:found.type,body:found.body}):r.fulfill({status:404});
    });
    await p.goto('http://tiles.test/');await p.addStyleTag({path:path.join(RUNTIME,'stage-original.css')});await p.addScriptTag({content:'window.siteText=text=>text'});await p.addScriptTag({path:path.join(RUNTIME,'stage-original.js')});
    await p.evaluate(()=>PGRStageOriginal.load().then(()=>{}));
    p.measure=async(key,fault)=>{
      assert(await p.evaluate(draw,[key,maps[key],cell,across]),key+' is drawn');if(fault)await p.evaluate(fault);
      const shot='data:image/png;base64,'+(await p.locator('#sheet').screenshot()).toString('base64');
      return [await p.evaluate(compare,[shot,'/check/'+key+'.webp',maps[key].length,cell,across,LIMITS]),shot];
    };
    return p;
  }
  const over=got=>got.some((n,i)=>n>LIMITS[i][1]);
  try{
    await Promise.all([0,1,2,3].map(async()=>{
      const p=await sheet();
      for(let key;(key=queue.shift());){
        const [got,shot]=await p.measure(key);tiles+=got.length;all.push(...got);
        got.forEach((n,i)=>{if(over(n))wrong.push({key,i,n,shot,...maps[key][i]})});
      }
    }));
    if(!ask.length){
      const p=await sheet();
      for(const [name,[key,which,fault]] of Object.entries(FAULTS)){
        const [got]=await p.measure(key,fault),unseen=maps[key].filter((c,i)=>which(c)&&!over(got[i]));
        assert(maps[key].some(which));if(unseen.length)missed.push(name+' on '+unseen.map(c=>c.id+(c.done?' cleared ':' open ')+got[maps[key].indexOf(c)].join('/')).join());
      }
    }
    if(process.env.PGR_TEST_ALL)console.log('largest differences',[0,1].map(i=>all.map(n=>n[i]).sort((a,b)=>b-a).slice(0,12).join(' ')).join(' | '));
    if(wrong.length){
      wrong.sort((a,b)=>b.n[0]-a.n[0]);const p=await sheet(),worst=wrong.slice(0,24);
      await p.setContent('<body style="margin:0;width:1040px;font:16px sans-serif">'+worst.map(w=>`<div>${w.key} ${w.id} ${w.done?'cleared':'open'} ${w.n.join(' / ')} — client | page</div>`+['/check/'+w.key+'.webp',w.shot].map(src=>`<i style="display:inline-block;width:${cell[0]}px;height:${cell[1]}px;background:url(${src}) -${w.i%across*cell[0]}px -${Math.floor(w.i/across)*cell[1]}px"></i>`).join('')).join(''));
      await p.waitForLoadState('networkidle');fs.mkdirSync(path.dirname(OUT),{recursive:true});await p.locator('body').screenshot({path:OUT});
      for(const w of worst)console.error('differs',w.key,w.id,w.style,w.done?'cleared':'open',w.n.join(' / '));
    }
  }finally{await browser.close()}
  for(const m of missed)console.error('not noticed:',m);
  if(wrong.length||missed.length){process.exitCode=1;console.error(wrong.length+' of '+tiles+' tiles differ'+(wrong.length?', see '+OUT:''));}
  else console.log('Map tiles: PASS ('+tiles+' tiles on '+(ask.length||Object.keys(maps).length)+' maps, '+(Date.now()-started)+'ms)');
})().catch(e=>{console.error(e);process.exitCode=1});
