type Flight<T> = {controller:AbortController; readers:number; result:Promise<T>};

/** Share one in-flight fetch. Dropping the last subscriber aborts only that transfer.
 * Completed entries alone count towards the LRU. A failed/aborted load is never cached. */
export class VoiceCache<T> {
  private readonly ready=new Map<string,T>();
  private readonly flights=new Map<string,Flight<T>>();
  constructor(private readonly capacity:number, private readonly patience=12000) {}
  get(key:string, signal:AbortSignal, load:(signal:AbortSignal)=>Promise<T>):Promise<T> {
    if(signal.aborted)return Promise.reject(signal.reason);
    const saved=this.ready.get(key);
    if(saved!==undefined){
      this.ready.delete(key);this.ready.set(key,saved);
      return Promise.resolve(saved);
    }
    const current=this.flights.get(key) ?? this.open(key,load);
    current.readers++;
    return new Promise<T>((resolve,reject)=>{
      const cancel=()=>{
        if(--current.readers===0 && this.flights.get(key)===current){
          this.flights.delete(key);
          current.controller.abort();
        }
        reject(signal.reason);
      };
      signal.addEventListener("abort",cancel,{once:true});
      current.result.then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
    });
  }
  private open(key:string, load:(signal:AbortSignal)=>Promise<T>){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),this.patience);
    const result=Promise.resolve().then(()=>{
      controller.signal.throwIfAborted();
      return load(controller.signal);
    }).then(data=>{
      controller.signal.throwIfAborted();
      this.ready.set(key,data);
      if(this.ready.size>this.capacity)this.ready.delete(this.ready.keys().next().value!);
      return data;
    }).finally(()=>{
      clearTimeout(timer);
      if(this.flights.get(key)?.controller===controller)this.flights.delete(key);
    });
    const flight={controller,readers:0,result};
    this.flights.set(key,flight);
    return flight;
  }
}

/** arrived 每收到一段就拿到目前为止的全部内容，这时整个文件还没有核对完。 */
export async function checkedVoiceFile(url:string, hash:string, signal:AbortSignal, limit:number, arrived?:(chunks:BlobPart[],size:number)=>void) {
  if(!/^[a-f0-9]{24}$/.test(hash))throw Error("配音资源标识无效");
  if(!globalThis.crypto?.subtle)throw Error("请通过安全连接读取配音资源");
  const response=await fetch(url,{signal});
  if(!response.ok || !response.body || Number(response.headers.get("content-length"))>limit)
    throw Error("配音资源载入失败");
  const source=response.body.getReader();
  const chunks:BlobPart[]=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await source.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){await source.cancel();throw Error("配音资源超出范围");}
      chunks.push(value);
      arrived?.(chunks,size);
    }
  }finally{source.releaseLock();}
  const bytes=new Blob(chunks);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",await bytes.arrayBuffer()));
  signal.throwIfAborted();
  const name=Array.from(digest.subarray(0,12),v=>v.toString(16).padStart(2,"0")).join("");
  if(name!==hash)throw Error("配音资源校验失败");
  return bytes;
}
