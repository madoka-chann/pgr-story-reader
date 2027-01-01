import type { VoiceIndex } from "@/lib/story44Audio";
import type { StoryFrame } from "@/lib/storyReader";
import type { Figures } from "@/lib/story44Reading";
import { commander44 } from "../readerLevels";
import type { Said, Tongue } from "@/lib/tongue";

/** 一句话的各种语言，简中一定有。 */
type Told = Partial<Record<Tongue,string>>;
type Picture = { src: string; label: string };
/** 游戏原声的语言。 */
export type VoiceTongue="zh"|"ja"|"en";
export type Clip = {id?:string; title?:string; file?:string; voices?:unknown; subtitles?:unknown};
export type Line = {
  id: string; sourceId?: string; mergedIds?: string[]; actionType?: number; text?: Told;
  speaker?: string; speakers?: Told; voice?: string; voiceMs?: number;
  /** 这一句放的不是中文时，是哪种语言。 */
  voiceLang?: VoiceTongue;
  choices?: { id: string; label: Told }[];
  cgBefore?: Picture[]; cgAfter?: Picture[]; image?: string; illustration?: string;
  fxState?: { fxBinding?: { preset?: string } }[];
  audioEvents?: { id?: string; file?: string }[];
  production?: boolean; battle?: string; video?: string; videos?:Clip[]; sceneImage?: string;
  backgrounds?: { path?: string }[]; overlays?: unknown[]; cast?: unknown[];
};
type Titled = { title:string; regionalNames?:Record<string,string> };
export type Chapter = Titled & { id: string; movie?: string; _scene?: unknown };
export type Book = Titled & { id: string; chapters: Chapter[] };
export type Favorite = { id: string; kind: string; bookId: string; chapterId: string; lineId: string; text: string; speaker: string; note?: string };
export type Place = { id:string; code:string; name:string; note:string; cover:string|null };
// 一章最后一节才有。next 为空表示后面没有章节，directory 表示先回目录再往下走。finished 表示从章末页走，这时由目录带路；目录不带路时会调用 announce，由阅读器报章名。
export type Ending = { cast:{whole:boolean; people:{name:string; image:string}[]}; next:(Place & {go:(announce:()=>void, finished:boolean)=>unknown; directory:boolean})|null };
export type Echo = { line:string; code:string; hint:string; go:()=>Promise<void> };
// 正在跟读的人，和这个人的下一章。
export type Followed = { name:string; next:{id:string; name:string}; enter:()=>Promise<void> };
export type Reading = {
  mode: "illustrated" | "theater"; book: Book; chapter: Chapter; books: Book[];
  index: number; lines: Line[]; choices: Record<string,string>; settings:{commanderGender?:string; lang?:Tongue; second?:Tongue|""; voiceLang?:VoiceTongue};
  onChoice: (line:string, option:string)=>void; onIndex: (index:number)=>void;
  onBookmark:(line:Line)=>void; isBookmarked:(line:Line)=>boolean;
  onReadingPosition: (index:number)=>void; onVisibleEnding:()=>void;
  onSettingsChange: (changes:Record<string,unknown>)=>void;
  go:(book:string, chapter:string, line?:string, reading?:{mode?:string;pin?:string;decisions?:[number,number][]})=>Promise<void>;
  onNextChapter?:(()=>void)|null; previous?:(()=>void)|null;
  // 这一节出场的人，章末那一节没有，由 ending 给整章的。
  cast?:Ending["cast"]["people"];
  place?:Place; nextTitle?:string; nextMovie?:string; ending?:Ending;
  // 最近一条已经读完的前情，没有合适的就为空。
  recap?:string[];
  // 本节里呼应前文的句子，只有前面那一节读完了才有。back 只在跳去看前文时有，回到离开时读到的那一句。
  echoes?:Echo[]; back?:()=>Promise<void>;
  tools:(kind:string)=>void; leave:()=>void; notify:(text:string)=>void;
  setMode:(mode:Reading["mode"])=>void; restart:()=>void;
  listenNext?:(()=>void)|null; resumePin:(item:Favorite)=>boolean; setResumePin:(item:Favorite)=>void;
  favorites:()=>Favorite[]; removePin:(key:string)=>void;
};
export type Mix = {
  master:number; original:number; music:number; effects:number; muted:boolean; narration:boolean;
};
type DialogueStatus = "silent"|"waiting"|"loading"|"playing"|"paused"|"ended"|"error"|"blocked";
export type Theater = {
  dialogue:{
    state:()=>DialogueStatus;
    subscribe:(notify:()=>void)=>(()=>void);
    select:(line:Line,source?:"original"|"voice",loader?:(signal:AbortSignal)=>Promise<Blob>)=>void;
    defer?:(line:Line)=>void;
    volume:(gain:number)=>void;
    stereo:(pan?:import("@/lib/voicePan").VoicePan)=>void;
    retry:()=>void;
  };
  ready:()=>boolean; /** 演出和影片都放完了，不管有没有没选的选项。 */ settled:()=>boolean; advance:()=>boolean|void; pause:(hold:boolean)=>void; mix:(values:Mix)=>void; resumeAudio:()=>void;
};
export type Dialogues = {
  format:1; chapter:string; scene:string; clips:Record<string,string>;
  /** 选项的录音：动作 ID、选项编号。只有听书会念。 */
  choices?:Record<string,Record<string,string>>;
  online:boolean; local:boolean; audio?:VoiceIndex;
  extras?:{key:string; total:number; section:string};
};
export type Library = { format:2; chapters:Record<string,string> };

