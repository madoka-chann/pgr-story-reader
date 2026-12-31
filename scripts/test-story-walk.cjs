// 替读者把每一节都走一遍，包括反复问同一个问题：每一步要么还有回应等着选，要么真的到了结尾。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {gunzipSync} = require("node:zlib");
const {resolveRelease} = require("./release.cjs");
const {route, routeTo, resolveLineId} = require("../engine/runtime/story-graph.js");
const lock = require("../assets.lock.json");

const REPEATS = 6;
// 每种读者各有一个习惯：第 n 次遇到同一个问题时选第几项。最后都改选没选过的，免得一直问下去。
const readers = {
  "总选第一项": () => 0,
  "轮着选": (count, times) => times % count,
  "留着最后一项": (count, times) => times % Math.max(1, count - 1),
  "总选最后一项": count => count - 1
};

// 和阅读器一样：没选过的第一个回应之后都不展示，所以那里就是读者停下的地方。
const waiting = (lines, answers) => lines.find(line => line.choices?.length && !Object.hasOwn(answers, line.id));

function walk(scene, habit) {
  const answers = {}, asked = new Map(), used = new Map();
  for (;;) {
    const {lines, stop} = route(scene, answers);
    const question = waiting(lines, answers);
    if (!question) return stop;
    const times = asked.get(question.sourceId) || 0, tried = used.get(question.sourceId) || new Set();
    asked.set(question.sourceId, times + 1);
    used.set(question.sourceId, tried);
    const fresh = question.choices.find(choice => !tried.has(choice.id));
    const pick = times >= REPEATS && fresh || question.choices[habit(question.choices.length, times)];
    if (times > REPEATS + 20) return "asked-forever";
    tried.add(pick.id);
    answers[question.id] = pick.id;
  }
}

// 剧情图里，这个问题答完之后有没有路绕回它自己。
function canRepeat(scene) {
  const next = new Map(scene.nodes.map(node => [node.id, [
    node.next, ...Object.values(node.autoTargets || {}), ...Object.values(node.resumeTargets || {}),
    ...(scene.lines[node.line]?.choices || []).map(choice => choice.target)
  ].filter(id => id != null)]));
  return scene.nodes.some(({id, line}) => {
    if (!scene.lines[line]?.choices?.length) return false;
    const queue = [...next.get(id)], seen = new Set(queue);
    for (const at of queue) for (const to of next.get(at) || []) if (!seen.has(to)) { seen.add(to); queue.push(to); }
    return seen.has(id);
  });
}

const directory = path.join(resolveRelease(), "site", "scenes");
const files = fs.readdirSync(directory).filter(name => name.endsWith(".js"));
let repeated = 0;
const broken = [];
for (const name of files) {
  const source = fs.readFileSync(path.join(directory, name), "utf8");
  const scene = JSON.parse(gunzipSync(Buffer.from(source.match(/^PGRLocal\.register\("s\/[^"]+","([^"]+)"\)/)[1], "base64")));
  const loops = canRepeat(scene);
  if (loops) repeated++;
  // 不会绕回来的小节，各种选法都只是往前走，走一遍就够。
  for (const [reader, habit] of Object.entries(loops ? readers : {"直接读完": () => 0})) {
    const stop = loops ? walk(scene, habit) : route(scene).stop;
    if (stop !== "end") broken.push(`${scene.id} ${reader}：停在 ${stop}`);
  }
}
assert.ok(files.length >= lock.movies, `只找到 ${files.length} 节，应有 ${lock.movies} 节`);
assert.ok(repeated > 0, "没有找到会反复提问的小节");
assert.deepEqual(broken, []);

// 居中提示/浮字/地点牌后面跟着隐藏对话框的重复 301 合并成一句，保留原声与旧动作 ID 跳转；正常对话不误并。
const readScene = id => {
  const source = fs.readFileSync(path.join(directory, `${id}.js`), "utf8");
  return JSON.parse(gunzipSync(Buffer.from(source.match(/^PGRLocal\.register\("s\/[^"]+","([^"]+)"\)/)[1], "base64")));
};
{
  const zx42 = readScene("ZX04221BA"), lines42 = route(zx42).lines;
  const a44 = lines42.find(l => l.id === "a44");
  assert.ok(a44?.mergedIds?.includes("a45"), "ZX04221BA a44 应合并重复的 a45");
  assert.equal(lines42.some(l => l.id === "a45"), false, "ZX04221BA 不应单独放出 a45");
  assert.equal(lines42[lines42.indexOf(a44) + 1]?.id, "a47", "ZX04221BA a44 后直接接 a47");
  assert.equal(resolveLineId(zx42, "a45"), "a44", "旧链接 a45 落到合并后的 a44");
  assert.ok(routeTo(zx42, "a45"), "routeTo 支持已合并的旧动作 ID");

  const hd26 = readScene("HD02607BA"), lines26 = route(hd26).lines;
  assert.equal(lines26.find(l => l.id === "a86")?.voiceCueId, 100002586, "合并后保留 301 上的官方配音");

  const hd44 = readScene("HD04403BA"), lines44 = route(hd44).lines;
  assert.deepEqual(lines44.find(l => l.id === "a62")?.mergedIds, ["a63", "a64"], "109 阴影与隐藏 301 合并到同一句");
  assert.equal(lines44.find(l => l.id === "a190")?.voiceCueId, 100008010, "109 合并后保留 301 配音");

  const zx53 = readScene("ZX05316BA"), lines53 = route(zx53).lines;
  assert.ok(lines53.find(l => l.id === "a7")?.mergedIds?.includes("a5"), "开场黑幕下隐藏 301 折叠到紧随其后的 109");
  assert.equal(resolveLineId(zx53, "a5"), "a7");

  const zx67 = readScene("ZX06710BA"), lines67 = route(zx67).lines;
  assert.ok(lines67.some(l => l.id === "a671") && lines67.some(l => l.id === "a673"), "对话框开着时角色复述浮字不应误并");
}
console.log(`PASS ${files.length} 节都能读到结尾，其中 ${repeated} 节会反复提问`);
