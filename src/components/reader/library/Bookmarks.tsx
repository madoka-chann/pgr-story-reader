import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@base-ui/react/button";
import { shelf } from "@/lib/storyProgress";
import { ControlIcon } from "../ControlIcon";
import { plainLine, StyledLine } from "../ScriptLine";
import { openMark, openPlace, oldLine, partOf, removeMarks, resolveTarget, sameLine, toggleResume, type MarkHost } from "./bookmarkStore";
import type { Book, Line } from "./model";
import { titleOf } from "@/lib/tongue";
import "./bookmarks.css";

type Card={
  key:string; quote:string; speaker?:string; note?:string; title:string; book?:Book; line?:Line; here?:boolean; closed?:boolean;
  open:()=>void; resume?:{on:boolean;toggle:()=>void};
  /** 移除并返回撤销。 */
  remove:()=>()=>void;
};

// 系统开了省流量时不取场景大图，用章节封面。
const thrifty=()=>!!(navigator as {connection?:{saveData?:boolean}}).connection?.saveData;
const drawn=(line?:Line)=>!!line&&!thrifty()&&!!(line.cast?.length||line.overlays?.length||line.sceneImage||
  line.backgrounds?.some(layer=>layer.path&&!/\bBgStory0\.png$/i.test(layer.path)));
/** 多到要翻好几屏时才出现筛选。 */
const MANY=9;

