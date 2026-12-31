// 剧情台词的日文、英文原声，资源包里缺的几句中文，和影片的英文声音，格式见 docs/资源与接入.md。
// 网址是 voice-languages/<摘要>.m4a。目录由 assets.lock.json 锁定。
const fs = require("node:fs/promises"), path = require("node:path"), {createHash} = require("node:crypto");
const {voiceLanguages:lock} = require("../assets.lock.json"), {privatePath} = require("./private-path.cjs");
const hash = bytes => createHash("sha256").update(bytes).digest("hex"), prefix = "voice-languages/";
const empty = () => ({files:[], voices:{}, films:{}, battle:{bindings:{},stages:[]}, find:async()=>undefined, verify:async()=>({files:0,bytes:0})});

/** 没有安装这包资源时只有中文，其余照常。PGR_VOICE_LANGUAGES 指定位置，设成 off 就不用。 */
async function openVoiceLanguages(directory=process.env.PGR_VOICE_LANGUAGES || privatePath("voice-languages")) {
  if (directory==="off" || !lock) return empty();
  let data;
  try { data = await fs.readFile(path.join(directory,"index.json")); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Voice languages do not match assets.lock.json; the story speaks Chinese only.");
    return empty();
  }
  const {format,voices,films,files,battle} = JSON.parse(data), sizes = new Map(Object.entries(files)), url = name => prefix+name+".m4a";
  const has = name => sizes.has("voices/"+name+".m4a");
  if (format!==1 || ![...sizes].every(([name,size])=>/^voices\/[a-f0-9]{24}\.m4a$/.test(name)&&Number.isSafeInteger(size)&&size>0) ||
      !Object.entries(voices).every(([id,clips])=>/^\d+$/.test(id)&&Object.entries(clips).every(([lang,[name,ms]])=>/^(?:zh|ja|en)$/.test(lang)&&has(name)&&ms>0)) ||
      !Object.values(films.en).every(has)) throw Error("Invalid voice language index");
  async function find(address) {
    const name = address.startsWith(prefix) && "voices/"+address.slice(prefix.length), size = name && sizes.get(name);
    if (!size) return;
    const file = path.join(directory,name);
    if ((await fs.stat(file)).size!==size) throw Error("Voice language size mismatch: "+name);
    return {file,size,digest:path.basename(name,".m4a")};
  }
  async function verify() {
    let bytes = 0;
    const queue = sizes.entries();
    await Promise.all(Array.from({length:8},async()=>{
      for (const [name,size] of queue) {
        const body = await fs.readFile(path.join(directory,name));
        if (body.length!==size || !hash(body).startsWith(path.basename(name,".m4a"))) throw Error("Voice language file mismatch: "+name);
        bytes += size;
      }
    }));
    return {files:sizes.size,bytes};
  }
  const clip = ([name,ms]) => ({file:url(name),ms});
  return {directory, files:["index.json",...sizes.keys()], find, verify,
    battle:battle || {bindings:{},stages:[]},
    voices:Object.fromEntries(Object.entries(voices).map(([id,clips])=>[id,Object.fromEntries(Object.entries(clips).map(([lang,item])=>[lang,clip(item)]))])),
    films:Object.fromEntries(Object.entries(films.en).map(([id,name])=>[id,url(name)]))};
}
module.exports = {openVoiceLanguages};
