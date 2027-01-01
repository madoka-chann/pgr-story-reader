// 在临时仓库里用真实的 git commit 验证提交规则：普通文件能提交，素材、凭据和大文件被拦下。
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const {findPackageJSON} = require("node:module");

const project = path.resolve(__dirname, "..");
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "commit-rules-"));
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
const git = (...args) => spawnSync("git", args, {cwd: repo, env, encoding: "utf8"});
const write = (name, text) => {
  fs.mkdirSync(path.dirname(path.join(repo, name)), {recursive: true});
  fs.writeFileSync(path.join(repo, name), text);
};
const commits = () => Number(git("rev-list", "--count", "HEAD").stdout || 0);
function attempt(label, files, message, expected) {
  for (const [name, text] of Object.entries(files)) write(name, text);
  assert.equal(git("add", "-f", ...Object.keys(files)).status, 0, label);
  const before = commits();
  const result = git("commit", "-m", message);
  const output = result.stdout + result.stderr;
  if (expected === true) assert.equal(result.status, 0, label + "\n" + output);
  else {
    assert.notEqual(result.status, 0, label + " 本应被拦下");
    assert.match(output, expected, label);
    git("reset", "-q", "HEAD", "--", ".");
  }
  assert.equal(commits() - before, expected === true ? 1 : 0, label);
}

