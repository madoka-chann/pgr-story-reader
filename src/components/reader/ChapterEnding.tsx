import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { shelf } from "@/lib/storyProgress";
import { StyledLine } from "./ScriptLine";
import { chapterCode, type Ending, type Followed, type Place, type Reading } from "./library/model";

const FACES=8, QUOTES=3;
// 连点的后几下落在新出现的画面上，不当作读者要继续。
export const SETTLE=600;
const CARD=1900, FADE=260;

export const fullName=(place:Place)=>[/^\d+$/.test(place.code)?"第 "+place.code+" 章":place.code,siteText(place.name)].filter(Boolean).join(" ");
function Name({place}:{place:Place}){
  return <>{place.code&&<span className="sr-ending-code">{place.code}</span>}<span>{siteText(place.name)}</span></>;
}

// 本节最后出现的那张插画，也就是读者刚看过的一张。
export const lastDrawn=({lines}:Reading)=>lines.flatMap(line=>[...line.cgBefore??[],...line.cgAfter??[]]).filter(picture=>picture.src).at(-1)?.src;
// 本节没有插画时用这一章的封面。
export const lastPicture=(ctx:Reading,place:Place)=>lastDrawn(ctx)??place.cover;

// 书签新的在前，这里按加的先后排。早先版本留下的书签也算。
export function savedLines(ctx:Reading){
  const code=chapterCode(ctx.book);
  const lines=[...ctx.favorites().filter(item=>item.bookId===ctx.book.id).map(item=>({speaker:item.speaker,text:item.text})),
    ...shelf("pins").filter(item=>item.chapter===code&&item.quote).map(item=>({speaker:"",text:item.quote!}))];
  return lines.filter((line,index)=>lines.findIndex(other=>other.text===line.text)===index).reverse();
}

// 跟读的下一章正好也是目录的下一章时，不另外提。
export function useFollowed({books,chapter,go}:Reading,next:Ending["next"]){
  const [followed,set]=useState<Followed|null>(null);
  const jump=useRef(go);
  useLayoutEffect(()=>{jump.current=go;});
  useEffect(()=>{
    let gone=false;
    window.PGRLibrarySearch?.following({books,chapter,onJump:(...place)=>jump.current(...place)}).then(found=>{if(!gone)set(found);},console.error);
    return ()=>{gone=true;};
  },[books,chapter]);
  return followed?.next.id===next?.id?null:followed;
}

/** 出场的人。没有头像的只写名字。 */
export function Cast({title,people}:{title:string; people:Ending["cast"]["people"]}){
  const faces=people.filter(person=>person.image).slice(0,FACES), names=people.filter(person=>!person.image).map(person=>person.name);
  return !!people.length&&<section className="sr-ending-cast"><h3>{title}</h3>{!!faces.length&&<ul>
    {faces.map(person=><li key={person.name}>
      <img alt="" src={person.image} width="48" height="48"/>{siteText(person.name)}</li>)}
  </ul>}{!!names.length&&<p>{!!faces.length&&"还有："}{window.PGRText.list(names.map(name=>siteText(name)))}</p>}</section>;
}
/** 加了书签的句子。 */
export function Saved({lines,bookmarks}:{lines:{speaker:string; text:string}[]; bookmarks:()=>void}){
  return !!lines.length&&<section className="sr-ending-saved"><h3>你加了书签的句子</h3>
    {lines.slice(0,QUOTES).map(line=><blockquote key={line.text}><p><StyledLine value={line.text}/></p>
      {line.speaker&&<cite>{siteText(line.speaker)}</cite>}</blockquote>)}
    {lines.length>QUOTES&&<Button className="sr-ending-marks" onClick={bookmarks}>还有 {lines.length-QUOTES} 句，看全部书签</Button>}
  </section>;
}

