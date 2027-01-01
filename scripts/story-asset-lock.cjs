'use strict';
const fs=require('node:fs'), path=require('node:path'), {createHash}=require('node:crypto');
const {privatePath}=require('./private-path.cjs');
const tree=process.env.PGR_LIFE_TREE_ASSETS||privatePath('client-update/life-tree-assets');
const maps=require('./stage-map-assets.cjs').root, languages=require('./story-languages.cjs').root;
const hash=data=>createHash('sha256').update(data).digest('hex');

// 只锁服务实际提供的文件，跳过源图、工具和旧语言包。
function art(root,kinds,nested){
  const files=[];
  for(const folder of new Set(kinds.map(kind=>nested?kind[1]:''))){
    const dir=path.join(root,folder);
    if(!fs.existsSync(dir))continue;
    for(const item of fs.readdirSync(dir,{withFileTypes:true})){
      const kind=kinds.find(([pattern])=>pattern.test(item.name));
      if(item.isFile()&&kind&&(!nested||kind[1]===folder))files.push(path.posix.join(folder,item.name));
    }
  }
  return files;
}
function translations(dir){
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  if(manifest.format!==1)throw Error('外语清单格式错误');
  const files=['manifest.json'];
  for(const entry of Object.values(manifest.languages)){
    if(!/^story-[a-z]{2}-[a-f0-9]{16}\.pack$/.test(entry.file))throw Error('外语包文件名错误');
    files.push(entry.file);
  }
  return files;
}
const groups={
  lifeTree:[tree,dir=>art(dir,require('./life-tree-assets.cjs').KINDS,true)],
  stageMaps:[maps,dir=>art(dir,require('./stage-map-assets.cjs').KINDS,false)],
  storyLanguages:[languages,translations],
};
function inspect(lock){
  return Object.entries(groups).map(([name,[dir,list]])=>{
    const expected=lock[name]?.index||null;
    try{
      const files=list(dir).sort(),index=createHash('sha256');
      for(const file of files)index.update(hash(fs.readFileSync(path.join(dir,file)))+'  '+file+'\n');
      const actual=files.length?index.digest('hex'):null;
      return {name,expected,actual,files:files.length,status:!actual?'missing':expected===actual?'ok':'drift'};
    }catch(error){
      return {name,expected,actual:null,status:error.code==='ENOENT'?'missing':'invalid',error:error.message};
    }
  });
}
function check(lock){
  const results=inspect(lock),issues=results.filter(item=>item.status!=='ok');
  if(issues.length)throw Error('剧情素材与 assets.lock.json 不符：'+issues.map(x=>`${x.name} ${x.status} ${x.error||''}`).join(', '));
  return results;
}
module.exports={inspect,check};
if(require.main===module)(async()=>{
  const file=path.join(__dirname,'../assets.lock.json'),lock=require(file);
  if(process.argv[2]==='--update'){
    const pack=await require('./story-languages.cjs').openStoryLanguages();
    await pack.verify();
    if(!['tw','ja','ko','en'].every(lang=>pack.languages.includes(lang)))throw Error('缺少外语剧情包');
    for(const item of inspect(lock)){
      if(!item.actual||item.files<(lock[item.name]?.files||1))throw Error('素材缺失或数量减少，请先核对：'+item.name);
      lock[item.name]={files:item.files,index:item.actual};
    }
    fs.writeFileSync(file,JSON.stringify(lock,null,2)+'\n');
  }
  console.log(check(lock).map(x=>`${x.name}: ${x.files} ok`).join(' | '));
})().catch(error=>{console.error(error.message);process.exitCode=1});
