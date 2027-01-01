import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { Button } from "@base-ui/react/button";
import { autoRates, type PrintSettings, readPrint, savePrint, shelf } from "@/lib/storyProgress";
import { isPrompt, type StoryPart } from "@/lib/storyReader";
import { timeLeft, type Illustration } from "@/lib/story44Reading";
import { papers } from "@/lib/storyPaper";
import { useVoicePan } from "@/lib/voicePan";
import { useRainSound, type RainSound } from "@/lib/rainSound";
import { BackButton, ReadingDock } from "../ReadingDock";
import { Options, type Action } from "./Options";
import LineFeedback from "./LineFeedback";
import { ControlIcon, KeyFace } from "../ControlIcon";
import StoryReview, { useVoice } from "../StoryReview";
import StoryBook from "../StoryBook";
import BookPlayer from "../BookPlayer";
import { VoicePack, MoreLines } from "../VoicePanel";
import { useLibrarySound, usePlayback } from "./usePlayback";
import { type Panel, Sheet, Still, Film, Directory, LibraryPanel, useHistory } from "./Panels";
import { chapterCode, route, type Reading, type Theater } from "./model";
import { useVoiceMap } from "./useVoiceMap";
import { useBodyMark } from "../useBodyMark";
import { useStageGlow } from "../stageGlow";
import { ChapterCard, ChapterEnding } from "../ChapterEnding";
import { RecapCard, RecapNote, useRecap } from "../StoryRecap";
import { MarkBar, quoteOf, useMarking } from "../LineMarks";
import { openInstall, useCanAdd, useInstallToast } from "../TurnTour";
import { PhoneGuide } from "../PhoneGuide";
import { NextSection } from "../NextSection";
import { EndingLook } from "../EndingLooks";
import { SectionBattleRecords, SectionEnding } from "../SectionEnding";
import { usePick } from "../usePick";
import { firstScene, ScenePicture } from "../ScenePicture";
import { ChoiceAnswers } from "../ChoiceAnswers";
import { oldLine, oldMarks, removeMarks, sameLine } from "./bookmarkStore";
import { startGlide, type GlideTo } from "../useGlide";
import Gallery from "../Gallery";
import KeepPicture from "../KeepPicture";
import { untold } from "./Language";
import { titleOf } from "@/lib/tongue";
import { BackToEcho, EchoMark, EchoNote } from "../StoryEcho";

const rows=new Map<number,number>();
type Props={ctx:Reading;stage:Theater};
type SectionProps=Props & ReturnType<typeof useLibrarySound> & {
  rain?:RainSound; listening:boolean; listen:(on:boolean)=>void;
  print:PrintSettings; update:(patch:Partial<PrintSettings>)=>void;
  /** 小说的工具栏收着没有。换节时整节重建，靠它接着收起。 */ tucked:{current:boolean};
  continueListening:()=>void; announcing:boolean; expect:(book?:string)=>void;
};

let came:{book:string;place:number}|undefined;
export default function Reader({ctx,stage}:Props){
  const audio=useLibrarySound();
  useVoicePan(stage.dialogue,ctx.mode==="theater"?audio.sound.levels.stereo:0);
  const rain=useRainSound(ctx.mode==="theater"&&audio.sound.levels.rain);
  const [listening,listen]=useState(false);
  const [print,setPrint]=useState(()=>readPrint(true));
  const continuation=useRef(false);
  const tucked=useRef(false);
  // 从上一章末尾走过来的那一章，先报章名。
  const [expected,expect]=useState<string>();
  function update(patch:Partial<PrintSettings>){
    const next={...print,...patch};
    if(patch.paper&&patch.paper!=="night"&&(patch.paper==="custom"||!papers[patch.paper].dark))next.day=patch.paper;
    setPrint(next);savePrint(next,true);
    if(patch.pronoun)ctx.onSettingsChange({commanderGender:patch.pronoun==="她"?"female":"male"});
  }
  useLayoutEffect(()=>{
    if(audio.sound.local?.chapter!==chapterCode(ctx.book))audio.sound.setLocal(undefined);
    if(!continuation.current||ctx.mode!=="illustrated")listen(false);
    continuation.current=false;
    if(expected!==ctx.book.id)expect(undefined);
  },[ctx.book.id,ctx.chapter.id,ctx.mode]);
  return <Section key={JSON.stringify([ctx.book.id,ctx.chapter.id])} ctx={ctx} stage={stage} {...audio} rain={rain}
    print={print} update={update} tucked={tucked} announcing={expected===ctx.book.id} expect={expect} listen={listen} listening={listening&&ctx.mode==="illustrated"}
    continueListening={()=>{if(ctx.listenNext){continuation.current=true;ctx.listenNext();}}}/>;
}

