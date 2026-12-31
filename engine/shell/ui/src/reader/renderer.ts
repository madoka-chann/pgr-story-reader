type MovieCurve = Array<[number,number,number,number,number]>
type MotionClip = {name:string; phase?:number; at:number; seconds:number; loop:boolean; until:number; wave?:MovieShake}
type MotionChannels = Record<string,MovieCurve>
type LayerAnimation = {animation:Animation; target:HTMLElement; scale:number}
function sampleMovieCurve(samples:MovieCurve|undefined,t:number,step=false) {
  if(!samples?.length || samples[0][0]>t)return
  let a=0,b=samples.length
  while(a+1<b){
    const m=(a+b)>>1
    if(samples[m][0]<=t)a=m
    else b=m
  }
  const k=samples[a],s=t-k[0]
  return step||a===samples.length-1?k[4]:((k[1]*s+k[2])*s+k[3])*s+k[4]
}
// CSS transforms carry the camera pose and actor placement. Additive translate
// and scale tracks can run over those poses without reparenting captured images.
function movieFrames(ch:MotionChannels,sec:number,scale:number):Keyframe[] {
  const x=ch['m_AnchoredPosition.x'],y=ch['m_AnchoredPosition.y'],zoom=ch['scale.x']
  const times=new Set([0,sec])
  for(const keys of [x,y,zoom]){
    if(!keys)continue
    keys.forEach(([t,a,b,c],index)=>{
      if(t<0 || t>=sec)return
      times.add(t)
      const next=Math.min(sec,keys[index+1]?.[0]??sec)
      if(a || b){
        for(let u=t+1/60;u<next;u+=1/60)times.add(u)
      }else if(!c && next>t && keys[index+1]){
        // A constant segment followed by a jump must not turn into a pan.
        times.add(Math.max(t,next-0.000001))
      }
    })
  }
  return [...times].sort((a,b)=>a-b).map(t=>{
    const frame:Keyframe={offset:t/sec}
    if(x||y)frame.translate=(sampleMovieCurve(x,t)??0)*scale+'px '+(-(sampleMovieCurve(y,t)??0)*scale)+'px'
    if(zoom)frame.scale=String(sampleMovieCurve(zoom,t)??1)
    return frame
  })
}
// Type 115 can shake several actor, background and dialog targets at once.
// The analytic sampler is shared by live keyframes, seeks and the no-WAAPI
// fallback. A decaying shake cannot repeat its first cycle indefinitely.
class MovieShake {
  private targets=new WeakMap<HTMLElement,MotionClip>()
  private offset:number[]
  private decay:number[]
  private rate:number
  private repeat:number
  private frequency:number
  constructor(p:MovieParams,private at:number){
    this.offset=(p[1]||'').split('|').map(Number)
    this.decay=(p[5]||'').split('|').map(Number)
    this.rate=Math.max(.001,effectNumber(p[3],.15))
    this.repeat=Math.max(0,effectNumber(p[4]))
    this.frequency=String(p[2])==='1'?2:1
  }
  sample(seconds:number,scale:number){
    const cycle=Math.floor(seconds/this.rate)
    const wave=Math.sin(Math.PI*(seconds/this.rate-cycle)*this.frequency)
    const axis=(j:number)=>{
      const value=this.offset[j]||0
      return Math.sign(value)*Math.max(0,Math.abs(value)-Math.max(0,this.decay[j]||0)*cycle)*wave*scale
    }
    return {x:axis(0),y:-axis(1)}
  }
  frames(scale:number){
    const steps=Math.max(1,this.repeat)*48
    const keys:Keyframe[]=[]
    for(let j=0;j<=steps;j++){
      const offset=j/steps
      const {x,y}=this.sample(this.rate*Math.max(1,this.repeat)*offset,scale)
      keys.push({offset,translate:x+'px '+y+'px'})
    }
    return keys
  }
  apply(tracks:MovieTracks,el:HTMLElement,scale:number,ms:number){
    if(!Number.isInteger(this.repeat)||this.repeat>32||(!this.repeat&&this.decay.some(v=>v>0)))return false
    let clip=this.targets.get(el)
    if(!clip){
      clip={name:'MovieShake',wave:this,at:this.at,until:Infinity,seconds:this.rate*Math.max(1,this.repeat),loop:!this.repeat}
      this.targets.set(el,clip)
    }
    return tracks.apply(clip,el,{},scale,ms)
  }
}
class MovieTracks {
  private active=new Map<MotionClip,LayerAnimation>()
  private failed=new WeakSet<MotionClip>()
  private live=new Set<MotionClip>()
  apply(clip:MotionClip,el:HTMLElement,ch:MotionChannels,scale:number,ms:number) {
    if(!clip.seconds || !el.animate || this.failed.has(clip) ||
       !(/Shake(?:2)?(?:Loop)?$/.test(clip.name)||clip.name==='RImgBgBlowUp'))return false
    let current=this.active.get(clip)
    if(current && (current.target!==el || current.scale!==scale)){
      current.animation.cancel()
      this.active.delete(clip)
      current=undefined
    }
    this.live.add(clip)
    if(current)return true
    let animation:Animation|undefined
    try{
      animation=el.animate(clip.wave?.frames(scale)??movieFrames(ch,clip.seconds,scale),{
        id:'pgr-'+clip.name,duration:clip.seconds*1000, iterations:clip.loop?Infinity:1, composite:'add',easing:'linear'
      })
      if((animation.effect as KeyframeEffect)?.composite!=='add'){
        animation.cancel()
        this.failed.add(clip)
        return false
      }
      animation.currentTime=Math.max(0,ms-clip.at+(clip.phase??0))
      this.active.set(clip,{animation,target:el,scale})
      return true
    }catch{
      animation?.cancel()
      this.failed.add(clip)
      return false
    }
  }
  get size(){return this.active.size}
  finishFrame(){
    for(const [clip,track] of this.active){
      if(this.live.has(clip))continue
      track.animation.cancel()
      this.active.delete(clip)
    }
    this.live.clear()
  }
  stop(){
    this.live.clear()
    this.finishFrame()
  }
}
// Keep the scene at CSS dimensions. Only reduce the backing store of isolated
// soft fog layers. Text, masks, captured frames and sharp particle art stay full size.
function movieSurface(ctx:CanvasRenderingContext2D,w:number,h:number,px:number){
  const canvas=ctx.canvas
  const ratio=canvas.dataset.quality==='fog' ? Math.min(px,640/w,360/h) : px
  const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
  if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height}
  ctx.setTransform(width/w,0,0,height/h,0,0)
  ctx.clearRect(0,0,w,h)
}
class MovieClock {
  private frame:number|null=null
  private start=0
  private disposed=false
  constructor(private paint:(ms:number)=>void,private connected:()=>boolean,
              private detach:()=>void,private tracks:MovieTracks){}
  get running(){return this.frame!==null}
  private cancel(){
    if(this.frame!==null)cancelAnimationFrame(this.frame)
    this.frame=null
    this.tracks.stop()
  }
  play(duration:number,forever:boolean,from=0){
    if(this.disposed)return
    this.cancel()
    this.start=performance.now()-from
    const tick=(now:number)=>{
      if(this.disposed || !this.running)return
      if(!this.connected()){this.detach();return}
      const ms=Math.max(0,now-this.start)
      this.paint(ms)
      if(!this.running)return
      if(forever || ms<duration+100)this.frame=requestAnimationFrame(tick)
      else this.frame=null
    }
    this.frame=requestAnimationFrame(tick)
    this.paint(from)
  }
  seek(ms:number){
    if(this.disposed)return
    this.cancel()
    this.paint(positiveMs(ms))
  }
  stop(){
    this.disposed=true
    this.cancel()
  }
}