/** 换语言要用到的那几样。阅读页给的是整个 Reading，目录只给这几样。 */
export type Speaking={settings:Pick<Reading["settings"],"lang"|"second">;chapter:{_scene?:Chapter["_scene"]};notify:Reading["notify"];onSettingsChange:(next:Record<string,unknown>)=>void};

declare global {
  interface Window {
    PGRReader: {
      resume:(book:string,movie:string)=>import("@/lib/storyProgress").LocationMark|undefined;
      render:(reading:Reading,theater:Theater)=>void;
      /** 把“关于”放进别的页面，返回收起它的办法。 */
      about:(box:HTMLElement)=>()=>void;
      /** 把“语言”放进别的页面，返回收起它的办法。 */
      language:(box:HTMLElement,from:Speaking)=>()=>void;
      /** 这台设备上能不能把网站装成应用。 */
      canAdd:()=>boolean;
      canAsk:()=>boolean;
      addWhy:()=>string;
      /** 打开安装为应用引导（原生安装窗或 @khmyznikov/pwa-install 弹窗）。 */
      openInstall:()=>void;
      close:()=>void;
      ending?:()=>boolean;
    };
    PGRReaderVoices?:Library;
    /** 游戏原声有哪几种语言。没有安装那包录音时没有这一项。 */
    PGRVoiceLanguages?:VoiceTongue[];
    /** 见 engine/runtime/phone-screen.js。handheld：手机。 */
    PGRScreen:{ page:Window; /** 是从桌面图标打开的。 */ readonly app:boolean; readonly handheld:boolean; readonly full:boolean; readonly canFull:boolean; enter:()=>Promise<void>; enterLandscape:()=>Promise<void>; exit:()=>Promise<void>;
      /** 浏览器现在肯让网页弹出安装窗口。变化时窗口收到 pgr-install。install 给出读者同意了没有。 */
      readonly canInstall:boolean; readonly promptEvent:Event|null; install:()=>Promise<boolean> };
    PGRArt?:unknown;
    PGRReaderVideo?:{
      inline:(host:HTMLElement,src:string,clip:Clip|undefined,lang:Tongue,onPlay:()=>void)=>void;
      pauseInline:()=>void;
    };
    PGRActors?:{
      paint:(target:HTMLElement,line:Line,art:unknown,options:Record<string,unknown>)=>void;
      stop:(target:HTMLElement)=>void;
      media:(path:string,art:unknown,base:string)=>{src:string}|null;
    };
    PGRNativeStageDetail:{ backKey:(button:HTMLButtonElement)=>void };
    PGRReaderControls?:{ avatar:(line:Line)=>HTMLImageElement|undefined };
    /** 全站统一的提示条，见 engine/runtime/notice.js。 */
    PGRNotice?:{ clear:()=>void; show:(text:string,options?:{undo?:()=>void;more?:[string,()=>void];ms?:number})=>()=>void };
    PGRHome?:{
      keepBookmark:(item:Favorite)=>()=>void; readonly favorites:Favorite[];
      readonly positions:Record<string,{resumePin?:string;line?:string;choices?:Record<string,string>}|undefined>;
      /** 打开书签。原来读到的位置会被换掉时，返回回去的办法。 */
      visit:(place:{bookId:string;chapterId:string},go:()=>Promise<void>)=>Promise<{inReader:boolean;back:()=>Promise<void>}|undefined>;
      /** 现在这一节是点书签打开的。 */
      readonly byBookmark:boolean;
    };
    ReaderTools?:{ open:(kind:string,tools:import("./BookmarkDesk").ShelfTools)=>void };
    PGRLibrarySearch?:{ following:(from:{books:Book[]; chapter:Chapter; onJump:Reading["go"]})=>Promise<Followed|null> };
    PGRGameDirectory?:{ covers:(books:Book[])=>Map<string,string|null>; placesIn:(section:Chapter)=>{id:string;name:string;href:string}[];
      chapterHead:(of:{ctx:{positions?:object;lang?:Tongue};book:Book})=>{header:HTMLElement};
      sectionList:(of:{ctx:{book:Book;chapter:Chapter;positions?:object;lang?:Tongue};book:Book;enter:(chapter:string)=>void;hereName?:string})=>{list:HTMLElement;texts:Promise<unknown>[]} };
    /** 剧情时间走多快。画面、出字和对白配音一起变，见 performance.js。 */
    PGRReaderEngine?:{ setRate:(rate:number)=>void };
    PGRTypewriter?:{ remaining:()=>number; complete:()=>boolean };
    PGRAudio?:{ cues?:Record<string,{ file?:string }> };
    PGRIntegration?:{ /** 跟着第一语言该放哪种配音，和现在实际放哪种。 */ readVoice:()=>VoiceTongue; wantedVoice:()=>VoiceTongue; cuePlaying:(ids:Set<string>)=>boolean; playbackScene:(scene:unknown)=>unknown; enrich:(scene:unknown,choices:Record<string,string>,lang:string,gender?:string)=>Line[] };
    PGRStoryGraph?:{ route:(scene:unknown,choices:Record<string,string>,options:{lang:string})=>{lines:Line[]}; resolveLineId?:(scene:unknown,target:string|undefined)=>string|undefined };
    /** warm：趁空先取一节的剧情、素材目录和开头几张图。 */
    PGRLocal?:{ scene:(movie:string)=>Promise<{lines:unknown[]}>; warm:(movie?:string)=>Promise<void>; placement?:(movie?:string)=>{view:{group:string;title:string};index:number}|null|undefined };
    /** 随剧情一起送来的配音目录，按章节目录的摘要、再按剧情编号找。 */
    PGRSceneVoices?:Record<string,Record<string,Dialogues>>;
    PGRSoundPrompt?:{ retry:()=>void; /** iPhone 上能自己出声的播放器，用完还回去，见 sound-prompt.js。 */ speaker:()=>HTMLAudioElement; giveBack:(audio:HTMLAudioElement)=>void;
      /** 调音量都走这里，直接写 audio.volume 在 iPhone 上没用。ready 在换了 src 之后、要放之前叫。 */ setVolume:(audio:HTMLAudioElement,value:number)=>void; getVolume:(audio:HTMLAudioElement)=>number; ready:(audio:HTMLAudioElement)=>void;
      /** 只有 iPhone 和 iPad 上有，见 voicePan.ts。 */ audioNode:(audio:HTMLAudioElement)=>{context:AudioContext;gain:GainNode}|null };
  }
}

