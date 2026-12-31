// The reader's own server in a separate process. It answers on a named pipe, so no network port is open
// unless the reader turns on sharing for the phone.
'use strict';
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs');
const {timingSafeEqual}=require('node:crypto');
const site=path.join(__dirname,'site');
const port=process.parentPort;
let release,shared;

async function start({directory,pipe}){
  const {openRelease}=require(path.join(site,'scripts/site-server.cjs'));
  const built=name=>fs.readFileSync(path.join(__dirname,'built',name));
  const runtime=JSON.parse(built('runtime.json'));
  release=await openRelease(directory,{js:built('reader.js'),css:built('reader.css'),
    runtime:{modules:runtime.modules,files:Object.fromEntries(runtime.files.map(name=>[name,built(name)]))}});
  const server=release.server();
  await listen(server,pipe);
  return {version:release.version,books:release.books,movies:release.movies};
}
function listen(server,...where){
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(...where,()=>{server.off('error',reject);server.on('error',error=>console.error(error.message));resolve()});
  });
}
async function share({key,port:number}){
  await unshare();
  const inner=release.server(), expected=Buffer.from(key);
  const server=http.createServer({headersTimeout:15000,requestTimeout:30000,keepAliveTimeout:5000},(req,res)=>{
    const given=Buffer.from(String(req.headers['x-pgr-key']||''));
    if(given.length!==expected.length||!timingSafeEqual(given,expected))return res.writeHead(403).end();
    inner.emit('request',req,res);
  });
  await listen(server,number,'0.0.0.0');
  shared=server;
}
function unshare(){
  const server=shared;shared=null;
  if(!server)return;
  return new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
}
const actions={start,share,unshare};
port.on('message',async({data:{id,action,...options}})=>{
  try{port.postMessage({id,result:await actions[action](options)})}
  catch(error){port.postMessage({id,error:error.message})}
});
