// Finds a locked release from a folder the reader chose, or from the folders above the program.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');

function finder(site){
  const {resolveRelease}=require(path.join(site,'scripts/release.cjs'));
  const lock=JSON.parse(fs.readFileSync(path.join(site,'assets.lock.json'),'utf8'));
  const name=path.basename(lock.releasePath);
  const at=folder=>[folder,path.join(folder,name),path.join(folder,'releases',name),path.join(folder,'private/releases',name),
    path.join(folder,'main/private/releases',name)]   // the program's build folder lies beside the main checkout
    .find(candidate=>fs.existsSync(path.join(candidate,'sha256.json')));
  // Throws when the folder holds another version: the page and the data must match.
  function open(folder){
    const found=at(path.resolve(folder));
    if(!found)return null;
    const release=resolveRelease(found);
    const home=path.resolve(release,'../..');
    const env={PGR_LIFE_TREE_ASSETS:path.join(home,'client-update/life-tree-assets')};
    return {release,env};
  }
  function search(starts){
    const seen=new Set();
    for(const start of starts.filter(Boolean)){
      for(let folder=path.resolve(start);!seen.has(folder);folder=path.dirname(folder)){
        seen.add(folder);
        try{const found=open(folder);if(found)return found}catch{/* another version; keep looking */}
      }
    }
    return null;
  }
  return {open,search,version:lock.version,name};
}
module.exports={finder};