/** 本节的画面用原舞台摆出来。只摆露出的几张，翻几十张书签也不卡。 */
function Scene({children}:{children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  const [near,show]=useState(false);
  useEffect(()=>{
    const box=ref.current!;
    const watch=new IntersectionObserver(entries=>show(entries.at(-1)!.isIntersecting),
      {root:box.closest(".sr-drawer-body"),rootMargin:"240px 0px"});
    watch.observe(box);
    return ()=>watch.disconnect();
  },[]);
  return <div className="library-quote-art" ref={ref}>{near&&children}</div>;
}

function Cover({src}:{src:string}){
  const [failed,fail]=useState(false);
  return failed?null:<div className="library-quote-art"><img src={src} alt="" loading="lazy" decoding="async" onError={()=>fail(true)}/></div>;
}
const useCovers=(books:Book[])=>useMemo(()=>window.PGRGameDirectory?.covers(books),[books]);

/** `here` 是正在读的那一句。 */
export function Bookmarks({ctx,here,dismiss,still}:{
  ctx:MarkHost; here?:string; dismiss?:()=>void; still?:(line:Line)=>ReactNode;
}){
  const [,refresh]=useState(0);
  const [query,type]=useState("");
  const marks=window.PGRHome?.favorites??ctx.favorites();
  const old=shelf("pins").map(item=>({item,...partOf(ctx.books,item)}));
  // 打开时定下排法，移除一张不会让整页换样子。
  const [compact]=useState(()=>marks.length+old.length>3);
  const list=useRef<HTMLUListElement>(null);
  const covers=useCovers(ctx.books);
  const find=(chapter:unknown,id?:string)=>chapter&&chapter===ctx.chapter?ctx.lines.find(l=>l.id===id||(id!=null&&l.mergedIds?.includes(id))):undefined;
  const saved:Card[]=[...marks.map((item):Card=>{
    const book=ctx.books.find(b=>b.id===item.bookId),chapter=book?.chapters.find(c=>c.id===item.chapterId);
    const title=titleOf(chapter)||"本版未收录",line=find(chapter,item.lineId);
    // 早先版本在同一句留过书签时并成一张，移除时一起移除。
    const twins=item.kind==="sentence"?old.filter(o=>sameLine(item,o.book?.id,o.chapter?.id,oldLine(o.item))).map(o=>o.item):[];
    return {
      key:item.id,quote:item.text,speaker:item.speaker,note:item.note,title,book,closed:!chapter,line,here:!!line&&line.id===here,
      open:()=>{dismiss?.();void openMark(item,async()=>ctx.go(item.bookId,item.chapterId,await resolveTarget(chapter,item.lineId),{pin:item.id}));},
      resume:item.kind==="sentence"?{on:ctx.resumePin(item),toggle:()=>toggleResume(ctx,item,title)}:undefined,
      remove:()=>removeMarks(ctx,[item],twins),
    };
  }),...old.flatMap(({item,book,chapter},i):Card[]=>{
    if(marks.some(mark=>sameLine(mark,book?.id,chapter?.id,oldLine(item))))return [];
    const line=find(chapter,oldLine(item));
    return [{
      key:"old-"+i,quote:item.quote??"",title:titleOf(chapter)||item.label,book,closed:!chapter,line,here:!!line&&line.id===here,
      open:()=>{dismiss?.();void openPlace(ctx,item,true);},
      remove:()=>removeMarks(ctx,[],[item]),
    }];
  })];
  // 存放时新的在前。按章归拢后，最近加过书签的章排在最前，章内仍是新的在前。
  const books=new Map<Book|undefined,Card[]>();
  const words=query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown=words.length?saved.filter(card=>{
    const text=[plainLine(card.quote),card.speaker,card.note,card.title,titleOf(card.book)].join("\n").toLowerCase();
    return words.every(word=>text.includes(word));
  }):saved;
  for(const card of shown)books.set(card.book,[...books.get(card.book)??[],card]);
  const cards=compact?[...books.values()].flat():shown;
  // 移除后键盘停在补上来的那一张，撤销后停回原来那一张。
  function remove(card:Card,at:number){
    const page=list.current?.closest<HTMLElement>(".sr-drawer,.bm-page");
    const land=()=>requestAnimationFrame(()=>{
      const left=page?.querySelectorAll<HTMLElement>(".library-quote-open");
      (left?.[Math.min(at,left.length-1)]??page?.querySelector<HTMLElement>("header button"))?.focus({preventScroll:true});
    });
    const restore=card.remove();refresh(n=>n+1);land();
    window.PGRNotice?.show("已移除书签。",{undo(){restore();refresh(n=>n+1);if(page?.isConnected)land();}});
  }
  if(!saved.length)return <div className="library-quotes-empty">
    <ControlIcon name="pin"/>
    <strong>还没有书签</strong>
    <p>小说里选中想留住的一句，或点工具栏上的书签，再点那句。</p>
    <p>沉浸式里加的是眼前这句，读过的在回顾里补。</p>
    <p className="library-keyboard">电脑上也可以按 B。</p>
  </div>;
  return <>
    {saved.length>=MANY&&<input className="library-quotes-find" type="search" placeholder="在书签里找" aria-label="在书签里找" value={query} maxLength={80}
      onChange={event=>type(event.target.value)}/>}
    {compact&&<p className="library-quotes-total" role="status">{words.length?cards.length?"找到 "+cards.length+" 张":"没有对得上的书签":
      "共 "+cards.length+" 张书签"+(books.size>1?"，来自 "+books.size+" 章":"")}</p>}
    <ul className="library-quotes" data-dense={compact||undefined} ref={list}>
    {cards.map((card,i)=>{
      const cover=card.book&&covers?.get(card.book.id);
      const first=compact&&(i===0||cards[i-1].book!==card.book);
      const speaker=card.speaker&&card.speaker!=="旁白"&&<cite>{siteText(card.speaker)}</cite>;
      const now=card.here&&<em>正在读这句</em>;
      return <Fragment key={card.key}>
        {first&&<li className="library-quote-book"><h4>{titleOf(card.book)||"本版未收录"}</h4>
          {books.get(card.book)!.length>1&&<span>{books.get(card.book)!.length} 张</span>}</li>}
        <li className="library-quote" data-here={card.here||undefined}>
          <Button className="library-quote-open" disabled={card.closed} onClick={card.open}>
            {still&&card.line&&drawn(card.line)?<Scene>{still(card.line)}</Scene>:cover&&<Cover src={cover}/>}
            <q><StyledLine value={card.quote}/></q>
            {speaker}
            {card.note&&<small>{plainLine(card.note)}</small>}
            {compact&&<small>{card.title}{now}</small>}
          </Button>
          <div className="library-quote-foot">
            {!compact&&<small>{card.book&&<span>{titleOf(card.book)}</span>}{card.title}{now}</small>}
            {card.resume&&<Button className="library-quote-resume" disabled={card.closed} aria-pressed={card.resume.on} onClick={card.resume.toggle}>
              {card.resume.on&&<ControlIcon name="check" size={16}/>}下次从这里读</Button>}
            <Button aria-label="移除书签" onClick={()=>remove(card,i)}>移除</Button>
          </div>
        </li>
      </Fragment>;
    })}
    </ul>
  </>;
}

const clock={format:(day:Date)=>day.toLocaleTimeString(window.PGRText.locale,{hour:"2-digit",minute:"2-digit",hour12:false})};
function when(at:number){
  const day=new Date(at),today=new Date();
  const days=Math.round((new Date(today).setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/864e5);
  if(days===0)return "今天 "+clock.format(day);
  if(days===1)return "昨天 "+clock.format(day);
  return window.PGRText.date(day,day.getFullYear()!==today.getFullYear());
}

/** 最近读过的小节，每节一条，停在当时那一句。 */
export function RecentReading({ctx,dismiss}:{ctx:MarkHost;dismiss:()=>void}){
  const [history]=useState(()=>shelf("history"));
  const covers=useCovers(ctx.books);
  if(!history.length)return <div className="library-quotes-empty"><ControlIcon name="history"/><strong>还没有最近阅读</strong><p>读过的小节会按时间排在这里。</p></div>;
  return <ul className="library-quotes" data-dense>
    {history.map(item=>{
      const {book,chapter}=partOf(ctx.books,item),cover=book&&covers?.get(book.id);
      return <li className="library-quote" key={item.chapter+item.scene}>
        <Button className="library-quote-open" disabled={!chapter} onClick={()=>{dismiss();void openPlace(ctx,item);}}>
          {cover&&<Cover src={cover}/>}
          <strong>{titleOf(book)}<span>{titleOf(chapter)||item.label}</span></strong>
          <q><StyledLine value={item.quote??""}/></q>
          <small>{chapter&&chapter===ctx.chapter?"正在读":item.at?when(item.at):""}</small>
        </Button>
      </li>;
    })}
  </ul>;
}
