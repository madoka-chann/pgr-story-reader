import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@base-ui/react/button";
import { saveLocation, type LocationMark } from "@/lib/storyProgress";
import type { StoryFrame } from "@/lib/storyReader";
import { findRows, reviewRows } from "@/lib/story44Reading";
import { chapterCode, type Line, type Reading } from "./model";
import { Bookmarks, RecentReading } from "./Bookmarks";
import { openBackup } from "./BookmarkDesk";
import { ControlIcon } from "../ControlIcon";
import { titleOf } from "@/lib/tongue";
import { StyledLine } from "../ScriptLine";
import { useBodyMark } from "../useBodyMark";

export const titles={
  menu:"阅读选项", audio:"声音设置",directory:"本章目录",type:"阅读设置",
  pins:"我的书签",pack:"配音来源",extras:"补充对白",
};
/** 回顾（log）和反馈（feedback）自己占独立弹窗，不放进 Sheet。 */
export type Panel=keyof typeof titles|"log"|"feedback";

/** 把这一项滚到列表中间。不用 scrollIntoView：面板还在滑进来时，它会连整页一起横着滚，滑动就看不到了。 */
function middle(item:Element|null){
  let box=item?.parentElement;
  while(box&&!(box.scrollHeight>box.clientHeight&&/auto|scroll/.test(getComputedStyle(box).overflowY)))box=box.parentElement;
  if(!item||!box)return;
  const at=item.getBoundingClientRect(),room=box.getBoundingClientRect();
  box.scrollTop+=at.top+at.height/2-room.top-room.height/2;
}
export function Sheet({panel,close,back,children,options}:{panel:Exclude<Panel,"log"|"feedback">;close:()=>void;back?:()=>void;children:ReactNode;options?:boolean}){
  const ref=useRef<HTMLElement>(null);
  const previous=useRef<HTMLElement|null>(null);
  useBodyMark("readerDrawer");
  useLayoutEffect(()=>{
    // 只交还键盘选中的按钮；鼠标点开的留在正文，方向键才能接着翻句。
    previous.current=document.querySelector<HTMLElement>(":focus-visible");
    // 面板拆掉时正文还是 inert，等这次更新做完再交还焦点。
    return ()=>queueMicrotask(()=>{if(previous.current?.isConnected)previous.current.focus({preventScroll:true});});
  },[]);
  useLayoutEffect(()=>{
    const aside=ref.current!;
    aside.scrollTop=0;
    aside.querySelector<HTMLElement>("header button")?.focus({preventScroll:true});
    if(panel==="directory")middle(aside.querySelector("[aria-current=page]"));
  },[panel]);
  return <>
    <Button className="sr-dismiss" data-preview={options||undefined} tabIndex={-1} aria-label="回到正文" onClick={close}/>
    <aside ref={ref} className="sr-drawer" data-options={options||undefined}
      role="dialog" aria-modal="true" aria-label={options?titles.menu:titles[panel]} onKeyDown={event=>{
        if(event.key!=="Tab")return;
        const fields=Array.from(ref.current!.querySelectorAll<HTMLElement>("input,select,a[href],button:not(:disabled),[tabindex='0']")).filter(x=>x.getClientRects().length);
        const edge=event.shiftKey?fields[0]:fields.at(-1);
        if(document.activeElement===edge){
          event.preventDefault();(event.shiftKey?fields.at(-1):fields[0])?.focus();
        }
      }}>
      <header><h3>{options?titles.menu:titles[panel]}</h3><Button className="sr-close" onClick={close} title="关闭"><span>关闭 ×</span><ControlIcon name="close"/></Button></header>
      <div className="sr-drawer-body">
        {back && <div className="sr-drawer-nav"><Button onClick={back}><ControlIcon name="back"/>返回阅读选项</Button></div>}
        {children}
      </div>
    </aside>
  </>;
}

// Use the stage's existing movie player, Chinese track and subtitle clock in the book.
// Only the active reader owns audio. A book rerender must not rewind current playback.
export function Film({line,paused,onPlay}:{line:Line;paused:boolean;onPlay:()=>void}){
  const ref=useRef<HTMLDivElement>(null);
  const latest=useRef(onPlay);
  const clip=line.videos?.find(v=>v.file);
  const source=line.video||clip?.file;
  useLayoutEffect(()=>{latest.current=onPlay;});
  useLayoutEffect(()=>{
    const host=ref.current,video=window.PGRReaderVideo;
    if(!host||!source||!video)return;
    const url=new URL(source,document.baseURI);
    if(url.origin!==location.origin)return;
    video.inline(host,url.href,clip,"zh",()=>latest.current());
    const player=host.querySelector("video");
    return ()=>{
      player?.pause();
      host.replaceChildren();
    };
  },[source,clip]);
  useLayoutEffect(()=>{if(paused)ref.current?.querySelector("video")?.pause();},[paused]);
  if(!source)return line.videos?.length?<small>本节暂未收录对应影片。</small>:null;
  return <div ref={ref} className="library-film" onClick={event=>event.stopPropagation()}/>;
}

