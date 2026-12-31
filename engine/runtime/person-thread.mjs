// 角色页里“在主线和活动里”的那条线：这个人从早到晚出现在哪些章，从哪里接着读。
// 谁在哪一节露过面，来自客户端立绘表的 appear；露娜、罗兰、阿西莫夫用人工核对过的名单。
import { THREADS } from './story-finder-lists.mjs';
import { progress, threadRules } from './person-thread-rules.mjs';
import { personOnMap } from './world-map.mjs';

const art = new URL('game-directory-art/', document.currentScript.src);

// Whose drawing it is. The client ties a frame's own drawing to that frame. Skins, earlier days and silhouettes carry
// only a working name, which mostly holds the person's name. These go by another one (冰露 is 露西亚·鸦羽), or have a
// name too short to look for. Checked against who speaks while each drawing is on stage.
const DRAWN = /* 原文 */ {
  '露西亚（α）': /阿尔法|露西亚(?:三阶|·逆冕)/, '露西亚': /露西亚(?!三阶|·逆冕)|^冰露|^鸦羽/, '卡列尼娜': /^卡列/, '库洛姆': /库洛姆|^冰库/, '八咫': /八咫|^八尺/, '维罗妮卡': /维罗妮卡|boss龙骑/,
  '亚里莎': /^(?:回音|亚里沙)/, '伊什梅尔': /^慈悲者/,
  '里': /^(?:幼年|年轻|泳装)?超?里(?:$|[三（]|前传|西服|泳装|湿身|感染|战损|执事|压黑|异火)/, '曲': /^(?:幼年)?曲(?:$|青年|S|授格者|伴生)/,
};
// Somebody or something else that is named after them.
const OTHERS = /爸爸|妈妈|父亲|姐姐|哥哥|同学|导师|前传(?:大叔|女孩|罗伯特)|NPC|手链|道具|礼物|辅助机|国王|版本BOSS/;
// The reading order names who a chapter is about, also where nobody is drawn or the client's table does not have it
// yet. Sometimes it is by another name, or by their squad.
const CALLED = /* 原文 */ { 灰鸦小队: ['露西亚', '丽芙', '里'], 阿尔法: ['露西亚（α）'], '莫里安（里）': ['里'] };

let tables;
function moviesOf(name) {
  const { roles } = window.PGRProfiles, plot = window.PGRPlotExhibitionData.roles;
  if (tables?.roles !== roles) tables = { roles, owner: new Map(plot.flatMap(role => role.characters.map(id => ['c' + id, role.name]))), of: new Map(), listed: new Set(Object.values(roles).flatMap(role => (role.appear || []).map(([movie]) => movie))) };
  if (!tables.of.has(name)) {
    const theirs = ({ name: drawing, profile }) => tables.owner.has(profile) ? tables.owner.get(profile) === name : !OTHERS.test(drawing) && (DRAWN[name]?.test(drawing) ?? drawing.includes(name));
    tables.of.set(name, new Set(Object.values(roles).filter(role => role.appear && theirs(role)).flatMap(role => role.appear.map(([movie]) => movie))));
  }
  return tables.of.get(name);
}

