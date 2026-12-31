import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { Button } from "@base-ui/react/button";
import { Popover } from "@base-ui/react/popover";
import { isPrompt, type StoryFrame } from "@/lib/storyReader";
import { ControlIcon } from "./ControlIcon";
import { plainLine } from "./ScriptLine";
import { nameOf, quotes } from "@/lib/tongue";
import { useBodyMark } from "./useBodyMark";

// 书签加在哪一句由读者指定：选中文字、点页边的图标，或进入“选一句”再点。每句已有编号，按整句存。

type Chosen = {
  index:number; more:number; text:string; touch:boolean; selected:boolean;
  anchor:{ getBoundingClientRect:()=>DOMRect; contextElement:Element };
};
type Props = {
  enabled:boolean; frames:StoryFrame[]; marked:(index:number)=>boolean; toggle:(index:number)=>void;
  notify:(text:string)=>void;
};
export type Marking = ReturnType<typeof useMarking>;

/** 提示和读屏里指明是哪一句：人名加开头几个字。 */
export function quoteOf(frame:StoryFrame) {
  const words=Array.from(plainLine(frame.text).replace(/\s+/g," ").trim().replace(/^[“「『]|[”」』]$/g,""));
  const [open,shut]=quotes(frame.lang),size=frame.lang==="en"?32:12;
  return nameOf(frame)+(frame.lang==="en"&&nameOf(frame)?" ":"")+open+words.slice(0,size).join("").trimEnd()+(words.length>size?"…":"")+shut;
}

// 句子是段落本身；答过的选项写在“重选”按钮里。
const SENTENCE="[data-row] > p,.sr-answers[data-answered] .sr-answer[aria-pressed=true]";
const sentenceAt=(target:Element|null)=>target?.closest<HTMLElement>(SENTENCE) ?? null;
const indexOf=(sentence:HTMLElement)=>Number(sentence.closest<HTMLElement>("[data-row]")!.dataset.row);
const sentences=(area:HTMLElement)=>Array.from(area.querySelectorAll<HTMLElement>(SENTENCE));

/** 选区里真正选到文字的句子，从前往后。 */
function covered(area:HTMLElement,range:Range) {
  return sentences(area).filter(sentence=>{
    if(!range.intersectsNode(sentence))return false;
    const part=document.createRange();
    part.selectNodeContents(sentence);
    if(range.compareBoundaryPoints(Range.START_TO_START,part)>0)part.setStart(range.startContainer,range.startOffset);
    if(range.compareBoundaryPoints(Range.END_TO_END,part)<0)part.setEnd(range.endContainer,range.endOffset);
    return !!part.toString().trim();
  });
}

/** 选区比屏幕高时，小条贴着看得见的那一截。整个滚出屏幕时照实返回，小条随之隐藏。 */
function visibleRect(area:HTMLElement,rect:DOMRect) {
  const view=area.getBoundingClientRect(),top=view.top+64,bottom=view.bottom-64;
  if(rect.bottom<top||rect.top>bottom)return rect;
  const low=Math.min(rect.bottom,bottom),high=rect.top<top&&rect.bottom>bottom?low:Math.max(rect.top,top);
  return new DOMRect(rect.left,high,rect.width,low-high);
}

