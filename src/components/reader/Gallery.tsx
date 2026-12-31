import { useEffect, useMemo, useRef, useState } from "react";
import type { Figures, Illustration } from "@/lib/story44Reading";
import { ControlIcon } from "./ControlIcon";
import { Magnify } from "./SceneStill";

/** 插图连着翻：本节的插图按出现先后排，方向键、两边的按钮和左右滑都能换。 */
export default function Gallery({art,first,close}:{art:Figures; first:Illustration; close:()=>void}){
  const all=useMemo(()=>[...art].sort(([a],[b])=>a-b).flatMap(([,pictures])=>pictures)
    .filter((picture,i,list)=>list.findIndex(other=>other.src===picture.src)===i),[art]);
  const [at,set]=useState(()=>Math.max(0,all.findIndex(picture=>picture.src===first.src)));
  const from=useRef<number>(undefined);
  const turn=(by:number)=>set(n=>Math.min(all.length-1,Math.max(0,n+by)));
  const picture=all[at]??first;
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      const by=event.key==="ArrowRight"?1:event.key==="ArrowLeft"?-1:0;
      if(by){event.preventDefault();event.stopImmediatePropagation();turn(by);}
    };
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[all]);
  return <Magnify label={picture.label} close={close}>
    <div className="sr-gallery" onTouchStart={event=>{from.current=event.touches[0].clientX;}} onTouchEnd={event=>{
      const by=event.changedTouches[0].clientX-(from.current??0);
      if(Math.abs(by)>50)turn(by<0?1:-1);
    }}><img key={picture.src} alt={picture.label} src={picture.src}/></div>
    {at>0&&<button className="sr-flip" data-to="back" aria-label="上一张插图" onClick={()=>turn(-1)}><ControlIcon name="previous" size={28}/></button>}
    {at<all.length-1&&<button className="sr-flip" data-to="on" aria-label="下一张插图" onClick={()=>turn(1)}><ControlIcon name="next" size={28}/></button>}
  </Magnify>;
}
