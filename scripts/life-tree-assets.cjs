// Art for the 3D story directory, exported from the client and kept outside Git: central models (GLB), region
// backgrounds, chapter covers and the pictures of the reading tips. A known name whose file is absent has no body, and the reader draws its own version.
'use strict';
const fsp=require('node:fs').promises;
const {privatePath}=require('./private-path.cjs');
const path=require('node:path');
// The pictures of the Story Station's tips are out of use until it allows them.
const TIP_PICTURES=false;
const KINDS=[
  [/^(?:hetero-tower-v3(?:-lite)?|tower-inside)\.glb$/,'models-v2','model/gltf-binary'],
  [/^tower-v3-(?:flow|light)\.webp$/,'models-v2','image/webp'],
  [/^story-tree-(?:gold|silver|red|gold-close)\.pack$/,'models-v2','application/octet-stream'],
  ...(TIP_PICTURES?[[/^[IM]_[a-z0-9]+_tip_\d{2}\.jpg$/,'tips','image/jpeg']]:[]),
  [/^(?:bg-[a-z]+|theatre[1-4])\.webp$/,'exhibition','image/webp'],
  [/^rain\.webp$/,'sky','image/webp'],
  [/^cover-[a-z0-9-]+\.webp$/,'covers','image/webp'],
];
function openLifeTreeAssets(root=process.env.PGR_LIFE_TREE_ASSETS||privatePath('client-update/life-tree-assets')){
  const cache=new Map();
  return {folder:name=>KINDS.find(([pattern])=>pattern.test(name))?.[1],read(name){
    const kind=KINDS.find(([pattern])=>pattern.test(name));
    if(!kind)return Promise.resolve(null);
    if(!cache.has(name))cache.set(name,fsp.readFile(path.join(root,kind[1],name)).then(body=>({body,type:kind[2]})).catch(error=>{
      cache.delete(name);
      if(error.code==='ENOENT')return {type:kind[2]};
      throw error;
    }));
    return cache.get(name);
  }};
}
module.exports={KINDS,openLifeTreeAssets};