export function Still({line}:{line:Line}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const target=ref.current!;
    const actors=window.PGRActors;
    if(!actors||!window.PGRArt)return;
    actors.paint(target,line,window.PGRArt,{base:"art/manifest.js",replay:false,portraits:true,backgrounds:true,art:true,externalClock:true});
    return ()=>actors.stop(target);
  },[line]);
  return <div ref={ref} className="sr-still library-still" data-node={line.id} aria-label="场景预览"/>;
}

// 和关卡地图里的小节列表是同一份，连上面的章节图一起，由目录脚本搭好。
export function Directory({ctx,enter}:{ctx:Reading;enter:(chapter:string)=>void}){
  const ref=useRef<HTMLDivElement>(null),latest=useRef(enter);
  const {book,chapter}=ctx,lang=ctx.settings.lang;
  useLayoutEffect(()=>{latest.current=enter;});
  useLayoutEffect(()=>{
    const host=ref.current!,at={book,chapter,lang,positions:window.PGRHome?.positions},made=window.PGRGameDirectory?.sectionList({ctx:at,book,hereName:siteText("正在读"),enter:id=>latest.current(id)});
    if(!made)return;
    host.replaceChildren(window.PGRGameDirectory!.chapterHead({ctx:at,book}).header,made.list);
    const stand=()=>middle(host.querySelector("[aria-current=page]"));
    stand();
    // 说明晚一点才到，会把列表撑长。读者还没动过才重新对准正在读的这一节。
    const box=host.parentElement!;let moved=false;const move=()=>{moved=true;};
    for(const type of ["wheel","pointerdown","keydown"])box.addEventListener(type,move,{passive:true});
    void Promise.allSettled(made.texts).then(()=>{if(host.contains(made.list)&&!moved)stand();});
    return ()=>{for(const type of ["wheel","pointerdown","keydown"])box.removeEventListener(type,move);};
  },[book,chapter,lang]);
  return <div ref={ref} className="sr-directory"/>;
}

type Scope="书签"|"最近阅读";
export function LibraryPanel({ctx,here,dismiss}:{ctx:Reading;here:string;dismiss:()=>void}){
  const [scope,change]=useState<Scope>("书签");
  return <><div className="sr-print library-find">
    <div>{(["书签","最近阅读"] as const).map(tab=>
      <Button key={tab} aria-pressed={scope===tab} onClick={()=>change(tab)}>{siteText(tab)}</Button>)}</div>
  </div>
  {scope==="最近阅读"&&<RecentReading ctx={ctx} dismiss={dismiss}/>}
  {scope==="书签"&&<><Bookmarks ctx={ctx} here={here} dismiss={dismiss} still={line=><Still line={line}/>}/>
    <Button className="library-quotes-more" onClick={()=>{dismiss();openBackup(ctx);}}>备份和转移<ControlIcon name="next" size={16}/></Button></>}</>;
}

// Immediate history writes on navigation; debounce rapid scrolling and fast-forward.
export function useHistory(ctx:Reading,at:number,frame:StoryFrame){
  const latest=useRef<LocationMark|null>(null);
  useEffect(()=>{
    // 跳回去看一眼前文不算读到那里。
    if(!ctx.chapter.movie||ctx.back)return;
    latest.current={chapter:chapterCode(ctx.book),scene:ctx.chapter.movie.toLowerCase(),
      label:titleOf(ctx.chapter),quote:frame.text.slice(0,120),index:at,
      node:frame.id>0?frame.id:undefined,at:Date.now(),read:ctx.mode==="theater"?"immersive":"novel"};
    const save=()=>{if(latest.current)saveLocation("history",latest.current);};
    const timer=window.setTimeout(save,300);
    return ()=>clearTimeout(timer);
  },[ctx.book,ctx.chapter,ctx.mode,at,frame]);
  useEffect(()=>{
    const save=()=>{if(latest.current)saveLocation("history",latest.current);};
    window.addEventListener("pagehide",save);
    return ()=>{window.removeEventListener("pagehide",save);save();};
  },[]);
}
