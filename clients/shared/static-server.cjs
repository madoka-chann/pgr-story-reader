// Serves an export the way the Android client does (Library.java): same names, same order, same status codes.
// For checks on this computer only; it listens on 127.0.0.1.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {gunzipSync}=require('node:zlib');
const TYPES={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',json:'application/json; charset=utf-8',
  mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',mp4:'video/mp4',webm:'video/webm',vtt:'text/vtt; charset=utf-8',png:'image/png',
  webp:'image/webp',jpg:'image/jpeg',txt:'text/plain; charset=utf-8',glb:'model/gltf-binary',gz:'application/json; charset=utf-8'};

function staticServer(folder,{bridge='',misses=new Set()}={}){
  const site=path.join(folder,'site');
  const read=name=>{try{return fs.readFileSync(path.join(site,name))}catch{return null}};
  return http.createServer((req,res)=>{
    const name=decodeURIComponent(req.url.split('?')[0].slice(1));
    const send=(body,type,status=200)=>{
      const headers={'Content-Type':type||'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:"};
      const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
      if(range&&status===200){
        const from=+range[1],to=range[2]?Math.min(+range[2],body.length-1):body.length-1;
        headers['Content-Range']=`bytes ${from}-${to}/${body.length}`;status=206;body=body.subarray(from,to+1);
      }
      res.writeHead(status,{...headers,'Accept-Ranges':'bytes','Content-Length':body.length});res.end(body);
    };
    if(name==='__client/bridge.js')return send(Buffer.from(bridge),TYPES.js);
    if(/^(?:|index\.html|directory|(?:movie|book)\/[\w-]+\/?)$/.test(name))return send(read('index.html'),TYPES.html);
    const movie=/^api\/v1\/movies\/([\w-]+)$/.exec(name);
    if(movie){
      const body=read('api/v1/movies/'+movie[1].toUpperCase()+'.gzz');
      return body?send(gunzipSync(body),TYPES.json):send(Buffer.alloc(0),'',404);
    }
    if(/^api\/v1\/(?:catalog|health)$/.test(name))return send(read(name),TYPES.json);
    const packed=name.endsWith('.gz'),body=read(packed?name+'z':name);
    if(body)return send(packed?gunzipSync(body):body,TYPES[name.split('.').pop()]);
    if(name.startsWith('api/v1/lifetree-assets/')){res.writeHead(204).end();return}
    misses.add(name);send(Buffer.alloc(0),'',404);
  });
}
module.exports={staticServer};
