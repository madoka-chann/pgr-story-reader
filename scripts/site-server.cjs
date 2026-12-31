// Read-only production origin. Pass the release directory, never the offline library.
// node site-server.cjs --release D:\...\web --check
// node site-server.cjs --release D:\...\web --host 127.0.0.1 --port 8787
'use strict';
const fs=require('node:fs');
const fsp=fs.promises;
const path=require('node:path');
const http=require('node:http');
const {parseArgs,promisify}=require('node:util');
const {createHash}=require('node:crypto');
// The chosen design, written on <html> so the first paint already has it. The workbench keeps its choices in ui-harness.json.
function lookOf(){
  const {sets,choices}=JSON.parse(fs.readFileSync(path.join(__dirname,'../ui-harness.json'),'utf8'));
  const [[sys,{choices:chosen}]]=Object.entries(sets),marks={sys};
  for(const [id,value] of Object.entries(chosen))marks[choices[id][2]?.data??id]=value;
  return Object.entries(marks).map(([name,value])=>{
    if(!/^[a-z-]+$/.test(name)||!/^[a-z]+$/.test(value))throw Error('ui-harness.json: '+name+'='+value);
    return `data-${name}="${value}"`;
  }).join(' ');
}
const {pipeline}=require('node:stream/promises');
const {gzipSync,gunzip,brotliCompress,constants}=require('node:zlib');
const {appIcon,appManifestFor,appLanguages,pickAppLang}=require('./app-icon.cjs');
const {missingPicture}=require('./missing-picture.cjs');
const inflate=promisify(gunzip),brotli=promisify(brotliCompress);
const hash=data=>createHash('sha256').update(data).digest('hex');
const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const media={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.ogg':'audio/ogg','.mp4':'video/mp4','.webm':'video/webm',
  '.vtt':'text/vtt; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg',
  '.txt':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8','.bin':'application/octet-stream'
};
const json='application/json; charset=utf-8';
// 把网站添加到桌面当 App 时用的说明（按语言）和图标。
const appManifests=new Map(appLanguages.map(lang=>{
  const body=Buffer.from(appManifestFor(lang));
  return [lang,{type:'application/manifest+json; charset=utf-8',body,size:body.length,digest:hash(body)}];
}));
const appFiles=new Map([192,512].map(size=>['app-icon-'+size+'.png','image/png',appIcon(size)]).map(([name,type,body])=>[name,{type,body,size:body.length,digest:hash(body)}]));
const policy=[
  "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
  "form-action 'self'", "img-src 'self' data: blob:", "media-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "worker-src 'self' blob:"
].join('; ');
const headers={'X-Content-Type-Options':'nosniff','Content-Security-Policy':policy,
  'Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()','X-Frame-Options':'DENY'};
