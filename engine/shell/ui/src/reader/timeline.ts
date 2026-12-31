// Time is in milliseconds. A cue can be present at the start of a reveal,
// while subsequent events still wait for the lead-in to finish.
type ClipDuration = (name?:string|null)=>number
type CueLine = {events?:MovieEvent[]; afterEvents?:MovieEvent[]; id?:string}
const movieActions:Record<number,string> = {
  101:'background',102:'title',103:'cameraPose',104:'cameraMove',105:'spine',106:'spinePlay',
  107:'location',108:'locationEnd',109:'text',110:'textEnd',111:'material',112:'captionMove',114:'flashSequence',113:'rotate',
  115:'shake',116:'zoom',201:'actor',202:'exit',203:'move',204:'face',205:'opacity',
  206:'scale',211:'spineActor',212:'spineExit',213:'spineMove',214:'expression',215:'actorClip',
  216:'body',217:'spineExpression',218:'item',219:'moveItem',220:'hideItem',221:'spineAlpha',
  301:'dialog',302:'choice',303:'branch',304:'narration',305:'resume',306:'mask',
  307:'center',308:'autoBranch',309:'review',310:'paragraph',311:'captionOffset',312:'resetCaptionOffset',401:'sound',402:'stopSound',
  403:'voice',501:'effect',502:'animation',503:'video',504:'grayscale',505:'unload',
  506:'prefab',507:'plate',508:'hidePlate',509:'insert',510:'hideInsert',511:'moveEffect',512:'video',
  513:'filter',601:'credits',701:'stage',702:'camera',703:'cut',704:'position',
  707:'motion',708:'stageDialog',711:'stageVoice',712:'blend',713:'stageBackground'
}
const revealTargets = new Set([101,102,105,106,107,109,111,211,212,301,302,304,307,310,601,708])
const motionSeconds:Record<number,number> = {104:2,112:2,113:2,116:2,203:2,205:5,206:3,213:2,218:6,219:2,220:2,221:4,504:8,511:2}
function positiveMs(value:unknown) {
  const n=Number(value)
  return Number.isFinite(n) && n>0 ? n : 0
}
function decodeAction(event:MovieEvent, duration:ClipDuration) {
  const {type,params}=event
  const clip=type===502 ? params?.[1] : undefined
  const block=event.isBlock===1 || event.isBlock===true
  const loop=!!clip && /Loop$/.test(clip)
  const parallel=!!clip && /^(?:Dialog|PanelActor\d+|RImgBg\d+)(?:Shake\d*|BlowUp|Narrow)$/.test(clip)
  const seconds=positiveMs(params?.[motionSeconds[type]])
  const motion=clip ? (loop ? 0 : duration(clip)) : seconds*1000
  return {kind:movieActions[type]??'raw',clip,loop,block,motion,
    wait: block || (clip && !parallel) ? motion : 0}
}
function makeTimeline(duration:ClipDuration) {
  return function schedule(events:readonly MovieEvent[]) {
    let cursor=0
    return events.map((event,order)=>{
      const action=decodeAction(event,duration)
      const begin=cursor
      const intro=duration(event.beginAnim)
      const delay=positiveMs(event.beginDelay)
      const lead=intro+delay
      // Never advance through an explicit delay or move a swap ahead of a black-out.
      const land=intro && revealTargets.has(event.type) && !action.block &&
        event.beginAnim!=='AniZhuanchangBegin' ? delay : lead
      const at=begin+land
      const endStart=Math.max(begin+lead,at+action.wait)
      const end=endStart+duration(event.endAnim)+positiveMs(event.endDelay)
      cursor=end
      return {event,id:event.id,order,action,begin,lead,land,at,endStart,end,span:end-begin,
        visualEnd:Math.max(end,at+action.motion)}
    })
  }
}
type Schedule = ReturnType<typeof makeTimeline>
type CueRows = ReturnType<Schedule>
function lineSchedule(schedule:Schedule) {
  const cache=new WeakMap<CueLine,{events?:MovieEvent[]; tail?:MovieEvent[]; rows:CueRows}>()
  return (line:CueLine)=>{
    const prior=cache.get(line)
    if(prior && prior.events===line.events && prior.tail===line.afterEvents)return prior.rows
    const rows=schedule([...(line.events||[]),...(line.afterEvents||[])])
    cache.set(line,{events:line.events,tail:line.afterEvents,rows})
    return rows
  }
}
// Carry named loops across dialogue boundaries. Selection and seek use the
// target line's route, never the last rendered DOM or a global animation list.
interface LoopState {loopBefore?:string[]}
function indexLoops(lines:(CueLine & LoopState)[]) {
  const active=new Set<string>()
  for(const line of lines){
    if(active.size)line.loopBefore=[...active]
    else delete line.loopBefore
    for(const e of line.events||[]){
      for(const name of [e.beginAnim, e.type===502?e.params?.[1]:undefined, e.endAnim]){
        if(!name)continue
        if(/Shake\d*Loop$/.test(name))active.add(name)
        if(/Shake\d*(?:Loop)?Disable$/.test(name))active.delete(name.replace(/(?:Loop)?Disable$/,'Loop'))
      }
      if(e.type===505 && e.params?.[1])active.delete(e.params[1])
    }
  }
}
function stageTransition(sameScope:boolean,step:boolean,previous:number,index:number,requested:boolean,changed:boolean){
  const backward=step && sameScope && index===previous-1
  const moving=requested || changed
  const seek=!requested && !backward && previous>=0 && index!==previous+1 && index!==previous
  return {moving,seek,carry:sameScope && !backward && !seek && moving && !requested}
}
