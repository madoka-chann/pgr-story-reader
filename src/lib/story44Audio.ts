import { storyRoot } from "./storyReader";
import { checkedVoiceFile, VoiceCache } from "./voiceCache";
import { opusCaf, playsOggOpus } from "./opusCaf";

export type VoiceIndex = {
  format: 1;
  source: "voices";
  packs: [string, number][];
  clips: Record<string, [number, number, number]>;
};
// 一组约 280 KB，装着相邻的十来句。线路慢时也等它下完，不因为翻过一句就从头再来。
const groups=new VoiceCache<Blob>(5,30000);
const keep=new AbortController().signal;
type Arriving={chunks:BlobPart[];size:number;wake:Set<()=>void>};
const arriving=new Map<string,Arriving>();

function fetchGroup(folder:string,file:string,size:number) {
  const key=folder+file;
  return groups.get(key,keep,async signal=>{
    const state:Arriving={chunks:[],size:0,wake:new Set()};
    arriving.set(key,state);
    try{
      return await checkedVoiceFile(folder+file+".bin",file,signal,size,(chunks,bytes)=>{
        state.chunks=chunks;state.size=bytes;
        for(const look of [...state.wake])look();
      });
    }finally{if(arriving.get(key)===state)arriving.delete(key);}
  });
}

/** 这一句的内容到齐就给，不等整组下完。网站走 HTTPS，整组下完后仍会核对，对不上的不留。 */
async function clipBytes(folder:string,file:string,size:number,start:number,end:number,signal:AbortSignal):Promise<Blob> {
  let stop=()=>{};
  const whole=fetchGroup(folder,file,size).then(blob=>{
    if(blob.size!==size)throw Error("配音分组大小不符");
    return blob.slice(start,end);
  });
  const left=new Promise<never>((_,reject)=>{
    const leave=()=>reject(signal.reason);
    signal.addEventListener("abort",leave,{once:true});
    stop=()=>signal.removeEventListener("abort",leave);
  });
  const early=new Promise<Blob>(resolve=>{
    // fetchGroup 的下载在下一个微任务才开始。
    setTimeout(()=>{
      const state=arriving.get(folder+file);
      if(!state)return;
      const look=()=>{
        if(state.size<end)return;
        state.wake.delete(look);
        resolve(new Blob(state.chunks).slice(start,end));
      };
      state.wake.add(look);look();
    });
  });
  try{return await Promise.race([whole,early,left]);}
  finally{stop();whole.catch(()=>{});}
}

export function validVoiceIndex(data:VoiceIndex) {
  return data?.format===1 && Array.isArray(data.packs) && data.clips &&
    data.source==="voices" &&
    data.packs.every((p:unknown)=>Array.isArray(p) && p.length===2 && /^[a-f0-9]{24}$/.test(p[0]) &&
      Number.isSafeInteger(p[1]) && p[1]>0 && p[1]<=900_000);
}

export async function story44Clip(key:string, signal:AbortSignal, index:VoiceIndex|undefined):Promise<Blob> {
  signal.throwIfAborted();
  if(!/^[0-9a-f]{64}$/.test(key))throw Error("配音标识无效");
  const clip=index?.clips[key];
  if(!index || !Array.isArray(clip) || clip.length!==3 || !clip.every(Number.isSafeInteger))throw Error("没有对应的配音");
  const [group,start,length]=clip;
  const [file,size]=index.packs[group]??[];
  if(!/^[0-9a-f]{24}$/.test(file) || !Number.isSafeInteger(size) || size<1 || size>900_000 ||
     start<0 || length<=0 || start+length>size)throw Error("配音索引不完整");
  const folder=storyRoot+"/voices/";
  const sound=await clipBytes(folder,file,size,start,start+length,signal);
  signal.throwIfAborted();
  if(playsOggOpus())return sound.slice(0,length,"audio/ogg");
  const caf=opusCaf(new Uint8Array(await sound.arrayBuffer()));
  signal.throwIfAborted();
  return caf;
}
