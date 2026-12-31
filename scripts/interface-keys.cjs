// Every text of the interface that has to exist in the other languages: text → where it is used. The site is put together
// once, so the few programs that only the private release holds are in the list as well.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const siteText=require('./site-text.cjs');
const {buildReader}=require('./assemble.cjs');
const {openRelease}=require('./site-server.cjs');
const root=path.resolve(__dirname,'..');
async function interfaceKeys(release){
  await openRelease(release,await buildReader());
  const keys=new Map([...siteText.seen].map(([key,row])=>[key,[...new Set(row.at)]]));
  // The page itself: src/index.html.
  const page=fs.readFileSync(path.join(root,'src/index.html'),'utf8').replace(/<!--[\s\S]*?-->/g,'').split('<body')[1];
  for(const [,a,b] of page.matchAll(/(?:aria-label|title)="([^"]+)"|>([^<>]+)</g)){
    const text=(a||b).trim();
    if(siteText.HAN.test(text)&&!keys.has(text))keys.set(text,['index.html']);
  }
  return keys;
}
module.exports={interfaceKeys};
if(require.main===module)interfaceKeys(require('./release.cjs').resolveRelease()).then(keys=>{
  const out=process.argv[2];
  if(out)fs.writeFileSync(out,JSON.stringify(Object.fromEntries(keys),null,1));
  console.log(keys.size,'texts');
}).catch(error=>{console.error(error);process.exitCode=1;});
