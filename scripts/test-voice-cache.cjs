// Exercise the browser's exact TS cache implementation without a server or any audio files.
const assert=require("node:assert/strict");
const path=require("node:path");
const vm=require("node:vm");
const {buildSync}=require("esbuild");
const js=buildSync({entryPoints:[path.resolve(__dirname,"../src/lib/voiceCache.ts")],format:"cjs",bundle:true,write:false});
const context={module:{exports:{}},setTimeout,clearTimeout,AbortController};
vm.runInNewContext(js.outputFiles[0].text,context);
const {VoiceCache}=context.module.exports;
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
  console.log("PASS 10000 keys, bounded LRU, shared reads, cancellation, retry and stale-response isolation");
})().catch(error=>{console.error(error);process.exitCode=1});
