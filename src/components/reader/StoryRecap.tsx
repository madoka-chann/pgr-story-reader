import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { shelf } from "@/lib/storyProgress";
import type { Reading } from "./library/model";
import { BackButton } from "./ReadingDock";

// 离上次往下读超过这么久，才算隔了一阵子回来。
const AWAY=6*60*60*1000;
// 点进来时连点的后一下不算。
const SETTLE=400;
// 矮屏手机先只露第一句，把地方留给正文。
const SHORT="(max-height: 740px)";

// 只在接着读的时候说前情：从一节的开头进来，或回到上次停下的那一句。从书签和搜索跳进来的是在找某一句。
// 加时间之前留下的记录没有时间，算作隔了很久。
function returning(ctx:Reading){
  const [last]=shelf("history");
  if(!last||Date.now()-(last.at??0)<AWAY)return false;
  return ctx.index===0||last.scene===ctx.chapter.movie?.toLowerCase()&&(last.node==null||"a"+last.node===ctx.lines[ctx.index].id);
}

/** 打开这一节时定下要不要说前情，放在接着读的那一句前面。沉浸式里看过、或换过阅读方式，就不再出现。 */
export function useRecap(ctx:Reading){
  const [recap,set]=useState(()=>ctx.recap&&returning(ctx)?{lines:ctx.recap,line:ctx.lines[ctx.index].id,mode:ctx.mode}:undefined);
  return {lines:recap?.mode===ctx.mode?recap.lines:undefined,line:recap?.line,done:()=>set(undefined)};
}

/** 小说里接在正文中间，跟着正文滚动。收起时留第一句。 */
export function RecapNote({lines}:{lines:string[]}){
  const [open]=useState(()=>!matchMedia(SHORT).matches);
  return <div className="sr-recap" onClick={event=>event.stopPropagation()}>
    <details open={open}>
      <summary><b>前情</b><span>{lines[0]}</span></summary>
      <ul>{lines.map(line=><li key={line}>{line}</li>)}</ul>
    </details>
    <div className="sr-recap-on">从这里接着读</div>
  </div>;
}

/** 沉浸式里在开演前，碰一下就开始。 */
export function RecapCard({lines,cover,done,leave}:{lines:string[]; cover?:string|null; done:()=>void; leave:()=>void}){
  const text=useId();
  const shown=useRef(0);
  const start=useRef<HTMLButtonElement>(null);
  const finish=useRef(done),quit=useRef(leave);
  useLayoutEffect(()=>{finish.current=done;quit.current=leave;});
  const pass=()=>{if(performance.now()-shown.current>=SETTLE)finish.current();};
  useEffect(()=>{
    shown.current=performance.now();
    start.current?.focus({preventScroll:true});
    function key(event:KeyboardEvent){
      if(event.ctrlKey||event.metaKey||event.altKey||event.key==="Tab")return;
      if((event.key==="Enter"||event.key===" ")&&(event.target as Element).closest?.(".pgr-back"))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(event.repeat)return;
      if(event.key==="Escape")quit.current();
      else pass();
    }
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[]);
  return <section className="sr-recap-card" aria-label="前情" onClick={pass}>
    {cover&&<img alt="" src={cover}/>}
    <div className="sr-recap-text">
      <h2>前情</h2>
      <ul id={text}>{lines.map(line=><li key={line}>{line}</li>)}</ul>
      <Button ref={start} aria-describedby={text}>从这里接着读</Button>
      <p>点任意处开始</p>
    </div>
    <div className="vn-client-actions" onClick={event=>event.stopPropagation()}><BackButton leave={leave}/></div>
  </section>;
}
