import { storyRoot } from "./storyReader";
import { checkedVoiceFile, Refused, steady, VoiceCache } from "./voiceCache";
import { opusCaf, playsOggOpus } from "./opusCaf";

export type VoiceIndex = {
  format: 1;
  source: "voices";
  packs: [string, number][];
  clips: Record<string, [number, number, number]>;
};
// 一组约 280 KB，装着相邻的十来句。线路慢时也等它下完，不因为翻过一句就从头再来。
const groups=new VoiceCache<Blob>(5,30000);
// 游戏原声一句一个文件，中间大小约 37 KB。要比提前加载的句数多，不然还没念就被挤掉。
const originals=new VoiceCache<Blob>(20,30000);
const keep=new AbortController().signal;
type Arriving={chunks:BlobPart[];size:number;wake:Set<()=>void>};
const arriving=new Map<string,Arriving>();

function fetchGroup(folder:string,file:string,size:number) {
  const key=folder+file;
  return groups.get(key,keep,async signal=>{
    const state:Arriving={chunks:[],size:0,wake:new Set()};
    arriving.set(key,state);
    try{
      return await steady(signal,(signal,alive)=>checkedVoiceFile(folder+file+".bin",file,signal,size,(chunks,bytes)=>{
        alive();
        state.chunks=chunks;state.size=bytes;
        for(const look of [...state.wake])look();
      }));
    }finally{if(arriving.get(key)===state)arriving.delete(key);}
  });
}

/** 不想等了就走，下载照样下完，留给后面用。 */
function orLeave<T>(signal:AbortSignal,...loading:Promise<T>[]):Promise<T> {
  let stop=()=>{};
  const left=new Promise<never>((_,reject)=>{
    const leave=()=>reject(signal.reason);
    signal.addEventListener("abort",leave,{once:true});
    stop=()=>signal.removeEventListener("abort",leave);
  });
  return Promise.race([...loading,left]).finally(stop);
}

/** 这一句的内容到齐就给，不等整组下完。网站走 HTTPS，整组下完后仍会核对，对不上的不留。 */
async function clipBytes(folder:string,file:string,size:number,start:number,end:number,signal:AbortSignal):Promise<Blob> {
  const whole=fetchGroup(folder,file,size).then(blob=>{
    if(blob.size!==size)throw Error("配音分组大小不符");
    return blob.slice(start,end);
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
  whole.catch(()=>{});
  return orLeave(signal,whole,early);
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

/** 手机浏览器不理会 preload="auto"，交给播放器的话，轮到这一句才开始下载。所以自己下好再给它。 */
async function originalClip(url:string, signal:AbortSignal):Promise<Blob> {
  signal.throwIfAborted();
  const whole=originals.get(url,keep,signal=>steady(signal,async(signal,alive)=>{
    const response=await fetch(url,{signal});
    if(response.status>=400 && response.status<500)throw new Refused("配音资源载入失败");
    if(!response.ok || !response.body)throw Error("配音资源载入失败");
    const source=response.body.getReader(),chunks:BlobPart[]=[];
    for(;;){
      const {done,value}=await source.read();
      if(done)break;
      alive();chunks.push(value);
    }
    return new Blob(chunks,{type:response.headers.get("content-type") ?? ""});
  }));
  whole.catch(()=>{});
  return orLeave(signal,whole);
}

const spoken=/^\/story-data\/media\/([0-9a-f]{64})\.wav$/;
/** mediaUrl 给的网址是逐章配音时，返回它的编号；游戏原声返回空。 */
export const voiceKey=(url:string)=>spoken.exec(url)?.[1];

/** 一句录音，不管是逐章配音还是游戏原声。 */
export function lineClip(url:string, signal:AbortSignal, index:VoiceIndex|undefined) {
  const key=voiceKey(url);
  return key?story44Clip(key,signal,index):originalClip(url,signal);
}

/** 只下好放着，不切出这一句，也不给旧 iPhone 换外壳：每翻一句都会把后面十几句过一遍。 */
export function prepareClip(url:string, signal:AbortSignal, index:VoiceIndex|undefined):Promise<unknown> {
  const key=voiceKey(url);
  if(!key)return originalClip(url,signal);
  const [file,size]=index?.packs[index.clips[key]?.[0]]??[];
  if(!file || !size)return Promise.resolve();
  const whole=fetchGroup(storyRoot+"/voices/",file,size);
  whole.catch(()=>{});
  return orLeave(signal,whole);
}

/** 念完要几秒。配音是 48k 固定码率，按大小就能算。 */
export const clipSeconds=(key:string, index:VoiceIndex|undefined)=>(index?.clips[key]?.[2] ?? 0)/6000;
