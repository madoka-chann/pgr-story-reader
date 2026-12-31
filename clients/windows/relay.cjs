// Answers the page's requests from the server's named pipe.
'use strict';
const http=require('node:http');
const {createGunzip}=require('node:zlib');
const passed=['range','if-range','if-none-match','accept'];

function body(source,release){
  let done=false;
  const finish=action=>{if(!done){done=true;action()}};
  return new ReadableStream({
    start(controller){
      source.on('data',chunk=>{
        if(done)return;
        controller.enqueue(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.length));
        if(controller.desiredSize<=0)source.pause();
      });
      source.on('end',()=>finish(()=>controller.close()));
      source.on('error',error=>finish(()=>controller.error(error)));
      source.on('close',()=>finish(()=>controller.error(Error('Interrupted'))));
      source.pause();
    },
    pull(){source.resume()},
    cancel(){done=true;release()}
  },new ByteLengthQueuingStrategy({highWaterMark:512*1024}));
}
function relay(pipe){
  const agent=new http.Agent({keepAlive:true,maxSockets:32});
  return request=>new Promise((resolve,reject)=>{
    const url=new URL(request.url), headers={};
    for(const name of passed){const value=request.headers.get(name);if(value)headers[name]=value}
    const call=http.request({socketPath:pipe,agent,path:url.pathname+url.search,method:request.method,headers},res=>{
      const reply=new Headers();
      for(const [name,value] of Object.entries(res.headers)){
        if(!['connection','keep-alive','transfer-encoding'].includes(name))reply.set(name,String(value));
      }
      let source=res;
      // A page handler has no HTTP layer behind it: packed files must arrive unpacked.
      if(res.headers['content-encoding']==='gzip'){
        reply.delete('content-encoding');reply.delete('content-length');
        source=res.pipe(createGunzip());
        res.on('error',error=>source.destroy(error));
      }
      const empty=request.method==='HEAD'||[204,304].includes(res.statusCode);
      if(empty)res.resume();
      resolve(new Response(empty?null:body(source,()=>res.destroy()),{status:res.statusCode,headers:reply}));
    });
    call.on('error',reject);
    call.end();
  });
}
module.exports={relay};