function validName(name){
  return name.length>0&&!/[\\:\x00-\x1f\x7f]/.test(name)&&
    !name.split('/').some(p=>!p||p.startsWith('.')||/[. ]$/.test(p));
}
function wants(coding,header=''){
  const accepted=new Map();
  for(const rule of header.toLowerCase().split(',')){
    const [name,...params]=rule.trim().split(/\s*;\s*/);
    const q=params.find(p=>p.startsWith('q='));
    accepted.set(name,q===undefined?1:Number(q.slice(2)));
  }
  return (accepted.get(coding)??accepted.get('*')??0)>0;
}
const wantsGzip=header=>wants('gzip',header);
// Multi-range or unknown range units receive a normal representation.
function byteRange(header,size){
  const m=/^bytes=(\d*)-(\d*)$/i.exec(header);
  if(!m||(!m[1]&&!m[2]))return null;
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  return start>end||start>=size?false:{start,end};
}
function finish(res,status,extra={}){
  res.writeHead(status,{...headers,'Cache-Control':'no-store','Content-Length':0,...extra});
  res.end();
}
function matches(list,etag){
  return list&&list.split(',').some(v=>v.trim()==='*'||v.trim().replace(/^W\//,'')===etag);
}
async function send(req,res,{type,digest,size,gzip,encoding=gzip?'gzip':'',immutable=false,age,body,file,csp,shared=false,nostore=false,vary=''},status=200){
  const etag='"'+digest+'"';
  const h={...headers,'Content-Type':type,'ETag':etag,'Vary':vary?'Accept-Encoding, '+vary:'Accept-Encoding',
    'Cache-Control':immutable?'public, max-age=31536000, immutable':age?'public, max-age='+age:'no-cache'};
  if(csp)h['Content-Security-Policy']=csp;
  if(encoding)h['Content-Encoding']=encoding;
  // Browsers still ask every time. Cloudflare may answer from nearby and look for a newer page meanwhile, once a rule there allows it.
  // The rule is set by hand; docs/资源与接入.md says how (发布到 Cloudflare 后面).
  if(shared)h['Cloudflare-CDN-Cache-Control']='public, max-age=300, stale-while-revalidate=86400';
  if(status!==200||nostore){h['Cache-Control']='no-store';delete h['Cloudflare-CDN-Cache-Control']}
  if(status===200&&!nostore&&matches(req.headers['if-none-match'],etag)){
    res.writeHead(304,h);
    return res.end();
  }
  if(file&&!encoding)h['Accept-Ranges']='bytes';
  const useRange=req.method==='GET'&&file&&!encoding&&(!req.headers['if-range']||req.headers['if-range']===etag);
  const range=useRange?byteRange(req.headers.range,size):null;
  if(range===false)return finish(res,416,{'Content-Range':'bytes */'+size});
  const {start,end}=range||{start:0,end:size-1};
  if(range)h['Content-Range']='bytes '+start+'-'+end+'/'+size;
  h['Content-Length']=end-start+1;
  res.writeHead(range?206:status,h);
  if(req.method==='HEAD'||!size)return res.end();
  if(body)return res.end(body);
  await pipeline(fs.createReadStream(file,{start,end}),res);
}
function buffered(body,type){
  const zip=gzipSync(body,{level:6});
  const variant=(body,gzip)=>({body,size:body.length,gzip,type,digest:hash(body)});
  const raw=variant(body,false),compressed=variant(zip,true);
  let best;
  const pick=(accepts,header)=>best&&wants('br',header)?best:accepts?compressed:raw;
  // Brotli at its strongest is about a fifth smaller but slow, so the server starts with gzip and does this meanwhile.
  pick.squeeze=async()=>{
    const small=await brotli(body,{params:{[constants.BROTLI_PARAM_QUALITY]:11,[constants.BROTLI_PARAM_LGWIN]:22,[constants.BROTLI_PARAM_SIZE_HINT]:body.length}});
    if(small.length<zip.length)best={...variant(small,false),encoding:'br'};
    pick.settled=true;
  };
  pick.bytes=body.length;
  return pick;
}
function escapeHTML(value){
  return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
// online: what only the public site needs, which is smaller programs and a worker that keeps the site for the next visit.
// slices: one section's part of the picture and sound lists. A static export has nobody to cut them and turns them off.
async function openRelease(dir, reader, {dev=false,online=false,slices=true,placeholders=false}={}){
  const devCsp=dev?`${policy}; script-src 'self' http://localhost:8400; connect-src 'self' http://localhost:8400`:undefined;
  const release=await fsp.realpath(dir);
  const site=path.join(release,'site');
  if(await fsp.realpath(site)!==site)throw Error('Visitor root must be a real directory');
  const manifestData=fs.readFileSync(path.join(release,'sha256.json'));
  const officialFx=await require('./official-fx.cjs').openOfficialFx(release,hash(manifestData));
  const manifest=new Map(Object.entries(JSON.parse(manifestData)).filter(([name])=>!name.startsWith('portal/')));
  const routes=readJson(path.join(release,'routes.json'));
  if(!manifest.size)throw Error('Empty release');
  for(const [name,digest] of manifest){
    if(/^pgr\/fx-capture-(?:art|media)\//i.test(name))throw Error('Offline capture assets in server release. Rebuild the visitor package.');
    if(!validName(name)||!(/^[a-f0-9]{64}$/).test(digest))throw Error('Invalid manifest entry');
    const match=/(?:^|\/)app-([0-9a-f]{24})\.(?:js|css)$/.exec(name);
    if(match&&!digest.startsWith(match[1]))throw Error('Fingerprint mismatch: '+name);
  }
  async function resolve(name){
    if(!manifest.has(name))throw Error('Not in visitor release: '+name);
    const file=path.join(site,name);
    if(await fsp.realpath(file)!==file)throw Error('Unexpected link in visitor tree');
    return file;
  }
  async function read(name){
    const data=await fsp.readFile(await resolve(name));
    if(hash(data)!==manifest.get(name))throw Error('Digest mismatch: '+name);
    return data;
  }
  // Older releases list the ordered bundles only in their verified index.
  const original=(await read('index.html')).toString('utf8');
  if(!original.includes('data-visitor="true"')||original.includes('data-action="import"'))throw Error('Expected a compatible visitor release');
  const head=original.split('</head>',1)[0];
  const scripts=[...head.matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
  const styles=[...head.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]);
  const directory=original.match(/data-directory-src="([^"]+)"/)?.[1];
  const logo=original.match(/<img src="(art\/media\/[^"]+)"/)?.[1];
  const library=head.match(/id="published-library">([^<]+)</)?.[1];
  if(!library||![...scripts,...styles,directory,logo].every(name=>manifest.has(name)))
    throw Error('Incomplete startup assets');
  const sourceTemplate=await fsp.readFile(path.join(__dirname,'../src/index.html'),'utf8');
  // Cloudflare keeps files by the ending of their name, and JSON is not among them. Under a versioned name ending in .js
  // the same answer can stay near the reader, and no cache ever holds an old one.
  const near=part=>online?'/edge/'+version+'/'+part+'.js':'/api/v1/'+part;
  const template=dev?sourceTemplate:sourceTemplate.replace(/<!-- impeccable-live-start -->[\s\S]*?<!-- impeccable-live-end -->\r?\n?/g,'');
  const lifeTree=require('./life-tree-assets.cjs').openLifeTreeAssets();
  const stageMaps=require('./stage-map-assets.cjs').openStageMapAssets();
  const richLines=require('./rich-lines.cjs').openRichLines();
  const languages=await require('./story-languages.cjs').openStoryLanguages();
  const storyVoices=await require('./story-voices.cjs').openStoryVoices();
  const videos=await require('./videos.cjs').openVideos();
  const siteMusic=await require('./site-music.cjs').openSiteMusic();
  const voiceLanguages=await require('./voice-languages.cjs').openVoiceLanguages();
  const dramaStage=await require('./drama-stage.cjs').openDramaStage();
  // What each file was before it was packed: the packed text no longer reads as data.
  const plain=new Map();
  const assembled=await require('./assemble.cjs').assemble({scripts,styles,directory},read,reader,storyVoices.chapters,officialFx,
    {name:routes['audio-manifest.js'],files:storyVoices.music,site:siteMusic.list,films:videos.voices,clientVideos:videos.client,voices:voiceLanguages.voices,english:voiceLanguages.films,battle:voiceLanguages.battle},(name,body)=>{plain.set(name,body);return online?require('./compact.cjs').compact(name,body):body});
  const overrides=new Map([...assembled.files].map(([name,body])=>
    [name,buffered(body,media[path.extname(name)])]));
  if(online)for(const name of [...scripts,...styles,directory])
    if(!overrides.has(name)&&!assembled.retired.has(name))overrides.set(name,buffered(await read(name),media[path.extname(name)]));
  const routeFile=key=>{
    const name=routes[key];
    if(!manifest.has(name)||!/(?:^|\/)app-[a-f0-9]{24}\.js$/.test(name)||!scripts.includes(name))
      throw Error('Invalid startup mapping: '+key);
    return name;
  };
  const catalogFile=routeFile('catalog.js');
  const deferred=[routeFile('art/reader-art.js'),routeFile('audio-manifest.js')];
  const special=routes['pgr/story-special-data.js']?routeFile('pgr/story-special-data.js'):'';
  const catalogScript=(await read(catalogFile)).toString('utf8').trim();
  if(!catalogScript.startsWith('window.PGRCatalog='))throw Error('Invalid catalogue source');
  const body=Buffer.from(catalogScript.slice('window.PGRCatalog='.length).replace(/;$/,''));
  const catalog=JSON.parse(body);
  const books=new Set(),movies=new Map(),titles=new Map();
  const label='战双剧情文库';
  for(const book of catalog.books){
    books.add(book.id);
    titles.set('book/'+book.id,book.title);
    for(const chapter of book.chapters){
      const id=chapter.movie;
      if(!id)continue;
      if(!/^[a-z0-9_-]+$/i.test(id)||!manifest.has('scenes/'+id+'.js'))throw Error('Missing scene: '+id);
      movies.set(id.toUpperCase(),id);
      if(!titles.has('movie/'+id))titles.set('movie/'+id,[chapter.title,book.title].filter(Boolean).join(' · '));
    }
  }
  if(!movies.size)throw Error('Empty movie catalogue');
  const textOf=async name=>{const next=assembled.built.get(name)??name;return assembled.files.get(next)??await read(next)};
  let sceneAssets=null;
  if(slices){
    // Battle lines, the rain, one shared backdrop and the speakers of 3D scenes are named by the programs instead of the scene.
    const startup=await Promise.all(scripts.filter(name=>name!==catalogFile&&!deferred.includes(name)).map(async name=>(plain.get(name)??await read(name)).toString('utf8')));
    const battle=/window\.PGRBattleDialogue\s*=\s*(\{.*\});\s*$/m.exec(startup.find(text=>/window\.PGRBattleDialogue\s*=\s*\{/.test(text)));
    const {movies:links,stages}=JSON.parse(battle[1]);
    sceneAssets=require('./scene-assets.cjs').openSceneAssets({art:await textOf(deferred[0]),audio:await textOf(deferred[1]),
      extra:id=>(links[id]??[]).map(stage=>stages[stage]),
      always:['6366',...startup.flatMap(text=>[...text.matchAll(/"voiceCueId":"?(\d+)/g),...text.matchAll(/["'](Assets\/Product\/[^"'\\]+?\.(?:png|jpg|tga))["']/gi),...text.matchAll(/\b\d{6,7}:siteText\("([^"]+)"\)/g)].map(([,name])=>name))]});
  }
  // The voice list of a section travels with its pictures, which saves two more trips before the first word is heard.
  const spokenParts=new Map();
  if(slices)await Promise.all(Object.values(storyVoices.chapters).map(async key=>{
    const {scenes}=JSON.parse(await dialogue(key));
    for(const [movie,part] of Object.entries(scenes)){
      if(!spokenParts.has(movie))spokenParts.set(movie,[]);
      spokenParts.get(movie).push([key,part]);
    }
  }));
  async function dialogue(key){
    const name='story-data/dialogue/'+key+'.json',recording=await storyVoices.find(name);
    if(!recording)throw Error('Missing dialogue list: '+key);
    return fsp.readFile(recording.file,'utf8');
  }
  const lazy=new Set([catalogFile,...deferred,special]);
  const url=name=>escapeHTML(assembled.built.get(name)??name);
  const slots={
    look:lookOf(),directory:url(directory),logo:url(logo),library,screen:escapeHTML(assembled.screen),language:escapeHTML(assembled.language),
    texts:escapeHTML(JSON.stringify(assembled.texts)),languages:languages.languages.join(' '),
    movieAssets:deferred.map(url).join(' '),specialAssets:url(special),sceneAssets:slices?'scene-assets/':'',worker:online?'/worker.js':'',
    styles:styles.map(name=>'<link rel="stylesheet" href="'+url(name)+'">').join('\n  '),
    scripts:scripts.filter(name=>!lazy.has(name)).map(name=>'<script defer src="'+url(name)+'"></script>').join('\n  ')
  };
  // Link previews and the first screen identify the requested chapter even
  // before JS loads. Only trusted catalogue titles enter the escaped markup.
  const pages=new Map();
  function page(name,gzip){
    const key=titles.has(name)?name:'';
    if(!pages.has(key)){
      const title=escapeHTML(key?titles.get(key)+' · '+label:label+' · 剧情目录');
      const markup=template.replace(/\{\{(\w+)\}\}/g,(_,slot)=>{
        if(slot==='title')return title;
        if(slot==='preload')return slices&&key.startsWith('movie/')?['movies/','scene-assets/'].map(part=>
          '<link rel="preload" href="'+near(part+encodeURIComponent(key.slice(6)))+'" as="fetch" crossorigin>').join('\n  '):'<link rel="preload" href="'+url(directory)+'" as="script">';
        if(slot==='catalog')return near('catalog');
        if(slot==='edge')return online?'/edge/'+version+'/':'';
        if(!Object.hasOwn(slots,slot))throw Error('Unknown page slot: '+slot);
        return slots[slot];
      });
      if(pages.size>=48)pages.delete(pages.keys().next().value);
      pages.set(key,buffered(Buffer.from(markup),media['.html']));
    }
    return devCsp?{...pages.get(key)(gzip),csp:devCsp}:pages.get(key)(gzip);
  }
  const index=buffered(body,json);
  // An audio or video-only update can leave the HTML completely unchanged.
  const version=createHash('sha256').update(manifestData).update(JSON.stringify(routes))
    .update(fs.readFileSync(__filename)).update(fs.readFileSync(path.join(__dirname,'scene-assets.cjs'))).update(template).update(assembled.version).update(languages.version).update(dramaStage.version).digest('hex').slice(0,16);
  const assets=hash(manifestData).slice(0,16);
  const shell=[...styles,...scripts.filter(name=>!lazy.has(name)),directory].map(name=>'/'+(assembled.built.get(name)??name));
  const worker=buffered(online?await require('./compact.cjs').buildWorker({version,assets,shell:[
    {url:'/index.html',revision:version},{url:near('catalog'),revision:null},{url:'/'+logo,revision:assets},
    ...[...shell,'/'+assembled.screen,'/'+assembled.language].map(url=>({url,revision:null}))]}):
    // A site without the worker takes back the one an earlier version left.
    Buffer.from("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(names=>Promise.all(names.map(name=>caches.delete(name)))).then(()=>self.registration.unregister())));"),media['.js']);
  const health=buffered(Buffer.from(JSON.stringify({ok:true,version,books:books.size,movies:movies.size})),json);
  // The offline scene is a strict PGRLocal.register wrapper around gzip JSON.
  // Never execute a resource file. Browsers accepting gzip receive the original
  // compressed bytes. Concurrent misses share one read and one verification.
  const cache=new Map(),pending=new Map(),limit=32*1024*1024;
  let bytes=0;
  async function packet(id){
    const key='scenes/'+id+'.js';
    const text=(await read(key)).toString('ascii').trim();
    const prefix='PGRLocal.register("s/'+id+'","';
    if(!text.startsWith(prefix)||!text.endsWith('");'))throw Error('Unexpected scene: '+id);
    const payload=text.slice(prefix.length,-3);
    if(!/^[A-Za-z0-9+/]+={0,2}$/.test(payload))throw Error('Invalid payload: '+id);
    const original=Buffer.from(payload,'base64');
    if(original.readUInt16BE(0)!==0x1f8b)throw Error('Invalid scene gzip: '+id);
    const body=await dramaStage.scene(id,hash(original))??original;
    const result={type:json,body,size:body.length,gzip:true,digest:hash(body)};
    if(body.length<=limit){
      while(bytes+body.length>limit){
        const first=cache.keys().next().value;
        bytes-=cache.get(first).size;
        cache.delete(first);
      }
      cache.set(id,result);bytes+=body.length;
    }
    return result;
  }
  async function scene(id,gzip){
    let item=cache.get(id);
    if(item){cache.delete(id);cache.set(id,item)}
    else{
      if(!pending.has(id))pending.set(id,packet(id).finally(()=>pending.delete(id)));
      item=await pending.get(id);
    }
    if(gzip)return item;
    const raw=await inflate(item.body,{maxOutputLength:64*1024*1024});
    return {type:json,body:raw,size:raw.length,digest:hash(raw)};
  }
  const slicesReady=new Map();
  async function slice(id){
    let item=slicesReady.get(id);
    if(!item){
      const scene_=JSON.parse((await scene(id,false)).body),result=sceneAssets({...scene_,stageRoles:null,stageLips:null,stageAssets:null},id),voices={};
      for(const [key,part] of spokenParts.get(id.toUpperCase())??[])voices[key]=JSON.parse(await dialogue(part));
      item=buffered(Buffer.from(JSON.stringify({id,...result,voices})),json);
    }
    slicesReady.delete(id);slicesReady.set(id,item);
    if(slicesReady.size>200)slicesReady.delete(slicesReady.keys().next().value);
    return item;
  }
  // Runs once the site answers. Until a file is squeezed it is cached for a minute only, so that nobody keeps the larger copy for a year.
  async function squeeze(){
    const all=[...overrides.values(),index].sort((a,b)=>a.bytes-b.bytes);
    for(const item of all)await item.squeeze();
  }
  if(online)for(const item of overrides.values())item.waiting=true;
  async function verify(){
    let size=0,checked=0;
    const queue=manifest.keys();
    async function worker(){
      for(const name of queue){
        const digest=createHash('sha256');
        for await(const chunk of fs.createReadStream(await resolve(name))){digest.update(chunk);size+=chunk.length}
        if(digest.digest('hex')!==manifest.get(name))throw Error('Digest mismatch: '+name);
        checked++;
      }
    }
    await Promise.all(Array.from({length:4},worker));
    const ids=movies.values();
    async function checkMovies(){
      for(const id of ids){
        const parsed=JSON.parse((await scene(id,false)).body);
        if(parsed.id!==id||!Array.isArray(parsed.lines)||!Array.isArray(parsed.nodes))throw Error('Bad scene '+id);
      }
    }
    await Promise.all(Array.from({length:3},checkMovies));
    return {version,files:checked,bytes:size,books:books.size,movies:movies.size,
      storyVoices:await storyVoices.verify(),videos:await videos.verify(),siteMusic:await siteMusic.verify(),voiceLanguages:await voiceLanguages.verify(),dramaStage:await dramaStage.verify(),officialFx:await officialFx?.verify(),languages:await languages.verify()};
  }
  async function handle(req,res){
    if(req.method!=='GET'&&req.method!=='HEAD')return finish(res,405,{Allow:'GET, HEAD'});
    const [raw,query='']=req.url.split('?',2),asked=/(?:^|&)v=([a-f0-9]{16})(?:&|$)/.exec(query)?.[1];
    let current=asked===version;
    if(!raw.startsWith('/')||/%2f|%5c/i.test(raw))return finish(res,404);
    let name;
    try{name=decodeURIComponent(raw.slice(1))}catch{return finish(res,400)}
    const edge=/^edge\/([a-f0-9]{16})\/((?:catalog|movies\/[\w-]+|scene-assets\/[\w-]+))\.js$/.exec(name);
    // A page of the version before asks under its own name. It gets today's answer, which nobody keeps.
    if(edge){name='api/v1/'+edge[2];current=edge[1]===version}
    const gzip=wantsGzip(req.headers['accept-encoding']);
    if(/^(?:story|bookshelf)\/?$/.test(name)){
      const target=new URL(req.url,'http://127.0.0.1');
      target.pathname='/';
      if(!target.searchParams.has('section'))target.searchParams.set('section','story');
      if(name.startsWith('bookshelf')&&!target.searchParams.has('read'))target.searchParams.set('read','novel');
      return res.writeHead(302,{Location:target.pathname+target.search}).end();
    }
    if(/^(?:movie|book)\/[a-zA-Z0-9_-]+\/$/.test(name)){
      return res.writeHead(308,{Location:req.url.replace(/\/(?=\?|$)/,'')}).end();
    }
    if(name&&!validName(name))return finish(res,404);
    const recording=await storyVoices.find(name);
    if(recording)return send(req,res,{type:media[path.extname(name)],...recording,immutable:true});
    const track=await siteMusic.find(name);
    if(track)return send(req,res,{type:media['.ogg'],...track,immutable:true});
    const spokenLine=await voiceLanguages.find(name);
    if(spokenLine)return send(req,res,{type:media['.m4a'],...spokenLine,immutable:true});
    const staged=await dramaStage.find(name);
    if(staged)return send(req,res,{type:staged.gzip?json:media[path.extname(name)],...staged,immutable:true});
    const video=await videos.find(name);
    if(video)return send(req,res,{type:media[path.extname(name)],...video,age:86400});
    const tree=/^api\/v1\/lifetree-assets\/([a-zA-Z0-9._-]+)$/.exec(name);
    if(tree){
      const asset=await lifeTree.read(tree[1]);
      if(!asset)return finish(res,404);
      // A deployment without the client art says so quietly; the reader then draws its own.
      if(!asset.body)return res.writeHead(204,headers).end();
      return send(req,res,{type:asset.type,body:asset.body,size:asset.body.length,digest:asset.digest??=hash(asset.body),age:86400});
    }
    const mapPart=/^api\/v1\/stage-map-assets\/([a-z0-9.-]+)$/.exec(name);
    if(mapPart){
      const asset=await stageMaps.read(mapPart[1]);
      if(!asset)return finish(res,404);
      if(!asset.body)return res.writeHead(204,headers).end();
      return send(req,res,{type:asset.type,body:asset.body,size:asset.body.length,digest:asset.digest??=hash(asset.body),immutable:asset.named});
    }
    // The official translations: names, one section, one part of the search, or who appears where.
    const spoken=/^api\/v1\/languages\/([a-z]{2})\/(names\.js|names|archive|(?:story|search|cast)\/[A-Za-z0-9_-]+)$/.exec(name);
    if(spoken){
      const [,lang,want]=spoken,part=await languages.read(lang,want.replace(/^names\.js$/,'names').replace(/^story\//,'s/').replace(/^search\//,'q/').replace(/^cast\//,'c/'));
      if(!part)return languages.languages.includes(lang)?finish(res,404):res.writeHead(204,headers).end();
      if(want==='names.js'){
        const body=gzipSync(Buffer.concat([Buffer.from('PGRText.dictionary('),await inflate(part.body),Buffer.from(');')]));
        Object.assign(part,{body,size:body.length,type:media['.js'],digest:hash(body)});
      }
      if(gzip)return send(req,res,part);
      const raw=await inflate(part.body,{maxOutputLength:64*1024*1024});
      return send(req,res,{type:part.type,body:raw,size:raw.length,digest:hash(raw)});
    }
    const rich=/^api\/v1\/rich-lines\/([A-Za-z0-9]{4,20})\.json$/.exec(name);
    if(rich){
      const body=await richLines.read(rich[1].toUpperCase());
      if(!body)return res.writeHead(204,headers).end();
      return send(req,res,{type:'application/json; charset=utf-8',body,size:body.length,digest:hash(body)});
    }
    if(officialFx&&/^official-(?:fx|role)\//.test(name)){
      const asset=await officialFx.read(name);
      if(asset)return send(req,res,asset);
      return finish(res,404);
    }
    if(overrides.has(name)){
      const item=overrides.get(name),ready=!item.waiting||item.settled;
      return send(req,res,{...item(gzip,req.headers['accept-encoding']),immutable:ready,age:60});
    }
    if(name==='worker.js')return send(req,res,worker(gzip));
    if(assembled.retired.has(name)||name.startsWith('portal/')||name==='portal')return finish(res,404);
    if(name==='app.webmanifest'){
      const askedLang=/(?:^|&)lang=([a-z]{2})(?:&|$)/.exec(query)?.[1];
      const item=askedLang?appManifests.get(askedLang)||appManifests.get('zh'):appManifests.get(pickAppLang(req.headers['accept-language']));
      return send(req,res,askedLang?item:{...item,vary:'Accept-Language'});
    }
    if(appFiles.has(name))return send(req,res,appFiles.get(name));
    if(name==='api/v1/health')return send(req,res,health(gzip));
    if(name==='api/v1/catalog')return send(req,res,{...index(gzip,req.headers['accept-encoding']),immutable:current});
    const api=/^api\/v1\/movies\/([a-zA-Z0-9_-]+)$/.exec(name);
    if(api){
      const id=movies.get(api[1].toUpperCase());
      if(!id)return finish(res,404);
      return send(req,res,{...await scene(id,gzip),immutable:current});
    }
    const part=sceneAssets&&/^api\/v1\/scene-assets\/([a-zA-Z0-9_-]+)$/.exec(name);
    if(part){
      const id=movies.get(part[1].toUpperCase());
      if(!id)return finish(res,404);
      return send(req,res,{...(await slice(id))(gzip),immutable:current});
    }
    // The worker asks for index.html and must get this very version, so that name is never shared.
    if(!name||name==='index.html'||name==='directory')return send(req,res,{...page('',gzip),shared:online&&name!=='index.html'});
    const link=/^(movie|book)\/([a-zA-Z0-9_-]+)$/.exec(name);
    if(link){
      const movie=link[1]==='movie';
      const id=movie?movies.get(link[2].toUpperCase()):books.has(link[2])&&link[2];
      if(id)return send(req,res,{...page(link[1]+'/'+id,gzip),shared:online});
      // A removed public link keeps a real 404. The reader shows the directory
      // and its recovery notice, so a visitor can keep browsing.
      return send(req,res,page('',gzip),404);
    }
    // A page kept nearby can outlive the programs it names. It then asks for itself again under an address nobody has kept.
    if(online&&req.headers['sec-fetch-dest']==='script'&&!manifest.has(name)&&/(^|\/)app-[a-f0-9]{24}\.js$/.test(name)){
      const body=Buffer.from('{const u=new URL(location.href);if(u.searchParams.get("fresh")!=="'+version+'"){u.searchParams.set("fresh","'+version+'");location.replace(u)}}');
      return send(req,res,{type:media['.js'],body,size:body.length,digest:hash(body),nostore:true});
    }
    // 缺图时画一张占位图，网页不用改；声音缺了就答 404，播放器会自己跳过。正式网站照旧答 404。
    const missing=()=>placeholders&&missingPicture(name)?send(req,res,{...missingPicture(name),nostore:true}):finish(res,404);
    if(!manifest.has(name)||name.endsWith('.gz')||name.startsWith('scenes/'))return missing();
    const type=media[path.extname(name).toLowerCase()]||(name==='pgr/story-spine-art/LICENSE'?media['.txt']:null);
    if(!type)return finish(res,404);
    const zip=gzip&&!req.headers.range&&manifest.has(name+'.gz');
    const key=zip?name+'.gz':name;
    const file=await resolve(key).catch(error=>{if(error.code==='ENOENT'&&placeholders)return null;throw error;});
    if(!file)return missing();
    const stat=await fsp.stat(file);
    if(!stat.isFile())return finish(res,404);
    return send(req,res,{type,digest:manifest.get(key),size:stat.size,gzip:zip,
      // Other names say nothing about the content. The worker adds the version of the package; without it a day is long enough.
      immutable:asked===assets||/(^|\/)app-[a-f0-9]{24}\.(js|css)$/.test(name),age:86400,file});
  }
  function server(){
    const srv=http.createServer({headersTimeout:15000,requestTimeout:30000,keepAliveTimeout:5000},(req,res)=>{
      handle(req,res).catch(error=>{
        if(res.destroyed||error.code==='ERR_STREAM_PREMATURE_CLOSE'||error.code==='ECONNRESET')return;
        console.error('Reader request failed:',error.code||error.message);
        if(res.headersSent)res.destroy();else finish(res,500);
      });
    });
    srv.maxRequestsPerSocket=1000;
    return srv;
  }
  return {server,verify,version,squeeze,books:books.size,movies:movies.size,
    assembled:{files:[...assembled.files.keys()],retired:[...assembled.retired]}};
}

async function main(){
  const {values}=parseArgs({options:{release:{type:'string'},check:{type:'boolean'},
    host:{type:'string',default:'127.0.0.1'},port:{type:'string',default:'8787'}}});
  if(!values.release)throw Error('Use --release <generated WebPreview folder> [--check] [--host 127.0.0.1] [--port 8787]');
  const release=await openRelease(values.release,await require('./assemble.cjs').buildReader(),{online:true});
  if(values.check){console.log(JSON.stringify(await release.verify()));return}
  const port=Number(values.port);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');
  const srv=release.server();
  srv.on('error',e=>{console.error(e.message);process.exitCode=1});
  srv.listen(port,values.host,()=>{
    console.log('PGR '+release.version+' ('+release.movies+' movies) http://'+values.host+':'+srv.address().port+'/');
    release.squeeze().then(()=>console.log('Brotli ready'),error=>console.error('Brotli:',error.message));
  });
  const stop=()=>{
    const timeout=setTimeout(()=>srv.closeAllConnections(),15000);
    timeout.unref();
    srv.close(()=>clearTimeout(timeout));
  };
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
module.exports={openRelease,lookOf,byteRange,wantsGzip};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