// Everything `name` is in, in reading order. A chapter's hidden story counts as a chapter of its own, right after it.
// Scripts recovered from older versions tell the chapter a second time and are left out.
// `share`: in how much of it they are seen, 0 to 1. `main`: more than a glimpse. `unknown`: nobody has listed it yet.
export function threadOf(name, { nodes, ctx, onJump }) {
  const seen = moviesOf(name), listed = THREADS[name] && new Map(THREADS[name]), byId = new Map(ctx.books.map(book => [book.id, book]));
  const pairs = books => books.flatMap(book => (book?.chapters || []).map(section => [book, section]));
  const item = (node, id, sections, hidden = null) => {
    const movies = sections.map(([, section]) => section.movie).filter(Boolean), there = movies.filter(movie => seen.has(movie)).length;
    const known = movies.some(movie => tables.listed.has(movie)), named = !hidden && node.charList.some(who => who === name || CALLED[who]?.includes(name));
    const share = known ? there / movies.length : .5;
    const main = listed && !node.extra ? listed.get(id) : there || named ? named || there > 1 || share >= .25 : undefined;
    return main === undefined && known ? [] : [{ id, node, hidden, sections, share, main: main === true, unknown: main === undefined, ...progress(sections, ctx.positions || {}) }];
  };
  const own = node => node.entries ? node.entries.map(({ book, section }) => [byId.get(book), byId.get(book)?.chapters.find(entry => entry.id === section)]).filter(pair => pair[1]) : pairs(node.bookIds.map(id => byId.get(id)));
  const everything = nodes.filter(node => node.available && !node.extra).flatMap(node => [...item(node, node.bookId || node.id, own(node)), ...node.attached.filter(({ label }) => label === '隐藏剧情').flatMap(({ book, label }) => item(node, book.id, pairs([book]), label))]);
  const line = everything, rules = threadRules(line.filter(entry => !entry.unknown), { section: ctx.chapter, positions: ctx.positions || {}, onJump });
  const { main, current, next } = rules, fresh = !main.some(entry => entry.started || entry.complete);
  // Where the reader goes on: the chapter that is open, else the next one, else, with everything read, the first again.
  const to = current && !current.complete ? current : next || main[0];
  return { name, line, main, to, fresh: fresh && to === main[0], done: Boolean(to?.complete), enter: rules.enter };
}

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content.filter(item => item != null && item !== false)); return node; };
const button = (cls, run, ...content) => { const node = el('button', cls, ...content); node.type = 'button'; node.dataset.slot = 'person-thread'; node.onclick = run; return node; };
const icon = (...of) => window.PGRGameDirectory.find.icon(...of);
const nameOf = ({ node }) => [node.code && el('b', '', node.code), node.shortTitle];
const spoken = ({ node, hidden }) => [node.code, node.shortTitle, hidden].filter(Boolean).join(' ');
// A scene cover may be missing from a deployment. The client's own picture stands in.
function cover({ node }) {
  const img = el('img'), left = [node.coverUrl, node.plainCover].filter(Boolean);
  img.alt = ''; img.draggable = false; img.decoding = 'async'; img.loading = 'lazy';
  img.onerror = () => { left.shift(); if (left[0]) img.src = left[0]; else img.remove(); };
  if (left[0]) img.src = left[0];
  return img;
}