function Section({ctx,stage,sound:settings,mixer,rain,listening,listen,print,update,tucked,continueListening,announcing,expect}:SectionProps){
  const immersive=ctx.mode==="theater";
  const {book,chapter}=ctx;
  const chapterId=chapterCode(book);
  const directory=useVoiceMap(ctx),{pack}=directory;
  const linked=pack?.local&&settings.local?.chapter===chapterId?settings.local:undefined;
  const sound={...settings,local:linked,online:pack?.audio};
  const clips=pack?.online||linked?pack?.clips:undefined;
  const replies=pack?.online&&!linked?pack.choices:undefined;
  const {lang,second}=ctx.settings;
  const missing=untold(ctx);
  const {frames,art}=useMemo(()=>route(ctx.lines,ctx.choices,clips,lang,second,replies),[ctx.lines,ctx.choices,clips,lang,second,replies]);
  const [position,setPosition]=useState(ctx.index);
  const [serial,move]=useState(0);
  const [scrollProgress,setProgress]=useState(0);
  const progress=isPrompt(frames.at(-1))?Math.floor(scrollProgress*frames.length/Math.max(frames.length+1,ctx.lines.length)):scrollProgress;
  const [drawer,open]=useState<Panel>();
  const [fromMenu,setFromMenu]=useState(false);
  const inOptions=drawer==="menu"||drawer==="type"||drawer==="audio";
  const [zoom,enlarge]=useState<Illustration>();
  const [clean,hide]=useState(!immersive&&tucked.current);
  // 工具栏上的“听这句”：开着时点哪句念哪句。换一节、刷新都从关着开始，免得以为工具栏坏了。
  const [asking,ask]=useState(false);
  const [paused,pause]=useState(false);
  const [hidden,conceal]=useState(document.hidden);
  const [external,setExternal]=useState(false);
  const [full,setFull]=useState(()=>window.PGRScreen.full);
  const [furthest,setFurthest]=useState(ctx.index);
  const voice=useRef<HTMLAudioElement|null>(null);
  const current=Math.min(immersive?ctx.index:position,frames.length-1);
  const frame=frames[current], line=ctx.lines[current];
  // 早先版本留下的书签一样画笔迹，一样能移除。
  const marks=new Set([...ctx.favorites().filter(f=>f.bookId===book.id&&f.chapterId===chapter.id).map(f=>f.lineId),...oldMarks(ctx).map(oldLine)]);
  const marked=(index:number)=>{const item=ctx.lines[index];return marks.has(item.id)||!!item.mergedIds?.some(id=>marks.has(id));};
  const pinned=marked(current);
  // 从同一本的哪一边翻过来的：往后是 1，往前是 -1。
  const place=book.chapters.findIndex(c=>c.id===chapter.id);
  const [turned]=useState(()=>came?.book===book.id?Math.sign(place-came.place):0);
  useEffect(()=>{came={book:book.id,place};},[book,place]);
  const adding=useRef(false);
  const [closing,setClosing]=useState(false);
  const recap=useRecap(ctx);
  // 章末回顾和小节回顾的样子，用 <html data-end、data-sec> 换。
  const endLook=usePick("end"),partLook=usePick("sec");
  // 沉浸式没有开头那一行，用提示条说一次。
  useEffect(()=>{if(immersive&&missing)ctx.notify(missing);},[immersive,missing]);
  // 这一节开始读了，趁空先取下一节，翻过去就不用等。
  useEffect(()=>{
    const next=book.chapters[book.chapters.findIndex(c=>c.id===chapter.id)+1]?.movie;
    const timer=window.setTimeout(()=>void window.PGRLocal?.warm(next),4000);
    return ()=>window.clearTimeout(timer);
  },[book,chapter]);
  // 选完以后几句都留着，正文平滑地滑到对应的回话。
  const glide=useRef<GlideTo>(undefined);
  const [kept,keep]=useState<number>();
  // 上次离开时读到的那一句，回来接着读时在它上面画一条线。
  const [last]=useState(()=>shelf("history").find(item=>item.scene===(chapter.movie??"").toLowerCase()&&item.chapter===chapterId));
  const [left]=useState(()=>{
    return last?.index&&last.index===ctx.index&&ctx.index<ctx.lines.length-1?ctx.index:undefined;
  });
  const echoAt=(index:number)=>{const item=ctx.lines[index];return ctx.echoes?.find(echo=>echo.line===item.id||item.mergedIds?.includes(echo.line));};
  const recalling=immersive&&!!recap.lines&&!announcing;
  const busy=!!(drawer||zoom||hidden||external||announcing||recalling||closing||kept!=null);
  const addable=useCanAdd();
  const idle=!busy&&!paused&&!clean;
  useInstallToast(immersive,idle);
  const blocked=busy;
  const marking=useMarking({enabled:!immersive&&!drawer&&!zoom&&!external&&!announcing,frames,marked,toggle:mark,notify:ctx.notify});
  const playback=usePlayback(ctx,stage,frame,sound,blocked||paused,directory.loading,frames,listening,print.autoRate,rain,print.autoChoose,()=>answer(current,firstNew(current)));
  const askable=!immersive&&!listening&&print.look!=="picture";
  const lineVoice=useVoice(sound,frames),{stop:hush}=lineVoice;
  useLayoutEffect(()=>{if(!askable)ask(false);},[askable]);
  useBodyMark("readerAsks",askable);
  useBodyMark("readerListening",listening);
  useBodyMark("readerListener",!immersive&&listening&&!directory.loading);
  useBodyMark("readerPaused",paused||blocked);
  useStageGlow(immersive);
  useLayoutEffect(()=>{if(!asking||blocked)hush();},[asking,blocked,hush]);
  useEffect(()=>{if(lineVoice.status==="error")ctx.notify("这句没有播出来，再点一次试试");},[lineVoice.status]);
  useHistory(ctx,current,frame);
  const original=frames.filter(f=>f.original).length;
  const dubbed=frames.filter(f=>f.voice).length;
  const source=directory.loading?"正在核对本节配音…":directory.error??("本节当前路线有 "+original+" 句游戏原声"+(dubbed?"、"+dubbed+" 句 AI 配音。":"，暂无可用 AI 配音。"));

  useLayoutEffect(()=>{
    setPosition(ctx.index);
    setFurthest(n=>Math.max(n,ctx.index));
    // 加书签后外层会把读到的位置再传一遍，这时不重新定位，正文留在原处。
    if(!adding.current)move(v=>v+1);
  },[ctx.index,ctx.mode]);
  useLayoutEffect(()=>{setClosing(false);},[ctx.index,immersive]);
  // 舞台读到本节最后一句再往前时先问这里。还有没选的回应时不算读完。
  const finished=!!ctx.ending&&!isPrompt(frames.at(-1))&&frames.length===ctx.lines.length;
  useLayoutEffect(()=>{
    window.PGRReader.ending=()=>{
      if(!immersive||!finished||ctx.index!==ctx.lines.length-1)return false;
      hide(false);setClosing(true);
      return true;
    };
    return ()=>{delete window.PGRReader.ending;};
  });
  useLayoutEffect(()=>{tucked.current=clean&&!immersive;},[clean,immersive]);
  const shownAs=useRef(immersive);
  useLayoutEffect(()=>{if(shownAs.current!==immersive)hide(false);shownAs.current=immersive;pause(false);open(undefined);setFromMenu(false);enlarge(undefined);},[immersive]);
  useLayoutEffect(()=>{
    const body=document.body;
    body.dataset.library=immersive?"immersive":"novel";
    body.dataset.clean=String(clean);
    body.dataset.framing=print.framing;
    body.dataset.upright=print.upright;
    body.dataset.contrast=String(print.high);
    body.dataset.dialogSpeed=String(print.speed);
    body.dataset.actorInfo=String(print.actorInfo);
    body.style.setProperty("--library-size",String(print.size/18));
    const reading=document.getElementById("reading");
    if(reading)reading.inert=!!drawer||!!zoom||!immersive;
    return ()=>{
      if(reading)reading.inert=false;
      for(const key of ["library","clean","framing","upright","dialogSpeed","contrast","actorInfo"])delete body.dataset[key];
      body.style.removeProperty("--library-size");
    };
  },[immersive,clean,drawer,zoom,print]);
  useEffect(()=>{
    const visibility=()=>conceal(document.hidden);
    const outer=window.PGRScreen.page.document;
    const resize=()=>setFull(window.PGRScreen.full);
    const watch=()=>setExternal(!!document.querySelector("#dialog[open],dialog[open]:not(#story-reader dialog,.pgr-film-screen),pgr-dialog[open],[data-story-find][open]"));
    const observer=new MutationObserver(watch);
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:["open"]});
    document.addEventListener("visibilitychange",visibility);
    outer.addEventListener("fullscreenchange",resize);
    watch();
    return ()=>{
      observer.disconnect();
      document.removeEventListener("visibilitychange",visibility);
      outer.removeEventListener("fullscreenchange",resize);
    };
  },[]);

  // 换章的每个入口都经过这里。目录带路时由目录报章名，否则由章名页报，只报一次。
  function forward(finished=false){
    const next=ctx.ending?.next;
    if(!next){ctx.onNextChapter?.();return;}
    return next.go(()=>expect(next.id),finished);
  }
  function dismiss(){open(undefined);setFromMenu(false);}
  // 全库搜索也管“本节”，所以查找都开它；抽屉里只有书签和最近阅读。
  function search(){dismiss();ctx.tools("search");}
  function openSub(panel:Panel){setFromMenu(true);open(panel);}
  function openDirect(panel:Panel){setFromMenu(false);open(panel);}
  function jump(index:number){
    if(!frames[index])return;
    dismiss();playback.manual();pause(false);
    setPosition(index);move(v=>v+1);
    ctx.onIndex(index);
  }
  function readAt(index:number){
    if(!frames[index])return;
    setPosition(index);setFurthest(n=>Math.max(n,index));
    ctx.onReadingPosition(index);
    if(index===ctx.lines.length-1)ctx.onVisibleEnding();
  }
  function answer(index:number,choice:number){
    const target=ctx.lines[index],reply=target.choices?.[choice];
    if(!reply)return;
    if(!immersive&&!listening){
      startGlide(glide,marking.area.current,index);
      if(frames[index].answer===choice){move(v=>v+1);return;}
    }
    ctx.onReadingPosition(index);ctx.onChoice(target.id,reply.id);
    setFurthest(index);
    // 听书时先停在这里，把选中的回应念完，再由听书往下走。
    if(listening)setPosition(index);else ctx.onIndex(index+1);
  }
  function quietly<T>(run:()=>T){
    adding.current=true;
    try{return flushSync(run);}finally{adding.current=false;}
  }
  /** 哪里点都一样：没有就加，有就移除。移除的能撤销，加上的只说一声。 */
  function mark(index:number){
    const line=ctx.lines[index];
    if(marked(index)){
      const ids=new Set([line.id,...line.mergedIds??[]]);
      const back=quietly(()=>removeMarks(ctx,ctx.favorites().filter(f=>f.kind==="sentence"&&f.bookId===book.id&&f.chapterId===chapter.id&&ids.has(f.lineId)),oldMarks(ctx).filter(item=>ids.has(oldLine(item)??""))));
      window.PGRNotice?.show("已移除书签："+quoteOf(frames[index]),{undo:()=>quietly(back)});
    }else{
      quietly(()=>ctx.onBookmark(line));
      tell("已加入书签",{ms:2000});
    }
  }
  // 提示条上的按键要用到这一节，离开时一起收掉。
  const closeTip=useRef<()=>void>(undefined);
  function tell(text:string,options:{more?:[string,()=>void];ms?:number}){closeTip.current=window.PGRNotice?.show(text,options);}
  useEffect(()=>()=>closeTip.current?.(),[]);
  // 按“下次从这里读”打开时说一声，上次读得更远的能直接过去。
  useEffect(()=>{
    if(window.PGRHome?.byBookmark||ctx.back||last?.node==null||last.index===ctx.index)return;
    if(ctx.favorites().some(f=>ctx.resumePin(f)&&sameLine(f,book.id,chapter.id,ctx.lines[ctx.index].id)))
      tell("从书签这一句开始。",{more:["去上次读到的那句",()=>void ctx.go(book.id,chapter.id,oldLine(last))]});
  },[]);
  function switchMode(){
    dismiss();playback.manual();listen(false);hide(false);
    ctx.onReadingPosition(current);
    ctx.setMode(immersive?"illustrated":"theater");
  }
  function fullscreen(){
    dismiss();
    if(window.PGRScreen.full)void window.PGRScreen.exit().catch(()=>ctx.notify("请用系统手势退出全屏"));
    else if(window.PGRScreen.canFull)void window.PGRScreen.enter().catch(()=>ctx.notify("浏览器未允许全屏"));
    else ctx.notify("当前浏览器不支持全屏");
  }
  function togglePause(){dismiss();playback.manual();pause(v=>!v);}
  function toggleClean(){
    playback.manual();ask(false);
    hide(v=>!v);
  }
  /** 点了才下载。再点同一句就停。 */
  function hear(index?:number){
    if(index==null)return;
    if(lineVoice.has(index)){window.PGRReaderVideo?.pauseInline();lineVoice.toggle(index);return;}
    hush();
    const {voice,original}=frames[index];
    ctx.notify(directory.loading?"正在核对本节配音…":voice||original?"按现在的声音设置，这句不出声":"这一句没有语音");
  }
  function restart(){
    dismiss();listen(false);pause(false);playback.manual();setFurthest(0);setPosition(0);
    ctx.restart();move(v=>v+1);ctx.notify("已回到本节开头");
  }
  const isDarkPaper=print.paper!=="custom"&&papers[print.paper].dark;
  const dayNight=isDarkPaper?"日间":"夜间";
  function toggleDayNight(){update({paper:isDarkPaper?print.day:"night"});}
  const holdFast=useRef<{timer:number;active:boolean;key:string}>({timer:0,active:false,key:""});
  const endHoldFast=useCallback(()=>{
    const hold=holdFast.current;
    if(hold.timer){window.clearTimeout(hold.timer);hold.timer=0;}
    hold.key="";
    if(hold.active){hold.active=false;playback.fast(false);}
  },[playback.fast]);
  useEffect(()=>{
    const onKeyUp=(event:KeyboardEvent)=>{
      if(holdFast.current.key&&event.key.toLowerCase()===holdFast.current.key)endHoldFast();
    };
    window.addEventListener("keyup",onKeyUp,true);
    window.addEventListener("blur",endHoldFast);
    return ()=>{
      window.removeEventListener("keyup",onKeyUp,true);
      window.removeEventListener("blur",endHoldFast);
      endHoldFast();
    };
  },[endHoldFast]);
  useEffect(()=>{if(!immersive||paused||blocked||playback.fastBlocked)endHoldFast();},[immersive,paused,blocked,playback.fastBlocked,endHoldFast]);
  useEffect(()=>{
    function keyboard(event:KeyboardEvent){
      if(external||document.querySelector("dialog:is(.pgr-film-screen,.pgr-news)[open]")||event.isComposing||event.metaKey||event.ctrlKey||event.altKey||event.defaultPrevented)return;
      const key=event.key.toLowerCase();
      if(zoom||document.querySelector(".sr-magnify[open]"))return;
      if(announcing||recalling)return;
      const target=event.target as HTMLElement;
      if(closing&&!drawer){
        if(key==="escape"||key==="arrowleft"||key==="arrowup"){event.preventDefault();event.stopImmediatePropagation();setClosing(false);}
        return;
      }
      if(key!=="escape"&&target.closest("input,textarea,select,[contenteditable=true]"))return;
      if(marking.key(event))return;
      let action:(()=>void)|undefined;
      if(key==="escape")action=drawer?dismiss:clean?toggleClean:paused?togglePause:asking?()=>ask(false):listening?()=>listen(false):full?undefined:ctx.leave;
      else if(drawer)return;
      // 键盘没有“点哪句”，回车念正在读的那句。
      else if(asking&&key==="enter"&&!target.closest("button,a"))action=()=>hear(current);
      else if(key==="?")action=()=>openDirect("menu");
      else if(key==="f")action=fullscreen;
      else if(key==="b")action=()=>immersive?mark(current):marking.start(true);
      else if(key==="/")action=search;
      else if(key==="h")action=toggleClean;
      else if(!immersive&&key==="[")action=ctx.previous?()=>ctx.previous?.():undefined;
      else if(!immersive&&key==="]")action=ctx.onNextChapter?()=>forward():undefined;
      else if(!immersive&&key==="-")action=print.size>16?()=>update({size:print.size-2}):undefined;
      else if(!immersive&&(key==="="||key==="+"))action=print.size<28?()=>update({size:print.size+2}):undefined;
      else if(!immersive&&key==="d")action=toggleDayNight;
      else if(immersive&&key==="p")action=togglePause;
      else if(immersive&&!paused&&(key===" "||key==="enter")&&!target.closest("button,a"))action=()=>{
        stage.advance();
        if(!playback.fastBlocked&&playback.mode!=="fast"&&!holdFast.current.timer&&!holdFast.current.active){
          holdFast.current.key=key;
          holdFast.current.timer=window.setTimeout(()=>{
            holdFast.current.timer=0;
            holdFast.current.active=true;
            playback.fast(true);
          },260);
        }
      };
      else if(immersive&&!paused&&key==="a"&&!playback.blocked)action=playback.automatic;
      else if(immersive&&key==="r")action=()=>openDirect("log");
      if(!action)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat)action();
    }
    window.addEventListener("keydown",keyboard,true);
    return ()=>window.removeEventListener("keydown",keyboard,true);
  });

  const cover=useMemo(()=>firstScene(ctx.lines),[ctx.lines]);
  // 这一节去过的地方，开在世界地图的新标签页。小说放在底栏；一节去了两处时，那个键打开阅读选项，在里面挑。
  const places=window.PGRGameDirectory?.placesIn(chapter)??[],toMap=(href:string)=>{window.open(href,"_blank","noopener,noreferrer");};
  const question=(at:number)=><ChoiceAnswers key={at} marked={marked(at)} frame={frames[at]} line={ctx.lines[at]}
    asked={label=>asked(at,label)} answer={choice=>answer(at,choice)}/>;
  const ending=(screen:boolean)=>{
    if(!ctx.ending||!ctx.place)return;
    const page={ctx,place:ctx.place,ending:ctx.ending,screen,forward:()=>forward(true),back:()=>setClosing(false)};
    return ["a","b","c"].includes(endLook)?<EndingLook key={endLook} kind={endLook} {...page}/>:<ChapterEnding {...page} bookmarks={()=>openDirect("pins")}/>;
  };
  // 反复问的那种选择：选过的几项做个记号。
  const asked=(at:number,label:string)=>frames.slice(0,at).some(f=>f.kind==="choice"&&f.text===label&&f.options?.some(option=>option.label===label)
    &&f.options.some(option=>option.label!==label&&frames[at].options?.some(other=>other.label===option.label)));
  // 听书时替读者选第一句。反复问的那种，问过的跳过，免得一直绕圈。
  const firstNew=(at:number)=>{
    const options=frames[at].options??[],fresh=options.findIndex(option=>!asked(at,option.label));
    return fresh<0?options.length-1:fresh;
  };
  const voiceSource=()=>{
    if(!sound.muted && sound.track && !sound.canSpeak(frame))return "本段按偏好静音";
    if(!sound.track||sound.muted)return "对白已关闭";
    if(frame.original&&sound.track!=="voice")return "游戏原声";
    if(frame.voice&&sound.track!=="original")return linked?"本机配音包":"AI 配音";
    return "本段仅字幕";
  };
  const record=pack?.extras;
  const extraPart:StoryPart|undefined=record&&{recordings:record,section:record.section,
    id:chapter.movie??chapter.id,revision:"",label:titleOf(chapter),title:titleOf(chapter),lines:frames.length,
    voices:dubbed,originals:original,choices:0,side:"extra",hidden:false};

  return <div className="sr-page" data-vn={immersive||undefined} data-mode={immersive?"immersive":"novel"}
    data-reading-line={line.id} data-listening={listening||undefined} data-clean={clean&&!listening} data-strong={print.high}
    data-paused={paused||blocked} data-compact={false} data-idle={false}
    data-turned={turned||undefined} style={{"--turn":turned} as CSSProperties}>
    <div className="sr-content" inert={!!drawer||!!zoom||announcing||recalling}>
      {immersive?<>{closing&&ending(true)}{!clean&&!closing&&<ReadingDock pin={()=>mark(current)} pinned={pinned} full={full}
        auto={playback.mode==="auto"} fast={playback.mode==="fast"} blocked={playback.blocked||paused} fastBlocked={playback.fastBlocked||paused}
        hide={toggleClean} leave={ctx.leave} first={current===0} previous={()=>jump(current-1)} automatic={playback.automatic} speed={playback.speed}
        rate={print.autoRate} faster={()=>update({autoRate:autoRates[(autoRates.indexOf(print.autoRate)+1)%autoRates.length]})}
        fullscreen={fullscreen} log={()=>openDirect("log")} menu={()=>openDirect("menu")}/>}
        {clean&&<Button className="library-reveal" aria-label="显示界面" onClick={toggleClean}/>}
        {clean&&full&&<Button className="sr-float-full sr-float-clean" aria-pressed={full} onClick={fullscreen} title="退出全屏 (F)" aria-label="退出全屏">
          <ControlIcon name="exit"/></Button>}
        {paused&&!clean&&<Button className="library-paused" onClick={togglePause}><ControlIcon name="play"/>继续演出</Button>}
        {!clean&&!paused&&playback.retry&&<Button className="sr-toast vn-unlock" onClick={playback.retry}>
          <ControlIcon name="sound"/>重试本句配音</Button>}
      </>:<>
        <header className="sr-bar">
          <BackButton leave={ctx.leave}/>
          <Button className="sr-part" onClick={()=>openDirect("directory")} aria-label={"本章目录，"+titleOf(chapter)}>
            <small><span className="sr-part-slash" aria-hidden="true">//</span><span>{window.PGRLocal?.placement?.(chapter.movie)?.view?.title?siteText(window.PGRLocal.placement(chapter.movie)!.view.title):titleOf(book)}</span><em >{timeLeft(frames,progress,lang)}</em></small>
            <strong><span className="sr-part-title">{titleOf(chapter)}</span><ControlIcon name="down" size={15} className="sr-part-chev"/></strong>
          </Button>
          <div className="sr-bar-actions">
            <Button className="sr-pin" aria-pressed={!!marking.picking} title="选一句加书签 (B)" aria-label="选一句加书签"
              onClick={event=>marking.picking?marking.stop():marking.start(event.detail===0)}><ControlIcon name="pin"/></Button>
            <Button className="sr-mode" onClick={switchMode}>沉浸式</Button>
            <Button className="sr-gear" onClick={()=>openDirect("menu")} aria-label="阅读选项"><ControlIcon name="menu"/></Button>
          </div>
          <span className="sr-bar-progress" aria-hidden="true"><i style={{width:progress+"%"}}/></span>
        </header>
        <StoryBook key={print.look} scene={cover} expanded title={titleOf(chapter)} chapter={window.PGRLocal?.placement?.(chapter.movie)?.view?.title?siteText(window.PGRLocal.placement(chapter.movie)!.view.title):titleOf(book)} sceneCode={chapter.movie||chapter.id} frames={frames} rows={rows} here={current}
          serial={serial} pageStyle={print} listening={listening} progress={progress} setProgress={setProgress}
          onRead={readAt} question={question} toggle={asking&&askable?hear:toggleClean} asking={asking&&askable} glide={glide}
          note={missing} before={i=>recap.lines&&ctx.lines[i].id===recap.line?<RecapNote lines={recap.lines}/>:i===left&&!recap.lines&&<div className="sr-left" role="note">上次读到这里</div>}
          picture={print.look==="picture"?<ScenePicture line={line} fade/>:undefined} face={i=>window.PGRReaderControls?.avatar(ctx.lines[i])?.src}
          after={i=>{const echo=echoAt(i);return echo&&<EchoMark echo={echo}/>;}}
          film={i=>ctx.lines[i].video||ctx.lines[i].videos?.length?<Film line={ctx.lines[i]} paused={blocked||listening}
            onPlay={()=>{listen(false);ask(false);readAt(i);}}/>:null}
          marking={marking} bookmark={mark} illustrations={art} enlarge={enlarge}
          active={!blocked&&!listening&&!marking.picking} next={ctx.ending?undefined:ctx.onNextChapter??undefined}
          opening={<SectionBattleRecords movie={chapter.movie} lang={ctx.settings.lang} second={ctx.settings.second} place="start"/>}
          tail={<SectionBattleRecords movie={chapter.movie} lang={ctx.settings.lang} second={ctx.settings.second} place="end"/>}
          closing={ending(false)}
          following={ctx.onNextChapter?<>{partLook!=="now"&&<SectionEnding ctx={ctx} picture={partLook!=="b"} bookmarks={()=>openDirect("pins")}/>}<NextSection movie={ctx.nextMovie} title={ctx.nextTitle} cover={ctx.place?.cover} lang={lang||"zh"} go={()=>forward()}/></>:undefined}
          end={ctx.onNextChapter?undefined:<Button onClick={ctx.leave}>返回本章</Button>}/>
        <MarkBar marking={marking} frames={frames} keep={keep}/>
        {askable&&<div className="sr-line-voice"><Button aria-pressed={asking} data-state={asking?lineVoice.status:undefined} title="打开后，点哪句听哪句"
          onClick={()=>{if(!asking)ctx.notify("点一句就能听，再按“听这句”关掉");ask(!asking);}}><ControlIcon name={asking?"sound":"play"}/>听这句</Button></div>}
        {listening&&directory.loading?<div role="status" className="sr-controls sr-book-controls">
          正在载入本节配音…<Button onClick={()=>listen(false)}>取消听书</Button>
        </div>:listening?<BookPlayer frames={frames} rows={rows} index={current} move={readAt}
          voice={voice} sound={sound} hidden={hidden} drawer={blocked}
          respond={()=>answer(current,firstNew(current))} close={()=>listen(false)}
          next={ctx.onNextChapter?continueListening:undefined}/>:<div className="sr-controls sr-book-controls">
          <Button className="sr-listen" aria-label="听小说" onClick={()=>{hide(false);listen(true);}}>
            <KeyFace icon="headphones" label="听小说">听小说</KeyFace></Button>
          <Button className="sr-key" aria-label="查找" onClick={search}><KeyFace icon="search" label="查找">查找</KeyFace></Button>
          <Button className="sr-key" aria-label="字号与纸色" onClick={()=>openDirect("type")}><KeyFace icon="text" label="字号与纸色">排版</KeyFace></Button>
          <Button className="sr-key" aria-label={dayNight} data-on={isDarkPaper||undefined} onClick={toggleDayNight}><KeyFace icon="moon" label={dayNight}>{dayNight}</KeyFace></Button>
          {places.length>0&&<Button className="sr-key sr-map" aria-label={"地图："+places.map(({name})=>siteText(name)).join("、")} onClick={()=>places.length>1?openDirect("menu"):toMap(places[0].href)}>
            <KeyFace icon="compass" label={"地图："+places.map(({name})=>siteText(name)).join("、")}>地图</KeyFace></Button>}
          <Button disabled={!ctx.previous} onClick={()=>ctx.previous?.()}>{siteText("上一节##短")}</Button>
          <Button disabled={!ctx.onNextChapter} onClick={()=>forward()}>{siteText("下一节##短")}</Button>
        </div>}
      </>}
      {ctx.back&&!(immersive&&(clean||closing))&&<BackToEcho go={ctx.back}/>}
    </div>

    {announcing&&ctx.place&&<ChapterCard place={ctx.place} section={titleOf(chapter)} done={()=>expect(undefined)}/>}
    {recalling&&<RecapCard lines={recap.lines!} cover={ctx.place?.cover} leave={ctx.leave} done={recap.done}/>}
    {kept!=null&&<KeepPicture ctx={ctx} frame={frames[kept]} index={kept} art={art} close={()=>keep(undefined)}/>}
    <PhoneGuide immersive={immersive} idle={idle&&!isPrompt(frame)}/>
    {zoom&&<Gallery art={art} first={zoom} close={()=>enlarge(undefined)}/>}
    {drawer==="log"&&<StoryReview ctx={ctx} frames={frames.slice(0,current+1)} sound={sound} jump={jump} close={dismiss}
      bookmark={{has:marked,toggle:mark}} still={line=><Still line={line}/>} note={i=>{const echo=echoAt(i);return echo&&<EchoNote echo={echo}/>;}}/>}
    {drawer==="feedback"&&<LineFeedback ctx={ctx} frames={frames} initialIndex={current} immersive={immersive}
      listening={listening} look={print.look} pack={pack} linked={linked}
      directoryLoading={directory.loading} directoryError={directory.error}
      sound={sound} playbackStatus={playback.status} close={dismiss}/>}
    {drawer&&drawer!=="log"&&drawer!=="feedback"&&<Sheet panel={drawer} close={dismiss} options={inOptions}
      back={fromMenu&&drawer!=="menu"?()=>{setFromMenu(false);open("menu");}:undefined}>
      {inOptions&&<Options ctx={ctx} key={drawer} start={drawer} immersive={immersive} print={print} update={update}
        sound={sound} audio={mixer} source={source} listening={listening} sample={frames.slice(current,current+5).map(f=>f.text).filter(Boolean).join("\n")} voices={()=>openSub("pack")} feedback={()=>openDirect("feedback")} actions={[
          // 换成沉浸式在顶栏，这里不重复（用户 2026-12-26 去掉）
          immersive&&{name:"换成小说",icon:"book",run:switchMode},
          {name:"本章目录",icon:"list",run:()=>openSub("directory")},
          {name:"查找",icon:"search",key:"/",run:search},
          {name:"书签与最近",icon:"pin",run:()=>openSub("pins")},
          immersive&&{name:"上一句",icon:"previous",off:current===0,run:()=>jump(current-1)},
          immersive&&{name:paused?"继续演出":"暂停演出",icon:paused?"play":"pause",key:"P",run:togglePause},
          {name:full?"退出全屏":"全屏",icon:full?"exit":"full",key:"F",run:fullscreen},
          {name:"BUG反馈",icon:"warn",act:"feedback",run:()=>openDirect("feedback")},
          addable&&{name:"安装为应用",icon:"home",run:()=>{dismiss();openInstall();}},
          {name:"从头读",icon:"restart",run:restart},
          furthest>current&&furthest<frames.length&&{name:"回到最远处",icon:"turn",run:()=>jump(furthest)},
          ...(immersive||places.length>1?places:[]).map(({name,href}):Action=>({name:"地图："+siteText(name),icon:"compass",run:()=>toMap(href)})),
          extraPart&&{name:"补充对白",icon:"echo",run:()=>openSub("extras")},
        ]}/>}
      {drawer==="directory"&&<Directory ctx={ctx} enter={id=>{dismiss();listen(false);if(id!==chapter.id)void ctx.go(book.id,id);}}/>}
      {drawer==="pins"&&<LibraryPanel ctx={ctx} here={line.id} dismiss={dismiss}/>}
      {drawer==="pack"&&<>
        <div className="sr-pack"><strong>{directory.loading||directory.error?"本节配音":voiceSource()}</strong><p>{source}</p>
          <small>听小说只放已有的录音。没有录音的句子会提示一声，停一会儿再往下走。</small></div>
        {directory.error?<div className="sr-pack"><Button onClick={directory.retry}>重试载入配音目录</Button></div>:
        !directory.loading&&<VoicePack name={titleOf(book)} chapter={chapterId} local={linked} change={sound.setLocal}
          availability={{online:!!pack?.online,local:!!pack?.local}}/>}
      </>}
      {drawer==="extras"&&extraPart&&<MoreLines part={extraPart} sound={sound}/>}
    </Sheet>}
  </div>;
}
