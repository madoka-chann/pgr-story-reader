import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { isPrompt, mediaUrl, type StoryFrame } from "@/lib/storyReader";
import { setChapterQuiet } from "../readerLevels";
import { useReaderSound, speechKey, type ReaderSound, type Track } from "../useSceneAudio";
import { localClip } from "@/lib/localVoice";
import { clipSeconds, lineClip, prepareClip, story44Clip, voiceKey } from "@/lib/story44Audio";
import { isRaining, type RainSound } from "@/lib/rainSound";
import { chapterCode, type Reading, type Theater } from "./model";

export function useLibrarySound() {
  const audio=useReaderSound(true);
  const {track,music,effects,muted,setMuted,setTrack,setMusic,setEffects}=audio;
  function preset(next?:Track, silent=false){
    setTrack(next);setMuted(silent);setChapterQuiet(silent);
    if(!silent)window.PGRSoundPrompt?.retry();
  }
  const mixer={
    muted,music,effects,track,preset,
    toggleMute:()=>{setMuted(!muted);setChapterQuiet(!muted);},
    toggleScore:()=>{setMuted(false);setMusic(!music);setChapterQuiet(false);},
    toggleEffects:()=>{setMuted(false);setEffects(!effects);setChapterQuiet(false);},
  };
  return {sound:audio,mixer};
}