export function useMarking({enabled,frames,marked,toggle,notify}:Props) {
  const area=useRef<HTMLDivElement>(null);
  const [chosen,choose]=useState<Chosen>();
  const [picking,pick]=useState<{at?:number;keys?:boolean}>();
  const latest=useRef(chosen);
  const touch=useRef(false);
  const closing=useRef(false);
  const origin=useRef<HTMLElement|null>(null);
  useLayoutEffect(()=>{latest.current=chosen;});
  useLayoutEffect(()=>{if(!enabled){choose(undefined);pick(undefined);}},[enabled]);

  const watching=enabled&&!picking;
  useEffect(()=>{
    if(!watching)return;
    let held=false,inBar=false,timer=0;
    const read=()=>{
      const book=area.current,selection=window.getSelection();
      if(!book||held||inBar)return;
      if(!selection?.rangeCount||selection.isCollapsed){if(latest.current?.selected)choose(undefined);return;}
      const range=selection.getRangeAt(0);
      const hits=range.intersectsNode(book)?covered(book,range).filter(s=>!isPrompt(frames[indexOf(s)])):[];
      if(!hits.length){choose(undefined);return;}
      choose({index:indexOf(hits[0]),more:hits.length-1,text:selection.toString(),touch:touch.current,selected:true,
        anchor:{getBoundingClientRect:()=>visibleRect(book,range.getBoundingClientRect()),contextElement:hits[0]}});
    };
    const later=(wait:number)=>{clearTimeout(timer);timer=window.setTimeout(read,wait);};
    const change=()=>later(window.getSelection()?.isCollapsed?0:180);
    const down=(event:PointerEvent)=>{
      // 点小条上的按钮时，有的手机会先收掉选区。
      inBar=!!(event.target as Element).closest?.(".sr-mark-bar");
      if(inBar)return;
      touch.current=event.pointerType!=="mouse";
      closing.current=!!latest.current;
      held=!touch.current;
      if(latest.current&&!latest.current.selected)choose(undefined);
    };
    // 鼠标松开以后才出小条，拖动时不挡字。
    const up=()=>{if(held){held=false;later(0);}};
    document.addEventListener("selectionchange",change);
    window.addEventListener("pointerdown",down,true);
    window.addEventListener("pointerup",up,true);
    window.addEventListener("pointercancel",up,true);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener("selectionchange",change);
      window.removeEventListener("pointerdown",down,true);
      window.removeEventListener("pointerup",up,true);
      window.removeEventListener("pointercancel",up,true);
    };
  },[watching,frames]);

  useLayoutEffect(()=>{
    if(!picking?.keys)return;
    area.current?.querySelector('[data-row="'+picking.at+'"]')?.querySelector(":scope > p,:scope > button")?.scrollIntoView({block:"nearest"});
  },[picking]);

  function dismiss() {
    if(chosen?.selected)window.getSelection()?.removeAllRanges();
    choose(undefined);
  }
  /** 上一句或下一句。还没选过时，从屏幕上第一句开始。 */
  function step(by:number) {
    const list=sentences(area.current!).filter(s=>!isPrompt(frames[indexOf(s)]));
    const now=picking?.at==null?-1:list.findIndex(s=>indexOf(s)===picking.at);
    if(now>=0)return indexOf(list[Math.min(list.length-1,Math.max(0,now+by))]);
    const top=area.current!.getBoundingClientRect().top+64;
    const first=list.find(s=>s.getBoundingClientRect().top>=top)??list.at(-1);
    return first&&indexOf(first);
  }
  function start(keys=false) {
    dismiss();
    const focused=document.activeElement;
    origin.current=focused instanceof HTMLButtonElement?focused:null;
    area.current?.focus({preventScroll:true});
    pick(keys?{at:step(0),keys}:{});
  }
  function stop() {
    pick(undefined);
    (origin.current?.isConnected?origin.current:area.current)?.focus({preventScroll:true});
  }
  /** 一次只加一句，点中就退出。 */
  function take(index:number) {
    toggle(index);stop();
  }
  function toggleChosen() {
    if(!chosen)return;
    toggle(chosen.index);dismiss();
  }
  return {
    area,chosen,picking,marked,start,stop,toggleChosen,
    /** 要加书签的那一句，画在正文里给读者看。 */
    target:chosen?.index ?? (picking?.keys?picking.at:undefined),
    async copy() {
      if(!chosen)return;
      let done=true;
      try{await navigator.clipboard.writeText(chosen.text);}
      catch{done=document.execCommand("copy");}
      notify(done?"已复制":"浏览器不让复制，请用系统菜单");
      dismiss();
    },
    /** “选一句”时，正文里的每次点按都只用来选句，选项和插图也不会触发。 */
    capture(event:MouseEvent) {
      if(!picking)return;
      event.preventDefault();event.stopPropagation();
      const sentence=sentenceAt(event.target as Element);
      if(!sentence||isPrompt(frames[indexOf(sentence)]))return;
      take(indexOf(sentence));
    },
    /** 平时点正文：小条开着就只收起小条，点在笔迹上就打开它。返回 true 表示这一下已经用掉。 */
    press(event:MouseEvent,strokes:boolean) {
      if(closing.current){closing.current=false;return true;}
      const stroke=(event.target as Element).closest(".sr-pen"),sentence=sentenceAt(stroke),book=area.current;
      if(!strokes||!stroke||!sentence||!book)return false;
      const index=indexOf(sentence);
      choose({index,more:0,text:plainLine(frames[index].text),touch:touch.current,selected:false,
        anchor:{getBoundingClientRect:()=>visibleRect(book,stroke.getBoundingClientRect()),contextElement:stroke}});
      return true;
    },
    /** 返回 true 表示这个键已经用掉，或者眼下不该触发别的快捷键。 */
    key(event:KeyboardEvent) {
      const key=event.key.toLowerCase();
      const use=(action:()=>void)=>{event.preventDefault();event.stopImmediatePropagation();if(!event.repeat||key.startsWith("arrow"))action();return true;};
      if(picking) {
        if(key==="escape"||key==="b")return use(stop);
        if(key==="arrowup"||key==="arrowdown")return use(()=>pick({at:step(key==="arrowup"?-1:1),keys:true}));
        if(key==="enter"&&picking.at!=null&&!(event.target as Element).closest("button"))return use(()=>take(picking.at!));
        return true;
      }
      if(chosen&&key==="escape")return use(dismiss);
      if(chosen&&key==="b")return use(toggleChosen);
      return false;
    },
  };
}

