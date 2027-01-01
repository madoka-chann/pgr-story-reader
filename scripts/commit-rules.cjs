// 每次 git commit 由 .githooks 调用；推送和提 PR 时由 .github/workflows/check.yml 用 range 再查一遍。
// 提交信息由 commit-msg 查，推 main 之前由 pre-push 再查一遍。规矩都写在报错里。
const fs = require("node:fs"), path = require("node:path");
const {execFileSync, spawnSync} = require("node:child_process");

const git = (...args) => execFileSync("git", args, {encoding: "utf8", maxBuffer: 64 * 1024 * 1024});

const PRIVATE_DIR = /^(private|story-private|public|reports)\//;
const PRIVATE_TYPES = [
  "pem|key|pfx|p12|ppk|jks|keystore", // 凭据
  "png|jpe?g|webp|gif|avif|bmp|tiff?|tga|psd|dds|ktx2?", // 图片和贴图
  "mp3|ogg|wav|m4a|aac|flac|opus|mp4|webm|mov|mkv|avi", // 音视频
  "glb|gltf|fbx|obj|blend", // 模型
  "bin|bytes|bundle|unity3d|dll|exe|apk|zip|7z|rar|gz|tgz|tar|xz", // 解包产物、程序和压缩包
];
const PRIVATE_FILE = new RegExp(String.raw`(^|/)(\.env(?!\.example$)[^/]*|id_(rsa|dsa|ecdsa|ed25519))$|\.(${PRIVATE_TYPES.join("|")})$`, "i");
// README 里的功能演示图（用户 2027-01-01 同意放游戏画面），只有这一处例外。
const README_PICTURE = /^docs\/readme\/[a-z-]+\.webp$/;
const isPrivate = file => PRIVATE_DIR.test(file) || PRIVATE_FILE.test(file) && !README_PICTURE.test(file);
const MAX_BYTES = 1024 * 1024;
const TITLE = /^(feat|fix|refactor|perf|style|test|docs|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: (?=.*\p{Script=Han})/u;
const SIGNED = /^co-authored-by:.*(claude|anthropic|copilot|codex|openai|gemini|cursor|noreply@)|generated with .*(claude|codex|copilot|cursor)/im;
const NOTICE = /^engine\/i18n\/site-(news|updates)\.json$/;

function reject(problems) {
  console.error("\n提交被拦下：\n" + problems.map(problem => "- " + problem).join("\n") + "\n真有误判时改 scripts/commit-rules.cjs，不用 --no-verify。\n");
  process.exit(1);
}

// 只是习惯、不照做也不会出事的，提醒一句，不拦。
function remind(notes) {
  if (!notes.length) return;
  console.error("提醒（不拦）：\n" + notes.map(note => "- " + note).join("\n"));
  // 在 GitHub 上再标成黄色提示，不点开日志也看得到。
  if (process.env.GITHUB_ACTIONS) for (const note of notes) console.log("::warning::" + note.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A"));
}

// revision 为空时读暂存区，否则读那个提交里的文件。
function checkFiles(files, revision = "") {
  const problems = files.filter(isPrivate).map(file => `${file} 是资源、媒体或凭据，不能进 Git。用 git restore --staged 把它移出去。`);
  const others = files.filter(file => !isPrivate(file));
  if (!others.length) return problems;
  const input = others.map(file => revision + ":" + file + "\n").join("");
  const sizes = execFileSync("git", ["cat-file", "--batch-check=%(objectsize)"], {encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024}).trim().split("\n").map(Number);
  if (sizes.length !== others.length || sizes.some(Number.isNaN)) throw Error("没有读到全部文件的大小，检查中止。");
  others.forEach((file, index) => {
    if (sizes[index] > MAX_BYTES) problems.push(`${file} 有 ${(sizes[index] / MAX_BYTES).toFixed(1)} MB，超过 1 MB。生成物和素材放在 Git 之外。`);
  });
  return problems;
}

function checkMessage(message, files) {
  const problems = [];
  if (SIGNED.test(message)) problems.push("提交信息不加 AI 署名，删掉那一行。");
  if (files.some(file => NOTICE.test(file)) && !/^公告[:：]\s*维护者.{2,}/m.test(message))
    problems.push("改了公告或更新记录。只有维护者这次明说要发才能写，正文加一行“公告: 维护者 <日期> <原话>”；没说就把这两个文件退回去。");
  return problems;
}
// 短分支上标题随意；进 main 的要能单独读懂。格式和例子写在 CONTRIBUTING.md，test-commit-rules.cjs 会核对两边一致。
function titleNotes(message) {
  const [title, blank] = message.split("\n"), notes = [];
  if (!TITLE.test(title)) notes.push(`“${title}”不合格式。写成“类型(范围): 中文写的具体结果”，类型用 feat、fix、refactor、perf、style、test、docs、build、ci、chore、revert，范围用英文，可省略。`);
  if ([...title].length > 60) notes.push(`标题 ${[...title].length} 个字，最好不超过 60 个。原因写进正文。`);
  if (/[。.]$/.test(title)) notes.push(`“${title}”末尾不加句号。`);
  if (blank?.trim()) notes.push("标题和正文之间空一行，不然 Git 会把它们当成一句。");
  return notes;
}

/** 类型检查看的是整个文件夹。只错在别人还没提交的文件里时，提醒，不拦这次提交。 */
function checkTypes(files) {
  if (!files.some(file => /\.[cm]?tsx?$|(^|\/)tsconfig[^/]*\.json$/.test(file))) return [];
  const root = path.resolve(__dirname, "..");
  let tsc;
  try { tsc = require.resolve("typescript/bin/tsc", {paths: [root]}); }
  catch { remind(["这里没装 typescript，类型没查。先 npm install。"]); return []; }
  // 上次的结果放在 .git 里，下次只查变了的。
  const cache = path.resolve(git("rev-parse", "--git-dir").trim(), "tsc-commit.tsbuildinfo");
  const result = spawnSync(process.execPath, [tsc, "--noEmit", "--incremental", "--tsBuildInfoFile", cache, "--pretty", "false"], {cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024});
  if (result.status === 0) return [];
  const errors = (result.stdout ?? "").split("\n").filter(line => /error TS\d+/.test(line)).map(line => line.trim());
  if (!errors.length) return ["类型检查没跑成：" + (result.error?.message || result.stderr || result.stdout || "没有输出").trim()];
  const loose = new Set([...git("diff", "--name-only", "-z").split("\0"), ...git("ls-files", "-z", "--others", "--exclude-standard").split("\0")]);
  const mine = errors.filter(line => !loose.has(line.split("(")[0]));
  if (!mine.length) remind(["类型错误只在没提交的文件里：" + errors[0]]);
  return mine.slice(0, 10).map(line => "类型不对：" + line).concat(mine.length > 10 ? [`还有 ${mine.length - 10} 处，用 npm run check:types 看`] : []);
}
/** 仓库规矩，按这次要提交的内容查。 */
function checkRepo() {
  const rules = path.join(__dirname, "repo-rules.cjs");
  const {status, stdout, stderr, error} = spawnSync(process.execPath, [rules, "--staged"], {encoding: "utf8"});
  if (status === 0) { process.stderr.write(stderr); return []; }
  return [(stderr || stdout || error?.message || "仓库规矩没跑成").trim()];
}
/** 素材、密钥和私人信息，按这次要提交的内容查。 */
function checkLeaks() {
  const script = path.join(__dirname, "check-leaks.cjs");
  const {status, stderr, error} = spawnSync(process.execPath, [script, "--staged"], {encoding: "utf8"});
  if (status === 0) { process.stderr.write(stderr); return []; }
  return [(stderr || error?.message || "没查成有没有素材、密钥和私人信息").trim()];
}
// 有 repo-rules.cjs 之后的提交才查信息和直线历史，以前的不补查。
const since = (commit, file) => spawnSync("git", ["cat-file", "-e", `${commit}^:${file}`]).status === 0;
const changedIn = commit => git("diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-z", "--diff-filter=ACMR", commit).split("\0").filter(Boolean);

// 没开本机检查的人也绕不过：逐个查 base 之后的提交。规则出现之前的旧提交不补查。
function checkRange(base, onMain, fromFork = false) {
  // 新仓库的第一次推送没有上一个提交，从头查。
  const range = /^0+$/.test(base) ? "HEAD" : base + "..HEAD";
  const commits = git("rev-list", "--reverse", "--no-merges", range).split("\n").filter(Boolean);
  const problems = [], notes = [];
  if (onMain) for (const commit of git("rev-list", "--merges", range).split("\n").filter(Boolean)) if (since(commit, "scripts/repo-rules.cjs")) notes.push(`${commit.slice(0, 7)}：main 保持直线历史，不放合并提交。在分支上整理好，再 git merge --ff-only。`);
  let checked = 0;
  for (const commit of commits) {
    if (!since(commit, "scripts/commit-rules.cjs")) continue;
    checked += 1;
    const changed = changedIn(commit);
    if (since(commit, "scripts/repo-rules.cjs")) {
      const message = git("log", "-1", "--format=%B", commit), named = line => commit.slice(0, 7) + "：" + line;
      const signed = fromFork && SIGNED.test(message);
      // 外人的 PR 合并时压成一个提交，署名到那时删，不让他们回头改历史。
      if (signed) notes.push(named("带了 AI 署名，合并时从提交正文里删掉。"));
      problems.push(...checkMessage(signed ? message.split("\n").filter(line => !SIGNED.test(line)).join("\n") : message, changed).map(named));
      if (onMain) notes.push(...titleNotes(message).map(named));
    }
    problems.push(...checkFiles(changed, commit).map(problem => commit.slice(0, 7) + "：" + problem));
  }
  // 再看一眼最终的全部文件，旧提交或合并带进来的素材也能发现。
  const tracked = git("ls-tree", "-r", "--name-only", "-z", "HEAD").split("\0").filter(Boolean);
  problems.push(...tracked.filter(isPrivate).map(file => file + " 是资源、媒体或凭据，不能留在仓库里。"));
  remind(notes);
  if (problems.length) reject(problems);
  console.log(`PASS 提交规则：查了 ${checked} 个提交和 ${tracked.length} 个文件，跳过 ${commits.length - checked} 个规则出现之前的提交`);
}

// PR 标题就是合并后的提交标题。外人可以写英文，所以只差中文时另说一句。
function prNotes(title) {
  const notes = titleNotes(title);
  if (!TITLE.test(title) && TITLE.test(title + "中")) notes[0] = `“${title}”是英文，合并时由维护者改成中文。`;
  return notes;
}

const [mode, argument, ...rest] = process.argv.slice(2);
if (mode === "pre-commit") {
  const files = git("diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR").split("\0").filter(Boolean);
  const problems = checkFiles(files);
  if (problems.length) reject(problems);
  const broken = [...checkLeaks(), ...checkRepo(), ...checkTypes(files)];
  if (broken.length) reject(broken);
  // 界面有没有另画按钮、写死颜色和圆角：只提醒。出了错也写出来，不当成没事。
  const at = revision => file => spawnSync("git", ["show", revision + ":" + file], {encoding: "utf8", maxBuffer: 64 * 1024 * 1024}).stdout ?? "";
  try { process.stderr.write(require("./ui-check.cjs").notes(files, at("HEAD"), at(""))); }
  catch (error) { console.error("提醒：界面规矩这次没查成。" + error.message); }
  try { const tests = require("./changed-tests.cjs").testsFor(files); if (tests.length) console.error("这次改动该跑的检查：" + tests.join("，")); }
  catch (error) { console.error("没列出该跑的检查。" + error.message); }
} else if (mode === "commit-msg" && argument) {
  const message = fs.readFileSync(argument, "utf8").replace(/^#.*\n?/gm, "").trim(), branch = spawnSync("git", ["symbolic-ref", "--short", "-q", "HEAD"], {encoding: "utf8"}).stdout.trim();
  // 新仓库的第一个提交是把现成的文件放进来，不算发公告。
  const first = spawnSync("git", ["rev-parse", "-q", "--verify", "HEAD"]).status !== 0;
  const problems = checkMessage(message, first ? [] : git("diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR").split("\0").filter(Boolean));
  if (problems.length) reject(problems);
  if (branch === "main") remind(titleNotes(message));
} else if (mode === "pre-push") {
  // 每行是：本地分支 本地提交 远端分支 远端提交。只查要推上 main 的。
  for (const line of fs.readFileSync(0, "utf8").split("\n").filter(Boolean)) {
    const [, local, remote, had] = line.split(" ");
    // 推上去谁都能看到，推之前把要推的每个提交再查一遍。
    if (!/^0+$/.test(local)) {
      const { status, stderr, error } = spawnSync(process.execPath, [path.join(__dirname, "check-leaks.cjs"), "--range", had], { encoding: "utf8" });
      if (status !== 0) reject([(stderr || error?.message || "没查成有没有素材、密钥和私人信息").trim()]);
    }
    if (remote === "refs/heads/main" && !/^0+$/.test(had)) checkRange(had, true);
  }
} else if (mode === "range" && argument) {
  checkRange(argument, rest.includes("--main"), rest.includes("--fork"));
} else if (mode === "title" && argument) {
  const notes = prNotes(argument);
  remind(notes);
  if (!notes.length) console.log("PASS PR 标题合格式");
} else {
  throw Error("Usage: commit-rules.cjs pre-commit | commit-msg <file> | pre-push | range <base> [--main | --fork] | title <PR 标题>");
}
