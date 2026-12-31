const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const lock = require("../assets.lock.json");
const {mainRoot} = require("./private-path.cjs");
const root = path.resolve(__dirname,"..");

/** 正式素材包的文件夹。没有指定位置、也没有找到时返回空；指定了却没有，或者版本对不上，就报错。 */
function findRelease(explicit) {
  const lockedDirectory = lock.releasePath ? path.resolve(root, lock.releasePath) : undefined;
  if (lockedDirectory) {
    const relative = path.relative(path.join(root, "private"), lockedDirectory);
    if (!relative || relative.startsWith(".."+path.sep) || relative === ".." || path.isAbsolute(relative)) {
      throw Error("Locked release must be inside private/");
    }
  }
  const borrowed = mainRoot(root);
  const candidates = explicit || process.env.PGR_RELEASE
    ? [explicit || process.env.PGR_RELEASE]
    : [lockedDirectory, path.join(root,"private/release"),
       ...borrowed ? [lock.releasePath, "private/release"].filter(Boolean).map(own=>path.resolve(borrowed,own)) : []].filter(Boolean);
  const release = candidates.map(candidate=>path.resolve(candidate))
    .find(candidate=>fs.existsSync(path.join(candidate,"sha256.json")));
  if (!release) {
    if (explicit || process.env.PGR_RELEASE) throw Error("PGR_RELEASE 或 --release 指的文件夹里没有素材包："+candidates[0]);
    return undefined;
  }
  for (const [name,expected] of Object.entries(lock.manifests)) {
    const actual = createHash("sha256").update(fs.readFileSync(path.join(release,name))).digest("hex");
    if (actual !== expected) throw Error("素材包和 assets.lock.json 对不上: "+name);
  }
  return release;
}

/** 只能用正式素材的检查用这个，没有就停下。 */
function resolveRelease(explicit) {
  const release = findRelease(explicit);
  if (!release) throw Error("这一步要用正式素材包，仓库里没有。不带素材能跑的检查：npm run check");
  return release;
}

module.exports={findRelease,resolveRelease};
