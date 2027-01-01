import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { fullName, lastPicture, savedLines, SETTLE, useFollowed } from "./ChapterEnding";
import { StyledLine } from "./ScriptLine";
import { ControlIcon } from "./ControlIcon";
import type { Ending, Followed, Place, Reading } from "./library/model";

/* 章末页的另外三种样子，用 <html data-end> 换，还没选定。挑定以后留一种，别的连同开关一起删。 */

type Props={kind:string; ctx:Reading; place:Place; ending:Ending; screen:boolean; forward:()=>unknown; back:()=>void};

export function EndingLook({kind,ctx,place,ending,screen,forward,back}:Props){
  const {next}=ending;
  const followed=useFollowed(ctx,next);
  const box=useRef<HTMLElement>(null),shown=useRef(0);
  const [leaving,leave]=useState(false);
  useLayoutEffect(()=>{shown.current=performance.now();if(screen)box.current?.focus({preventScroll:true});},[screen]);
  async function go(){
    if(leaving||screen&&performance.now()-shown.current<SETTLE)return;
    if(!next){ctx.leave();return;}
    leave(true);
    try{await forward();}finally{leave(false);}
  }
  async function follow({enter}:Followed){
    if(leaving||screen&&performance.now()-shown.current<SETTLE)return;
    leave(true);
    if(screen)ctx.onVisibleEnding();
    try{await enter();}finally{leave(false);}
  }
  useEffect(()=>{
    if(!screen)return;
    function key(event:KeyboardEvent){
      if(event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
      if(!["Enter"," ","ArrowRight"].includes(event.key)||(event.target as Element).closest?.("button"))return;
      event.preventDefault();if(next)void go();
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  });
  const label=!next?"后面没有章节了，返回目录":next.directory?"接着读：回到目录，往下走":"接着读："+fullName(next);
  const shared={ctx,place,ending,screen,label,go:()=>void go(),scroller:box,
    follow:followed&&<Button className="se-follow" onClick={()=>void follow(followed)}>接着读{siteText(followed.name)}的故事：《{siteText(followed.next.name)}》</Button>};
  return <section ref={box} tabIndex={-1} className="se" data-kind={kind} data-screen={screen||undefined} aria-label="本章结尾" aria-busy={leaving||undefined}>
    {kind==="a"?<Credits {...shared}/>:kind==="b"?<Covers {...shared}/>:<OneLine {...shared}/>}
    {screen&&<nav className="se-nav"><Button onClick={back}><ControlIcon name="back" size={20}/>回到最后一句</Button>{next&&<Button onClick={ctx.leave}>返回目录</Button>}</nav>}
  </section>;
}
type Shared=Omit<Props,"kind"|"forward"|"back">&{label:string; go:()=>void; scroller:React.RefObject<HTMLElement|null>; follow:React.ReactNode};

/** 一：片尾字幕。沉浸式里自己往上走，读者一碰就交还给读者；小说里跟着正文滚。 */
function Credits({ctx,place,ending:{cast,next},screen,label,go,scroller,follow}:Shared){
  const picture=lastPicture(ctx,place),saved=savedLines(ctx).slice(0,6);
  useEffect(()=>{
    const area=scroller.current;
    if(!screen||!area)return;
    let frame=0,y=0,last=0;
    const stop=()=>{cancelAnimationFrame(frame);for(const type of ["wheel","touchstart","pointerdown","keydown"])area.removeEventListener(type,stop);};
    const walk=(now:number)=>{
      if(last)y+=Math.min(50,now-last)*area.clientHeight/11000;
      last=now;area.scrollTop=y;
      if(y<area.scrollHeight-area.clientHeight)frame=requestAnimationFrame(walk);
    };
    const wait=setTimeout(()=>{frame=requestAnimationFrame(walk);},1500);
    for(const type of ["wheel","touchstart","pointerdown","keydown"])area.addEventListener(type,()=>{clearTimeout(wait);stop();},{passive:true,once:true});
    return ()=>{clearTimeout(wait);stop();};
  },[screen,scroller]);
  return <>
    {picture&&<div className="se-still"><img alt="" src={picture}/></div>}
    <div className="se-roll">
      <header><h2>{place.code&&<i>{place.code}</i>}{siteText(place.name)}</h2><p>本章完</p></header>
      {!!cast.people.length&&<section><h3>{cast.whole?"出场的人":"最后一节出场的人"}</h3><ul>{cast.people.map(person=><li key={person.name}>{person.image&&<img alt="" src={person.image} width="40" height="40"/>}<span>{siteText(person.name)}</span></li>)}</ul></section>}
      {!!saved.length&&<section><h3>你加了书签的句子</h3>{saved.map(line=><blockquote key={line.text}><p><StyledLine value={line.text}/></p>{line.speaker&&<cite>{siteText(line.speaker)}</cite>}</blockquote>)}</section>}
      {follow}
      <Button className="se-next" onClick={go}>{next&&!next.directory&&next.cover&&<img alt="" src={next.cover}/>}<span>{label}</span></Button>
    </div>
  </>;
}

/** 二：两张封面都按原来的比例，不裁。 */
function Covers({place,ending:{next},label,go,follow}:Shared){
  const box=useRef<HTMLDivElement>(null);
  const [seen,see]=useState(false);
  useEffect(()=>{
    const eye=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){see(true);eye.disconnect();}},{threshold:.5});
    eye.observe(box.current!);
    return ()=>eye.disconnect();
  },[]);
  const Card=({at,done}:{at:Place; done?:boolean})=><>{at.cover?<img alt="" src={at.cover}/>:<span className="se-blank">{at.code}</span>}
    <span className="se-name"><small>{done?"读完了":"下一章"}</small><b>{fullName(at)}</b></span></>;
  return <div className="se-covers" ref={box} data-seen={seen||undefined}>
    <div className="se-card" data-done><Card at={place} done/></div>
    <Button className="se-card" onClick={go} aria-label={label}>{next&&!next.directory?<Card at={next}/>:<><span className="se-blank"/><span className="se-name"><b>{label}</b></span></>}
      {next&&!next.directory&&<span className="se-go">接着读<ControlIcon name="next" size={18}/></span>}</Button>
    {follow}
  </div>;
}

/** 三：加了书签的一句，没有书签就是本章最后一句。 */
function OneLine({ctx,place,label,go,follow}:Shared){
  const saved=savedLines(ctx).at(-1);
  const last=ctx.lines.findLast(line=>line.text?.zh&&!line.choices?.length&&line.actionType!==307&&!line.production);
  const text=saved?.text??last?.text?.zh??"",speaker=saved?.speaker??last?.speakers?.zh??last?.speaker;
  return <div className="se-line">
    <blockquote data-long={text.length>60||undefined}><p><StyledLine value={text}/></p>{speaker&&speaker!=="旁白"&&<cite>{siteText(speaker)}</cite>}</blockquote>
    <p className="se-place"><span>{fullName(place)}</span><span>本章完</span></p>
    <Button onClick={go}>{label}</Button>
    {follow}
  </div>;
}
