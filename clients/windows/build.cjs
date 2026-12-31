// node clients/windows/build.cjs            → <builds>/windows/战双剧情文库-win32-x64/战双剧情文库.exe
// node clients/windows/build.cjs --stage    → only the program folder, for a quick start with the unpacked Electron
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createRequire}=require('node:module');
const {pathToFileURL}=require('node:url');
const {root,tools,builds}=require('../tools.cjs');
const {ico}=require('../shared/icon.cjs');
const {version}=require('./package.json');
const NAME='战双剧情文库';

async function stage(folder){
  const {buildReader,buildRuntime}=require(path.join(root,'scripts/assemble.cjs'));
  await fs.rm(folder,{recursive:true,force:true});
  const put=async(name,body)=>{const file=path.join(folder,name);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,body)};
  const copy=(from,to)=>fs.cp(path.join(root,from),path.join(folder,to),{recursive:true});
  // The server reads its own source for the content version, the page template and the editable runtime.
  for(const name of ['site-server.cjs','assemble.cjs','build-reader.cjs','release.cjs','official-fx.cjs','life-tree-assets.cjs',
    'stage-map-assets.cjs','rich-lines.cjs','story-languages.cjs','site-text.cjs','interface-words.cjs'])
    await copy('scripts/'+name,'site/scripts/'+name);
  for(const name of ['engine','src/index.html','assets.lock.json','official-fx.lock.json'])await copy(name,'site/'+name);
  await copy('clients/shared/resources.cjs','shared/resources.cjs');
  await copy('clients/shared/progress.cjs','shared/progress.cjs');
  for(const name of ['main.cjs','server.cjs','relay.cjs'])await copy('clients/windows/'+name,name);
  const [reader,runtime]=await Promise.all([buildReader(),buildRuntime()]);
  await put('built/reader.js',reader.js);
  await put('built/reader.css',reader.css);
  for(const [name,body] of Object.entries(runtime.files))await put('built/'+name,body);
  await put('built/runtime.json',JSON.stringify({files:Object.keys(runtime.files),modules:runtime.modules}));
  // site-text.cjs reads the release's programs with the TypeScript parser when the client starts.
  const parser=path.dirname(require.resolve('typescript/package.json'));
  for(const name of ['package.json','lib/typescript.js'])await fs.cp(path.join(parser,name),path.join(folder,'site/node_modules/typescript',name),{recursive:true});
  await put('icon.ico',ico());
  await put('package.json',JSON.stringify({name:'pgr-story',productName:NAME,version,main:'main.cjs'}));
  return folder;
}
async function build(){
  const out=path.join(builds,'windows'),folder=await stage(path.join(out,'app'));
  if(process.argv.includes('--stage'))return folder;
  const load=createRequire(path.join(tools,'windows/package.json'));
  const {packager}=await import(pathToFileURL(load.resolve('@electron/packager')));
  const [result]=await packager({dir:folder,out,name:NAME,platform:'win32',arch:'x64',overwrite:true,asar:false,
    electronVersion:load('electron/package.json').version,icon:path.join(folder,'icon.ico'),
    download:{cacheRoot:path.join(tools,'electron-cache')},prune:false,quiet:true,
    win32metadata:{FileDescription:NAME,ProductName:NAME,CompanyName:'',OriginalFilename:NAME+'.exe'}});
  // Chromium's own interface texts: Chinese and English are enough.
  const locales=path.join(result,'locales');
  for(const name of await fs.readdir(locales))if(!/^(?:zh-CN|en-US)\.pak$/.test(name))await fs.rm(path.join(locales,name));
  return path.join(result,NAME+'.exe');
}
module.exports={stage,NAME};
if(require.main===module)build().then(file=>console.log(file),error=>{console.error(error);process.exitCode=1});
