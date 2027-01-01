import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type UIEvent } from "react";
import { isPrompt, mediaUrl, type StoryFrame } from "@/lib/storyReader";
import { findRows, response as nameOf, reviewRows } from "@/lib/story44Reading";
import { withoutMarks } from "@/lib/storyText";
import { colon, tag } from "@/lib/tongue";
import { Also } from "./StoryBook";
import { speechKey, type ReaderSound } from "./useSceneAudio";
import { useSpeech } from "./useSpeech";
import { ControlIcon } from "./ControlIcon";
import type { Line, Reading } from "./library/model";
import { RichLine, useRich } from "./RichLine";
import { ScenePicture, sceneOf } from "./ScenePicture";
import { useBodyMark } from "./useBodyMark";

type Props={
  ctx:Reading; frames:StoryFrame[]; sound:ReaderSound; jump:(index:number)=>void; close:()=>void;
  bookmark:{has:(index:number)=>boolean; toggle:(index:number)=>void};
  still:(line:Line)=>ReactNode; note?:(index:number)=>ReactNode;
};
type Row=ReturnType<typeof reviewRows>[number];
/** 台词、一墙画面、点开的那一幅。 */
type View="lines"|"wall"|"scene";

/** 点了才播。同一时间只有一句，再点一次停下。 */
export function useVoice(sound:ReaderSound,frames:StoryFrame[]){
  const element=useRef<HTMLAudioElement|null>(null);
  const {play,pause,stop,status}=useSpeech(element,sound.local,1,false,sound.online);
  const [at,set]=useState<number>();
  const source=(index:number)=>{
    const key=!sound.muted&&speechKey(frames[index],sound.track??"mixed",sound);
    const src=key?mediaUrl(frames[index][key]):undefined;
    if(!src)return;
    const level=sound.levels.master*(src.endsWith(".wav")?sound.levels.voice:sound.levels.original)/10000;
    return level?{src,level}:undefined;
  };
  return {at,status,stop,has:(index:number)=>!!source(index),toggle(index:number){
    const found=source(index);if(!found)return;
    if(at===index)pause(found.src,found.level);
    else {set(index);play(found.src,false,found.level);}
  }};
}
function Listen({voice,row}:{voice:ReturnType<typeof useVoice>; row:Row}){
  if(!voice.has(row.heard))return <span className="rv-voice"/>;
  const state=voice.at===row.heard?voice.status:"";
  const words=state==="playing"?"停下":state==="error"||state==="blocked"?"重试":"听这一句";
  return <button className="rv-voice" data-state={state||undefined} aria-label={words+"："+withoutMarks(row.text).slice(0,24)} title={words}
    onClick={event=>{event.stopPropagation();voice.toggle(row.heard);}}>
    <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 18h8l11-9v30l-11-9H9z" fill="currentColor"/>
      <path className="rv-wave" d="M32 18q5 6 0 12M37 13q9 11 0 22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg>
  </button>;
}

