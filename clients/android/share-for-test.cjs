// The computer side for test-app.cjs: the server of the built desktop program, sharing on. Ends with its parent.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {main,root,builds}=require('../tools.cjs');
const [key,number]=process.argv.slice(2), base=path.join(builds,'windows');
const app=fs.readdirSync(base).map(name=>path.join(base,name,'resources/app')).find(folder=>fs.existsSync(path.join(folder,'server.cjs')));
if(!app)throw Error('Build the desktop program first');
const found=require(path.join(app,'shared/resources.cjs')).finder(path.join(app,'site')).search([process.env.PGR_RELEASE,root,main]);
Object.assign(process.env,found.env);
const port=process.parentPort=new EventEmitter();
port.postMessage=({id,error})=>{
  if(error)throw Error(error);
  if(id===1)port.emit('message',{data:{id:2,action:'share',key,port:+number}});
  else process.send('ready');
};
process.on('disconnect',()=>process.exit());
require(path.join(app,'server.cjs'));
port.emit('message',{data:{id:1,action:'start',directory:found.release,pipe:'\\\\.\\pipe\\pgr-client-test-'+process.pid}});
