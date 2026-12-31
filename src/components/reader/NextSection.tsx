import { useEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { ControlIcon } from "./ControlIcon";
import { firstScene } from "./ScenePicture";

/** 小说末尾的下一节：铺满底部的一张封面，整块都能点。图是下一节的第一张场景图，没有就用这一章的封面。 */
export function NextSection({movie,title,cover,lang,go}:{movie?:string; title?:string; cover?:string|null; lang:string; go:()=>void}){
  const box=useRef<HTMLButtonElement>(null);
  const [scene,setScene]=useState<string>();
  const name=title?siteText(title):"",[,code,rest]=name.match(/^(\S*\d\S*)\s+(.+)$/)??[,"",name];
  // 快读到末尾才去取下一节，不和正文抢。
  useEffect(()=>{
    if(!movie)return;
    let gone=false;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      observer.disconnect();
      window.PGRLocal?.scene(movie).then(data=>{
        const lines=window.PGRStoryGraph!.route(window.PGRIntegration!.playbackScene(data),{},{lang}).lines;
        if(!gone)setScene(firstScene(lines));
      }).catch(console.error);
    },{root:box.current!.closest(".sr-book-scroll"),rootMargin:"0px 0px 200% 0px"});
    observer.observe(box.current!);
    return ()=>{gone=true;observer.disconnect();};
  },[movie,lang]);
  const picture=scene??cover;
  return <Button ref={box} className="sr-next" onClick={go}>
    {picture&&<img alt="" src={picture} key={picture}/>}
    <span className="sr-next-words"><small>下一节</small>{name&&<strong>{code&&<span className="sr-next-code">{code}</span>}{rest}</strong>}</span>
    <ControlIcon name="next" size={26}/>
  </Button>;
}
