// 核对前情和前后呼应的编号、顺序、字数，再替读者走一遍：没读完的不说，跳着读的不说，读得太远的也不说。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {gunzipSync} = require("node:zlib");
const {resolveRelease} = require("./release.cjs");
const {route} = require("../engine/runtime/story-graph.js");
const runtime = name => import(pathToFileURL(path.join(__dirname, "../engine/runtime", name)));

const release = resolveRelease();
const routes = JSON.parse(fs.readFileSync(path.join(release, "routes.json"), "utf8"));
const catalog = fs.readFileSync(path.join(release, "site", routes["catalog.js"]), "utf8").trim();
const {books} = JSON.parse(catalog.slice("window.PGRCatalog=".length).replace(/;$/, ""));
// 没做过选择的读者在这一节里会读到的句子。
function lines(movie) {
  const source = fs.readFileSync(path.join(release, "site", "scenes", movie + ".js"), "utf8");
  const scene = JSON.parse(gunzipSync(Buffer.from(source.match(/^PGRLocal\.register\("s\/[^"]+","([^"]+)"\)/)[1], "base64")));
  return route(scene).lines.map(line => line.id);
}

(async () => {
  const {recaps, echoes} = await runtime("story-memory-data.mjs");
  const {echoFinder, mainSections, recapTeller} = await runtime("story-memory.mjs");
  const sections = mainSections(books), place = movie => sections.findIndex(section => section.movie === movie);
  const wrong = [], check = (pass, message) => { if (!pass) wrong.push(message); };

  recaps.forEach(({book, after, lines}, index) => {
    const at = place(after), size = [...lines.join("")].length;
    check(sections[at]?.book === book, `前情 ${after}：不在 ${book}`);
    check(!index || at > place(recaps[index - 1].after), `前情 ${after}：没有排在上一条之后`);
    check(lines.length === 3 && lines.every(line => /^[^。！？]+。$/.test(line)), `前情 ${after}：不是正好三句`);
    check(size <= 90, `前情 ${after}：${size} 字，超过 90 字`);
  });
  assert.deepEqual(wrong, []);

  const tell = recapTeller(books), before = index => {
    const read = new Set(sections.slice(0, index).map(section => section.id));
    return (book, id) => read.has(id);
  };
  sections.forEach(({movie}, here) => {
    const told = tell(movie, false, before(here));
    const past = recaps.filter(recap => place(recap.after) < here).at(-1);
    check(!told || told === past?.lines, `${movie}：说的不是最近一条已读的前情`);
    if (past) check(!tell(movie, false, (book, id) => id !== sections[0].id && before(here)(book, id)), `${movie}：跳过序章第一节仍显示前情`);
  });
  const last = place(recaps.at(-1).after);
  check(tell(sections[last + 1].movie, false, before(last + 1)) === recaps.at(-1).lines, "读完最后一条之后的下一节应显示前情");
  check(!tell(sections[last + 1].movie, false, before(last)), "最后一条那一节没读完，不应显示");
  check(!tell(sections[last + 12].movie, false, before(last + 12)), "已经读远了，不应再说旧的前情");
  check(tell(sections[last].movie, true, before(last + 1)) === recaps.at(-1).lines, "停在刚读完的那一节末尾，应说这一节的前情");
  check(tell(sections[last].movie, false, before(last + 1)) !== recaps.at(-1).lines, "重读这一节时不应先说出它的结局");

  const find = echoFinder(books);
  for (const {from, to, hint} of echoes) {
    const name = `呼应 ${from.movie} ${from.line}`;
    for (const {book, movie, line} of [from, to]) {
      check(sections[place(movie)]?.book === book, `${name}：${movie} 不在 ${book}`);
      check(lines(movie).includes(line), `${name}：${movie} 里读不到 ${line}`);
    }
    check(place(from.movie) - place(to.movie) >= 2, `${name}：没有指向前面，或中间没隔一节`);
    check(hint && [...hint].length <= 20, `${name}：提示超过 20 字`);
    const target = sections[place(to.movie)];
    check(find(from.movie, (book, id) => id === target.id).some(echo => echo.line === from.line && echo.to.chapter === target.id), `${name}：前面读完了却没有显示`);
    check(!find(from.movie, (book, id) => id !== target.id).some(echo => echo.line === from.line), `${name}：前面没读过也显示了`);
  }
  assert.deepEqual(wrong, []);
  console.log(`PASS ${recaps.length} 条前情、${echoes.length} 对呼应，编号、顺序、字数和显示条件都对`);
})().catch(error => { console.error(error); process.exitCode = 1; });
