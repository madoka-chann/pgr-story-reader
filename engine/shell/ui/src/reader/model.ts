// Numeric IDs are local to one movie. Keep the original sparse 1-based parameter table.
type MovieParams = Record<number, string | undefined>
interface MovieEvent {
  id: number
  actionId?: number
  type: number
  params: MovieParams
  next?: number | null
  line?: number
  isEnd?: number
  isBlock?: number | boolean
  beginAnim?: string | null
  endAnim?: string | null
  beginDelay?: number
  endDelay?: number
  delayKey?: string | number | null
  autoTargets?: Record<string, number | null>
  resumeTargets?: (number | null)[]
}
interface MovieChoice {id:string; actionId?:string; target?:number|null}
interface SourceLine {
  id:string
  choices?:MovieChoice[]
  speakers?:Record<string,string>
  text?:Record<string,string>
}
interface MovieScene {nodes:MovieEvent[]; lines:SourceLine[]; entry:number|null}
interface MovieLayer {
  slot:number; path?:string; alpha:number; anchor:number; position:number[]
  motion?:{pos?:number[]; scale?:number; rotate?:number[]; pivot?:number[]}
  aspect?:number; beginAlpha?:number; duration?:number; x?:number; y?:number; curve?:string
}
interface MovieActor {
  slot:number; roleId:number; faceId:number; animId:number; x:number; y:number; z:number
  flip:boolean; alpha:number; spine:boolean; active:boolean; focus:'normal'|'front'|'back'
  lipSpeaking:boolean; avatarOffset:boolean; scale?:number; bodyAnim?:string; talkSpeed?:number
}
interface MovieVisual {
  backgrounds:MovieLayer[]; overlays:MovieLayer[]
  inserts:{slot:number;direction:number;path?:string}[]
  items:{slot:number;path?:string;x:number;y:number;z:number}[]
}
type MovieFilter = {slot:number;event:MovieEvent}
type CastStep = {event:MovieEvent;cast:MovieActor[]}
type SceneStep = MovieVisual & {event:MovieEvent}
interface MovieLine extends SourceLine, Omit<MovieVisual,'items'> {
  sourceId:string; resolvedChoice?:string; events:MovieEvent[]; afterEvents?:MovieEvent[]; cast:MovieActor[]
  talkingSlots?:number[]; talkingSpineSlots?:number[]; sceneImage?:string; sceneIllustration?:string
  bgmCueId?:number; voiceCueId?:number; image?:string; illustration?:string; portrait?:string; speaker?:string
  items?:MovieVisual['items']; mask?:boolean; maskBefore?:boolean; filters?:MovieFilter[]; filtersBefore?:MovieFilter[]
  actorBefore?:MovieActor[]; actorSequence?:CastStep[]; actorTail?:CastStep[]
  visualBefore?:MovieVisual; visualSequence?:SceneStep[]; visualTail?:SceneStep[]
}
interface RouteSettings {
  gender?:string; lang?:string; stopAtUnselected?:boolean; resume?:Record<string,number>
  resolveMedia?(path:string|undefined,kind:'image'|'illustration',line:MovieLine):string|undefined
  resolveActor?(actor:MovieActor,line:MovieLine):string|undefined
}
type MovieSelections = Record<string,string>