type Part={rows:Row[]; at:number; people:string[]};
/** 按场景分段。 */
function partsOf(rows:Row[],lines:Line[]):Part[]{
  const found:{key:string; rows:Row[]}[]=[];
  for(const row of rows){
    const key=sceneOf(lines[row.index]),last=found.at(-1);
    if(last&&(last.key===key||!key))last.rows.push(row);
    // 一闪而过的画面并进前一段。
    else if(last&&last.rows.length<3){last.rows.push(row);last.key=key;}
    else found.push({key,rows:[row]});
  }
  return found.map(({rows})=>{
    const face=rows.find(row=>lines[row.index].cast?.length)??rows[rows.length>>1];
    return {rows,at:face.index,people:[...new Set(rows.map(nameOf).filter(Boolean))].slice(0,4)};
  });
}
/** 快到屏幕里才画，一节里有几十幅时也不会一起画。 */
function Lazy({children}:{children:()=>ReactNode}){
  const box=useRef<HTMLSpanElement>(null);
  const [near,come]=useState(false);
  useEffect(()=>{
    const eye=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){come(true);eye.disconnect();}},{rootMargin:"300px"});
    eye.observe(box.current!);
    return ()=>eye.disconnect();
  },[]);
  return <span className="rv-thumb" ref={box}>{near&&children()}</span>;
}
/** 小图长成大图，大图缩回小图：从原来的位置和大小动到现在的。 */
function fly(target:HTMLElement|null|undefined,from:DOMRect|undefined){
  if(!target||!from)return;
  const to=target.getBoundingClientRect();
  if(!to.width)return;
  target.animate([{transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scale(${from.width/to.width},${from.height/to.height})`,zIndex:4},{transform:"none",zIndex:4}],
    {duration:360,easing:"cubic-bezier(.3,.7,.2,1)"});
}

/** 沉浸式的回顾。平时是客户端 UiMovieReview 的样子：全屏黑底，每句能听，注音、彩字、词条照原样。右上角能换成按场景挑画面。 */
export default function StoryReview({ctx,frames,sound,jump,close,bookmark,still,note}:Props){
  useBodyMark("readerDrawer");
  // 还没选的那一题不是说过的话，和客户端一样不列。
  const rows=useMemo(()=>reviewRows(frames).filter((row,i)=>!i||!isPrompt(frames[row.index])),[frames]);
  const rich=useRich(ctx,frames),voice=useVoice(sound,frames);
  const [term,look]=useState<string>();
  const show=useCallback((id:string)=>look(id),[]);
  const [finding,find]=useState(false);
  const [query,type]=useState("");
  const [replies,only]=useState(false);
  const shown=useMemo(()=>findRows(rows,query,replies),[rows,query,replies]);
  const [picked,pick]=useState<number>();
  const scenes=useMemo(()=>partsOf(rows,ctx.lines),[rows,ctx.lines]);
  const [view,turn]=useState<View>("lines");
  const [open,set]=useState(scenes.length-1);
  // 一墙画面打开过才画。每从墙上点开一次就重新画那一幅，长大的就是点的那张；左右换时才淡入淡出。
  const [walled,build]=useState(false),[visit,enter]=useState(0);
  const box=useRef<HTMLDivElement>(null),list=useRef<HTMLDivElement>(null),wall=useRef<HTMLDivElement>(null),shot=useRef<HTMLDivElement>(null),words=useRef<HTMLDivElement>(null);
  const from=useRef<DOMRect>(undefined);
  const thumb=(i:number)=>wall.current?.querySelector<HTMLElement>(`[data-scene="${i}"] .rv-thumb`);
  const closeFind=()=>{type("");only(false);find(false);};

  useLayoutEffect(()=>{
    const before=document.querySelector<HTMLElement>(":focus-visible"),area=list.current!;
    box.current?.focus({preventScroll:true});
    // 一打开就停在最新的一句，和客户端一样。
    area.scrollTop=area.scrollHeight;
    return ()=>queueMicrotask(()=>{if(before?.isConnected)before.focus({preventScroll:true});});
  },[]);
  useLayoutEffect(()=>{
    if(view==="wall"){
      wall.current?.querySelector(`[data-scene="${open}"]`)?.scrollIntoView({block:"nearest"});
      fly(thumb(open),from.current);
    }
    if(view==="scene"){
      words.current?.scrollTo(0,0);
      fly(shot.current,from.current);
    }
    from.current=undefined;
    // 焦点还在收起来的那一层里时，交还给回顾。
    if(!document.activeElement||document.activeElement===document.body||document.activeElement.closest("[inert]"))box.current?.focus({preventScroll:true});
  },[view,open]);

  function toWall(){
    // 从台词过来，停在正看着的那一段的画面上。
    if(view==="lines"){
      const top=list.current!.getBoundingClientRect(),row=[...list.current!.querySelectorAll<HTMLElement>("[data-line]")].findLast(item=>item.getBoundingClientRect().top<top.bottom-20),at=Number(row?.dataset.line);
      if(row)set(Math.max(0,scenes.findIndex(scene=>scene.rows.some(item=>item.index===at))));
    }
    if(view==="scene")from.current=shot.current?.getBoundingClientRect();
    build(true);turn("wall");
  }
  function toScene(i:number,grown=false){
    if(grown){from.current=thumb(i)?.getBoundingClientRect();enter(n=>n+1);}
    pick(undefined);set(i);turn("scene");
  }
  function toLines(){
    // 从一幅画面回来，停在它的第一句。只看过一墙画面的，列表还在原来的地方。
    if(view==="scene"){
      closeFind();
      const first=scenes[open].rows[0].index;
      requestAnimationFrame(()=>list.current?.querySelector(`[data-line="${first}"]`)?.scrollIntoView({block:"start"}));
    }
    turn("lines");
  }
  function key(event:KeyboardEvent){
    const area=box.current!.querySelector<HTMLElement>("[data-on] [data-scroll],[data-on][data-scroll]"),typing=(event.target as Element).matches("input");
    if(!typing&&(event.key==="ArrowUp"||event.key==="ArrowDown")){event.preventDefault();area?.scrollBy({top:event.key==="ArrowUp"?-120:120});}
    if(!typing&&view==="scene"&&(event.key==="ArrowLeft"||event.key==="ArrowRight")){
      const to=open+(event.key==="ArrowLeft"?-1:1);
      event.preventDefault();if(scenes[to])toScene(to);
    }
    if(event.key!=="Tab")return;
    const fields=[...box.current!.querySelectorAll<HTMLElement>("input,button:not(:disabled)")].filter(field=>!field.closest("[inert]")&&field.checkVisibility({visibilityProperty:true}));
    const edge=event.shiftKey?fields[0]:fields.at(-1);
    if(document.activeElement===edge){event.preventDefault();(event.shiftKey?fields.at(-1):fields[0])?.focus();}
  }
  const line=(row:Row,apart=false)=>{
    const has=bookmark.has(row.index),name=nameOf(row),hint=!apart&&note?.(row.index);
    return <div key={row.index} className="rv-row" data-line={row.index} aria-current={row===rows.at(-1)?"step":undefined} data-picked={picked===row.index||undefined} onClick={()=>pick(row.index)}>
      <Listen voice={voice} row={row}/>
      <p lang={tag(row.lang)}>{name&&<span className="rv-name">{name}{!apart&&colon(row.lang)}</span>}<RichLine value={rich.textOf(row.index)} look={show}/><Also said={row.also} name={!!name&&!apart} quoted/></p>
      <span className="rv-tools">
        {!isPrompt(frames[row.index])&&<button aria-pressed={has} aria-label={has?"移除书签":"加书签"} title={has?"移除书签":"加书签"} onClick={event=>{event.stopPropagation();bookmark.toggle(row.index);}}><ControlIcon name="pin" size={20}/></button>}
        <button onClick={event=>{event.stopPropagation();jump(row.index);}}>{row.response?"回到回应":"从这里继续"}</button>
      </span>
      {hint&&<div className="rv-note">{hint}</div>}
    </div>;
  };
  const scene=scenes[open];
  const now=scene&&(scene.rows.some(row=>row.index===picked)?picked!:scene.at);
  const pane=(name:View)=>({"data-on":view===name||undefined,inert:view!==name});
  return <div ref={box} className="rv sr-drawer" role="dialog" aria-modal="true" aria-label="场景回顾" tabIndex={-1} onKeyDown={key} onScroll={(event:UIEvent)=>event.stopPropagation()}>
    <button className="rv-back" onClick={close} title="关闭 (Esc)" aria-label="关闭回顾"><ControlIcon name="back" size={26}/></button>
    <div className="rv-top">
      {view==="lines"&&(finding?<div className="rv-find">
        {rows.some(row=>row.response)&&<button aria-pressed={replies} onClick={()=>only(!replies)}>只看回应</button>}
        <label><ControlIcon name="search" size={20}/><input autoFocus type="search" value={query} placeholder="搜人名或台词" aria-label="查找已读人名或台词"
          onChange={event=>type(event.currentTarget.value)}/></label>
        <button aria-label="收起查找" onClick={closeFind}><ControlIcon name="close" size={18}/></button></div>:
        <button aria-label="查找已读台词" title="查找" onClick={()=>find(true)}><ControlIcon name="search" size={22}/></button>)}
      <div className="rv-views" role="group" aria-label="回顾的样子">
        <button aria-pressed={view==="lines"} onClick={toLines}><ControlIcon name="list" size={20}/><span>台词</span></button>
        <button aria-pressed={view!=="lines"} onClick={toWall}><ControlIcon name="image" size={20}/><span>画面</span></button>
      </div>
    </div>
    <div className="rv-pane" {...pane("lines")}><div className="rv-list" ref={list} data-scroll tabIndex={-1}>
      {shown.map(row=>line(row))}
      {!shown.length&&<p className="rv-none" role="status">读过的台词里没有找到</p>}
    </div></div>
    <div className="rv-pane" {...pane("wall")}>{walled&&<div className="rv-wall" ref={wall} data-scroll tabIndex={-1}>
      {scenes.map((part,i)=><button key={part.at} data-scene={i} aria-current={i===scenes.length-1||undefined} onClick={()=>toScene(i,true)}>
        <Lazy>{()=>still(ctx.lines[part.at])}</Lazy>
        <span>{i===scenes.length-1&&<em>正在读</em>}{window.PGRText.list(part.people)||siteText("旁白")}</span>
        <small>{withoutMarks(part.rows[0].text)}</small></button>)}
    </div>}</div>
    <div className="rv-pane" {...pane("scene")}>{!!visit&&scene&&<div className="rv-scene">
      <div className="rv-shot"><div ref={shot}><ScenePicture key={visit} line={ctx.lines[now]} fade/></div>
        <nav><button onClick={toWall}><ControlIcon name="image" size={20}/>所有画面</button>
          <button disabled={!open} onClick={()=>toScene(open-1)}><ControlIcon name="previous" size={18}/>上一幅</button>
          <button disabled={open===scenes.length-1} onClick={()=>toScene(open+1)}>下一幅<ControlIcon name="next" size={18}/></button></nav></div>
      <div className="rv-words" key={open} ref={words} data-scroll tabIndex={-1}>{scene.rows.map(row=>line(row,true))}</div>
    </div>}</div>
    {term&&rich.words[term]&&<div className="rv-tip" role="dialog" aria-label={rich.words[term][0]} onClick={()=>look(undefined)}>
      <div onClick={event=>event.stopPropagation()}><b>{rich.words[term][0]}</b><p>{rich.words[term][1]}</p><button autoFocus onClick={()=>look(undefined)}>知道了</button></div>
    </div>}
  </div>;
}
