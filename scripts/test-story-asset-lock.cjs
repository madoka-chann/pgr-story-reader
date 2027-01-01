const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pgr-lock-'));
try{
  const tree=path.join(dir,'tree'),maps=path.join(dir,'maps'),languages=path.join(dir,'languages');
  Object.assign(process.env,{PGR_LIFE_TREE_ASSETS:tree,PGR_STAGE_MAP_ASSETS:maps,PGR_STORY_LANGUAGES:languages});
  const {inspect,check}=require('./story-asset-lock.cjs');
  for(const folder of [path.join(tree,'sky'),maps,languages])fs.mkdirSync(folder,{recursive:true});
  const rain=path.join(tree,'sky/rain.webp'),tile=path.join(maps,'map-1234567890abcdef.webp'),pack='story-en-1234567890abcdef.pack';
  fs.writeFileSync(rain,'abc');
  fs.writeFileSync(tile,'abc');
  fs.writeFileSync(path.join(languages,'manifest.json'),JSON.stringify({format:1,languages:{en:{file:pack}}}));
  fs.writeFileSync(path.join(languages,pack),'abc');
  const lock=Object.fromEntries(inspect({}).map(x=>[x.name,{index:x.actual}]));
  fs.writeFileSync(path.join(tree,'sky/source.txt'),'ignored');
  assert.deepEqual(check(lock).map(x=>x.files),[1,1,2]);
  fs.writeFileSync(rain,'xyz');
  fs.unlinkSync(tile);
  fs.writeFileSync(path.join(languages,pack),'xyz');
  assert.deepEqual(inspect(lock).map(x=>x.status),['drift','missing','drift']);
  assert.throws(()=>check(lock),/lifeTree.*stageMaps.*storyLanguages/);
  fs.unlinkSync(path.join(languages,pack));
  assert.equal(inspect(lock)[2].status,'missing');
  console.log('PASS 剧情素材锁：缺件、等长改动、跳过制作文件');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
