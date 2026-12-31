// Which files a chapter needs, worked out from its scene data and the release's own indexes.
// Lists lean towards too much: a face or a cue that a branch may use is included. Downloads per chapter
// and the chapters packed into the APK both come from here.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {pathToFileURL}=require('node:url');

function scenePacket(site,id){
  const text=fs.readFileSync(path.join(site,'scenes',id+'.js'),'ascii');
  return Buffer.from(text.slice(text.indexOf(',')+2,text.lastIndexOf('"')),'base64');
}
const lower=value=>String(value??'').replaceAll('\\','/').trim().toLowerCase();
const stem=value=>lower(value).split('/').pop().replace(/\.prefab$/,'');
function strings(value,visit){
  if(typeof value==='string')visit(value);
  else if(value&&typeof value==='object')for(const item of Object.values(value))strings(item,visit);
}

async function openChapterFiles({root,release,fx}){
  const site=path.join(release,'site');
  const manifest=new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(release,'sha256.json')))));
  // The data lines of the scripts this release's page loads. They are JSON; nothing from the release is run.
  const page=fs.readFileSync(path.join(site,'index.html'),'utf8'),scope={};
  const names=[...page.split('</head>',1)[0].matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
  let code='';
  names.push(page.match(/data-directory-src="([^"]+)"/)[1],'pgr/story-spine-art/index.js');
  for(const name of names){
    code+=fs.readFileSync(path.join(site,name),'utf8').replace(/^window\.(PGR\w+)\s*=\s*([{[].*?);?\r?$/gm,(line,key,data)=>{
      try{scope[key]=JSON.parse(data);return ''}catch{return line /* page code, not a data line */}
    })+'\n';
  }
  const need=name=>{if(!scope[name])throw Error('Release index missing: '+name);return scope[name]};
  const art=need('PGRArt'),audio=need('PGRAudio'),video=need('PGRVideo'),spines=need('PGRSpines'),
    skeletons=need('PGRStorySpineIndex'),catalog=need('PGRCatalog'),stages=need('PGRStageDirectoryData');
  const effects=fx?JSON.parse(fs.readFileSync(path.join(fx,'manifest.json'))):null;

  // Films shown inside a scene, and those a stage plays before or after it.
  const films=new Map();
  const show=(movie,id)=>{if(!films.has(movie))films.set(movie,new Set());films.get(movie).add(id)};
  for(const record of Object.values(video.storyAnchors||{}))show(record.movie,record.id);
  for(const stage of Object.values(video.readingStages||{}))
    for(const movie of [...stage.before||[],...stage.after||[]])for(const item of stage.videos||[])show(movie,item.id);

  function sceneFiles(id){
    const scene=JSON.parse(gunzipSync(scenePacket(site,id))),files=new Set();
    const add=(name,base='')=>{if(name&&manifest.has(base+name))files.add(base+name)};
    const picture=value=>add(art.assets[lower(value)]?.file,'art/');
    const cue=value=>add(audio.cues[value]?.file);
    const voice=value=>{
      const record=audio.voices[value];
      if(!record)return;
      const clip=record.languages?.zh||(!record.languages&&record)||record.languages?.[record.originalVoiceLanguage];
      add(clip?.file);
    };
    const effect=key=>{
      const row=effects?.catalog.index[key];
      if(row)for(const item of [row,...Object.values(row.variants||{})])files.add('official-fx/'+item.file);
    };
    const skeleton=value=>{
      const key=skeletons[lower(value)];
      if(key)for(const name of ['index','spine-webgl',key])add('pgr/story-spine-art/'+name+'.js');
    };
    const film=value=>{
      const item=video.videoIds[value];
      if(item)strings(item,text=>add(text));
    };
    const roles=new Set(),faces=new Set(['1']);
    for(const node of scene.nodes){
      const params=node.params||{},values=Object.values(params);
      strings(params,text=>{for(const part of text.split('|')){picture(part);skeleton(part);effect(stem(part))}});
      if(node.type>=200&&node.type<300)for(const value of values){if(art.roles[value]||spines.roles[value])roles.add(String(value));else faces.add(String(value))}
      // Dialogue voices: story-graph.js names the field per action type. Any known voice id counts here.
      for(const value of values)voice(value);
      if(node.type===401)cue(params[2]);
      if([503,512].includes(node.type))film(params[1]);
    }
    for(const line of scene.lines)voice(line.voiceCueId);
    for(const id of roles){
      const role=art.roles[id];
      if(role){picture(role.body);for(const face of faces)picture(role.faces?.[face])}
      const spine=spines.roles[id];
      if(spine)for(const group of [spine.animations,spine.talk])for(const n of faces)add(group?.[n]?.file,'art/');
    }
    for(const shown of films.get(id)||[])film(shown);
    if(effects?.catalog.drama[id])strings(effects.catalog.drama[id],text=>effect(text));
    for(const [name] of Object.entries(effects?.files||{})){
      const role=/^official-role\/(\d+)\./.exec(name)?.[1];
      if(role&&roles.has(role))files.add(name);
    }
    return files;
  }
  const directoryArt=(data,files)=>strings(data,text=>{
    const name='pgr/game-directory-art/'+text;
    if(manifest.has(name))files.add(name);
  });
  function chapterFiles(book){
    const files=new Set();
    for(const chapter of book.chapters)if(chapter.movie)for(const name of sceneFiles(chapter.movie))files.add(name);
    directoryArt(stages[book.id],files);
    return files;
  }
  // Card pictures and character heads of the 3D directory. The page builds the same model.
  async function directoryFiles(){
    const {buildLifeTreeModel,attachGameCovers}=await import(pathToFileURL(path.join(root,'engine/runtime/life-tree-data.mjs')));
    const before=globalThis.window,files=new Set();
    globalThis.window=scope;
    try{
      const model=buildLifeTreeModel(catalog.books,()=>({ready:0,done:0,total:0}));
      const add=name=>{directoryArt(name,files);return name};
      attachGameCovers([...model.allNodes,...model.extras],add);
    }finally{globalThis.window=before}
    for(const role of Object.values(scope.PGRPlotExhibitionData?.characters||{}))directoryArt(role.head,files);
    // Buttons, frames and effects that every map shares: named by the page's code and styles, or by data that belongs to no chapter.
    for(const name of page.match(/(?:[\w-]+\/)*app-[a-f0-9]{24}\.css/g)||[])code+=fs.readFileSync(path.join(site,name),'utf8');
    for(const [text] of code.matchAll(/[\w.\/-]+\.(?:webp|png|jpg)/g))directoryArt(text.replace(/^.*game-directory-art\//,''),files);
    for(const name of manifest)if(name.startsWith('pgr/game-directory-art/stage-native-detail/'))files.add(name);
    for(const name of ['PGRStageEffectsData','PGRStageTreasureData','PGRStageAchievementData','PGRGameDirectoryData'])directoryArt(scope[name],files);
    return files;
  }
  // Every picture of every map. Several maps build their file names in code, so no list per chapter is sure to be whole.
  const mapFiles=()=>[...manifest].filter(name=>/^pgr\/(?:game-directory-art|map-spine-live-art)\//.test(name));
  return {site,manifest,catalog,sceneFiles,chapterFiles,directoryFiles,mapFiles};
}
module.exports={openChapterFiles,scenePacket};
