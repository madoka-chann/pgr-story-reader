import { useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import type { StoryFrame } from "@/lib/storyReader";

type Ink = { style: CSSProperties; text: string; ruby?: string };
export function inkColor(input?: string) {
  const m = input?.match(/^#?([\da-f]{6})(?:[\da-f]{2})?$/i);
  if (m) return "#" + m[1];
}

/** 只识别排版标记。保留对白中看起来像代码的原文，不解释任意 HTML 或链接。 */
function layout(value: string) {
  const parts: Ink[] = [];
  let style: CSSProperties = {};
  const stack: [string, CSSProperties][] = [];
  for (const word of value.split(/(<phonetic=[^<>]+>[\s\S]*?<\/phonetic>|<\/?(?:color|size|b|i|u|s|ud|link|alpha|material|line-height|voffset|sprite|o)(?:=[^<>]*)?>)/i)) {
    if (!word) continue;
    const tag = /^<(\/?)(color|size|b|i|u|s|ud|link|alpha|material|line-height|voffset|sprite|o)(?:=([^<>]*))?>$/i.exec(word);
    if (!tag) {
      const annotated = /^<phonetic=([^<>]+)>([\s\S]*?)<\/phonetic>$/i.exec(word);
      parts.push({ text: annotated ? annotated[2].replace(/<\/?(?:b|i|u|size|color)(?:=[^<>]*)?>/g,"") : word,
        ruby: annotated?.[1], style });
      continue;
    }
    const key = tag[2].toLowerCase();
    if (tag[1]) {
      for (let i=stack.length-1; i>=0; --i) if (stack[i][0] === key) {
        style = stack[i][1]; stack.length=i; break;
      }
      continue;
    }
    stack.push([key,style]);
    if (key==="b") style = { ...style, fontWeight: 700 };
    if (key==="i") style = { ...style, fontStyle: "italic" };
    if (key==="s") style = { ...style, textDecoration: "line-through" };
    if (key==="u" || key==="ud") style = { ...style, textDecoration: "underline" };
    if (key==="color" && inkColor(tag[3])) style = { ...style, color: inkColor(tag[3]) };
    if (key==="size" && Number(tag[3])) style = { ...style, fontSize: Math.min(1.58,Math.max(.88,Number(tag[3])/40))+"em" };
  }
  return parts.map(p=>({ ...p, chars:Array.from(p.text) }));
}

function render(parts: ReturnType<typeof layout>, count: number) {
  return parts.map((p,i) => {
    const n = Math.max(0, count);
    count -= p.chars.length;
    const visible = p.chars.slice(0,n).join("");
    const rest = p.chars.slice(n).join("");
    const content = <>{visible}{rest && <span style={{visibility:"hidden"}} aria-hidden="true">{rest}</span>}</>;
    return <span key={i} style={p.style}>{p.ruby ? <ruby className="pgr-phonetic">{content}<rt style={{visibility:n ? undefined:"hidden"}}>{p.ruby}</rt></ruby> : content}</span>;
  });
}

export function StyledLine({ value }: { value: string }) {
  return <>{render(useMemo(()=>layout(value),[value]), Infinity)}</>;
}

/** 去掉排版标记和注音，只留文字。 */
export const plainLine = (value: string) => layout(value).map(p=>p.text).join("");

/** 打字只更新这一行。未显示的文字仍保留位置，长句可滚动，暂停不会把已读文字抹掉。 */
export function ScriptLine({ frame, token, size, speed, paused, done, onDone }: {
  frame: StoryFrame; token: number; size: number; speed: number; paused: boolean; done: boolean; onDone: () => void;
}) {
  const cue = frame.cue;
  const parts = useMemo(()=>layout(frame.rich ?? frame.text), [frame.rich,frame.text]);
  const schedule = useMemo(()=>{
    const timed = cue?.typeWriterTime || cue?.typeWriteTime;
    const chars = parts.flatMap(p=>p.chars);
    const step = timed && timed > 0 ? 1000 * Math.min(timed,30) / chars.length * speed/35 : speed;
    let at = 0;
    return chars.map(c=>{
      const start = at;
      at += step * (timed ? 1 : /[。！？；\n]/.test(c) ? 3 : /[，、…]/.test(c) ? 1.7 : 1);
      return start;
    });
  },[parts,speed,cue]);
  const [ink, setInk] = useState({token, count: 1});
  const index = ink.token === token ? ink.count : 1;
  const instant = !speed || done || cue?.isPlayTypeWriter === false;
  useLayoutEffect(()=>{
    if (instant || paused) return;
    if (index >= schedule.length) { onDone(); return; }
    const timer = window.setTimeout(()=>setInk({ token,count:index+1 }), schedule[index]-schedule[index-1]);
    return ()=>clearTimeout(timer);
  },[instant, paused, token, schedule, index, onDone]);
  const color = inkColor(cue?.fontColor || cue?.color);
  return <p aria-live="polite" aria-label={frame.text} data-complete={instant || index >= schedule.length}
    style={{ fontSize:size, color }}>{render(parts,instant ? Infinity : index)}</p>;
}
