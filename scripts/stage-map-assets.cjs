// Chapter maps taken from the client's prefabs and kept outside Git: tile layers, layout data and the few glyphs
// the maps print. Without them the reader draws its own version, so a missing file is no error.
'use strict';
const fsp=require('node:fs').promises;
const {privatePath}=require('./private-path.cjs');
const path=require('node:path');
const KINDS=[
  [/^(?:maps|side|side-[a-f0-9]{16})\.json$/,'application/json; charset=utf-8'],
  [/^map-[a-f0-9]{16}\.webp$/,'image/webp'],
  [/^map-[a-f0-9]{16}\.woff$/,'font/woff'],
];
// Both exports live side by side; a server told where the directory's art is finds the maps next to it.
const beside=process.env.PGR_LIFE_TREE_ASSETS||privatePath('client-update/life-tree-assets');
const root=process.env.PGR_STAGE_MAP_ASSETS||path.join(beside,'../stage-maps/web');
function openStageMapAssets(){
  const cache=new Map();
  return {read(name){
    const kind=KINDS.find(([pattern])=>pattern.test(name));
    if(!kind)return Promise.resolve(null);
    if(!cache.has(name))cache.set(name,fsp.readFile(path.join(root,name)).then(body=>({body,type:kind[1],named:!/^(?:maps|side)\.json$/.test(name)})).catch(error=>{
      cache.delete(name);
      if(error.code==='ENOENT')return {type:kind[1]};
      throw error;
    }));
    return cache.get(name);
  }};
}
module.exports={KINDS,openStageMapAssets,root};
