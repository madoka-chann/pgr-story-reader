import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { isPrompt, mediaUrl, type StoryFrame } from "@/lib/storyReader";
import { papers } from "@/lib/storyPaper";
import type { PrintSettings } from "@/lib/storyProgress";
import { StyledLine } from "./ScriptLine";
import { chapterArt, type Figures, type Illustration } from "@/lib/story44Reading";
import { BookPicture } from "./SceneStill";
import { MarginMark, type Marking } from "./LineMarks";
import { useGlide, type Glide } from "./useGlide";
import { useWhole } from "@/lib/translated";
import { colon, isQuoted, nameOf, quotes, tag, type Said } from "@/lib/tongue";

type Props = {
  /** 这一节的场景图，样式里用 var(--book-scene) 取。 */
  scene?:string; expanded:boolean; chapter:string; title:string; sceneCode?:string; rows:Map<number,number>; frames:StoryFrame[]; here:number; serial:number; pageStyle:PrintSettings;
  film?:(index:number)=>ReactNode; before?:(index:number)=>ReactNode; after?:(index:number)=>ReactNode; illustrations?:Figures; enlarge:(value:Illustration)=>void;
  listening:boolean; progress:number; setProgress:(v:number)=>void;
  onRead:(index:number)=>void; question:(at:number)=>ReactNode;
  /** 正文第一句上面、最后一句下面的内容。下面那块不算进本节进度。 */
  opening?:ReactNode; tail?:ReactNode;
  /** 下一节的封面，铺满正文底下。 */
  end?:ReactNode; following?:ReactNode; closing?:ReactNode; /** 单击正文。row 是点到的那一句。 */ toggle:(row?:number)=>void; /** “听这句”开着，点一句是听，不是收工具栏。 */ asking?:boolean; active:boolean; next?:()=>void;
  marking:Marking; bookmark:(index:number)=>void; glide?:Glide;
  // 一边画一边字时的画面，像聊天时的头像。
  note?:string; picture?:ReactNode; face?:(index:number)=>string|undefined;
};

/** 书签的笔迹。只在刚加上时从左划到右，翻开或刷新时已经画好。 */
export function Pen({on,children}:{on:boolean; children:ReactNode}) {
  const before = useRef(on);
  useEffect(()=>{before.current=on;},[on]);
  return on ? <mark className="sr-pen" data-fresh={!before.current || undefined}>{children}</mark> : children;
}

/** 对照时排在下面的另一种语言。 */
export function Also({said,name,quoted}:{said?:Said; name?:boolean; quoted?:boolean}) {
  if (!said) return null;
  const [open,shut] = quotes(said.lang);
  return <span className="sr-also" lang={tag(said.lang)}>{name && said.name && <b>{said.name}{colon(said.lang)}</b>}
    {quoted || isQuoted(said.text) ? <StyledLine value={said.text}/> : <>{open}<StyledLine value={said.text}/>{shut}</>}</span>;
}

const Paragraph = memo(function Paragraph({ frame, samePerson, flush, marked, after, chat }:{ chat?:boolean; frame:StoryFrame; samePerson:boolean; flush:boolean; marked:boolean; after?:ReactNode }) {
  const role = nameOf(frame), [open,shut] = quotes(frame.lang);
  const text = frame.rich ?? frame.text;
  const whole = useWhole(JSON.stringify([frame.kind,frame.lang,role,text,frame.also,samePerson,marked,!!after,chat]));
  const quoted = chat || !role || frame.kind==="title" || frame.kind==="note" || isQuoted(frame.text);
  const lang = tag(frame.lang), also = <Also said={frame.also} name={!!role && !samePerson && !chat} quoted={chat || !role || frame.kind!=="line"}/>;
  const words = <StyledLine value={text} />;
  const body = <><Pen on={marked}>{quoted ? words : <>{open}{words}{shut}</>}</Pen>{after}{also}</>;
  if (frame.kind==="title" || frame.kind==="note") {
    return <p key={whole} lang={lang} className="sr-book-note">{role && <small>{role}</small>}{body}</p>;
  }
  // 短分句优先从标点处折行。长句和带姓名的首句保留普通中文换行，避免姓名单独占一行。
  const phrases = flush && !/^(?:en|ko)$/.test(frame.lang ?? "") && (!role || samePerson) && frame.text.length > 12 &&
    frame.text.split(/[，、。？！；：…]/u).every(part=>part.length<=12) || undefined;
  if (chat) return <p key={whole} lang={lang}>{body}</p>;
  if (!role) return <p key={whole} lang={lang} data-phrases={phrases} className={frame.continuation || frame.reply ? "sr-book-response" : undefined}>{body}</p>;
  return <p key={whole} lang={lang} data-phrases={phrases}>{!samePerson && <b>{role}{colon(frame.lang)}</b>}{body}</p>;
});

