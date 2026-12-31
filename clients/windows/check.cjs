// The desktop client's server process and relay, without Electron: node clients/windows/check.cjs
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {main,root}=require('../tools.cjs');
const {stage}=require('./build.cjs');
const progress=require('../shared/progress.cjs');

async function check(){
  const folder=path.join(await fs.mkdtemp(path.join(os.tmpdir(),'pgr-client-')),'app');
  try{
    await stage(folder);
    // The packaged program must not depend on the repository or on node_modules.
    const {finder}=require(path.join(folder,'shared/resources.cjs'));
    const {relay}=require(path.join(folder,'relay.cjs'));
    const resources=finder(path.join(folder,'site'));
    assert.equal(resources.open(folder),null);
    const found=resources.search([process.env.PGR_RELEASE,root,main]);
    assert(found,'No resource release found');
    assert.equal(resources.open(path.resolve(found.release,'../../..')).release,found.release);
    Object.assign(process.env,found.env);
    const port=process.parentPort=new EventEmitter(),waiting=new Map();
    let next=0;
    port.postMessage=({id,result,error})=>error?waiting.get(id).reject(Error(error)):waiting.get(id).resolve(result);
    const call=(action,options)=>new Promise((resolve,reject)=>{waiting.set(++next,{resolve,reject});port.emit('message',{data:{id:next,action,...options}})});
    require(path.join(folder,'server.cjs'));
    const pipe='\\\\.\\pipe\\pgr-client-check-'+process.pid;
    const info=await call('start',{directory:found.release,pipe});
    assert(info.movies>4000);
    const handle=relay(pipe), get=(url,options)=>handle(new Request('https://pgr.localhost'+url,options));
    const page=await(await get('/')).text();
    assert.match(page,/data-visitor="true"/);
    const scene=await get('/api/v1/movies/ZX07125EA');
    assert.equal(scene.headers.get('content-encoding'),null);
    assert((await scene.json()).lines.length>0);
    const manifest=JSON.parse(await fs.readFile(path.join(found.release,'sha256.json')));
    const audio=Object.keys(manifest).find(name=>/^audio\/[a-f0-9]+\.mp3$/.test(name));
    const whole=Buffer.from(await(await get('/'+audio)).arrayBuffer());
    const part=await get('/'+audio,{headers:{range:'bytes=100-199'}});
    assert.equal(part.status,206);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()),whole.subarray(100,200));
    const effects=JSON.parse(await fs.readFile(path.join(folder,'site/official-fx.lock.json')));
    const packet=JSON.parse(await fs.readFile(path.join(found.release,'../..',path.relative('private',effects.path),'manifest.json')));
    const effect=Object.keys(packet.files).find(name=>name.startsWith('official-fx/'));
    JSON.parse(await(await get('/'+effect)).text());
    assert.equal((await get('/portal/')).status,404);
    assert.equal((await get('/',{method:'HEAD'})).body,null);
    // A reader who leaves a video early must not break the server.
    const video=Object.keys(manifest).find(name=>/^video\/.+\.mp4$/.test(name));
    const reader=(await get('/'+video)).body.getReader();
    await reader.read();await reader.cancel();
    assert.equal((await get('/api/v1/health')).status,200);

    await call('share',{key:'12345678',port:0x7a31});
    const lan='http://127.0.0.1:'+0x7a31+'/api/v1/health';
    assert.equal((await fetch(lan)).status,403);
    assert.equal((await fetch(lan,{headers:{'x-pgr-key':'12345679'}})).status,403);
    assert.equal((await(await fetch(lan,{headers:{'x-pgr-key':'12345678'}})).json()).ok,true);
    await call('unshare');
    await assert.rejects(fetch(lan));

    const items={a:'1','b"\n':'{"x":1}'};
    assert.deepEqual(progress.unpack(progress.pack(items)).items,items);
    for(const bad of ['','{}','{"format":"pgr-story-progress","version":1,"items":{"a":1}}'])assert.throws(()=>progress.unpack(bad));
    const localStorage={setItem(k,v){this[k]=v},length:2};
    new Function('localStorage','return '+progress.restore(items))(localStorage);
    assert.equal(localStorage['b"\n'],items['b"\n']);
    console.log('Desktop server, relay, sharing and progress file passed. Release '+info.version+'.');
  }finally{await fs.rm(path.dirname(folder),{recursive:true,force:true})}
}
check().then(()=>process.exit(),error=>{console.error(error);process.exit(1)});