const name=(has:boolean)=>has?"移除书签":"加书签";

/** 选中文字的小条。“选一句”时画面上不出东西，只给读屏说一声。鼠标选的贴着选区；手指选的放在屏幕下方，不和系统菜单重叠。 */
export function MarkBar({marking,frames,keep:picture}:{marking:Marking;frames:StoryFrame[];keep:(index:number)=>void}) {
  const {chosen,picking,area}=marking;
  useBodyMark("readerDock",!picking&&!!chosen?.touch);
  if(picking) {
    const at=picking.keys?picking.at:undefined;
    return <p className="sr-mark-said" role="status">{at==null?"点一下要加书签的那句":
      <>{quoteOf(frames[at])}<small>{"回车"+name(marking.marked(at))+"，↑ ↓ 换一句"}</small></>}</p>;
  }
  if(!chosen)return null;
  const has=marking.marked(chosen.index);
  const content=<>
    <p role="status">{quoteOf(frames[chosen.index])}
      {chosen.more>0&&<small>选了 {chosen.more+1} 句，{has?"移除的是":"加在"}开头这句</small>}</p>
    <div>
      <Button className="sr-mark-add" onClick={marking.toggleChosen}><ControlIcon name="pin"/>{name(has)}</Button>
      <Button onClick={()=>void marking.copy()}>复制</Button>
      <Button onClick={()=>picture(chosen.index)}>存成图片</Button>
    </div>
  </>;
  // 按下按钮时不收掉选区，读者一直看得到选的是哪里。
  const keep=(event:MouseEvent)=>event.preventDefault();
  if(chosen.touch)return <div className="sr-mark-bar sr-mark-dock" role="group" aria-label="选中的句子" onMouseDown={keep}>{content}</div>;
  return <Popover.Root open>
    <Popover.Portal container={area.current?.closest<HTMLElement>(".sr-content")}>
      <Popover.Positioner className="sr-mark-float" anchor={chosen.anchor} side="top" sideOffset={10} positionMethod="fixed"
        collisionPadding={{top:64,bottom:64,left:12,right:12}}>
        <Popover.Popup className="sr-mark-bar" aria-label="选中的句子" initialFocus={false} finalFocus={false} onMouseDown={keep}>{content}</Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}

/** 鼠标经过一段时，页边出现的书签。整页只有这一个按钮，不占 Tab 停靠点；键盘用“选一句”。 */
export function MarginMark({area,frames,marked,toggle}:{
  area:RefObject<HTMLDivElement|null>; frames:StoryFrame[]; marked:(index:number)=>boolean; toggle:(index:number)=>void;
}) {
  const [spot,place]=useState<{index:number;top:number;left:number}>();
  useEffect(()=>{
    const box=area.current;
    if(!box)return;
    const move=(event:PointerEvent)=>{
      const target=event.target as Element;
      if(event.pointerType!=="mouse"||event.buttons||target.closest(".sr-margin-mark"))return;
      const book=box.querySelector(".sr-book")!.getBoundingClientRect(),view=box.getBoundingClientRect();
      // 指针在页边时，取同一高度的那一段。
      const sentence=sentenceAt(target)??sentenceAt(document.elementFromPoint(book.left+book.width/2,event.clientY));
      if(!sentence||isPrompt(frames[indexOf(sentence)]))return;
      const index=indexOf(sentence),line=sentence.getBoundingClientRect(),left=book.right-view.left+10;
      if(left+44>box.clientWidth){place(undefined);return;}
      const middle=Math.min(line.height,parseFloat(getComputedStyle(sentence).lineHeight)||line.height)/2;
      // 段首滚到工具栏后面时，图标留在看得见的地方。
      const top=Math.max(line.top-view.top+middle-22,64)+box.scrollTop;
      place(old=>old?.index===index&&Math.abs(old.top-top)<1&&old.left===left?old:{index,top,left});
    };
    const leave=()=>place(undefined);
    box.addEventListener("pointermove",move);
    box.addEventListener("pointerleave",leave);
    return ()=>{box.removeEventListener("pointermove",move);box.removeEventListener("pointerleave",leave);};
  },[area,frames]);
  if(!spot||!frames[spot.index])return null;
  const has=marked(spot.index);
  return <Button className="sr-margin-mark" tabIndex={-1} data-marked={has||undefined} style={{top:spot.top,left:spot.left}}
    title={name(has)} aria-label={name(has)+"："+quoteOf(frames[spot.index])} onClick={()=>toggle(spot.index)}><ControlIcon name="pin"/></Button>;
}
