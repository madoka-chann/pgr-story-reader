// 仓库里不放游戏文字。自己有合法来源的，放进 private/text/，同名文件会在构建时顶替仓库里的空表：
//   story44Stage.json  第 44 章舞台上的题字，格式和 src/data/story44Stage.json 一样
//   names.json         游戏里短名字的译文，{"中文":{"tw":"","ja":"","ko":"","en":""}}
"use strict";
const fs=require("node:fs"),path=require("node:path"),{privatePath}=require("./private-path.cjs");
const own=name=>{const file=path.join(privatePath("text"),name);return fs.existsSync(file)?file:undefined;};
/** 给 esbuild：src/data 里的表有自己的一份就读那份。 */
const plugin={name:"own-text",setup(build){
  build.onLoad({filter:/[\\/]src[\\/]data[\\/]story44Stage\.json$/},args=>({contents:fs.readFileSync(own(path.basename(args.path))??args.path,"utf8"),loader:"json"}));
}};
module.exports={own,plugin};