// Keep a single transform origin and DOM hit target. The actor owns placement,
// expression and focus. Named animation channels contribute a *relative* scale,
// offset and opacity, never stale values saved on a previous animation frame.
type MovieContribution = {x:number; y:number; scale?:number; opacity?:number; gray?:number; absolute?:boolean}
type MovieBase = {opacity:string; filter:string}
type MovieStyles = MovieBase & {translate:string; scale:string}
const movieBases=new WeakMap<HTMLElement,MovieBase>()
function movieBase(element:HTMLElement,opacity:number,light=1){
  const filter=light<.9999?'brightness('+light+')':''
  const alpha=String(Math.max(0,Math.min(1,opacity)))
  const old=movieBases.get(element)
  if(old?.opacity===alpha && old.filter===filter)return
  movieBases.set(element,{opacity:alpha,filter})
  element.style.opacity=alpha
  element.style.filter=filter
}
class MovieCompositor {
  private saved=new Map<HTMLElement,MovieStyles>()
  private frame=new Map<HTMLElement,MovieContribution>()
  target(element:HTMLElement){
    let value=this.frame.get(element)
    if(!value){value={x:0,y:0};this.frame.set(element,value)}
    return value
  }
  private restore(el:HTMLElement,original:MovieStyles){
    const live=movieBases.get(el)
    Object.assign(el.style,original,live)
  }
  commit(){
    for(const [el,original] of this.saved){
      if(this.frame.has(el))continue
      this.restore(el,original)
      this.saved.delete(el)
    }
    for(const [el,pose] of this.frame){
      const style=el.style
      let saved=this.saved.get(el)
      if(!saved){
        saved={translate:style.translate,scale:style.scale,opacity:style.opacity,filter:style.filter}
        this.saved.set(el,saved)
      }
      const base=movieBases.get(el)??saved
      style.translate=pose.x||pose.y?pose.x+'px '+pose.y+'px':saved.translate
      style.scale=pose.scale===undefined?saved.scale:String(pose.scale)
      const alpha=pose.absolute||!base.opacity?1:Number(base.opacity)
      style.opacity=pose.opacity===undefined?base.opacity:String(Math.max(0,Math.min(1,alpha*pose.opacity)))
      const filter=base.filter==='none'?'':base.filter
      style.filter=pose.gray===undefined?base.filter:
        (filter+' grayscale('+Math.max(0,Math.min(1,pose.gray))+')').trim()
    }
    this.frame.clear()
  }
  stop(){
    for(const [el,original] of this.saved)this.restore(el,original)
    this.frame.clear()
    this.saved.clear()
  }
}
