// Official-client playback adapter. Packets are immutable and loaded only for active cues.
(() => {
'use strict'
const resource=window.PGROfficialFXData;
if(!resource)return;
const {index,drama}=resource.catalog;
const S=window.PGRSpecialFX
const cache=new Map(),pinned=new Map(),draws={},errors={}
let bytes=0
function streams(c,t,nodes){
 const frame=Math.round(t*c.hz),out=[],raw=c.data
 for(const m of c.geo){
 const f=m.frames[frame];if(!f)continue
 const [start,count,other]=f,n=m.n,stride=m.stride
 if(m.last!==frame){
 m.last=frame
 m.nv=n*count;m.ni=m.baseCount*count
 if(!m.vertices||m.vertices.length<m.nv*stride)m.vertices=new Float32Array(m.nv*stride)
 if(!m.indices||m.indices.length<m.ni)m.indices=new Uint32Array(m.ni)
 const v=m.vertices
 for(let j=0;j<count;j++){
 const first=j*n*stride
 for(let col=0;col<stride;col++){
 const [rank,mean,coeff]=m.cols[col]
 let dst=first+col
 const off=rank<0?mean+(start+j)*n:mean
 for(let i=0;i<n;i++,dst+=stride)v[dst]=raw[off+i]
 for(let k=0;k<rank;k++){
 const value=raw[coeff+(start+j)*rank+k],src=mean+(k+1)*n
 dst=first+col
 for(let i=0;i<n;i++,dst+=stride)v[dst]+=value*raw[src+i]
 }
 }
 if(m.unit||m.sprite){
   const world=nodes.get(m.path)?.world
   for(let axis=0;axis<2;axis++){
    let center=world?.[12+axis]||0
    if(m.sprite){
     center=0
     for(let i=0;i<n;i++)center+=v[first+i*stride+axis]/n
    }
    for(let i=0;i<n;i++){
     const at=first+i*stride+axis
     v[at]=center+(v[at]-center)*(m.unit||m.sprite)
    }
   }
  }
  for(let i=0;i<m.baseCount;i++)m.indices[j*m.baseCount+i]=other!=null?raw[other+j*m.baseCount+i]:raw[m.index+i]+j*n
 }
 }
 out.push(m)
 }
 return out
}
function unpack(buf,c){
 const v=new DataView(buf);let o=0;const u=()=>{o+=4;return v.getUint32(o-4,true)},f=()=>{o+=4;return v.getFloat32(o-4,true)},vec=n=>Array.from({length:n},f)
 if(u()!=c.rate||u()!=c.rate*c.seconds+1||u()!=c.nodes.length||u()!=c.systems.length)throw Error('缓存头不一致')
 const offsets=[]
 for(let j=0;j<=c.rate*c.seconds;j++){
 offsets.push(o);o+=41*c.nodes.length
 for(let left=c.systems.length;left;left--){const count=u();o+=96*count}
 }
 if(o!==buf.byteLength)throw Error('缓存长度不一致')
 return idx=>{
 o=offsets[idx];const map=new Map(),list=[]
 for(let path of c.nodes){
 const flag=v.getUint8(o++),local=S.matrix(vec(3),vec(4),vec(3)),parent=map.get(path.slice(0,path.lastIndexOf('/')))
 const world=parent?S.mul(parent.world,local):local,row=world.map((_,j)=>world[4*(j%4)+(j>>2)])
 const node={flag,on:!!(flag&1),visible:(flag&3)===3,world,row,ps:[]};map.set(path,node);list.push(node)
 }
 for(let k of c.systems){
 let count=u()
 while(count--){
 const seed=u(),pos=vec(3),velocity=vec(3),speed=Math.hypot(...velocity),rot=vec(3).map(x=>x*Math.PI/180),size=vec(3),color=Array.from({length:4},()=>v.getUint8(o++)/255),life=f(),age=life-f()
 list[k].ps.push({seed,pos,speed,dir:velocity.map(x=>x/(speed||1)),rot,size,color,life,age,custom:vec(8)})
 }}
 return map
 }
}
const posesFor=(r,time)=>{
 let value=[0,0,0,0,0,1]
 if(!r)return value
 for(let [kind,,start,duration,to,curve] of r.move){
  if(time<start)continue
  const x=duration?Math.min(1,(time-start)/duration):1
  const a=curve===3?1-(1-x)**3:curve===1?1-(1-x)**2:x
  const offset=kind===1005?0:kind===1006?2:5
  to.forEach((target,j)=>value[j+offset]+=(target-value[j+offset])*a)
 }
 return value
}
function layerMatrix(vals){
 const [x,y,rx,ry,rz,s]=vals
 const q=(axis,v)=>{let a=[0,0,0,Math.cos(v*Math.PI/360)];a[axis]=Math.sin(v*Math.PI/360);return S.matrix([0,0,0],a,[1,1,1])}
 return S.mul(S.matrix([x,y,0],[0,0,0,1],[s,s,s]),S.mul(q(1,ry),S.mul(q(0,rx),q(2,rz))))
}

async function inflate(encoded){
 const data=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))
 return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
function trim(){
 for(const [k,c] of cache){
  if(cache.size<=14 && bytes<64*1024*1024)break
  if(c.pending||[...pinned.values()].some(s=>s.has(k)))continue
  cache.delete(k);bytes-=c.size
 }
}
function preload(p,refresh,host){
 const k=p.key,cacheKey=p.file
 if(host){if(!pinned.has(host))pinned.set(host,new Set());pinned.get(host).add(cacheKey)}
 let entry=cache.get(cacheKey)
 if(entry&&entry.s&&!entry.s.loaded&&!entry.pending){bytes-=entry.size;cache.delete(cacheKey);entry=null}
 if(!entry){
  entry={pending:true,size:0}
  entry.task=(async()=>{
   const res=await fetch('/official-fx/'+p.file)
   if(!res.ok)throw Error('HTTP '+res.status)
   const c=await res.json()
   const [state,mesh,trailData]=await Promise.all([inflate(c.state),inflate(c.bin),c.trailBin?inflate(c.trailBin):null]);
   c.trailData=trailData;delete c.trailBin;
   for(const [id,obj] of Object.entries(c.assets))window.PGRSpecialAssets[id]??=obj
   delete c.assets;delete c.state;delete c.bin
   c.data=new Float32Array(mesh);c.rate=120
   c.at=unpack(state,c)
   await S.preload(c.s,undefined,host)
   if(!c.s.loaded)throw Error(S.diagnostics()[k]||'texture failed')
   c.size=state.byteLength+mesh.byteLength+(trailData?.byteLength||0)
   Object.assign(entry,c);bytes+=c.size
   delete errors[k]
  })().catch(e=>{errors[k]=String(e);cache.delete(cacheKey)}).finally(()=>{entry.pending=false;trim()})
 }else{cache.delete(cacheKey);if(entry.s&&host)S.preload(entry.s,undefined,host)}
 cache.set(cacheKey,entry)
 if(refresh)entry.task.then(refresh)
 return entry.task
}
function sampledTrails(c,t,nodes){
 if(!c.trailData)return [];
 const tick=Math.round(t*c.trailRate),out=[];
 for(const m of c.trails){
  const f=m.frames[tick];if(!f)continue;
  const [v,n,i,ni,stride,flags]=f;
  let vertices=new Float32Array(c.trailData,v,n*stride);
  if(m.unit){
   vertices=vertices.slice();
   const world=nodes.get(m.path)?.world;
   for(let axis=0;axis<2;axis++){
    const center=world?.[12+axis]||0;
    for(let j=axis;j<vertices.length;j+=stride)vertices[j]=center+(vertices[j]-center)*m.unit;
   }
  }
  out.push({path:m.path,binding:m.binding,trail:true,nv:n,ni,stride,flags,vertices,indices:new Uint32Array(c.trailData,i,ni)});
 }
 return out;
}
function draw(ctx,p,t,w,h,meta){
 const c=cache.get(p.file)
 if(!c?.s?.loaded){if(!c?.pending&&!errors[p.key])preload(p,null,meta.container);return}
 const time=Math.max(0,t)
 const start=p.loopBegin||0;
 const local=p.loop?(time<c.seconds?time:start+(time-start)%(c.seconds-start)):Math.min(time,c.seconds)
 try{
  const frame=c.at(Math.min(c.seconds*120,Math.round(local*120)))
  let transform=layerMatrix(posesFor(meta.item.placement,time))
  // Uniform 15 x 9 solid quads from the older UI must cover the reference canvas.
  if(c.geo.length===1&&c.geo[0].unit===100&&/^\/(Bai|Hei)$/.test(c.geo[0].path)){
    const m=c.geo[0],width=2*Math.abs(c.data[m.cols[0][1]])*m.unit,height=2*Math.abs(c.data[m.cols[1][1]])*m.unit
    if(width&&height&&m.n===4&&m.cols[0][0]===0&&m.cols[1][0]===0){
     const fill=Math.max(1,1920/width,1080/height)
     transform=S.mul(transform,S.matrix([0,0,0],[0,0,0,1],[fill,fill,1]))
    }
  }
  if(p.key==='fxuidramashanshuolan'||p.key==='fxuishanshuonew')meta.cover=true
  if(/^fxui2dlihuifireglow/.test(p.key)){
    const el=meta.item.officialAnchor||meta.actor(meta.item.slot)
    const img=el?.querySelector('img')
    if(!img?.naturalWidth)return
    meta.portrait=img
    // DstColor + SrcColor requires the destination colour before the particle draw.
    const canvas=meta.item.roleBase??=document.createElement('canvas')
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    const base=canvas.getContext('2d')
    base.clearRect(0,0,w,h)
    const iw=img.offsetWidth||img.naturalWidth*w/1920,ih=img.offsetHeight||img.naturalHeight*h/1080
    base.drawImage(img,(w-iw)/2,h-ih,iw,ih)
    meta.roleBase=canvas
  }
  const meshStreams=streams(c,local,frame),trails=sampledTrails(c,local,frame);
  const drawStreams=trails.length?[...meshStreams,...trails].sort((a,b)=>a.binding.order-b.binding.order||a.binding.queue-b.binding.queue):meshStreams;
  const pass={...meta,instance:transform,frame,warp:true,materialSource:c.s.key,materialTracks:c.materialTracks,materialTime:time,streams:drawStreams,beam:p.key==='fxuiturntable01'?540/Math.tan(50*Math.PI/360):0}
  if(c.composed)S.draw(ctx,c.s,time,w,h,pass)
  if(!c.composed||pass.streams.length){
   S.nativeDraw(ctx,c.composed?null:c.s,local,Math.max(1,Math.round(w)),Math.max(1,Math.round(h)),pass)
  }
  draws[p.key]=(draws[p.key]||0)+1
 }catch(e){errors[p.key]=String(e)}
}
const roleEffectOrigins=resource.roleEffectOrigins||{};
function decorate(scene){
 const table=drama[scene.id?.toUpperCase()]
 if(!table)return scene
 const nodes=scene.nodes.map(e=>{
   const img=table['img'+e.id/10];if(img&&!e.stage)return {...e,imageLayer:img.imageLayer};const r=table[e.params?.[5]]
   if(e.type!==501||!r)return e
   // Effects of the small portrait beside the text are measured from the middle of its own, smaller stage.
   if(e.stage?.avatar)return {...e,params:{...e.params,2:'2',3:'900'},placement:{...r,anchor:{slot:900,role:e.stage.avatar,spine:true,avatar:true,x:0,y:0,scale:1,order:r.order||0}}}
   const params={...e.params,2:String(r.layer===10?1:r.layer===13?2:3)}
   if(r.anchor)params[3]=String(r.anchor.slot)
   const origin=r.anchor?.spine?roleEffectOrigins[r.anchor.role]:null;
   const placement=origin?{...r,anchor:{...r.anchor,effectOrigin:origin}}:r;
   return {...e,params,placement}
 })
 let first=scene.entry
 const extra=Object.values(table).filter(r=>r.clip||r.imageSlot!=null||r.params||table['shot'+r.id]===r)
 for(const [key,r] of Object.entries(table))if(r.end)extra.push({id:r.end,stop:key})
 extra.sort((a,b)=>a.id-b.id)
 for(let r of extra){
   // The table counts pictures over the background from 1 as well, and the stage keeps the first of them in slot 99.
   if(scene.frontEffects?.includes(r.id))r={...r,...r.clip&&{clip:r.clip.replace('RImgBg1','RImgBg99')},...r.imageSlot&&{imageSlot:99}}
   let id=r.id*10
   if(r.stop){while(nodes.some(e=>e.id===id))id++}
   else if(nodes.some(e=>e.id===id))continue
   const next=nodes.find(e=>e.id>id)
   if(!next)continue
   const prev=nodes.filter(e=>e.id<id&&e.next===next.id).at(-1)
   if(!prev&&first!==next.id)continue
   if(prev)nodes[nodes.indexOf(prev)]={...prev,next:id};else first=id
   if(r.clip||r.imageSlot!=null){
     const params=r.clip?{1:r.clip}:{1:r.switch?'1':'0',2:r.switch}
     nodes.splice(nodes.indexOf(next),0,{id,actionId:id,next:next.id,rawType:r.raw,type:r.clip?(r.raw===111?502:505):111,params,imageSlot:r.imageSlot})
     continue
   }
   nodes.splice(nodes.indexOf(next),0,{id,actionId:id,next:next.id,type:r.stop?505:r.params?513:111,params:r.stop?{5:r.stop}:r.params||{1:'1',2:r.k+'.prefab'},rawType:r.stop?1023:r.params?1105:1103})
 }
 // Restore inserted image capture actions on unambiguous, immediate choice edges.
 const byId=new Map(nodes.map(node=>[node.id,node]));
 let lines=scene.lines;
 for(const node of nodes){
   const choices=lines[node.line]?.choices;
   if(choices?.length!==1||node.delayKey>0)continue;
   let next=node.next;
   const visited=new Set();
   while(byId.get(next)?.rawType===108&&byId.get(next)?.imageSlot!=null&&!visited.has(next)){
     visited.add(next);next=byId.get(next).next;
   }
   if(!visited.size||next!==choices[0].target||visited.has(next))continue;
   if(lines===scene.lines)lines=scene.lines.slice();
   lines[node.line]={...lines[node.line],choices:[{...choices[0],target:node.next}]};
 }
 return {...scene,entry:first,nodes,lines}
}
function attach(container,plan,opts){
 const items=plan.filter(i=>i.placement?.anchor)
 if(!items.length||opts.portraits===false)return
 const groups=new Map()
 for(const i of items){
  const r=i.placement.anchor,key=(r.spine?'s':'r')+r.slot+'-'+r.role
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(i)
 }
 const host=()=>container.querySelector('.pgr-scene-layers')||container
 const live=new Map()
 function remove(key){const v=live.get(key);if(v){v.player?.stop();v.el.remove();live.delete(key)}}
 function paint(ms){
  for(const [key,list] of groups){
   const i=list.find(i=>i.at<=ms&&ms<i.until)
   if(!i){remove(key);continue}
   const r=i.placement.anchor
   // The portrait itself is on stage in converted stories; a stand-in is only drawn when it is not.
   const real=window.PGRActors?.actorElement?.(container,r.slot,!!r.spine)
   if(real&&real.dataset.pgrActor===String(r.role)){remove(key);for(const item of list)item.officialAnchor=real;continue}
   if(r.avatar){remove(key);for(const item of list)item.officialAnchor=null;continue}
   if(live.get(key)?.r!==r){
    remove(key)
    const el=document.createElement('div')
    el.dataset.officialRole=key
    el.style.cssText='position:absolute;pointer-events:none;transform-origin:center bottom;width:100%;height:100%;left:0;top:0'
    el.style.zIndex=20+Math.min(65,Math.max(0,r.order))
    el.style.transform='translate('+r.x/19.2+'%,'+(-r.y/10.8)+'%) scale('+r.scale+')'
    host().append(el)
    const view={el,r};live.set(key,view)
    if(r.spine){
     const path='official-role-'+r.role
     view.player=window.PGRStorySpine.create(el,{storySpine:{before:{path,commands:{}},changes:[]}},()=>[],{official:r})
    }else{
     const img=document.createElement('img')
     img.style.cssText='position:absolute;bottom:0;left:50%;transform:translateX(-50%);max-width:none'
     img.onload=()=>{img.style.height=img.naturalHeight/10.8+'%';img.style.width=img.naturalWidth/19.2+'%'}
     img.src='/official-role/'+r.role+'.png'
     el.append(img)
    }
   }
   const v=live.get(key)
   if(v.el.parentElement!==host())host().append(v.el)
   for(const item of list)item.officialAnchor=v.el
   v.player?.paint(ms-i.at)
  }
 }
 return {paint,stop(){for(const key of live.keys())remove(key)},loop:true}
}

window.PGROfficialFX={attach,get(key,native=false){
 if(!Object.hasOwn(index,key))return null
 const p=native&&index[key].variants?.native||index[key]
 const lifetime=window.PGRSpecialFX?.get(key)?.lifetime||window.PGRParticleFX?.get(key)?.lifetime
 if(lifetime)p.lifetime=lifetime
 return p
},preload,draw,decorate,
 stop:host=>{pinned.delete(host);trim()},
 stats:()=>({available:Object.keys(index).length,bytes,loaded:cache.size,draws,errors,device:S.diagnostics()})}
})()
