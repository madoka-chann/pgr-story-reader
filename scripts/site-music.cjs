// 目录和关卡地图的背景音乐，格式见 docs/资源与接入.md，网址是 audio/<摘要>.ogg。目录由 assets.lock.json 锁定。
const fs = require("node:fs/promises"), path = require("node:path"), {createHash} = require("node:crypto");
const {siteMusic:lock} = require("../assets.lock.json"), {privatePath} = require("./private-path.cjs");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const empty = () => ({files:[], find:async()=>undefined, verify:async()=>({files:0,bytes:0})});

/** 没有安装这包资源时网站没有背景音乐，其余照常。PGR_SITE_MUSIC 指定位置，设成 off 就不用。 */
async function openSiteMusic(directory=process.env.PGR_SITE_MUSIC || privatePath("site-music")) {
  if (directory==="off" || !lock) return empty();
  let data;
  try { data = await fs.readFile(path.join(directory,"index.json")); }
  catch (error) { if (error.code==="ENOENT") return empty(); throw error; }
  if (hash(data)!==lock.index) {
    console.warn("Site music does not match assets.lock.json; the site stays silent.");
    return empty();
  }
  const {format,login,main,maps,tracks} = JSON.parse(data), entries = new Map(Object.values(tracks).map(item=>[item.file,item]));
  if (format!==1 || ![login,main,...Object.values(maps)].every(cue=>tracks[cue]) ||
      ![...entries].every(([name,item])=>/^audio\/[a-f0-9]{24}\.ogg$/.test(name)&&Number.isSafeInteger(item.size))) throw Error("Invalid site music index");
  async function find(name) {
    const item = entries.get(name);
    if (!item) return;
    const file = path.join(directory,name);
    if ((await fs.stat(file)).size!==item.size) throw Error("Site music size mismatch: "+name);
    return {file,size:item.size,digest:path.basename(name,".ogg")};
  }
  async function verify() {
    let bytes = 0;
    for (const [name,item] of entries) {
      const body = await fs.readFile(path.join(directory,name));
      if (body.length!==item.size || !hash(body).startsWith(path.basename(name,".ogg"))) throw Error("Site music mismatch: "+name);
      bytes += body.length;
    }
    return {files:entries.size,bytes};
  }
  // What the page needs: which track where, its address, and where it starts again.
  const list = {login,main,maps,tracks:Object.fromEntries(Object.entries(tracks).map(([cue,{file,loop}])=>[cue,{file,loop}]))};
  return {directory, files:["index.json",...entries.keys()], find, verify, list};
}
module.exports = {openSiteMusic};