/** 一章读完后的一页。小说里接在正文后面，沉浸式里是最后一句之后的一屏。 */
export function ChapterEnding({ctx,place,ending,screen,bookmarks,forward,back}:{
  ctx:Reading; place:Place; ending:Ending; screen:boolean; bookmarks:()=>void; forward:()=>unknown; back:()=>void;
}){
  const {cast,next}=ending;
  const followed=useFollowed(ctx,next);
  const [failed,fail]=useState(false);
  const [leaving,leave]=useState(false);
  const box=useRef<HTMLElement>(null);
  const shown=useRef(0);
  const picture=failed?null:lastPicture(ctx,place);
  const saved=savedLines(ctx);
  // 一屏放不下时提示下面还有。
  const [more,setMore]=useState(false);
  const measure=()=>{const area=box.current;if(screen&&area)setMore(area.scrollHeight-area.clientHeight-area.scrollTop>12);};
  useEffect(()=>{
    if(!screen||!box.current)return;
    const observer=new ResizeObserver(measure);
    for(const node of [box.current,...box.current.children])observer.observe(node);
    return ()=>observer.disconnect();
  },[screen]);
  useLayoutEffect(()=>{
    shown.current=performance.now();
    if(screen)box.current?.focus({preventScroll:true});
  },[screen]);
  async function go(){
    if(leaving||screen&&performance.now()-shown.current<SETTLE)return;
    if(!next){ctx.leave();return;}
    leave(true);
    try{await forward();}finally{leave(false);}
  }
  async function follow({enter}:Followed){
    if(leaving||screen&&performance.now()-shown.current<SETTLE)return;
    leave(true);
    // 沉浸式里离开时才算读完这一节，和“接着读”一样。
    if(screen)ctx.onVisibleEnding();
    try{await enter();}finally{leave(false);}
  }
  useEffect(()=>{
    if(!screen)return;
    function key(event:KeyboardEvent){
      if(event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
      if(!["Enter"," ","ArrowRight","ArrowDown"].includes(event.key))return;
      if((event.key==="Enter"||event.key===" ")&&(event.target as Element).closest?.("button"))return;
      event.preventDefault();
      if(next)void go();
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  });
  return <section ref={box} tabIndex={-1} className="sr-ending" data-screen={screen||undefined} data-plain={!picture||undefined}
    aria-label="本章结尾" onScroll={measure} onClick={event=>{
      if(!screen||!next||(event.target as Element).closest("button")||window.getSelection()?.toString())return;
      void go();
    }}>
    {picture&&<img className="sr-ending-picture" alt="" src={picture} onError={()=>fail(true)}/>}
    <div className="sr-ending-body">
      <header><h2><Name place={place}/></h2>
        <p>本章完{screen&&<><Button onClick={back}>回到最后一句</Button>{next&&<Button onClick={ctx.leave}>返回目录</Button>}</>}</p></header>
      <Cast title={cast.whole?"出场的人":"最后一节出场的人"} people={cast.people}/>
      <Saved lines={saved} bookmarks={bookmarks}/>
      {followed&&<Button className="sr-ending-follow" onClick={()=>void follow(followed)}>接着读{siteText(followed.name)}的故事：《{siteText(followed.next.name)}》</Button>}
    </div>
    {more&&<Button className="sr-ending-more" onClick={()=>box.current?.scrollBy({top:box.current.clientHeight*.6,
      behavior:"smooth"})}>往下看 ↓</Button>}
    <Button className="sr-ending-next" aria-busy={leaving||undefined} onClick={()=>void go()}>
      {next&&!next.directory&&next.cover&&<img alt="" src={next.cover}/>}
      <span>{!next?"后面没有章节了，返回目录":next.directory?"接着读：回到目录，往下走":"接着读："+fullName(next)}</span>
    </Button>
  </section>;
}

/** 换章时先报章名。到时间自己让开，碰一下马上让开。 */
export function ChapterCard({place,section,done}:{place:Place; section:string; done:()=>void}){
  const [gone,go]=useState(false);
  const shown=useRef(0);
  const finish=useRef(done);
  useLayoutEffect(()=>{finish.current=done;});
  useEffect(()=>{
    shown.current=performance.now();
    const timer=window.setTimeout(()=>go(true),CARD);
    return ()=>window.clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!gone)return;
    const timer=window.setTimeout(()=>finish.current(),FADE);
    return ()=>window.clearTimeout(timer);
  },[gone]);
  const skip=()=>{if(performance.now()-shown.current>=SETTLE)go(true);};
  useEffect(()=>{
    function key(event:KeyboardEvent){
      if(event.ctrlKey||event.metaKey||event.altKey||event.key==="Tab")return;
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat)skip();
    }
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[]);
  return <div className="sr-chapter-card" data-gone={gone||undefined} onClick={skip}>
    {place.cover&&<img alt="" src={place.cover}/>}
    <div role="status"><h2><Name place={place}/></h2>{place.note&&<p>{siteText(place.note)}</p>}<p>{section}</p></div>
  </div>;
}
