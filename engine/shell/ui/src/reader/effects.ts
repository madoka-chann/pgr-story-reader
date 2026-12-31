// An unloaded instance keeps its binding and pose for later 511 / 501 actions.
// The active map alone determines which effects draw on a particular route.
type EffectPose = [number,number,number]
interface EffectBinding {
  key:string; preset:string; slot:number; layer:number; start:boolean
  mode?:'scene'|'background'; bodySlot?:number
}
interface EffectEvent extends MovieEvent {fxBinding?:EffectBinding; fxPose?:EffectPose}
interface EffectLine extends CueLine {
  fxBefore?:EffectEvent[]
  fxState?:EffectEvent[]
  fxBindings?:Map<number,EffectEvent>
}
const screenCaptures=new Set(['fxuistorysuipingtongyong','fxuistorysuipingciyuanzhanv350','fxuimoviecai','fxuimoviecai01','fxuimoviecai02'])
function effectNumber(value:unknown,fallback=0){
  const n=Number(value)
  return Number.isFinite(n)?n:fallback
}
function effectName(path?:string){
  return (path||'').split('/').pop()!.replace(/\.prefab$/i,'').toLowerCase()
}
function effectCommand(event:MovieEvent):EffectBinding|null {
  const p=event.params||{}
  if(event.type===111){
    const preset=effectName(p[2]),start=String(p[1])==='1'
    if(start&&!preset)return null
    const mode=screenCaptures.has(preset)?'scene':'background'
    return {key:'@bg/'+mode,preset,start,mode,slot:0,layer:mode==='scene'?3:1}
  }
  if(event.type!==501 && event.type!==505)return null
  const start=event.type===501,path=p[start?1:2]||'',raw=effectNumber(p[start?3:4])
  if(!path && (start || !p[5]))return null
  const slot=raw>=1 && raw<=21?raw:0
  return {key:String(p[5]||path+(slot||'')),start,preset:effectName(path),slot,
    bodySlot:effectNumber(p[4]),layer:effectNumber(p[2],3)}
}
function moveTarget(p:MovieParams,from:EffectPose):EffectPose {
  const xy=p[3]?.split('|')??[]
  return [effectNumber(xy[0],from[0]),effectNumber(xy[1],from[1]),from[2]+effectNumber(p[4])]
}
function indexEffects(lines:EffectLine[]) {
  const active=new Map<string,EffectEvent>(),instances=new Map<string,EffectEvent>()
  for(const line of lines){
    delete line.fxBindings
    line.fxBefore=[...active.values()]
    for(const event of line.events||[]){
      const command=effectCommand(event)
      if(command && event.type===501){
        const prior=instances.get(command.key)
        const fxBinding=prior?.fxBinding?
          {...prior.fxBinding,bodySlot:command.bodySlot||prior.fxBinding.bodySlot}:command
        const bound={...event,fxBinding,fxPose:prior?.fxPose}
        line.fxBindings??=new Map()
        line.fxBindings.set(event.id,bound)
        instances.set(command.key,bound)
        active.set(command.key,bound)
      }else if(command){
        if(command.start)active.set(command.key,event)
        else active.delete(command.key)
      }else if(event.type===511){
        const key=String(event.params[1]),current=instances.get(key)
        if(!current)continue
        const moved={...current,fxPose:moveTarget(event.params,current.fxPose||[0,0,0])}
        instances.set(key,moved)
        if(active.has(key))active.set(key,moved)
      }
    }
    line.fxState=[...active.values()]
  }
}
function poseAt(item:{initialPose:EffectPose;moves:{at:number;ms:number;curve:number;from:EffectPose;to:EffectPose}[]},time:number){
  let pose=item.initialPose
  for(const m of item.moves){
    if(time<m.at)break
    let t=m.ms?Math.min(1,Math.max(0,(time-m.at)/m.ms)):1
    t=m.curve===1?1-(1-t)**2:m.curve===2?t*t:m.curve===3?1-(1-t)**3:m.curve===4?t**3:t
    const mix=(j:number)=>m.from[j]+(m.to[j]-m.from[j])*t
    pose=[mix(0),mix(1),mix(2)]
  }
  return pose
}