/** 书签的铅笔线。整句共用一条略有起伏的线，换行后接着画。 */
const pencil = (color:string)=>'url("data:image/svg+xml,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 6" preserveAspectRatio="none"><path fill="none" stroke="'+color+
  '" stroke-width="1.4" stroke-opacity=".75" stroke-linecap="round" vector-effect="non-scaling-stroke" d="M2 3.6C60 2 130 4.8 210 3.2S360 2 450 4 620 4.6 700 2.8 880 2.2 998 4"/></svg>')+'")';

function paperTone(s: PrintSettings, expanded:boolean):{ style: CSSProperties; dark: boolean } {
  const layout = { "--book-pad":s.margin+"%", "--book-gap":s.gap+"em", "--book-tracking":s.spacing+"px" };
  if (s.paper!=="custom") {
    const tone = papers[s.paper];
    if (!expanded) return { style: layout as CSSProperties, dark: tone.dark };
    const ink = s.high ? (tone.dark?"#fff":"#0e1112") : tone.ink;
    const aside = s.high ? ink : tone.aside;
    const rule = s.high ? (tone.dark?"#ffffff73":"#00000073") : tone.aside+"4d";
    return {
      dark: tone.dark,
      style: { ...layout, "--page":tone.page, "--ink":ink, "--aside":aside, "--bookmark":tone.accent, "--pencil":pencil(tone.accent), "--rule":rule } as CSSProperties,
    };
  }
  // 按相对亮度选字色，中灰和饱和绿色也应有清晰的正文。
  const rgb = [1,3,5].map(n=>{
    const v=parseInt(s.color.slice(n,n+2),16)/255;
    return v<=.04045 ? v/12.92 : Math.pow((v+.055)/1.055,2.4);
  });
  const luminance = rgb[0]*.2126 + rgb[1]*.7152 + rgb[2]*.0722;
  const dark = luminance <= .179;
  const ink = dark ? "#fff" : "#000";
  const bookmark = s.high ? ink : (luminance>.32?"#313538":luminance<.14?"#fff3c2":ink);
  // 中等深浅的纸上，笔迹往字色的反方向走，字才不会变糊。
  const pen = (luminance>=.05 && luminance<=.32 ? { "--pen":dark ? "#0004" : "#fff4" } : {}) as CSSProperties;
  return {
    dark,
    style: {
      ...layout, ...pen, "--page":s.color, "--ink":ink, "--bookmark":bookmark, "--pencil":pencil(bookmark), "--aside":ink,
      "--rule":s.high ? (dark?"#ffffff7a":"#0000007a") : (dark?"#fff5":"#0004"),
    } as CSSProperties,
  };
}

/** 插图仅取实际路线中已经出现的插画或背景，不导出镜头、特效或技术指令。 */
function figures(frames:StoryFrame[]) {
  const map:Figures = new Map();
  const visited = new Set<string>();
  let previous = -10;
  for(let i=0;i<frames.length;i++){
    const f = frames[i];
    if(f.kind==="end" || f.kind==="choice") continue;
    const asset=f.stage.inset ?? f.stage.bg;
    const file=mediaUrl(asset);
    if(!file || visited.has(file) || i-previous < 5 && !f.stage.inset) continue;
    if(f.kind==="beat") continue;
    visited.add(file);
    map.set(i,[{node:f.id,src:file,label:"场景背景"}]);
    previous=i;
  }
  return map;
}

