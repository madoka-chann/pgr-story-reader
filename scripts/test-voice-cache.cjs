// Exercise the browser's exact TS cache implementation without a server or any audio files.
const assert=require("node:assert/strict");
const path=require("node:path");
const vm=require("node:vm");
const {buildSync}=require("esbuild");
const js=buildSync({entryPoints:[path.resolve(__dirname,"../src/lib/voiceCache.ts")],format:"cjs",bundle:true,write:false});
const context={module:{exports:{}},setTimeout,clearTimeout,AbortController};
vm.runInNewContext(js.outputFiles[0].text,context);
const {VoiceCache,steady,Refused}=context.module.exports;
const fresh=()=>new AbortController();
const settle=()=>new Promise(r=>setImmediate(r));

(async()=>{
  const cache=new VoiceCache(5);
  let complete,signal,opens=0;
  const load=s=>{signal=s;opens++;return new Promise(r=>{complete=r});};
  const a=fresh(),b=fresh();
  const first=cache.get("A",a.signal,load),second=cache.get("A",b.signal,load);
  await settle();assert.equal(opens,1);
  a.abort();await assert.rejects(first,{name:"AbortError"});assert(!signal.aborted);
  complete(1);assert.equal(await second,1);
  assert.equal(await cache.get("A",fresh().signal,load),1);assert.equal(opens,1);

  const c=fresh(),third=cache.get("B",c.signal,load);
  await settle();
  const old=complete;
  c.abort();await assert.rejects(third,{name:"AbortError"});assert(signal.aborted);
  assert.equal(await cache.get("B",fresh().signal,async()=>2),2);
  old(0);await settle();
  assert.equal(await cache.get("B",fresh().signal,async()=>0),2,"a late subscriber may not poison the retry");
  await assert.rejects(cache.get("failed",fresh().signal,async()=>{throw Error("bad")}),/bad/);
  assert.equal(await cache.get("failed",fresh().signal,async()=>3),3);
  let fetches=0;
  const get=key=>cache.get(key,fresh().signal,async()=>++fetches);
  for(let i=0;i<10000;i++)await get(String(i));
  assert.equal(fetches,10000);
  for(const id of [9995,9996,9997,9998,9999])await get(String(id));
  assert.equal(fetches,10000);
  await get("9995");await get("0");await get("9995");assert.equal(fetches,10001);
  await get("9996");assert.equal(fetches,10002);
  // 断在半路的请求丢掉重来；一直有内容进来的不打断；没有这个文件就不再问；读者走了也不再问。
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),hang=s=>new Promise((_,no)=>s.addEventListener("abort",()=>no(Error("cut")),{once:true}));
  let tries=0;
  assert.equal(await steady(fresh().signal,s=>++tries<2?hang(s):Promise.resolve(7),[30,30,30]),7);assert.equal(tries,2);
  tries=0;assert.equal(await steady(fresh().signal,async(s,alive)=>{tries++;for(let i=0;i<8;i++){await wait(25);assert(!s.aborted);alive();}return 8;},[150,150]),8);assert.equal(tries,1);
  tries=0;await assert.rejects(steady(fresh().signal,async()=>{tries++;throw new Refused("404");},[30,30]),/404/);assert.equal(tries,1);
  tries=0;await assert.rejects(steady(fresh().signal,s=>{tries++;return hang(s);},[20,20]),/cut/);assert.equal(tries,2);
  tries=0;const gone=fresh(),going=steady(gone.signal,s=>{tries++;return hang(s);},[5000]);gone.abort();await assert.rejects(going,{name:"AbortError"});assert.equal(tries,1);
  console.log("PASS 10000 keys, bounded LRU, shared reads, cancellation, retry, stalled downloads and stale-response isolation");
})().catch(error=>{console.error(error);process.exitCode=1});
