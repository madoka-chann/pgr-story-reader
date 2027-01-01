// 阅读指南“五种读法”的演示短片，网址是 guide/<摘要>.mp4。目录由 assets.lock.json 锁定。录法在素材那边的 tools/guide-clips。
const fs = require("node:fs/promises"), path = require("node:path"), {createHash} = require("node:crypto");
const {guideClips:lock} = require("../assets.lock.json"), {privatePath} = require("./private-path.cjs");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const empty = () => ({files:[], find:async()=>undefined, verify:async()=>({files:0,bytes:0})});

/** 没有安装这包资源时，那一步只有文字。PGR_GUIDE_CLIPS 指定位置，设成 off 就不用。 */
async function openGuideClips(directory=process.env.PGR_GUIDE_CLIPS || privatePath("guide-clips")) {
  if (directory==="off" || !lock) return empty();
  let data;
  try { data = await fs.readFile(path.join(directory,"index.json")); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Guide clips do not match assets.lock.json; the guide has words only.");
    return empty();
  }
  // clips：语言 → wide 或 phone → 读法 → 文件。files：文件 → 大小。
  const {format,clips,files} = JSON.parse(data.toString()), entries = new Map(Object.entries(files));
  const named = Object.values(clips).flatMap(shapes=>Object.values(shapes).flatMap(Object.values));
  if (format!==1 || !named.every(name=>entries.has(name)) || ![...entries].every(([name,size])=>/^guide\/[a-f0-9]{24}\.mp4$/.test(name)&&Number.isSafeInteger(size))) throw Error("Invalid guide clip index");
  async function find(name) {
    const size = entries.get(name);
    if (size===undefined) return;
    const file = path.join(directory,name);
    if ((await fs.stat(file)).size!==size) throw Error("Guide clip size mismatch: "+name);
    return {file,size,digest:path.basename(name,".mp4")};
  }
  async function verify() {
    let bytes = 0;
    for (const [name,size] of entries) {
      const body = await fs.readFile(path.join(directory,name));
      if (body.length!==size || !hash(body).startsWith(path.basename(name,".mp4"))) throw Error("Guide clip mismatch: "+name);
      bytes += body.length;
    }
    return {files:entries.size,bytes};
  }
  return {directory, files:["index.json",...entries.keys()], find, verify, list:clips};
}
module.exports = {openGuideClips};
