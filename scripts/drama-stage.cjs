// 新版剧情（v14）的完整演出：转换好的剧情，加上动态立绘、图片和声音。格式见 docs/资源与接入.md。
// 文件名就是内容的哈希，目录由 assets.lock.json 锁定。
"use strict";
const fs = require("node:fs/promises"), path = require("node:path"), {createHash} = require("node:crypto");
const {dramaStage:lock} = require("../assets.lock.json"), {privatePath} = require("./private-path.cjs");

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const named = /^[a-f0-9]{24}\.(webp|ogg|gz|mp4|m4a)$/;
const empty = () => ({version:"", scenes:{}, scene:async()=>undefined, find:async()=>undefined, verify:async()=>({scenes:0,files:0,bytes:0})});

/** 没有安装这包资源时，这些章节照旧只有文字、背景和特效。PGR_DRAMA_STAGE 指定位置，设成 off 就不用。 */
async function openDramaStage(directory=process.env.PGR_DRAMA_STAGE || (lock && privatePath("drama-stage/"+lock.version))) {
  if (!directory || directory==="off" || !lock) return empty();
  let data;
  try { data = await fs.readFile(path.join(directory,"index.json")); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Drama stage does not match assets.lock.json; its chapters keep the basic stage.");
    return empty();
  }
  const index = JSON.parse(data), files = new Map(Object.entries(index.files));
  if (index.format!==1 || ![...files,...Object.values(index.scenes).map(row=>[row.file,row.size])].every(([name,size])=>named.test(name)&&Number.isSafeInteger(size)&&size>0))
    throw Error("Invalid drama stage index");
  async function read(name,size) {
    const body = await fs.readFile(path.join(directory,"files",name));
    if (body.length!==size || !hash(body).startsWith(name.slice(0,24))) throw Error("Drama stage file mismatch: "+name);
    return body;
  }
  /** 只替换当初转换用的那一份原稿；发布包换了内容，就先用发布包的。 */
  async function scene(id,source) {
    const row = Object.hasOwn(index.scenes,id) && index.scenes[id];
    return row && row.source===source ? read(row.file,row.size) : undefined;
  }
  async function find(url) {
    const name = /^drama-stage\/(.+)$/.exec(url)?.[1], size = name && files.get(name);
    if (!size) return;
    const file = path.join(directory,"files",name);
    if ((await fs.stat(file)).size!==size) throw Error("Drama stage file size mismatch: "+name);
    return {file,size,digest:name.slice(0,24),gzip:name.endsWith(".gz")};
  }
  async function verify() {
    let bytes = 0;
    const rows = [...files,...Object.values(index.scenes).map(row=>[row.file,row.size])], queue = rows.values();
    await Promise.all(Array.from({length:8},async()=>{ for (const [name,size] of queue) { await read(name,size); bytes += size; } }));
    return {scenes:Object.keys(index.scenes).length,files:files.size,bytes};
  }
  return {version:lock.index, scenes:index.scenes, directory, files:["index.json",...[...files.keys(),...Object.values(index.scenes).map(row=>row.file)].map(name=>"files/"+name)], scene, find, verify};
}
module.exports={openDramaStage};