try {
  git("init", "-q", "-b", "work");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.invalid");
  git("config", "core.autocrlf", "false");
  for (const name of [".githooks/pre-commit", ".githooks/commit-msg", ".githooks/pre-push", "scripts/commit-rules.cjs", "scripts/check-leaks.cjs", "scripts/repo-rules.cjs", "scripts/ui-check.cjs", "scripts/ui-rules.cjs", "engine/runtime/ui-lab-components.mjs"])
    write(name, fs.readFileSync(path.join(project, name), "utf8").replaceAll("\r\n", "\n"));
  for (const name of fs.readdirSync(path.join(repo, ".githooks"))) fs.chmodSync(path.join(repo, ".githooks", name), 0o755);
  // 用真的 typescript，只是从这个项目里借。
  write("tsconfig.json", JSON.stringify({compilerOptions: {strict: true, noEmit: true, types: []}, include: ["src/*.ts"]}));
  write(".gitignore", "node_modules/\n");
  write("node_modules/typescript/bin/tsc", `require(${JSON.stringify(require.resolve("typescript/bin/tsc", {paths: [project]}))});`);
  for (const name of ["@secretlint/core", "@secretlint/secretlint-rule-preset-recommend"]) {
    write(`node_modules/${name}/package.json`, '{"type":"module","main":"index.js"}');
    write(`node_modules/${name}/index.js`, `export * from ${JSON.stringify(pathToFileURL(findPackageJSON(name, __filename).replace(/package\.json$/, JSON.parse(fs.readFileSync(findPackageJSON(name, __filename), "utf8")).main)).href)};`);
  }
  git("add", "-A");
  assert.equal(git("commit", "-q", "-m", "初始内容").status, 0);
  git("config", "core.hooksPath", ".githooks");

  const ok = "feat(reader): 目录可以按人物筛选";
  attempt("文档提交", {"docs/a.md": "1"}, ok, true);
  attempt("半成品代码、随意的标题", {"src/lib/b.js": "throw Error('没写完')"}, "wip", true);
  // 提交信息：哪里都不能有 AI 署名；公告要有维护者的话；main 上还要合格式。
  attempt("AI 署名", {"docs/a.md": "2"}, "wip\n\nCo-Authored-By: Claude <noreply@anthropic.com>", /不加 AI 署名/);
  attempt("没人让发的公告", {"engine/i18n/site-updates.json": "[]"}, ok, /只有维护者这次明说要发/);
  attempt("维护者说了要发的公告", {"engine/i18n/site-updates.json": "[]"}, ok + "\n\n公告: 维护者 2026-12-27 发一条更新公告", true);
  git("checkout", "-q", "-b", "main");
  attempt("密钥", {"docs/c.md": "gh" + "p_wWPw5k4aXcaT4fNP0UcnZwJUVFk6LO0pINUx"}, ok, /docs\/c\.md:1 密钥/);
  attempt("私人信息", {"docs/b.md": "找 someone.real" + "@gmail.com"}, ok, /docs\/b\.md:1 邮箱/);
  attempt("main 上合格的提交", {"docs/a.md": "3"}, ok, true);
  // 仓库规矩和类型在提交时就拦；别人没提交的半成品不算在这次头上。
  attempt("减少动效", {"src/m.css": "@media (prefers-reduced-motion:reduce){}"}, ok, /不写“减少动效”/);
  attempt("类型不对", {"src/t.ts": "export const n: number = '一';"}, ok, /类型不对：src\/t\.ts\(1,14\)/);
  attempt("类型对", {"src/t.ts": "export const n: number = 1;"}, ok, true);
  write("src/other.ts", "export const n: number = '一';");
  write("src/m.css", "@media (prefers-reduced-motion:reduce){}");
  attempt("别人的半成品", {"src/t.ts": "export const n: number = 2;"}, ok, true);
  for (const name of ["src/other.ts", "src/m.css"]) fs.rmSync(path.join(repo, name));
  const refused = ["e.png", "e.GIF", "e.avif", "e.psd", "e.ktx2", "e.m4a", "e.flac", "e.webm", "e.mov", "e.glb", "e.fbx", "e.bytes", "e.bundle", "e.tar.gz", "e.p12", ".env.local", "id_ed25519"];
  for (const name of refused) attempt("资源或凭据 " + name, {["docs/" + name]: "1"}, ok, /不能进 Git/);
  // 名字像、但不是素材的照常提交。
  attempt("名字相近的源码", {"src/lib/object.js": "1", "docs/glb.md": "1", "docs/id_ed25519.pub.md": "1", "docs/a.svg": "<svg/>", ".env.example": "A="}, ok, true);
  attempt("README 的演示图", {"docs/readme/home.webp": "1"}, ok, true);
  attempt("演示图文件夹里的别的素材", {"docs/readme/a/b.webp": "1", "docs/readme/home.png": "1"}, ok, /不能进 Git/);
  attempt("私有目录", {"private/f.txt": "1"}, ok, /不能进 Git/);
  attempt("超过 1 MB", {"docs/g.txt": "1".repeat(1024 * 1024 + 1)}, ok, /超过 1 MB/);
  // 界面规矩：新写的才提醒，不拦提交；写了原因的、用公共数值的、旧账都不提。
  const remind = (files, expected, label) => {
    for (const [name, text] of Object.entries(files)) write(name, text);
    git("add", "-f", ...Object.keys(files));
    const {status, stderr} = git("commit", "-m", "style(reader): 界面");
    assert.equal(status, 0, label + "\n" + stderr);
    if (expected) assert.match(stderr, expected, label); else assert.doesNotMatch(stderr, /提醒/, label);
  };
  remind({"src/x.css": ".a{color:var(--u-ink);border-radius:var(--u-key-round);background:color-mix(in srgb,var(--p) 80%,#fff);}\n.b{border-radius:50%;}"}, null, "用公共数值的");
  remind({"src/x.css": ".a{color:#123456;border-radius:7px;}"}, /颜色 1 处[^]*src\/x\.css:1[^]*圆角 1 处/, "写死的颜色和圆角");
  remind({"src/x.css": "\n.c{gap:1px;}.a{color:#123456;border-radius:7px;}"}, null, "旧账挪了地方");
  remind({"src/x.css": ".a{color:#123456;border-radius:7px;}\n/* 规矩例外：章节原画的底色 */\n.d{background:#654321;}"}, null, "写了原因的");
  remind({"src/y.tsx": "const a = <button className=\"sr-gear\">设</button>, b = <button className=\"ui-rating\" />;"}, null, "用已有组件的按钮");
  remind({"src/y.tsx": "const a = <button className=\"mine\" onClick={go}>另画</button>;"}, /按钮 1 处[^]*Button/, "另画的按钮");
  remind({"engine/runtime/ui-lab-z.css": ".a{color:#123456;}", "scripts/z.js": "document.createElement('button')"}, null, "工作台自己的和脚本");
  // 只是习惯的：提交照样进，说一句。
  const nudge = (label, files, message, expected) => {
    for (const [name, text] of Object.entries(files)) write(name, text);
    git("add", "-f", ...Object.keys(files));
    const {status, stderr} = git("commit", "-m", message);
    assert.equal(status, 0, label + "\n" + stderr);
    assert.match(stderr, expected, label);
    git("reset", "-q", "--hard", "HEAD~1");
  };
  nudge("main 上随意的标题", {"docs/a.md": "4"}, "wip", /提醒（不拦）[^]*不合格式/);
  nudge("main 上英文标题", {"docs/a.md": "4"}, "feat(reader): add filter", /不合格式/);
  nudge("main 上过长的标题", {"docs/a.md": "4"}, "feat(reader): " + "长".repeat(50), /不超过 60 个/);
  nudge("标题带句号", {"docs/a.md": "4"}, ok + "。", /末尾不加句号/);
  nudge("没空行", {"docs/a.md": "4"}, ok + "\n因为要找人", /空一行/);
  // PR 标题用同一套；CONTRIBUTING.md 里的例子、类型都要和这里的规则对得上。
  const title = (text, more = {}) => spawnSync(process.execPath, ["scripts/commit-rules.cjs", "title", text], {cwd: repo, env: {...env, GITHUB_ACTIONS: "", ...more}, encoding: "utf8"});
  assert.match(title("fix(reader): keep the menu open").stderr, /是英文，合并时/);
  assert.match(title("Update a.js").stderr, /不合格式/);
  const marked = title("修好 100%\n::error::x", {GITHUB_ACTIONS: "true"});
  assert.equal(marked.status, 0);assert.match(marked.stdout, /^::warning::.*100%25/);assert.doesNotMatch(marked.stdout, /^::error/m, "标题里的东西不能当成 GitHub 的指令");
  const kinds = /const TITLE = \/\^\(([^)]+)/.exec(fs.readFileSync(path.join(project, "scripts/commit-rules.cjs"), "utf8"))[1].split("|").sort();
  {
    const name = "CONTRIBUTING.md";
    const guide = fs.readFileSync(path.join(project, name), "utf8").replaceAll("\r\n", "\n");
    assert.deepEqual([...guide.matchAll(/^\| `([a-z]+)` \|/gm)].map(found => found[1]).sort(), kinds, name + " 的类型表");
    const examples = guide.match(/```text\n(fix[^`]+)```/)[1].trim().split("\n");
    assert(examples.length >= 3);
    for (const example of examples) assert.match(title(example).stdout, /PASS/, name + " 的例子：" + example);
  }
  nudge("写长了的说明", {"AGENTS.md": "长".repeat(1900)}, ok, /AGENTS\.md 超过/);
  nudge("没登记的文档", {"NOTES.md": "1"}, ok, /NOTES\.md 是新的说明文档/);
  // GitHub 上的检查：本机没开检查、直接提交的，也要查出来。
  const range = (base, ...more) => spawnSync(process.execPath, ["scripts/commit-rules.cjs", "range", base, ...more], {cwd: repo, env, encoding: "utf8"});
  const head = () => git("rev-parse", "HEAD").stdout.trim();
  const unchecked = (files, message) => {
    for (const [name, text] of Object.entries(files)) write(name, text);
    assert.equal(git("add", "-f", ...Object.keys(files)).status, 0);
    assert.equal(git("-c", "core.hooksPath=none", "commit", "-q", "-m", message).status, 0);
  };
  const first = git("rev-list", "--max-parents=0", "HEAD").stdout.trim();
  let result = range(first);
  assert.equal(result.status, 0, "合格的历史应通过\n" + result.stderr);
  // 推 main 之前：合并提交和绕过检查的标题都要说出来。
  const push = base => spawnSync(process.execPath, ["scripts/commit-rules.cjs", "pre-push"], {cwd: repo, env, encoding: "utf8", input: `refs/heads/main ${head()} refs/heads/main ${base}\n`});
  const straight = head();
  assert.equal(push(git("rev-parse", "HEAD~3").stdout.trim()).status, 0, "合格的提交推得上 main");
  unchecked({"docs/odd.md": "1"}, "wip");
  result = push(straight);assert.equal(result.status, 0);assert.match(result.stderr, /不合格式/, "随意的标题只提醒");
  git("reset", "-q", "--hard", straight);
  git("checkout", "-q", "-b", "side");unchecked({"docs/side.md": "1"}, ok);git("checkout", "-q", "main");
  git("-c", "core.hooksPath=none", "merge", "-q", "--no-ff", "-m", "Merge side", "side");
  result = push(straight);assert.equal(result.status, 0);assert.match(result.stderr, /直线历史/, "合并提交只提醒");
  git("reset", "-q", "--hard", straight);
  // 外人的 PR 带 AI 署名只提醒，别的照样拦；自己的和进 main 的还是拦。
  unchecked({"docs/signed.md": "1"}, ok + "\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
  result = range(straight, "--fork");assert.equal(result.status, 0, result.stderr);assert.match(result.stderr, /提醒（不拦）[^]*AI 署名/);
  for (const more of [[], ["--main"]]) {result = range(straight, ...more);assert.notEqual(result.status, 0);assert.match(result.stderr, /不加 AI 署名/);}
  assert.notEqual(push(straight).status, 0, "带署名的推不上 main");
  unchecked({"engine/i18n/site-updates.json": "[ ]"}, ok + "\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
  result = range(straight, "--fork");assert.notEqual(result.status, 0);assert.match(result.stderr, /只有维护者这次明说要发/);
  git("reset", "-q", "--hard", straight);
  const bad = head();
  unchecked({"docs/leak.glb": "1"}, ok);
  git("rm", "-q", "docs/leak.glb");
  git("-c", "core.hooksPath=none", "commit", "-q", "-m", ok);
  assert.match(range(bad).stderr, /leak\.glb 是资源/, "加了又删的素材仍在历史里");
  unchecked({"docs/kept.m4a": "1"}, ok);
  assert.match(range(head()).stderr, /kept\.m4a [^\n]*不能留在仓库里/, "最终文件里的素材");
  assert.notEqual(range("no-such-base").status, 0, "起点不存在时不能当作通过");
  console.log(`PASS 提交规则：普通提交通过，${refused.length} 种资源、凭据文件、私有目录和大文件被拦下；类型和仓库规矩也拦，标题、合并提交、说明只提醒；绕过本机检查的提交也能查出`);
} finally {
  fs.rmSync(repo, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
