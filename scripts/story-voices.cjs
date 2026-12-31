// 逐章 AI 配音和 Opus 音乐，格式见 docs/资源与接入.md。文件名就是内容的哈希，目录由 assets.lock.json 锁定。
const fs = require("node:fs/promises");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {storyVoices:lock} = require("../assets.lock.json");
const {privatePath} = require("./private-path.cjs");

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const named = /^(?:story-data\/(?:dialogue\/[a-f0-9]{24}\.json|voices\/[a-f0-9]{24}\.bin)|audio\/[a-f0-9]{24}\.ogg)$/;
const empty = () => ({chapters:{}, music:{}, find:async()=>undefined, verify:async()=>({files:0,bytes:0})});

/** 没有安装这包资源时照常阅读。PGR_STORY_VOICES 指定位置，设成 off 就不用。 */
async function openStoryVoices(directory=process.env.PGR_STORY_VOICES || privatePath("story-voices")) {
  if (directory==="off" || !lock) return empty();
  // 目录换了版本时，新的叫 index-<摘要前 12 位>.json，和旧的放在一起：还没更新的工作树照旧读 index.json。
  let data, own = `index-${lock.index.slice(0,12)}.json`;
  try { data = await fs.readFile(path.join(directory,own)).catch(error=>{ if (error.code!=="ENOENT") throw error; own = "index.json"; return fs.readFile(path.join(directory,own)); }); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Story voices do not match assets.lock.json; the chapter voices are unavailable.");
    return empty();
  }
  const index = JSON.parse(data), files = new Map(Object.entries(index.files));
  if (index.format!==1 || ![...files].every(([name,size])=>named.test("audio/"===name.slice(0,6)?name:"story-data/"+name)&&Number.isSafeInteger(size)&&size>0))
    throw Error("Invalid story voice index");
  async function find(url) {
    const name = url.replace(/^story-data\//,""), size = files.get(name);
    if (!size || !named.test(url)) return;
    const file = path.join(directory,name);
    if ((await fs.stat(file)).size!==size) throw Error("Story voice file size mismatch: "+name);
    return {file,size,digest:path.basename(name,path.extname(name))};
  }
  async function verify() {
    let bytes = 0;
    const queue = files.entries();
    await Promise.all(Array.from({length:8},async()=>{
      for (const [name,size] of queue) {
        const body = await fs.readFile(path.join(directory,name));
        if (body.length!==size || !hash(body).startsWith(path.basename(name,path.extname(name)))) throw Error("Story voice file mismatch: "+name);
        bytes += size;
      }
    }));
    return {files:files.size,bytes};
  }
  return {chapters:index.chapters, music:index.music||{}, directory, files:[own,...files.keys()], find, verify};
}
module.exports={openStoryVoices};