export default function StoryBook({scene,expanded,chapter,title,sceneCode,frames,rows,here,serial,pageStyle:s,onRead,question,opening,tail,end,following,closing,
  active,toggle,next,progress,setProgress,listening,asking,enlarge,illustrations,film,before,after,marking,bookmark,glide,note,picture,face}:Props) {
  const splitTitle = title.match(/^((?:EX|ER|SP|CH|H)?\d+(?:[-–.]\d+)+[A-Za-z]?)\s+(.+)$/i);
  const flush = expanded && !s.indent;
  const areaRef=marking.area;
  const picking=!!marking.picking;
  const closingRef=useRef<HTMLElement|null>(null);
  // 章末页和下一节的封面接在正文后面，不算进本节的进度。
  const textLength=(area:HTMLElement)=>area.scrollHeight-area.clientHeight-(closingRef.current?.offsetHeight??0);
  // 前情和“上次读到这里”也不算。读到它后面时，把它占的高度从已读和总长里都减掉，同一句的进度就和没有前情时一样。
  const restingInset=useRef(0);
  function percent(area:HTMLElement){
    const recap=area.querySelector<HTMLElement>(".sr-recap,.sr-left"),after=recap?.nextElementSibling;
    let read=area.scrollTop,length=textLength(area);
    if(recap&&after){
      const top=recap.getBoundingClientRect().top,height=after.getBoundingClientRect().top-top;
      read-=Math.min(height,Math.max(0,area.getBoundingClientRect().top+restingInset.current-top));
      length-=height;
    }
    return length<=0?100:Math.min(100,Math.max(0,Math.round(100*read/length)));
  }
  const frame=useRef(0);
  const unlock = useRef(false);
  const {answered,follow}=useGlide(glide,areaRef,()=>{unlock.current=true;});
  const user = useRef(false);
  const [continueAtEnd,setContinue]=useState(false);
  const prompt=isPrompt(frames.at(-1));
  const art=useMemo(()=>{
    if (!s.art) return;
    if (illustrations) return illustrations;
    const inline = expanded && chapterArt(frames,rows);
    // 缺少 CG 指令的关卡仍有原来的背景插图。
    return inline && inline.size ? inline : figures(frames);
  },[expanded,frames,rows,s.art,illustrations]);
  const pictures=(index:number)=>art?.get(index)?.map(picture=>
    <BookPicture key={picture.node} picture={picture} open={()=>enlarge(picture)}/>);
  const step=useRef(next);
  const anchor=useRef(here);
  useLayoutEffect(()=>{step.current=next;anchor.current=here;});
  useLayoutEffect(()=>{
    const area=areaRef.current;
    if(!area) return;
    user.current=false;
    unlock.current=false;
    setContinue(false);
    // 刚选了回应，正文不跳，从现在的位置滑到那句回话。
    const stop=follow();
    if(stop){setProgress(percent(area));return stop;}
    let index=rows.get(anchor.current) ?? anchor.current;
    // 分镜停留与结尾没有正文，仍需滚到相邻段落。
    while(index<frames.length-1 && frames[index].kind==="beat") index++;
    if (frames[index]?.kind==="end") {
      while(index>0 && (frames[index].kind==="beat" || frames[index].kind==="end")) index--;
    }
    index=rows.get(index) ?? index;
    const item=area.querySelector<HTMLElement>('[data-row="'+index+'"]');
    const top=item ? item.getBoundingClientRect().top-area.getBoundingClientRect().top+area.scrollTop : 0;
    const bar = area.closest(".sr-content")?.querySelector<HTMLElement>(".sr-bar");
    const safe = (bar?.offsetHeight ?? 56) + 14;
    let inset = Math.max(safe,82,area.clientHeight*.13);
    // 沉浸式从标题后第一句转入时，把紧邻的小标题也留在工具栏下方。
    // 长标题和可选插图仍优先定位到正在读的段落，避免短横屏只剩标题。
    const prior = item?.previousElementSibling;
    const row = prior?.getAttribute("data-row");
    if (item && prior && row != null && frames[Number(row)]?.kind === "title") {
      const together = safe + item.getBoundingClientRect().top - prior.getBoundingClientRect().top;
      if (together <= area.clientHeight * .52) inset = Math.max(inset,together);
    }
    area.scrollTop = index < 1 ? 0 : top-inset;
    restingInset.current=inset;
    setProgress(percent(area));
    const id=requestAnimationFrame(()=>{unlock.current=true;});
    return ()=>{cancelAnimationFrame(id);cancelAnimationFrame(frame.current);frame.current=0;};
    // 由滚动产生的 here 更新不能再把滚动位置拉回段首。
    // 换底色和字色时无需重新定位，避免当前段落上下跳动。
  },[frames,rows,s.size,s.font,s.spacing,s.leading,s.gap,s.margin,s.art,s.indent,serial,setProgress]);

  // 听书由音频决定当前段。只在下一段即将离开可见区域时跟随，手动翻页不倒推播放进度。
  useLayoutEffect(()=>{
    const area=areaRef.current;
    if(!listening || picking || !area) return;
    const row=area.querySelector<HTMLElement>('[data-row="'+(rows.get(here) ?? here)+'"]');
    const focus=row?.querySelector(".sr-answers") ?? row?.querySelector("p") ?? row;
    if(!focus) return;
    // 正在念的那句一直在中间偏上，像歌词。
    const rect=focus.getBoundingClientRect(),top=rect.top-area.getBoundingClientRect().top;
    area.scrollTo({top:area.scrollTop+top-(area.clientHeight-rect.height)*.42,behavior:"smooth"});
    user.current=false;
    setContinue(false);
  },[here,listening,picking,rows,s.size,s.leading,s.art,serial]);

  // “选一句”时可以随意翻找，退出后回到原来读的地方，阅读进度不变。
  const returned=useRef<number>(undefined);
  useLayoutEffect(()=>{
    const area=areaRef.current;
    if(!picking || listening || !area) return;
    const from=()=>area.getBoundingClientRect().top;
    const row=Array.from(area.querySelectorAll("[data-row]")).find(n=>n.getBoundingClientRect().bottom>from());
    if(!row) return;
    const offset=row.getBoundingClientRect().top-from();
    return ()=>{
      area.scrollTop+=row.getBoundingClientRect().top-from()-offset;
      returned.current=area.scrollTop;
    };
  },[picking,listening]);

  useEffect(()=>{
    if(listening || !active || !s.continuous || !continueAtEnd || !step.current || prompt) return;
    const id=window.setTimeout(()=>step.current?.(),1200);
    return ()=>window.clearTimeout(id);
  },[listening,active,s.continuous,continueAtEnd,prompt]);

  function scroll(){
    if(frame.current || !unlock.current || !active || areaRef.current?.scrollTop===returned.current) return;
    returned.current=undefined;
    frame.current=requestAnimationFrame(()=>{
      frame.current=0;
      const area=areaRef.current;
      if(!area || !unlock.current) return;
      const length=textLength(area);
      const bottom=length-area.scrollTop<3;
      setProgress(percent(area));
      if (listening || area.closest("[data-listening]")) return;
      setContinue(area.scrollHeight-area.clientHeight-area.scrollTop<3 && user.current && length>0);
      const top=area.getBoundingClientRect().top+Math.max(91,area.clientHeight*.17);
      const nodes=area.querySelectorAll<HTMLElement>("[data-row]");
      let lo=0,hi=nodes.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(nodes[mid].getBoundingClientRect().bottom<top)lo=mid+1;
        else hi=mid;
      }
      const index=bottom?frames.length-1:Number(nodes[lo]?.dataset.row??0);
      if(index!==here)onRead(index);
    });
  }
  const theme = paperTone(s,expanded);
  return <div className="sr-paper" data-dark={theme.dark || undefined} data-font={s.font} data-paper={s.paper} data-strong={s.high} data-flush={flush || undefined} data-look={s.look==="text" ? undefined : s.look} data-listening={listening || undefined} data-scene={scene ? "" : undefined} style={{...theme.style,...scene && {"--book-scene":`url("${scene}")`}} as CSSProperties}>
    {picture && <div className="sb-picture">{picture}</div>}
    <div className="sr-book-scroll" ref={areaRef} tabIndex={0} aria-labelledby="name-novel" data-picking={picking || undefined} data-asking={asking || undefined}
      onScroll={scroll} onKeyDown={()=>{user.current=true;}} onWheel={()=>{user.current=true;}}
      onTouchMove={()=>{user.current=true;}} onPointerDown={()=>{user.current=true;}}
      onClickCapture={marking.capture}
      onClick={e=>{
        if((e.target as Element).closest("button,a") || window.getSelection()?.toString()) return;
        setContinue(false);
        if(marking.press(e,!listening && !asking)) return;
        const row=(e.target as Element).closest<HTMLElement>("[data-row]");
        if(listening){
          if(row) onRead(Number(row.dataset.row));
          return;
        }
        toggle(row ? Number(row.dataset.row) : undefined);
      }}>
      <article className="sr-book" style={{fontSize:s.size,lineHeight:s.leading}}>
        <header className="sr-book-banner">
          <div className="sr-book-banner-meta">
            <span className="sr-book-banner-dash" aria-hidden="true"/>
            <small>{chapter}</small>
            {sceneCode && <span className="sr-book-banner-code" aria-hidden="true"><i>////</i>{sceneCode}</span>}
          </div>
          <h2>
            {splitTitle ? <><span className="sr-book-code">{splitTitle[1]}</span><span className="sr-book-name">{splitTitle[2]}</span></> : title}
          </h2>
        </header>
        {note && <p className="sr-untold" role="note">{note}</p>}
        {opening}
        {frames.map((f,i)=>{
          if (f.kind==="beat" || f.kind==="end" || rows.has(i)) return null;
          if (f.kind==="choice") return <div data-row={i} className="sr-book-choice" key={i} data-target={i===marking.target || undefined} aria-current={listening && i===here ? "true" : undefined}>
            {before?.(i)}
            {pictures(i)}
            {question(i)}
          </div>;
          let previous=i-1;
          while (rows.get(previous)===i) --previous;
          const prior=frames[previous];
          const chat=s.look==="chat" && f.kind==="line", mine=!!(f.continuation || f.reply);
          const role=mine ? siteText("指挥官") : nameOf(f);
          const same=f.kind==="line" && prior?.kind==="line" && prior.speaker===f.speaker && !f.reply;
          const head=chat && role && !same ? face?.(i) : undefined;
          return <div key={i} data-row={i} data-answered={answered===i || undefined} data-talk={chat ? !role ? "aside" : mine || f.speaker==="指挥官" ? "mine" : "them" : undefined} data-same={chat && same || undefined} data-target={i===marking.target || undefined} aria-current={(listening || !!illustrations) && i===(rows.get(here) ?? here) ? "true" : undefined}>
            {before?.(i)}
            {pictures(i)}
            {chat && role && !same && <><span className="sb-face" aria-hidden="true">{head ? <img alt="" src={head}/> : role.slice(0,1)}</span><small className="sb-name">{role}</small></>}
            <Paragraph chat={chat} frame={f} flush={flush} marked={marking.marked(i)} after={after?.(i)} samePerson={f.kind==="line" && prior?.kind==="line" &&
              prior.speaker===f.speaker && !f.reply} />
            {film?.(i)}
          </div>;
        })}
        {pictures(frames.length)}
        {!prompt && !closing && !following && tail}
        {!prompt && !closing && end && <footer>{end}</footer>}
      </article>
      {!prompt && !closing && following && <footer className="sr-next-end" ref={closingRef}>{tail}{following}{continueAtEnd && s.continuous && next &&
        <button className="sr-next-stay" onClick={()=>setContinue(false)}>即将进入下一节 · 留在本节</button>}</footer>}
      {!prompt && closing && <div ref={closingRef as RefObject<HTMLDivElement|null>}>{tail}{closing}</div>}
      {!picking && <MarginMark area={areaRef} frames={frames} marked={marking.marked} toggle={bookmark}/>}
    </div>
    <div className="sr-read-progress" role="progressbar" aria-label="本节阅读进度" aria-valuenow={progress}>
      <span style={{width:progress+"%"}}/></div>
  </div>;
}
