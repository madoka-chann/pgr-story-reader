import { useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { isPrompt, mediaUrl, type StoryFrame } from "@/lib/storyReader";
import { reviewOnly } from "@/lib/nativeStage";
import { commander44 } from "./readerLevels";
import { ControlIcon, KeyFace } from "./ControlIcon";
import { useAdvance } from "./useChrome";
import type { ReaderSound } from "./useSceneAudio";
import { useSpeech } from "./useSpeech";
import { nameOf } from "@/lib/tongue";

type Props = {
  frames:StoryFrame[]; rows:Map<number,number>; index:number; move:(i:number)=>void;
  voice:RefObject<HTMLAudioElement | null>; sound:ReaderSound; hidden:boolean; drawer:boolean;
  respond:()=>void; close:()=>void; next?:()=>void; error?:string;
};

const rateKey="pgr:story:v1:1044:listen-rate";
// 1 倍以上和沉浸式自动播放一样最高 3 倍（用户 2026-12-27 定）。.9 和 1.15 早先就有，留给选过的人。
const speeds=[.75, .9, 1, 1.15, 1.25, 1.5, 2, 3];
function defaultRate(){
  try {
    const rate=Number(localStorage.getItem(rateKey));
    if (speeds.includes(rate)) return rate;
  } catch { /* 私密浏览仅在当前页面使用。*/ }
  return 1;
}

// 只放录音，不用设备自带的语音；没有录音的句子提示一声，停一会儿再往下（用户 2026-12-27 定）。
// 旁白总是念，和“AI 旁白”开没开无关。选中的回应也念。纯标点、重复题字、选项以外的指挥官台词与镜头指令都跳过。
function playlist(frames:StoryFrame[], rows:Map<number,number>) {
  const cues=new Map<number,{url?:string; text?:string}>();
  frames.forEach((f,i)=>{
    if (isPrompt(f)) { cues.set(i,{}); return; }
    const reply=f.kind==="choice";
    if (f.kind==="end" || f.kind==="beat" || !reply && (rows.has(i) || commander44(f))) return;
    const url=mediaUrl(reply ? f.said : f.original ?? f.voice);
    if (url) { cues.set(i,{url}); return; }
    if (!reply && reviewOnly(f,frames[i-1]) && !rows.has(i-1)) return;
    const text=(f.source ?? f.text).replace(/\\n|\n/g,"，").replace(/■+/g,"…").trim();
    if (!/[\u3400-\u9fffA-Za-z0-9]{2}/.test(text)) return;
    if (f.kind==="note" && text===cues.get(i-1)?.text) return;
    cues.set(i,{text});
  });
  return cues;
}

// 没有录音的句子不出声，停够读完它的时间再往下走。每个字的时间和沉浸式的自动播放一样，外文按字母算短一些。
function readingTime(text:string) {
  const wide=text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  return Math.max(1200,680+wide*90+(text.length-wide)*45);
}

export default function BookPlayer({frames,rows,index,move,voice,sound,hidden,drawer,
  respond,close,next,error}:Props) {
  // 定时停。0 不停，-1 读完本节停。
  const [timer,setTimer]=useState(0);
  const [due,setDue]=useState(0);
  const [paused,setPaused]=useState(hidden);
  const [rate,setRate]=useState(defaultRate);
  const [finished,setFinished]=useState(false);
  const cues=useMemo(()=>playlist(frames,rows),[frames,rows]);
  const cue=cues.get(index);
  const current=frames[index];
  const question=isPrompt(current);
  const previous=seek(-1), following=seek(1);
  function seek(by:number) {
    for(let i=index+by;i>=0 && i<frames.length;i+=by) if(cues.has(i)) return i;
  }
  useLayoutEffect(()=>{
    const pause=()=>setPaused(true);
    const visibility=()=>{if(document.hidden) pause();};
    window.addEventListener("pagehide",pause);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{
      window.removeEventListener("pagehide",pause);
      document.removeEventListener("visibilitychange",visibility);
    };
  },[]);
  useLayoutEffect(()=>{setFinished(false);},[index,cues]);
  useLayoutEffect(()=>{
    if(!due)return;
    const id=window.setTimeout(()=>{setPaused(true);setTimer(0);setDue(0);},Math.max(0,due-Date.now()));
    return ()=>window.clearTimeout(id);
  },[due]);
  const hold=paused || drawer || hidden;
  const gain=sound.muted?0:sound.levels.master*(cue?.url?.endsWith(".wav")?sound.levels.voice:sound.levels.original)/10000;
  const {status,suspend,play,stop}=useSpeech(voice,sound.local,gain,true,sound.online);
  useLayoutEffect(()=>{suspend(hold);},[hold,suspend]);
  const url=cue?.url;
  useLayoutEffect(()=>{
    if (url) play(url);
    else stop();
  },[index,url,play,stop]);
  useLayoutEffect(()=>{
    const el=voice.current;
    if(!el) return;
    el.defaultPlaybackRate=rate;
    el.playbackRate=rate;
  },[rate,voice,index,status]);
  const failed=!!url && (status==="error" || status==="blocked");
  // 一句下载不了就和没有录音一样，停一会儿接着往下；连着三句都不行，多半是断网了，停下来等读者。
  const [misses,setMisses]=useState(0);
  useLayoutEffect(()=>{
    if(status==="error")setMisses(n=>n+1);
    else if(status==="playing")setMisses(0);
  },[status]);
  function onward() {
    if (following!==undefined) move(following);
    else if (next && timer!==-1) next();
    else setFinished(true);
  }
  // 由本句 ended 驱动，不以字数估计录音时长。跳转后取消旧的等待。
  const delay=question ? 600 :
    url ? (status==="ended" ? 250/rate : status==="error" && misses<3 ? readingTime(current.text)/rate : undefined) :
    cue?.text ? readingTime(current.text)/rate : 0;
  useAdvance(index,delay,hold || finished,question ? respond : onward);

  function toggle() {
    if (failed && url) { setPaused(false); play(url); }
    else if (finished) {
      const first=cues.keys().next().value;
      if(first===undefined) return;
      setPaused(false);setFinished(false);
      if (first===index && url) play(url);
      else move(first);
    } else setPaused(v=>!v);
  }
  const label=finished ? "重听本节" : failed ? (status==="blocked" ? "点按播放" : "重试") : paused ? "继续" : "暂停";
  const info=finished ? (error ? "本节路径中断" : "本章已听完") :
    failed ? (status==="blocked" ? "请点按播放" : "录音加载失败") :
    paused ? "已暂停" : question ? "自动选择回应" : cue?.text ? "这句没有录音" :
    nameOf(current) || (current?.kind==="choice" ? siteText("指挥官") : siteText("旁白"));
  return <section className="sr-listener" aria-label="听小说" data-state={failed ? status : finished ? "finished" :
    hold ? "paused" : cue?.text ? "silent" : status}>
    <div className="sr-listener-details">
      <span><ControlIcon name="headphones"/>{info}</span>
      <label>语速<select aria-label="听书语速" value={rate} onChange={e=>{
        setRate(Number(e.target.value));
        try { localStorage.setItem(rateKey,e.target.value); } catch { /* 本次有效 */ }
      }}>{speeds.map(n=><option value={n} key={n}>{n}×</option>)}</select></label>
      <label>定时停<select aria-label="定时停" value={timer} onChange={e=>{const n=Number(e.target.value);setTimer(n);setDue(n>0 ? Date.now()+n*60000 : 0);}}>
        <option value={0}>不停</option><option value={-1}>本节完</option><option value={15}>15 分钟</option><option value={30}>30 分钟</option><option value={60}>60 分钟</option></select></label>
    </div>
    <div className="sr-listener-actions">
      <button disabled={previous===undefined} onClick={()=>previous!==undefined && move(previous)}>上一句</button>
      <button className="sr-listen" onClick={toggle} disabled={finished && !cues.size}>
        <ControlIcon name={failed || paused || finished ? "play" : "pause"}/>{label}
      </button>
      <button disabled={finished || (following===undefined && (!next || paused))}
        onClick={()=>question ? respond() : onward()}>{following===undefined && next ? "下一节" : "下一句"}</button>
      <button className="sr-key" aria-label="退出听书" data-on="" onClick={close}><KeyFace icon="headphones" label="退出听书">退出听书</KeyFace></button>
    </div>
  </section>;
}
