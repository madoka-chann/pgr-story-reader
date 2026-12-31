// 换了声音格式的过场视频，网址还是资源包里的 video/…，内容换成这里的。目录由 assets.lock.json 锁定。
// 另有单独取出来的中文配音，网址是 video-voices/<摘要>.m4a，记在 voices.json 里，单独锁定。
// 资源包里缺的过场记在 client-videos.json 里，也单独锁定。
const fs = require("node:fs/promises"), path = require("node:path"), {createHash} = require("node:crypto");
const {videos:lock} = require("../assets.lock.json"), {privatePath} = require("./private-path.cjs");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const empty = () => ({files:[], voices:{}, client:null, find:async()=>undefined, verify:async()=>({files:0,bytes:0})});

/** 没有安装这包资源时放资源包里的原视频。PGR_VIDEOS 指定位置，设成 off 就不用。 */
async function openVideos(directory=process.env.PGR_VIDEOS || privatePath("videos")) {
  if (directory==="off" || !lock) return empty();
  // 目录换了版本时，新的叫 index-<摘要前 12 位>.json，和旧的放在一起。
  let data, own = `index-${lock.index.slice(0,12)}.json`;
  try { data = await fs.readFile(path.join(directory,own)).catch(error=>{ if (error.code!=="ENOENT") throw error; own = "index.json"; return fs.readFile(path.join(directory,own)); }); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Videos do not match assets.lock.json; the originals are used.");
    return empty();
  }
  const {format,files} = JSON.parse(data), entries = new Map(Object.entries(files));
  if (format!==1 || ![...entries].every(([name,item])=>/^video\/[\w-]+\.mp4$/.test(name)&&/^[a-f0-9]{24}\.mp4$/.test(item.file)&&Number.isSafeInteger(item.size)))
    throw Error("Invalid video index");
  // Without this list the films still play, only their Chinese sound cannot be chosen.
  const spoken = lock.voices ? await fs.readFile(path.join(directory,"voices.json")).catch(error=>{ if (error.code==="ENOENT") return; throw error; }) : undefined, voices = {};
  if (spoken && hash(spoken)!==lock.voices) console.warn("Film voices do not match assets.lock.json; those films keep only their own sound.");
  else if (spoken) {
    const list = JSON.parse(spoken);
    if (list.format!==1 || !Object.entries(list.zh).every(([id,item])=>/^\d+$/.test(id)&&/^[a-f0-9]{24}\.m4a$/.test(item.file)&&Number.isSafeInteger(item.size))) throw Error("Invalid film voice index");
    for (const [id,item] of Object.entries(list.zh)) { voices[id] = "video-voices/"+item.file; entries.set(voices[id],item); }
  }
  // 从客户端 .usm 解密补全的过场影片、多语配音和关卡登记（缺省或摘要不符时自动降级为不加载）。
  const extraRaw = lock.client ? await fs.readFile(path.join(directory,"client-videos.json")).catch(error=>{ if (error.code==="ENOENT") return; throw error; }) : undefined;
  let client = null;
  if (extraRaw && hash(extraRaw)!==lock.client) console.warn("Client videos do not match assets.lock.json; client cutscene overlay is skipped.");
  else if (extraRaw) {
    const extra = JSON.parse(extraRaw);
    if (extra.format!==1 || !Object.entries(extra.files ?? {}).every(([name,item])=>
      /^(?:video\/[\w-]+\.mp4|video-voices\/[a-f0-9]{24}\.m4a)$/.test(name)&&/^[a-f0-9]{24}\.(?:mp4|m4a)$/.test(item.file)&&Number.isSafeInteger(item.size)))
      throw Error("Invalid client video index");
    for (const [name,item] of Object.entries(extra.files ?? {})) entries.set(name,item);
    client = {videos:extra.videos ?? {}, stages:extra.stages ?? {}};
  }
  async function find(url) {
    const item = entries.get(url);
    if (!item) return;
    const file = path.join(directory,item.file);
    if ((await fs.stat(file)).size!==item.size) throw Error("Video size mismatch: "+url);
    return {file,size:item.size,digest:path.parse(item.file).name};
  }
  async function verify() {
    let bytes = 0;
    for (const [name,item] of entries) {
      const body = await fs.readFile(path.join(directory,item.file));
      if (body.length!==item.size || !hash(body).startsWith(path.parse(item.file).name)) throw Error("Video mismatch: "+name);
      bytes += body.length;
    }
    return {files:entries.size,bytes};
  }
  return {directory, files:[own,...Object.keys(voices).length?["voices.json"]:[],...client?["client-videos.json"]:[],...[...entries.values()].map(item=>item.file)], voices, client, find, verify};
}
module.exports = {openVideos};
