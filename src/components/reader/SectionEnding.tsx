import { useEffect, useRef, useState } from "react";
import { titleOf } from "@/lib/tongue";
import { Cast, lastDrawn, Saved } from "./ChapterEnding";
import { firstScene } from "./ScenePicture";
import { oldMarks } from "./library/bookmarkStore";
import type { Reading } from "./library/model";

// 这一节最后停在哪：有插画用插画，没有就用最后一处场景。从头到尾只有一处场景时，那张图已经铺在开头，不再放一遍。
function lastSeen(ctx:Reading){
  const last=firstScene(ctx.lines.toReversed());
  return lastDrawn(ctx)??(last===firstScene(ctx.lines)?undefined:last);
}

/** 挂在这一节上的战斗台词，默认收起，不改正文行号和剧场时间轴。放在哪一节的哪一头见 battle-reader.js 的 recordsForMovie。 */
export function SectionBattleRecords({movie,lang="zh",second,place}:{movie?:string; lang?:string; second?:string; place:"start"|"end"}){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const host=ref.current;
    if(!host) return;
    host.replaceChildren();
    if(!movie) return;
    const reader=(window as unknown as {PGRBattleReader?:{recordsForMovie?:(el:HTMLElement,m:string,l:string,s:string|undefined,place:string)=>void}}).PGRBattleReader;
    reader?.recordsForMovie?.(host,movie,lang,second||undefined,place);
  },[movie,lang,second,place]);
  return <div className="sr-battle" ref={ref} onClick={e=>e.stopPropagation()}/>;
}

/** 小说里一节读完后的回顾，和章末页同一种写法，接在正文和下一节的封面之间。 */
export function SectionEnding({ctx,picture,bookmarks}:{ctx:Reading; picture:boolean; bookmarks:()=>void}){
  const [failed,fail]=useState<string>();
  const src=picture?lastSeen(ctx):undefined;
  const title=titleOf(ctx.chapter),[,code,name]=title.match(/^(\S*\d\S*)\s+(.+)$/)??[,"",title];
  const saved=[...ctx.favorites().filter(item=>item.bookId===ctx.book.id&&item.chapterId===ctx.chapter.id),
    ...oldMarks(ctx).filter(item=>item.quote).map(item=>({speaker:"",text:item.quote!}))]
    .filter((line,index,all)=>all.findIndex(other=>other.text===line.text)===index).reverse();
  return <section className="sr-ending" data-section aria-label="本节结尾">
    {src&&src!==failed&&<img className="sr-ending-picture" alt="" src={src} onError={()=>fail(src)}/>}
    <div className="sr-ending-body">
      <header><h2>{code&&<span className="sr-ending-code">{code}</span>}<span>{name}</span></h2><p>本节完</p></header>
      <Cast title="出场的人" people={ctx.cast??[]}/>
      <Saved lines={saved} bookmarks={bookmarks}/>
    </div>
  </section>;
}