export const chapterCode=(book:Book)=>book.id.replace(/^pgr-/,"");
export const action=(line:Line)=>line.sourceId || line.id;

// A route can contain provisional lines after an unanswered choice. Never expose
// them through novel scrolling, playback, or review. IDs use the game action.
export function route(lines:Line[], answers:Record<string,string>, clips?:Record<string,string>, lang:Tongue="zh", second?:Tongue|"", replies?:Dialogues["choices"]) {
  /** 所选语言没有这一句时用简中。第二种语言没有，或者和第一种显示出来一样时，不重复写。 */
  const say=(told:Told|undefined,names?:Told):{text:string;lang:Tongue;name?:string;also?:Said}=>{
    const own=told?.[lang]?lang:"zh";
    const other=second&&second!==own&&told?.[second]?second:undefined;
    return {text:told?.[own] || "",lang:own,name:names?.[own] || names?.zh,
      ...other&&{also:{lang:other,text:told![other]!,name:names?.[other] || names?.zh}}};
  };
  const frames:StoryFrame[]=[];
  const art:Figures=new Map();
  const seen=new Set<string>();
  let decisions=0;
  let count=0;
  for(const [i,l] of lines.entries()){
    const options=l.choices?.map(c=>{const said=say(c.label);return {label:said.text || "回应",to:null,lang:said.lang,also:said.also};});
    const answer=l.choices?.findIndex(c=>c.id===answers[l.id]) ?? -1;
    const voice=clips?.[action(l)] ?? l.mergedIds?.map(id=>clips?.[id]).find(Boolean);
    const said=say(l.text,l.speakers),picked=options?.[answer];
    const frame:StoryFrame={
      id:Number(/^a?(\d+)$/.exec(action(l))?.[1] ?? -(i+1)),
      stage:{actors:{},talk:[],sounds:[]},decisions,options,
      kind:options?.length?"choice":l.actionType===307?"title":l.production?"note":"line",
      answer:answer<0?undefined:answer,speaker:l.speakers?.zh ?? l.speaker,
      name:said.name,lang:picked?picked.lang:said.lang,also:picked?picked.also:said.also,source:picked?l.choices![answer].label?.zh:l.text?.zh,
      text:options?.length ? picked?.label || said.text || "请选择回应" :
        said.text || (l.production?"过场演出":""),
    };
    if(picked)frame.said=replies?.[action(l)]?.[l.choices![answer].id];
    if(!options?.length && !commander44(frame)){
      if(l.voice)frame.original=l.voice;
      if(voice && /^[a-f0-9]{64}\.wav$/.test(voice))frame.voice=voice;
      if(frame.voice||frame.original)count++;
    }
    frames.push(frame);
    for(const [at,pictures] of [[i,l.cgBefore],[i+1,l.cgAfter]] as const){
      for(const picture of pictures??[]){
        if(!picture.src)continue;
        const existing=art.get(at)??[];
        if(existing.some(p=>p.src===picture.src))continue;
        existing.push({node:at*1000+existing.length,src:picture.src,label:picture.label || "剧情插图"});
        art.set(at,existing);
      }
    }
    if(options?.length){
      if(answer<0)break;
      decisions++;
    }
  }
  // As in StoryBook, sections without CG can use occasional background stills.
  if(!art.size){
    let last=-10;
    for(let i=0;i<frames.length;i++){
      const image=lines[i].illustration||lines[i].image;
      if(!image || seen.has(image) || i-last<5)continue;
      const url=new URL(image,document.baseURI);
      if(url.origin!==location.origin || !url.pathname.startsWith("/art/media/"))continue;
      seen.add(image);last=i;
      art.set(i,[{node:i,src:image,label:"场景背景"}]);
    }
  }
  return {frames,art,count};
}
