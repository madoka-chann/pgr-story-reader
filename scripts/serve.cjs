const path = require("node:path");
const fs = require("node:fs/promises");
const {parseArgs} = require("node:util");
const {openRelease} = require("./site-server.cjs");
const {findRelease} = require("./release.cjs");
const {buildSample} = require("./sample-release.cjs");
const {buildReader} = require("./assemble.cjs");

async function main() {
  const {values} = parseArgs({options:{
    release:{type:"string"}, port:{type:"string",default:"8788"},
    dev:{type:"boolean"}, check:{type:"boolean"}, build:{type:"boolean"}, sample:{type:"boolean"}
  }});
  if (values.sample && values.release) throw Error("--sample 和 --release 只能写一个");
  // 指定了位置却找不到，照样报错；什么都没指定又没有正式素材，才用示例。
  const real = values.sample ? undefined : findRelease(values.release), sample = !real;
  const directory = real ?? buildSample();
  if (sample) console.log(values.sample ? "使用示例章。" : "没有找到正式素材，改用示例章。怎么接入自己的素材见 README.md。");
  if (values.check && !sample) require('./story-asset-lock.cjs').check(require('../assets.lock.json'));
  const dist = path.resolve(__dirname,"../dist/reader");
  let reader;
  if (values.dev || values.build || values.check) reader = await buildReader();
  else reader = {js:await fs.readFile(path.join(dist,"reader.js")),css:await fs.readFile(path.join(dist,"reader.css"))};
  const release = await openRelease(directory,reader,{dev:Boolean(values.dev),placeholders:true});
  if (values.build) {
    await fs.mkdir(dist,{recursive:true});
    await Promise.all(["js","css"].map(ext=>fs.writeFile(path.join(dist,"reader."+ext),reader[ext])));
    console.log("Build",release.version,release.books,"books",release.movies,"movies");
    return;
  }
  if (values.check) {
    console.log(JSON.stringify(await release.verify()));
    return;
  }
  const port = Number(values.port);
  if (!Number.isInteger(port)||port<1024||port>65535) throw Error("Invalid port");
  const server = release.server();
  server.on("error",error=>{console.error(error.message);process.exitCode=1});
  server.listen(port,"127.0.0.1",()=>console.log("剧情阅读器 "+release.version+" http://127.0.0.1:"+port+"/ ("+release.movies+" movies)"));
  for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>{
    server.close();
    server.closeAllConnections();
  });
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
