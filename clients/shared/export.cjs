// Writes the reader as static files for the Android client:
//   node clients/shared/export.cjs <output> [--chapters pgr-1000,pgr-1045]
// site/      what the page asks for, named by its address. Packed files get one more letter (.gzz), because the
//            Android build unpacks and renames *.gz on its own.
// chapters/  index.json, and one file list with sizes and SHA-256 per chapter for downloads.
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {createHash}=require('node:crypto');
const {parseArgs}=require('node:util');
const {main}=require('../tools.cjs');
const root=path.resolve(__dirname,'../..');
const {finder}=require('./resources.cjs');
const {openChapterFiles,scenePacket}=require('./chapter-files.cjs');

// Small chapters that together have pictures, effects, a film (14) and dialogue voices (6033).
const SAMPLES=['pgr-1000','pgr-1001','pgr-1014','pgr-6033'];
const heavy=/^(?:art\/media|audio|video|video-voices|video-subtitles|scenes|portal|pgr\/story-spine-art|pgr\/game-directory-art|pgr\/map-spine-live-art)\//;
const digest=data=>createHash('sha256').update(data).digest('hex');
const stored=name=>name.endsWith('.gz')?name+'z':name;

async function exportSite(out,chapters=SAMPLES){
  const found=finder(root).search([process.env.PGR_RELEASE,root,main]);
  if(!found)throw Error('没有找到资源包。请用 PGR_RELEASE 指定。');
  for(const [key,value] of Object.entries(found.env))process.env[key]??=value;
  process.env.PGR_VOICE_LANGUAGES='off'; // 章节包只带中文
  process.env.PGR_STORY_VOICES='off'; // 章节包还没有收这些录音，用原来的音乐
  const {openRelease}=require('../../scripts/site-server.cjs');
  const {buildReader}=require('../../scripts/assemble.cjs');
  const release=await openRelease(found.release,await buildReader(),{slices:false});
  const lock=JSON.parse(await fs.readFile(path.join(root,'official-fx.lock.json')));
  const fx=path.join(found.release,'../..',path.relative('private',lock.path));
  const hasFx=await fs.access(path.join(fx,'manifest.json')).then(()=>true,()=>false);
  const lists=await openChapterFiles({root,release:found.release,fx:hasFx?fx:null});
  const manifest=JSON.parse(await fs.readFile(path.join(found.release,'sha256.json')));
  const effects=hasFx?JSON.parse(await fs.readFile(path.join(fx,'manifest.json'))).files:{};

  await fs.rm(out,{recursive:true,force:true});
  const made=new Set();
  async function put(name,body){
    const file=path.join(out,name);
    if(!made.has(path.dirname(file))){await fs.mkdir(path.dirname(file),{recursive:true});made.add(path.dirname(file))}
    await fs.writeFile(file,body);
  }
  const source=name=>name.startsWith('official-')?path.join(fx,name):path.join(lists.site,name);
  const size=new Map();
  const sizeOf=async name=>{if(!size.has(name))size.set(name,effects[name]?.size??(await fs.stat(source(name))).size);return size.get(name)};
  const hashOf=name=>effects[name]?.sha256??manifest[name];
  async function pool(items,work,width=12){
    const queue=items[Symbol.iterator]();
    await Promise.all(Array.from({length:width},async()=>{for(const item of queue)await work(item)}));
  }

  // Pages and assembled programs come from the running server, so both clients show the same thing.
  const server=release.server();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const agent=new http.Agent({keepAlive:true});
  const get=url=>new Promise((resolve,reject)=>http.get({agent,port:server.address().port,host:'127.0.0.1',path:url},res=>{
    const parts=[];res.on('data',part=>parts.push(part));
    res.on('end',()=>res.statusCode===200?resolve(Buffer.concat(parts)):reject(Error(res.statusCode+' '+url)));
  }).on('error',reject));
  const report={version:release.version,resources:lists.catalog.books.length};
  let page;
  try{
    page=(await get('/')).toString('utf8');
    const bridge='<script src="/__client/bridge.js"></script>\n  ';
    if(page.split('<meta charset="utf-8">').length!==2)throw Error('Page template changed: no place for the client script');
    await put('site/index.html',page.replace('<meta charset="utf-8">',m=>m+'\n  '+bridge.trimEnd()));
    for(const name of release.assembled.files)await put('site/'+name,await get('/'+name));
    await put('site/api/v1/catalog',await get('/api/v1/catalog'));
    await put('site/api/v1/health',await get('/api/v1/health'));
  }finally{server.close();server.closeAllConnections();agent.destroy()}

  // Only the versions of app-*.js/css that this page names; older ones stay in the release.
  const named=new Set(page.match(/(?:[\w-]+\/)*app-[a-f0-9]{24}\.(?:js|css)/g));
  const replaced=new Set([...release.assembled.files,...release.assembled.retired]);
  const wanted=new Set(await lists.directoryFiles());
  for(const name of lists.manifest){
    if(heavy.test(name)||name.endsWith('.gz')||name==='index.html'||name==='dictionary-data.js'||replaced.has(name))continue;
    if(/(?:^|\/)app-[a-f0-9]{24}\.(?:js|css)$/.test(name)&&!named.has(name))continue;
    wanted.add(name);
  }
  const index=[],maps={id:'maps',title:'目录与地图素材',category:'所有章节的地图'};
  for(const book of [maps,...lists.catalog.books]){
    const names=[...book===maps?lists.mapFiles():lists.chapterFiles(book)].filter(name=>!wanted.has(name)).sort();
    const rows=[];let bytes=0;
    for(const name of names){const length=await sizeOf(name);bytes+=length;rows.push([name,length,hashOf(name)])}
    index.push({id:book.id,title:book.title,category:book.category,files:rows.length,bytes});
    await put('chapters/'+book.id+'.json',JSON.stringify(rows));
  }
  const unknown=chapters.filter(id=>!index.some(row=>row.id===id));
  if(unknown.length)throw Error('没有这些章节：'+unknown.join('、'));
  await put('chapters/index.json',JSON.stringify({release:path.basename(found.release),effects:path.posix.relative('private',lock.path),included:chapters,chapters:index}));
  for(const id of chapters)for(const name of lists.chapterFiles(lists.catalog.books.find(book=>book.id===id)))wanted.add(name);

  let bytes=0;
  await pool(wanted,async name=>{
    const body=await fs.readFile(source(name));
    if(digest(body)!==hashOf(name))throw Error('Digest mismatch: '+name);
    bytes+=body.length;await put('site/'+stored(name),body);
  });
  const movies=new Set(lists.catalog.books.flatMap(book=>book.chapters.map(chapter=>chapter.movie)).filter(Boolean));
  await pool(movies,async id=>{
    const body=scenePacket(lists.site,id);bytes+=body.length;
    await put('site/api/v1/movies/'+id.toUpperCase()+'.gzz',body);
  });
  const {openLifeTreeAssets}=require('../../scripts/life-tree-assets.cjs'),tree=openLifeTreeAssets(),art=process.env.PGR_LIFE_TREE_ASSETS;
  for(const folder of ['models-v2','exhibition','covers','tips']){
    for(const name of await fs.readdir(path.join(art,folder)).catch(()=>[])){
      if(/^story-tree-(?!gold\.)/.test(name))continue;   // states the directory does not use yet
      const asset=await tree.read(name);
      if(asset?.body){bytes+=asset.body.length;await put('site/api/v1/lifetree-assets/'+name,asset.body)}
    }
  }
  return {...report,files:wanted.size,movies:movies.size,megabytes:Math.round(bytes/1e6),included:chapters};
}
module.exports={exportSite,stored};
if(require.main===module){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{chapters:{type:'string'}}});
  if(!positionals[0])throw Error('用法：node clients/shared/export.cjs <输出目录> [--chapters 章节编号,…]');
  exportSite(path.resolve(positionals[0]),values.chapters?.split(',')).then(result=>console.log(JSON.stringify(result)),
    error=>{console.error(error);process.exitCode=1});
}
