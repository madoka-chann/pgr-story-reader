// 私有素材在哪。Git 工作树里没有 private/，借主文件夹的，不用每个工作树各抄一份。
const fs = require("node:fs");
const path = require("node:path");
const home = path.resolve(__dirname,"..");
// 本机的位置写在 .env，样例见 .env.example。命令行里已经设了的优先。
try { process.loadEnvFile(path.join(home,".env")); } catch (error) { if (error.code !== "ENOENT") throw error; }

/** 借谁的 private/：先看 PGR_ASSET_ROOT，再看工作树的主文件夹；都没有时返回空。 */
function mainRoot(from = home) {
  if (from === home && process.env.PGR_ASSET_ROOT) return path.resolve(home,process.env.PGR_ASSET_ROOT);
  const file = path.join(from,".git");
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return undefined;
  const linked = /^gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]/.exec(fs.readFileSync(file,"utf8"));
  return linked ? path.resolve(from,linked[1]) : undefined;
}

/** private/ 里的一样东西：自己有就用自己的，没有再借主文件夹的；都没有就给自己的位置，报错时指对地方。 */
function privatePath(name,from = home) {
  const own = path.join(from,"private",name), main = fs.existsSync(own) ? undefined : mainRoot(from), borrowed = main && path.join(main,"private",name);
  return borrowed && fs.existsSync(borrowed) ? borrowed : own;
}

module.exports={mainRoot,privatePath};