export function usePlayback(ctx:Reading,stage:Theater,frame:StoryFrame,sound:ReaderSound,hold:boolean,pending:boolean,frames:StoryFrame[],listening:boolean,rate:number,rain?:RainSound,autoChoose=false,choose?:()=>void) {
  const [mode,setMode]=useState<"manual"|"auto"|"fast">("manual");
  const {levels,muted,track,online}=sound;
  const selected=speechKey(frame,track,sound);
  const immersive=ctx.mode==="theater";
  const src=immersive && selected && !muted && mode!=="fast" ? mediaUrl(frame[selected]) : undefined;
  const volume=levels.master*(selected==="original"?levels.original:levels.voice)/10000;
  const {dialogue}=stage;
  const status=useSyncExternalStore(dialogue.subscribe,dialogue.state);
  const line=ctx.lines[ctx.index];
  const local=selected==="voice" && sound.local?.chapter===chapterCode(ctx.book)?sound.local:undefined;
  const speechIndex=selected==="voice"?online:undefined;
  const missing=pending && !src && !!track && track!=="original" && !muted && mode!=="fast";
  const paused=useRef(false);
  // 被浏览器拦下的那句按字数计时，自动播放不会停在那里等。
  const waiting=missing || !!src && status!=="error" && status!=="blocked" && status!=="ended";
  const question=isPrompt(frame);
  // 还没选的选项停在目前路线的末尾，选完后面还有剧情，不算节末。
  const end=!question && ctx.index===ctx.lines.length-1;
  useLayoutEffect(()=>{
    if(!immersive){paused.current=false;return;}
    if(hold || hold!==paused.current){
      stage.pause(hold);
      paused.current=hold;
    }
  },[hold,stage,immersive,line]);
  useLayoutEffect(()=>{
    dialogue.volume(volume);
  },[dialogue,volume]);
  // Resolve only the source. The stage owns the time, audio element and cancellation.
  useLayoutEffect(()=>{
    if(!immersive)return;
    if(!src || !selected){
      if(missing && dialogue.defer){dialogue.defer(line);return;}
      dialogue.select(line);return;
    }
    if(selected==="original"){dialogue.select(line,"original",signal=>lineClip(src,signal,undefined));return;}
    const id=src.slice(src.lastIndexOf("/")+1,-4);
    dialogue.select(line,"voice",signal=>local?localClip(local,id,signal):story44Clip(id,signal,speechIndex));
  },[dialogue,line,immersive,selected,src,local,speechIndex,missing]);
  useLayoutEffect(()=>{
    const master=levels.master/100;
    stage.mix({master,muted:muted||hold||!immersive||mode==="fast",
      music:sound.music?levels.music/100:0,effects:sound.effects?levels.effects/100:0,
      original:track==="mixed" || track==="original"?levels.original/100:0,
      narration:levels.narration});
    if(immersive&&!hold&&!muted&&mode!=="fast")stage.resumeAudio();
  },[stage,levels,muted,track,sound.music,sound.effects,hold,mode,immersive]);

  const film=!!(line.video||line.videos?.length);
  const ambience=immersive&&!hold&&!muted&&!film&&mode!=="fast"&&sound.effects?levels.master*levels.effects/10000:0;
  useLayoutEffect(()=>{
    rain?.mix(line,isRaining(ctx.chapter.movie,line),ambience);
  },[rain,line,ctx.chapter.movie,ambience]);

  // 提前下好后面的录音，不越过没选的选项和影片。连着放时备足一分钟的量：3 倍速也有 20 秒，手机信号断一下还来得及重来。
  // 手动翻只备三句。省流量时手动翻不提前下；连着放的反正都要下，只是早一点。
  const index=frames.indexOf(frame);
  const localArchive=!!sound.local,running=listening||mode==="auto";
  useEffect(()=>{
    if(hold || muted || mode==="fast" || document.hidden || (!immersive&&!listening) || (!listening&&!track) || isPrompt(frame) ||
       (!running&&(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData))return;
    const films=(i:number)=>!listening&&!!(ctx.lines[i]?.video||ctx.lines[i]?.videos?.length);
    const ahead:string[]=[];
    let seconds=0;
    for(let i=index;i<frames.length && i<=index+(running?40:8) && ahead.length<(running?16:3) && seconds<60;i++){
      const next=frames[i],key=speechKey(next,track,sound);
      if(isPrompt(next)||films(i))break;
      if(i===index)continue;
      const url=mediaUrl(listening?(next.kind==="choice"?next.said:next.original??next.voice):key&&next[key]);
      if(!url)continue;
      const voice=voiceKey(url);
      if(voice && (localArchive||!online))continue;
      seconds+=voice?clipSeconds(voice,online):(ctx.lines[i]?.voiceMs??4000)/1000;
      ahead.push(url);
    }
    if(!ahead.length)return;
    const controller=new AbortController(),{signal}=controller,queue=ahead.values();
    const fetchNext=async()=>{
      for(const url of queue){
        if(signal.aborted||document.hidden)return;
        try{await prepareClip(url,signal,online);}catch{/* 轮到这一句时会再试。 */}
      }
    };
    // 手动连着翻时，翻过去的不用下。
    const timer=window.setTimeout(()=>{void fetchNext();void fetchNext();},running?0:250);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[online,localArchive,hold,muted,mode,running,immersive,listening,track,index,frame,frames,ctx.lines,levels.narration]);

  const manual=useCallback(()=>setMode("manual"),[]);
  const fast=useCallback((on:boolean)=>setMode(v=>on?"fast":v==="fast"?"manual":v),[]);
  // 自动播放遇到选项只停下来等，读者选完接着播；快进到选项就停。
  const fastBlocked=question||end;
  const stopped=mode==="fast"?fastBlocked:end;
  const asking=mode==="auto"&&question&&!autoChoose;
  // 倍速只管自动播放，停下来就回到原来的快慢。
  const pace=mode==="auto"?rate:1;
  useLayoutEffect(()=>{
    window.PGRReaderEngine?.setRate(pace);
    return ()=>window.PGRReaderEngine?.setRate(1);
  },[pace]);
  // 换倍速时，这一句已经等过的部分照算，不从头再等。
  const waited=useRef({index:-1,status:"",pace:1,share:0});
  const pick=useRef(choose);
  useEffect(()=>{pick.current=choose;});
  useEffect(()=>{if(stopped||!immersive)manual();},[stopped,immersive,manual]);
  useEffect(()=>{
    // A played recording is authoritative. Only use a reading-time estimate for silent text.
    // Native choices, video and performance gates are checked again immediately before moving.
    if(!immersive||stopped||asking||mode==="manual"||hold||waiting)return;
    const delay=mode==="fast"?100:question?900:src&&status==="ended"?260:Math.max(1200,Math.min(9200,680+frame.text.length*90));
    const before=waited.current,began=performance.now();
    const share=before.index===ctx.index&&before.status===status&&before.pace!==pace?before.share:0;
    let timer=window.setTimeout(attempt,delay*(1-share)/pace);
    let left=false;
    function attempt(){
      if(document.hidden)return;
      // 没选之前 ready() 一直是否，选项只等演出和影片放完。
      if(!(question?stage.settled():stage.ready())){timer=window.setTimeout(attempt,120);return;}
      if((window.PGRTypewriter?.remaining()??0)>0){
        if(mode==="fast")window.PGRTypewriter?.complete();
        else {timer=window.setTimeout(attempt,100);return;}
      }
      if(question){pick.current?.();return;}
      // 字的最后一帧还没画出来时，这一下只把字补全，要再翻一次。
      if(stage.advance())stage.advance();
      // 对白收起的那一下，外层要是重画，这次翻句就丢了。还停在这一句时再翻一次。
      if(!left)timer=window.setTimeout(()=>{
        document.querySelector(".rs-stage-body.dialog-leaving")?.classList.remove("dialog-leaving");
        attempt();
      },700);
    }
    return ()=>{
      left=true;
      window.clearTimeout(timer);
      waited.current={index:ctx.index,status,pace,share:Math.min(1,share+(performance.now()-began)*pace/delay)};
    };
  },[ctx.index,stage,immersive,stopped,asking,question,mode,hold,waiting,frame.text,src,status,pace]);

  return {
    mode,manual,fast,blocked:end,fastBlocked,status,
    retry:src && status==="error"?dialogue.retry:undefined,
    automatic:()=>setMode(v=>v==="auto"?"manual":"auto"),
    speed:()=>setMode(v=>v==="fast"?"manual":"fast"),
  };
}