// `stories` is the page as it was, which becomes the second of two parts. Returns what of it scrolls now.
function page({ app, role, portrait, stories, ctx, state, onJump }) {
  const nodes = window.PGRGameDirectory.find.chapters(ctx), thread = threadOf(role.name, { nodes, ctx, onJump }), { to } = thread;
  const go = button('pt-go', () => thread.enter(to), el('span', 'pt-go-face', el('span', 'pt-go-words', el('small', '', thread.done ? '都读完了，从头再读' : thread.fresh ? '从这一章开始读' : '接着读'), el('strong', '', ...nameOf(to), to.hidden && el('i', '', to.hidden))), el('span', 'pt-go-art', cover(to))));
  const list = el('ol'), track = el('div', 'pt-track', list), cells = () => [...list.querySelectorAll('button')];
  const cell = entry => {
    const { started, complete, main, unknown } = entry, status = complete ? '读过' : started ? '读到一半' : '没读', here = entry === to;
    const face = [here && el('span', 'pt-here', thread.fresh ? '从这里开始' : thread.done ? '从头再读' : '接着读'), el('span', 'pt-art', cover(entry)), el('i', 'pt-mark'), el('span', 'pt-name', ...nameOf(entry), (entry.hidden || unknown) && el('small', '', entry.hidden || '还没有出场记录'))];
    const box = unknown ? el('div', 'pt-cell', ...face) : button('pt-cell', () => thread.enter(entry), ...face), item = el('li', '', box);
    if (!unknown) box.setAttribute('aria-label', [spoken(entry), here && '接着读这一章', status, !main && '只露面'].filter(Boolean).join('，'));
    item.dataset.state = unknown ? 'unknown' : complete ? 'read' : started ? 'reading' : 'unread'; item.dataset.chapter = entry.id;
    item.classList.toggle('pt-to', here);
    item.style.setProperty('--k', here ? 1 : main || unknown ? (Math.min(1, entry.share / .7) ** .8).toFixed(3) : 0);
    return item;
  };
  const passing = thread.line.filter(entry => !entry.main && !entry.unknown && entry !== to).length;
  const more = passing > 0 && button('pt-key', () => { state.passing = !state.passing; draw(); }, el('span'));
  const [left, right] = [['prev', '往前看', -1], ['next', '往后看', 1]].map(([picture, name, way]) => { const key = button('pt-key pt-turn', () => track.scrollBy({ left: way * track.clientWidth * .8, behavior: 'smooth' }), icon(picture, 20)); key.setAttribute('aria-label', name); key.title = name; return key; });
  const ends = () => { left.disabled = track.scrollLeft < 2; right.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 2; left.hidden = right.hidden = track.scrollWidth <= track.clientWidth + 2; };
  function draw() {
    list.replaceChildren(...thread.line.filter(entry => entry.main || entry.unknown || entry === to || state.passing).map(cell));
    if (more) { more.firstChild.textContent = state.passing ? '收起路过的章节' : '加上路过的章节'; more.setAttribute('aria-pressed', String(Boolean(state.passing))); }
    // Tab stops once on the line. The arrow keys walk along it.
    for (const box of cells()) box.tabIndex = box.closest('.pt-to') ? 0 : -1;
    const at = list.querySelector('.pt-to'); track.scrollLeft = at.offsetLeft + at.offsetWidth / 2 - track.clientWidth / 2; ends();
  }
  track.onscroll = ends;
  list.onkeydown = event => {
    const all = cells(), now = all.indexOf(event.target), at = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: all.length - 1 }[event.key], box = all[at];
    if (at === undefined) return;
    event.preventDefault(); event.stopPropagation();
    if (!box) return;
    all[now].tabIndex = -1; box.tabIndex = 0; box.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  drag(track);
  const map = personOnMap(role.name), way = map && el('a', 'pt-key pt-map', icon('compass', 20), el('span', '', '去地图看', el('span', 'pt-map-more', '走过的地方')));
  if (way) { way.href = map; way.target = '_blank'; way.rel = 'noopener noreferrer'; way.title = '打开世界地图'; way.setAttribute('aria-label', `在世界地图上看${role.name}走过的地方`); }
  const line = el('section', 'pt-line', el('header', 'pt-head', el('h3', '', '在主线和活动里'), way, more, left, right), track), own = el('section', 'pt-own', el('header', 'pt-head', el('h3', '', '角色剧情')), stories);
  line.setAttribute('aria-label', '在主线和活动里'); own.setAttribute('aria-label', '角色剧情');
  const scroller = el('div', 'pt-page', el('figure', 'pt-who', portrait), el('header', 'pt-top', el('h2', '', role.name), go), line, own);
  app.append(scroller);
  draw(); new ResizeObserver(ends).observe(track);
  return { scroller, focus: () => go.focus({ preventScroll: true }), topOf: block => block.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - stories.firstChild.offsetHeight };
}
// A mouse draws the line along, as a finger does. The click that ends a drag opens nothing.
function drag(track) {
  let from = null, moved = false;
  track.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse' && !event.button) from = { x: event.clientX, left: track.scrollLeft }; moved = false; });
  track.addEventListener('pointermove', event => {
    if (!from || !moved && Math.abs(event.clientX - from.x) < 6) return;
    if (!moved) { moved = true; track.setPointerCapture(event.pointerId); track.classList.add('pt-drag'); }
    track.scrollLeft = from.left - event.clientX + from.x;
  });
  for (const type of ['pointerup', 'pointercancel']) track.addEventListener(type, () => { from = null; track.classList.remove('pt-drag'); });
  track.addEventListener('click', event => { if (moved && event.detail) { event.stopPropagation(); event.preventDefault(); } }, true);
}

window.PGRPersonThread = {
  // Puts a character's page together. Returns nothing when the lists are not there yet; the page then keeps to the stories.
  dress(parts) { return window.PGRProfiles?.roles && window.PGRGameDirectory ? page({ ...parts, portrait: portraitOf(parts.portrait) }) : null; },
};
function portraitOf(file) { const img = el('img'); img.alt = ''; img.draggable = false; if (file) img.src = new URL(file, art).href; return img; }
