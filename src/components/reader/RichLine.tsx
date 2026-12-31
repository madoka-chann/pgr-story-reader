import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { StoryFrame } from "@/lib/storyReader";
import type { Reading } from "./library/model";

const TAG=/<(\/?)(phonetic|color|size|b|i|u|ud|s|o|link|alpha|material|line-height|voffset|sprite|M|W)(?:=([^<>]*))?>/g;
const plain=(text:string)=>text.replace(TAG,"").replace(/\s+/g,"");
const color=(value?:string)=>/^#?([\da-f]{8}|[\da-f]{6})$/i.exec(value?.trim()??"")?.[1].replace(/^/,"#");

type Rich={ lines:Record<string,string[]>; words:Record<string,[string,string]> };
const none:Rich={lines:{},words:{}};

/** 本节台词的客户端原始写法。取不到或对不上时照现有台词显示。 */
export function useRich({chapter,lines,settings}:Reading,frames:StoryFrame[]){
  const [rich,set]=useState(none);
  useEffect(()=>{
    set(none);
    if(!chapter.movie)return;
    const stop=new AbortController();
    fetch("/api/v1/rich-lines/"+encodeURIComponent(chapter.movie)+".json",{signal:stop.signal})
      .then(answer=>answer.status===200?answer.json():none).then(set,()=>{});
    return ()=>stop.abort();
  },[chapter.movie]);
  const drop=settings.commanderGender==="female"?/<M>.*?<\/M>/gs:/<W>.*?<\/W>/gs;
  return {words:rich.words,textOf(index:number){
    const {text,lang}=frames[index],id=lines[index]?.sourceId||lines[index]?.id;
    // 彩字和词条只有简中的，别的语言照原文显示。
    if(lang&&lang!=="zh")return text;
    const original=rich.lines[id]?.map(value=>value.replace(drop,"").replace(/\\n/g,"\n")).find(value=>plain(value)===plain(text));
    return original??text;
  }};
}

type Look=(id:string)=>void;
/** 官方回顾里的文字效果。只认这几个标记，其余原样显示，不解释任意 HTML。 */
export function RichLine({value,look}:{value:string; look?:Look}){
  return <>{useMemo(()=>draw(value,look),[value,look])}</>;
}
function draw(value:string,look?:Look){
  type Open={tag:string; arg?:string; inside:ReactNode[]};
  const stack:Open[]=[{tag:"",inside:[]}];
  let at=0,key=0;
  const close=()=>{const {tag,arg,inside}=stack.pop()!;stack.at(-1)!.inside.push(wrap(tag,arg,inside,key++,look));};
  for(const match of value.matchAll(TAG)){
    if(match.index>at)stack.at(-1)!.inside.push(value.slice(at,match.index));
    at=match.index+match[0].length;
    if(!match[1])stack.push({tag:match[2],arg:match[3],inside:[]});
    else if(stack.some(open=>open.tag===match[2])){
      // 客户端的写法偶尔交叉，先把里面没关的一起关上。
      while(stack.at(-1)!.tag!==match[2])close();
      close();
    }
  }
  if(at<value.length)stack.at(-1)!.inside.push(value.slice(at));
  while(stack.length>1)close();
  return stack[0].inside;
}
function wrap(tag:string,arg:string|undefined,inside:ReactNode[],key:number,look?:Look):ReactNode{
  const line=(style:CSSProperties)=><span key={key} style={style}>{inside}</span>;
  switch(tag){
    case "phonetic":return <ruby key={key}>{inside}<rt>{arg}</rt></ruby>;
    case "b":return <b key={key}>{inside}</b>;
    case "i":return <i key={key}>{inside}</i>;
    case "color":return line({color:color(arg)});
    // 官方回顾的正文是 34，标的是绝对大小。
    case "size":return line({fontSize:"calc(var(--rv-size) * "+Math.min(2,Math.max(.6,Number(arg)/34||1))+")",lineHeight:1.3});
    case "u":return line({textDecoration:"underline "+(color(arg)??"#d9d9d97e")+" 1px",textUnderlineOffset:".3em"});
    case "ud":return line({textDecoration:"underline dashed "+(color(arg)??"#d9d9d9b0")+" 1px",textUnderlineOffset:".3em"});
    case "s":return line({textDecoration:"line-through "+(color(arg)??"currentColor")});
    case "o":{
      const [tone,wide]=(arg??"").split("|"),far=Math.min(4,Number(wide)||1)*.035,paint=color(tone)??"#000";
      return line({textShadow:[[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]].map(([x,y])=>`${x*far}em ${y*far}em 0 ${paint}`).join(",")});
    }
    case "link":return look&&arg?<button key={key} className="rv-term" onClick={event=>{event.stopPropagation();look(arg);}}>{inside}</button>:<span key={key}>{inside}</span>;
    default:return <span key={key}>{inside}</span>;
  }
}
