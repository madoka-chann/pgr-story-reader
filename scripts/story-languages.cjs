// The official translations, kept outside Git. One package per language holds
// already compressed parts, read by position. Without them the site has the Chinese text only.
'use strict';
const fsp=require('node:fs').promises;
const {privatePath}=require('./private-path.cjs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const root=process.env.PGR_STORY_LANGUAGES||privatePath('languages');
const type='application/json; charset=utf-8';
async function openStoryLanguages(){
  let manifest;
  try{manifest=JSON.parse(await fsp.readFile(path.join(root,'manifest.json'),'utf8'));}
  catch(error){if(error.code==='ENOENT')return {languages:[],version:'',read:async()=>null,verify:async()=>({})};throw error;}
  if(manifest.format!==1)throw Error('Unknown language package format');
  const files=new Map();
  for(const [lang,entry] of Object.entries(manifest.languages)){
    if(!/^[a-z]{2}$/.test(lang)||!/^story-[a-z]{2}-[a-f0-9]{16}\.pack$/.test(entry.file))throw Error('Invalid language package: '+lang);
    const handle=await fsp.open(path.join(root,entry.file));
    if((await handle.stat()).size!==entry.bytes)throw Error('Incomplete language package: '+lang);
    handle.close();
    files.set(lang,entry);
  }
  return {
    languages:[...files.keys()],
    version:[...files.values()].map(entry=>entry.sha256).join('').slice(0,128),
    // The caller sends the compressed bytes as they are when the browser accepts them.
    async read(lang,key){
      const entry=files.get(lang),at=entry&&Object.hasOwn(entry.parts,key)&&entry.parts[key];
      if(!at)return null;
      const handle=await fsp.open(path.join(root,entry.file)),body=Buffer.alloc(at[1]);
      try{await handle.read(body,0,at[1],at[0]);}finally{await handle.close();}
      return {type,body,size:body.length,gzip:true,digest:createHash('sha256').update(body).digest('hex')};
    },
    async verify(){
      const checked={};
      for(const [lang,entry] of files){
        if(createHash('sha256').update(await fsp.readFile(path.join(root,entry.file))).digest('hex')!==entry.sha256)throw Error('Damaged language package: '+lang);
        checked[lang]=Object.keys(entry.parts).length;
      }
      return checked;
    }
  };
}
module.exports={openStoryLanguages,root};
