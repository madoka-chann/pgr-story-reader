// A movie can contain thousands of large images. Keep only the current route's
// short look-ahead window. Never probe videos, audio, or another choice's branch.
type MovieAsset = {src:string; w:number; h:number}
type MovieWarmLine = MovieLine & {videos?:unknown[]; storySpine?:{before?:{path:string}}}
interface MovieLoader {
  media(path:string):MovieAsset|null
  actor(actor:MovieActor):{body:MovieAsset;face:MovieAsset|null}|null
  spine(path:string):Promise<unknown>
  effect(name:string):Promise<unknown>|undefined
}
interface MovieWarmOptions {portraits?:boolean; background?:boolean; art?:boolean; sceneEffects?:boolean}
type WarmImage = {asset:MovieAsset; bytes:number; decode:boolean}
type WarmEntry = WarmImage & {image:HTMLImageElement; ready:boolean}
const movieMiB=1024*1024
class MovieResources {
  private cache=new Map<string,WarmEntry>()
  private bytes=0
  private pending=new Map<string,Promise<unknown>>()
  private queue:Array<{key:string; run:()=>Promise<unknown>}>=[]
  private keep=new Set<string>()
  private warmed=new Set<string>()
  private cancel?:()=>void
  private route:string[]=[]
  private generation=0
  private hits=0
  private loads=0
  private failed=0
  private evictions=0
  private readonly maxBytes=96*movieMiB
  private readonly maxEntries=48
  private readonly concurrency=2
  private remove(key:string){
    const old=this.cache.get(key)
    if(!old)return
    this.cache.delete(key)
    this.bytes-=old.bytes
  }
  // Transfer the actual decoded image to the scene, then relinquish ownership.
  // Never retain a mounted DOM subtree or recycle its listeners or CSS.
  take(src:string){
    const entry=this.cache.get(src)
    if(!entry?.ready)return
    this.remove(src)
    this.hits++
    return entry.image
  }
  private async load(job:WarmImage){
    const key=job.asset.src
    const old=this.cache.get(key)
    if(old && (!job.decode || old.decode))return
    const image=old?.image??new Image()
    const entry={...job,image,ready:false}
    this.remove(key)
    this.cache.set(key,entry)
    this.bytes+=job.bytes
    try{
      if(!old){
        image.decoding='async'
        image.fetchPriority='low'
        this.loads++
        await new Promise<void>((resolve,reject)=>{
          image.onload=()=>resolve()
          image.onerror=()=>reject(Error('image preload'))
          image.src=key
        })
        image.onload=image.onerror=null
      }
      if(this.cache.get(key)!==entry)return
      if(job.decode && typeof image.decode==='function')await image.decode()
      if(this.cache.get(key)!==entry)return
      const actual=image.naturalWidth*image.naturalHeight*4
      if(!actual||this.bytes-entry.bytes+actual>this.maxBytes){this.remove(key);return}
      this.bytes+=actual-entry.bytes
      entry.bytes=actual
      entry.ready=true
    }catch(error){
      if(this.cache.get(key)===entry)this.remove(key)
      throw error
    }
  }
  private pump(){
    while(this.pending.size<this.concurrency && this.queue.length){
      const {key,run}=this.queue.shift()!
      if(!this.keep.has(key)||this.pending.has(key))continue
      const epoch=this.generation
      const job=Promise.resolve().then(()=>epoch===this.generation&&this.keep.has(key)?run():undefined)
        .catch(()=>{if(epoch===this.generation)this.failed++})
        .finally(()=>{
          if(this.pending.get(key)!==job)return
          this.pending.delete(key)
          this.pump()
        })
      this.pending.set(key,job)
    }
  }
  plan(lines:MovieWarmLine[],index:number,opts:MovieWarmOptions,loader:MovieLoader){
    this.cancel?.()
    this.queue=[]
    this.route=[]
    if(!lines?.[index]){this.clear();return}
    const route:MovieWarmLine[]=[]
    for(let i=index;i<lines.length&&i<=index+15;i++){
      const line=lines[i]
      route.push(line)
      if(line.choices?.length||line.videos?.length)break
    }
    this.route=route.map(l=>l.id)
    // Do not resolve the manifest or create images on the critical mount path.
    const prepare=()=>{
      this.cancel=undefined
      const jobs:typeof this.queue=[]
      const keep=new Set<string>(),paths=new Set<string>(),actors=new Set<string>()
      let bytes=0,count=0,fx=0,spines=0
      for(const [i,line] of route.entries()){
        const decode=i<=5
        const add=(asset?:MovieAsset|null)=>{
          if(!asset?.src || keep.has(asset.src))return
          const size=asset.w*asset.h*4
          if(!(size>0)||count>=this.maxEntries||bytes+size>this.maxBytes||(!decode&&size>12*movieMiB))return
          bytes+=size
          count++
          keep.add(asset.src)
          const job={asset,bytes:size,decode}
          jobs.push({key:asset.src,run:()=>this.load(job)})
        }
        const media=(path?:string)=>{
          if(path&&!paths.has(path)){paths.add(path);add(loader.media(path))}
        }
        const visual=(v?:Partial<MovieVisual>)=>{
          if(!v)return
          if(opts.background!==false)for(const layer of v.backgrounds||[])media(layer.path)
          if(opts.art!==false)for(const group of [v.overlays,v.inserts,v.items])for(const layer of group||[])media(layer.path)
        }
        const cast=(list?:MovieActor[])=>{
          if(opts.portraits===false)return
          for(const c of list||[]){
            const key=c.roleId+'/'+c.faceId
            if(c.spine||actors.has(key))continue
            actors.add(key)
            const data=loader.actor(c)
            add(data?.body);add(data?.face)
          }
        }
        if(decode){
          visual(line.visualBefore);cast(line.actorBefore)
          for(const step of [...line.visualSequence||[],...line.visualTail||[]])visual(step)
          for(const step of [...line.actorSequence||[],...line.actorTail||[]])cast(step.cast)
        }
        visual(line);cast(line.cast)
        if(opts.background!==false&&!line.backgrounds?.length)media(line.sceneImage)
        if(!decode||opts.sceneEffects===false)continue
        for(const event of [...line.events||[],...line.afterEvents||[]]){
          const path=event.type===105&&event.params?.[1]
          const preset=effectCommand(event)
          const isSpine=!!path&&opts.background!==false
          const key=isSpine?'spine:'+path:preset?.start?'fx:'+preset.preset:''
          if(!key||keep.has(key)||(isSpine?spines>=1:fx>=4))continue
          if(isSpine)spines++;else fx++
          keep.add(key)
          if(this.warmed.has(key))continue
          jobs.push({key,run:async()=>{
            const ok=await (isSpine?loader.spine(path):loader.effect(preset!.preset))
            if(this.keep.has(key)&&ok!==false)this.warmed.add(key)
          }})
        }
      }
      this.keep=keep
      for(const key of this.warmed)if(!keep.has(key))this.warmed.delete(key)
      for(const key of this.cache.keys())if(!keep.has(key)){
        this.remove(key)
        this.evictions++
      }
      this.queue=jobs
      this.pump()
    }
    if(typeof requestIdleCallback==='function'){
      const id=requestIdleCallback(prepare,{timeout:120})
      this.cancel=()=>cancelIdleCallback(id)
    }else{
      const id=setTimeout(prepare,16)
      this.cancel=()=>clearTimeout(id)
    }
  }
  clear(){
    this.cancel?.()
    this.cancel=undefined
    this.generation++
    this.keep.clear()
    this.queue=[]
    this.warmed.clear()
    this.cache.clear()
    this.pending.clear()
    this.route=[]
    this.bytes=0
  }
  stats(){
    return {bytes:this.bytes,maxBytes:this.maxBytes,entries:this.cache.size,maxEntries:this.maxEntries,
      pending:this.pending.size,queued:this.queue.length,scheduled:!!this.cancel,concurrency:this.concurrency,
      decoded:[...this.cache.values()].filter(e=>e.ready&&e.decode).length,
      hits:this.hits,loads:this.loads,failed:this.failed,evictions:this.evictions,route:[...this.route]}
  }
}
