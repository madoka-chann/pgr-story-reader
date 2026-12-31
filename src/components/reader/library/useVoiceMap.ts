import { useEffect, useState } from "react";
import { checkedVoiceFile, VoiceCache } from "@/lib/voiceCache";
import { validVoiceIndex } from "@/lib/story44Audio";
import { storyRoot } from "@/lib/storyReader";
import { chapterCode, type Dialogues, type Reading } from "./model";

type Directory = { format:2; chapter:string; scenes:Record<string,string> };
type Result = { id:string; pack?:Dialogues; error?:string };
const chapters=new VoiceCache<Directory>(3);
const scenes=new VoiceCache<Dialogues>(4);
const hashed=/^[a-f0-9]{24}$/;

async function read(key:string,signal:AbortSignal) {
  if(!hashed.test(key))throw Error("配音目录无效");
  const blob=await checkedVoiceFile(storyRoot+"/dialogue/"+key+".json",key,signal,8*1024**2);
  return JSON.parse(await blob.text());
}

async function resolve(key:string,chapter:string,movie:string,signal:AbortSignal) {
  // 网站把这一节的配音目录和剧情一起送来，不用再问两次。
  let pack=window.PGRSceneVoices?.[key]?.[movie];
  if(!pack){
    const directory=await chapters.get(key,signal,s=>read(key,s));
    signal.throwIfAborted();
    if(directory?.format!==2 || directory.chapter!==chapter || !directory.scenes)throw Error("章节配音目录不匹配");
    const part=directory.scenes[movie];
    if(!part)return;
    pack=await scenes.get(part,signal,s=>read(part,s));
    signal.throwIfAborted();
  }
  if(pack?.format!==1 || pack.chapter!==chapter || pack.scene!==movie || !pack.clips ||
     typeof pack.online!=="boolean" || typeof pack.local!=="boolean" ||
     (pack.online && (!pack.audio || !validVoiceIndex(pack.audio))) ||
     Object.entries(pack.clips).some(([id,wav])=>!/^a\d+$/.test(id) || !/^[a-f0-9]{64}\.wav$/.test(wav) ||
       (pack.online && !pack.audio?.clips[wav.slice(0,-4)])) ||
     Object.values(pack.choices ?? {}).some(said=>Object.values(said).some(wav=>!/^[a-f0-9]{64}\.wav$/.test(wav) || !pack.audio?.clips[wav.slice(0,-4)])))throw Error("本节配音目录不匹配");
  return pack;
}

export function useVoiceMap(ctx:Reading) {
  const chapter=chapterCode(ctx.book),movie=ctx.chapter.movie?.toUpperCase();
  const directory=window.PGRReaderVoices;
  const key=directory?.format===2?directory.chapters[chapter]:undefined;
  const [version,update]=useState(0);
  const id=key&&movie?JSON.stringify([key,chapter,movie,version]):undefined;
  const [value,set]=useState<Result>();
  useEffect(()=>{
    if(!id||!movie||!key)return;
    const controller=new AbortController(),{signal}=controller;
    void resolve(key,chapter,movie,signal).then(pack=>{
      if(!signal.aborted)set({id,pack});
    }).catch(()=>{
      if(!signal.aborted)set({id,error:"本节配音目录载入失败，可继续阅读或重试。"});
    });
    return ()=>controller.abort();
  },[id,movie,key,chapter]);
  const active=value?.id===id?value:undefined;
  return {pack:active?.pack,loading:!!id&&!active,error:active?.error,retry:()=>update(v=>v+1)};
}
