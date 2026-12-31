// 正式网站才用：把组装好的脚本和样式去掉空白和注释，并打包离线用的 worker。本机开发和客户端不经过这里。
"use strict";
const path = require("node:path");

/** 文件名由内容决定，所以在取名之前压。普通脚本顶层的名字别的脚本要用，esbuild 不改它们。 */
function compact(name,body) {
  // 纯数据别处按 JSON 读，阅读器自己已经压过。
  if (body.toString("latin1",0,40).startsWith("window.PGR")) return body;
  const loader = path.extname(name).slice(1);
  return Buffer.from(require("esbuild").transformSync(body.toString("utf8"),{
    loader, minify:true, legalComments:"none", target:"es2022", charset:"utf8"
  }).code);
}

async function buildWorker({version,assets,shell}) {
  const {outputFiles:[file]} = await require("esbuild").build({
    entryPoints:[path.resolve(__dirname,"../engine/runtime/site-worker.mjs")], bundle:true, minify:true, write:false,
    platform:"browser", format:"iife", target:"es2022", legalComments:"none",
    define:{"process.env.NODE_ENV":'"production"',SITE_VERSION:JSON.stringify(version),SITE_ASSETS:JSON.stringify(assets),SITE_SHELL:JSON.stringify(shell)}
  });
  return Buffer.from(file.contents);
}
module.exports = {compact,buildWorker};
