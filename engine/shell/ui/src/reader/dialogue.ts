// One foreground dialogue at a time. The selector can supply bytes, never a start time.
// The same action ID may occur in different movies or be visited again after a choice.
type DialogueLine = CueLine & {sourceId?:string; voice?:string; voiceCueId?:number}
type DialogueStatus = 'silent'|'waiting'|'loading'|'playing'|'paused'|'blocked'|'ended'|'error'
type DialogueLoad = (signal:AbortSignal)=>Promise<Blob>
type DialogueRequest = {
  controller:AbortController; audio:HTMLAudioElement; url?:string; attempt:number
}

class MovieDialogue {
  private line?:DialogueLine
  private scope=''
  private at=0
  private until=Infinity
  private elapsed=-1
  private frozen=false
  private source?:'original'|'voice'
  private loader?:DialogueLoad
  private gain=1
  private request?:DialogueRequest
  private status:DialogueStatus='silent'
  private readonly listeners=new Set<()=>void>()
  private watchdog?:number
  private wake?:number
  private fallbackStart?:number
  private still=false

  subscribe=(notify:()=>void)=>{
    this.listeners.add(notify)
    return ()=>{this.listeners.delete(notify)}
  }
  state=()=>this.status
  private publish(value:DialogueStatus){
    if(this.status===value)return
    this.status=value
    for(const notify of this.listeners)notify()
  }
  inspect(){
    return {line:this.line?.id,at:this.at,until:Number.isFinite(this.until)?this.until:null,
      elapsed:this.elapsed,source:this.source,status:this.status,held:this.frozen,static:this.still}
  }
  enter(line:DialogueLine,rows:CueRows,scope:string){
    if(this.line===line && this.scope===scope)return
    this.leave()
    this.line=line
    this.scope=scope
    const id=Number((line.sourceId||line.id)?.slice(1))
    const cue=rows.find(r=>r.id===id)
    this.at=cue?.at??0
    // A stop preceding the line may belong to a previous occurrence of this cue.
    if(cue && line.voiceCueId){
      const key=String(line.voiceCueId)
      this.until=rows.find(r=>r.order>cue.order && r.event.type===402 &&
        (String(r.event.params?.[2])===key || String(r.event.params?.[1])===key))?.at??Infinity
    }
  }
  owns(line:DialogueLine){return this.line===line}
  leave(){
    this.freezeTimer()
    this.line=undefined
    this.scope=''
    this.source=undefined
    this.loader=undefined
    this.at=0
    this.until=Infinity
    this.elapsed=-1
    this.frozen=this.still=false
    this.finish('silent')
  }
  volume(n:number){
    this.gain=Number.isFinite(n)?Math.min(1,Math.max(0,n)):0
    if(this.request)this.request.audio.volume=this.gain
  }
  select(line:DialogueLine,source?:'original'|'voice',loader?:DialogueLoad){
    if(!this.owns(line))return
    this.source=source
    this.loader=loader
    this.start()
  }
  retry=()=>{
    if(this.status==='blocked'||this.status==='error')this.start()
  }
  private start(){
    this.release()
    if(!this.line || !this.source){this.publish('silent');return}
    if(this.elapsed>=this.until){this.publish('ended');return}
    const audio=new Audio(),controller=new AbortController()
    const req:DialogueRequest={audio,controller,attempt:0}
    this.request=req
    this.publish(this.frozen?'paused':'loading')
    audio.preload='auto'
    audio.volume=this.gain
    audio.onended=()=>{if(this.request===req && audio.ended)this.finish('ended')}
    audio.onerror=()=>{if(this.request===req && audio.error)this.finish('error')}
    const ready=(url:string|Blob)=>{
      if(this.request!==req)return
      req.url=typeof url==='string'?url:URL.createObjectURL(url)
      audio.src=req.url
      this.advance()
    }
    if(this.source==='original'&&this.line.voice)ready(this.line.voice)
    else if(this.source==='voice'&&this.loader){
      this.watch(req)
      void this.loader(controller.signal).then(ready).catch(()=>{
        if(this.request===req)this.finish('error')
      })
    }else this.finish('error')
  }
  // Only real playback samples may start a clip. A preload's zero-frame, a
  // resize, or a still-frame paint at the end of a line must not start one.
  sample(line:DialogueLine,ms:number){
    if(!this.owns(line)||this.frozen||this.still)return
    this.elapsed=ms
    if(this.request && (ms>=this.until || this.status==='waiting'&&ms>=this.at))this.advance()
  }
  private advance(){
    const req=this.request
    if(!req)return
    window.clearTimeout(this.watchdog)
    if(this.elapsed>=this.until){this.finish('ended');return}
    if(this.frozen){this.publish('paused');return}
    if(!req.url){this.publish('loading');this.watch(req);return}
    if(this.elapsed<this.at){this.publish('waiting');return}
    if(this.status==='playing')return
    const attempt=++req.attempt
    this.publish('loading')
    this.watch(req)
    void req.audio.play().then(()=>{
      if(this.request!==req || attempt!==req.attempt)return
      if(req.audio.ended)this.finish('ended')
      else this.publish('playing')
    }).catch(error=>{
      if(this.request!==req || attempt!==req.attempt)return
      this.finish(error?.name==='NotAllowedError'?'blocked':'error')
    })
  }
  hold(on:boolean){
    if(this.frozen===on)return
    this.frozen=on
    const req=this.request
    if(on){
      this.freezeTimer()
      window.clearTimeout(this.watchdog)
      if(req){
        req.attempt++
        req.audio.pause()
        if(req.audio.ended)this.finish('ended')
        else this.publish('paused')
      }
    }else{
      if(this.still)this.armTimer()
      this.advance()
    }
  }
  // With motion disabled or on a jump there is no live MovieClock. Keep the
  // original lead-in and explicit stop with one pausable timeout, never a RAF.
  fallback(line:DialogueLine){
    if(!this.owns(line)||this.still)return
    this.still=true
    this.elapsed=Math.max(0,this.elapsed)
    this.armTimer()
    this.advance()
  }
  private freezeTimer(){
    window.clearTimeout(this.wake)
    if(this.fallbackStart!==undefined){
      this.elapsed=Math.max(this.elapsed,performance.now()-this.fallbackStart)
      this.fallbackStart=undefined
    }
  }
  private armTimer(){
    if(this.frozen)return
    const next=this.elapsed<this.at?this.at:this.until
    if(!Number.isFinite(next)||next<=this.elapsed)return
    this.fallbackStart=performance.now()-this.elapsed
    this.wake=window.setTimeout(()=>{
      this.freezeTimer()
      this.armTimer()
      this.advance()
    },Math.ceil(next-this.elapsed))
  }
  private watch(req:DialogueRequest){
    if(this.frozen)return
    const position=req.audio.currentTime
    this.watchdog=window.setTimeout(()=>{
      if(this.request!==req||this.frozen)return
      if(req.audio.currentTime>position)this.watch(req)
      else this.finish('error')
    },14000)
  }
  private release(){
    window.clearTimeout(this.watchdog)
    const req=this.request
    if(!req)return
    this.request=undefined
    req.controller.abort()
    const audio=req.audio
    audio.onended=audio.onerror=null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if(req.url?.startsWith('blob:'))URL.revokeObjectURL(req.url)
  }
  private finish(status:DialogueStatus){
    this.release()
    this.publish(status)
  }
}
