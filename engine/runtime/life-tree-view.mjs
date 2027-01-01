/*! 图标：Phosphor Icons 2.1.1 Duotone，https://github.com/phosphor-icons/core

MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
import { asked, firstVisit, mayAsk, quiet } from './install-ask.mjs';
import { attachGameCovers, buildLifeTreeModel, findNextRecommendedNode, PORTRAIT, regionPicture } from './life-tree-data.mjs';
import ICONS from './icons.json';
import { STATION } from './story-station-meta.mjs';
import { FIRST } from './reading-guide.mjs';
import { openTour } from './home-tour.mjs';
import { mountTimeline, timelineOf } from './life-tree-timeline-view.mjs';
import { peopleOf } from './life-tree-people.mjs';
import { PASS, advance, boardOf, ease, isScene, lengthsOf, passAt, sceneAt } from './life-tree-scenes.mjs';
import { APPROACH, closeMist, hasGate, lampsOf, mistColour } from './life-tree-gate.mjs';
import { COILS, LOOK_Y, clamp, climbPerChapter, coilAt, createCamera, linePoint, mix, smooth, SCALE } from './life-tree-camera.mjs';
import { HOME as MAP_SITE, backToMap, cameFromMap, onMap, placesIn } from './world-map.mjs';

// Written in by the build. The variable keeps the bundler from resolving it.
// eslint-disable-next-line no-undef
const STAGE = LIFE_TREE_STAGE;
// Distance to the model in world units, and how far the camera looks down.
const RANGE = 13, BASE_PITCH = .07;
// The two cycles of the reading order, and every story outside it.
// Seconds from one cycle to the other when the way plays by itself.
const PLAY = 8;
// Chapters on either side of the current one whose covers are fetched before they come into view.
const AHEAD = 7;
const CYCLES = { 1: '一周目', 2: '二周目', 3: '番外' }, REALMS = [1, 2, 3];


export function el(tag, cls, ...content) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...content.filter(item => item != null && item !== false));
  return node;
}
// Two tones: a faint ground, then the drawing (Phosphor Duotone, icons.json).
export function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 256 256', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  svg.append(...(ICONS[name] || ICONS.mingtu).map((d, front) => { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); if (!front) path.setAttribute('opacity', '.2'); return path; }));
  return svg;
}
function button(cls, label, run, ...content) {
  const node = el('button', cls, ...content);
  // data-slot opts out of the site-wide accent colour on button hover.
  node.type = 'button'; node.dataset.slot = 'life-tree'; node.onclick = run;
  if (label) node.setAttribute('aria-label', label);
  return node;
}
// How the device did with the directory in this session: milliseconds to build it, and whether the picture had to be cut down.
export const pace = { build: Infinity, slow: false };
export const titleOf = node => node.code ? `${node.code} ${node.title}` : node.title;
const nameOf = node => node.code ? `${node.code} ${node.shortTitle}` : node.shortTitle;
const percentOf = node => node.stats.complete ? 100 : node.stats.percent;

// `openStory(node)` leaves for a chapter, `openBook(book)` for a story attached to one.
// `tools` lists what else the library offers. `stride` walks by itself from the selected chapter to `to` and into its
// cover, then calls `done(true)`, or `done(false)` when the picture is not ready at the time `until`.
export function mountLifeTree({ shell, ctx, stats, state = {}, openStory, openBook, imageUrl, openRoles, openPerson, openSearch, openMarks, language, tools = [], timeline = false, onTimeline, emerge, veil, unveil, stride }) {
  const began = performance.now();
  const { regions, allNodes, extraRegions, extras } = buildLifeTreeModel(ctx.books, stats), everything = [...allNodes, ...extras];
  attachGameCovers(everything, imageUrl);
  const byId = new Map(everything.map(node => [node.id, node]));

  // Every chapter has its own place on its cycle's line, in reading order.
  const cycles = Object.fromEntries(REALMS.map(id => {
    const nodes = everything.filter(node => node.cycle === id);
    nodes.forEach((node, i) => { node.slot = i; });
    return [id, { id, nodes, regions: [...regions, ...extraRegions].filter(region => region.cycle === id) }];
  }));

  // The chapter read last. Unless it is finished it is in front on arrival, and its card leads back to the very
  // line. After a finished one the next chapter to read is in front. The first books of a chapter in several do not finish it.
  const resume = tools.find(tool => tool.id === 'resume' && tool.book), latest = node => Boolean(resume && node.bookIds.includes(resume.book));
  const finished = Boolean(resume) && everything.some(node => latest(node) && node.status === 'complete' && node.bookIds.at(-1) === resume.book), stopped = node => latest(node) && !finished;
  const order = allNodes.some(node => node.available) || !extras.length ? allNodes : extras, nextNode = findNextRecommendedNode(order, order.find(latest)), waiting = node => node === nextNode && node.status !== 'complete';
  if (finished && waiting(nextNode)) tools = tools.map(tool => tool === resume ? { ...tool, name: '接着读下一章', note: titleOf(nextNode), run: () => enter(nextNode) } : tool);
  // An address of a former page opens the matching part once.
  const start = state.start || {}; delete state.start;
  if (start.wide) state.wide = true;
  if (start.book) state.selectedNodeId = everything.find(node => [...node.bookIds, ...node.attached.map(({ book }) => book.id)].includes(start.book))?.id;
  // The way between the cycles starts at the chapter the reader has just finished, or at the end of the first cycle.
  const lastFirst = cycles[1].nodes.at(-1), reset = cycles[1].nodes.find(node => node.code === '33'), fork = cycles[1].nodes.find(node => node.code === '20')?.slot ?? 0;
  let origin = start.pass && cycles[1].nodes.find(latest) || lastFirst;
  const kept = Object.keys(start).length || state.wide ? null : { id: state.selectedNodeId, slot: state.slot };
  let selected = (start.pass && origin) || (start.code && allNodes.find(node => node.code === start.code)) || (start.realm && cycles[start.realm].nodes[0]) || byId.get(state.selectedNodeId) || everything.find(stopped) || nextNode || allNodes[0];
  let cycle = selected.cycle;
  // What the story does to the picture along each cycle.
  const boards = Object.fromEntries([1, 2].map(id => [id, boardOf(cycles[id].nodes, id)])), lengths = Object.fromEntries(REALMS.map(id => [id, lengthsOf(cycles[id].nodes, boards[id])]));
  // The last place on a line. Behind the very last chapter the story still has one picture to show.
  const endOf = id => Math.max(cycles[id].nodes.length - 1, lengths[id].length);
  let drawerOpen = Boolean(state.drawerOpen);
  const persist = () => Object.assign(state, { selectedNodeId: selected.id, slot: passing ? selected.slot : view.slotTo, drawerOpen, wide: view.wide });

  // --- Fixed structure ---
  const root = el('section', 'lt-root');
  root.setAttribute('aria-label', '3D 剧情目录');
  const stageBox = el('div', 'lt-stage');
  stageBox.tabIndex = 0;
  stageBox.setAttribute('role', 'group');
  stageBox.setAttribute('aria-label', '章节画面。滚动或左右拖动沿着故事往前走，停在哪里就留在哪里；方向键逐章前进，减号看总览，加号靠近，I 键看章节资料，回车进入当前章节');
  const cards = el('div', 'lt-cards');

  const tabs = el('div', 'lt-cycles');
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '周目与番外');
  const cycleButtons = REALMS.filter(id => cycles[id].nodes.length).map(id => {
    const b = button('lt-cycle', '', () => switchCycle(id), CYCLES[id]);
    b.dataset.cycle = id; tabs.append(b);
    return b;
  });
  const eraButton = button('lt-tool lt-era-open', '世界年表', () => setEra(true), icon('era'), el('span', '', '年表'));
  function stationLink(cls, ...content) {
    const link = el('a', cls, ...content);
    link.href = STATION.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = `打开${STATION.name}`;
    return link;
  }
  const guideButton = button('lt-tool lt-guide-open', '阅读指南', () => openGuide(), icon('book'), el('span', '', '指南'));
  const aboutButton = button('lt-tool lt-about-open', '关于', () => openAbout(), icon('info'));
  // Its own word beside it in English, for whoever cannot read the page as it is.
  const canSpeak = language && window.PGRText?.choices.length > 1, speakButton = canSpeak && button('lt-tool lt-speak-open', '语言 / Language', () => openLanguage(), icon('languages'));
  const searchButton = button('lt-tool lt-search-open', '搜索章节或人物', () => openSearch?.(), icon('search'));
  searchButton.setAttribute('aria-expanded', 'false');
  const menuButton = button('lt-tool lt-menu-open', '更多', () => toggleMenu(), icon('menu'));
  menuButton.setAttribute('aria-expanded', 'false');
  // A red dot while there is an announcement the reader has not seen (site-news.mjs).
  const newsDot = () => { const unread = window.PGRSiteNews.unread; menuButton.toggleAttribute('data-news', unread); menuButton.setAttribute('aria-label', unread ? '更多，有新公告' : '更多'); };
  newsDot(); addEventListener('pgr-news', newsDot);
  const overview = button('lt-tool lt-overview', '', () => setWide(!view.wide), icon('layers'), el('span', '', '总览'));
  // Only for a reader who came from the world map. `_top`: on a phone the site runs in a frame.
  const mapPage = cameFromMap(start.map), mapBack = mapPage && el('a', 'lt-tool lt-map-back', icon('prev'), el('span', '', '返回世界地图'));
  if (mapBack) { mapBack.href = mapPage; mapBack.target = '_top'; mapBack.title = '回到刚才的世界地图'; mapBack.setAttribute('aria-label', '返回世界地图'); mapBack.onclick = event => backToMap(event, mapPage); }
  // Whoever came from the map already has the way back on the left.
  const mapButton = mapBack ? null : el('a', 'lt-tool lt-map-open', icon('compass'), el('span', '', '地图站'));
  if (mapButton) { mapButton.href = MAP_SITE; mapButton.target = '_blank'; mapButton.rel = 'noopener'; mapButton.title = '打开地图站'; mapButton.setAttribute('aria-label', '打开地图站'); }
  const bar = el('header', 'lt-bar', mapBack, tabs, el('div', 'lt-tools', eraButton, ...mapButton ? [mapButton] : [], guideButton, aboutButton, ...speakButton ? [speakButton] : [], searchButton, menuButton));

  let plate = el('h2', 'lt-plate');
  const rail = el('nav', 'lt-rail');
  rail.setAttribute('aria-label', '剧情区段');
  const regionBox = el('div', 'lt-regions'), slider = el('input', 'lt-slider');
  Object.assign(slider, { type: 'range', min: 0, max: 1000, step: 1 }); slider.setAttribute('aria-label', '阅读顺序');
  // Waymarks on the track. They are buttons for keys and screen readers. A finger or a pointer finds the nearest through the slider.
  const lanterns = el('div', 'lt-lanterns'), lanternName = el('div', 'lt-lantern-name'); lanternName.setAttribute('aria-hidden', 'true'); lanternName.hidden = true;
  rail.append(el('div', 'lt-scrub', slider, lanterns, lanternName, regionBox));
  // The chapter in front of the reader: its title, the way in and the way on, then the track. Always at hand, below the picture.
  const tags = el('div', 'lt-tags'), chapter = el('h3', ''), facts = el('p', 'lt-facts'), progress = el('p', 'lt-progress'), meter = el('span', 'lt-meter', el('i'));
  const head = el('header', 'lt-head', tags, chapter, el('div', 'lt-line', facts, progress), meter);
  // A name shrinks to stay whole beside the buttons (--fit).
  const fitTitle = () => { const n = chapter.textContent.length; chapter.classList.toggle('lt-long', n > 9); chapter.style.setProperty('--chars', n); };
  // Between the cycles only: past the picture, to the second one.
  const jump = button('lt-jump', '直接到二周目', () => select(cycles[2].nodes[0], { focus: true }), el('span', '', '直接到二周目')); jump.hidden = true;
  const walk = delta => { const b = button('lt-walk', '', () => { if (crossing() || leads(delta)) playPass(delta); else stepBy(delta); }, icon(delta < 0 ? 'prev' : 'next', 20)); b.dataset.step = delta; return b; };
  const back = walk(-1), on = walk(1),
    // Hidden stories and recovered scripts that belong to the chapter in front.
    door = button('lt-door', '', () => select(neighbour(origin, 1), { focus: true }), el('span', '')), info = button('lt-info', '', () => setDrawer(!drawerOpen), icon('bulb', 18), el('span', '', '资料'));
  const dock = el('section', 'lt-dock', head, el('footer', 'lt-foot', back, on, el('div', 'lt-ways', jump, door), overview, info), rail);
  dock.setAttribute('aria-label', '当前章节');
  const drawer = el('aside', 'lt-drawer');
  drawer.id = 'lt-drawer'; drawer.setAttribute('aria-label', '章节资料'); info.setAttribute('aria-controls', drawer.id);
  const live = el('p', 'lt-live'); live.setAttribute('aria-live', 'polite');
  root.append(stageBox, bar, drawer, dock, live);
  shell.append(root);

  // --- 3D stage. A lost context is rebuilt on a fresh canvas. ---
  let stage = null, disposed = false;
  // Words of the way between the cycles, over the picture. The light behind them hides the change of model.
  const passYear = el('p', 'lt-pass-year'), passWords = el('div', 'lt-pass-words'), passHint = el('p', 'lt-pass-hint'), days = el('p', 'lt-days'); days.setAttribute('aria-hidden', 'true');
  const passBox = el('div', 'lt-pass', passYear, passWords, passHint); passBox.hidden = true; passBox.setAttribute('aria-hidden', 'true');
  stageBox.append(plate, cards, passBox, days);
  async function mountStage() {
    root.classList.add('lt-flat');
    const canvas = el('canvas', 'lt-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    try {
      if (!canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })) return;
      const { createStage } = await import(STAGE);
      if (disposed) return;
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (!disposed && canvas.isConnected) root.classList.add('lt-flat'); });
      canvas.addEventListener('webglcontextrestored', () => { if (!disposed && canvas.isConnected) { stage?.dispose(); mountStage(); } });
      stage = createStage(canvas, { fruit: () => cycles[2].nodes.filter(node => node.coverUrl).map(node => node.coverUrl), read: Object.fromEntries(Object.values(cycles).map(({ id, nodes }) => [id, nodes.map(node => stride && node === selected ? 0 : percentOf(node) / 100)])), quality: layout.phone ? 1 : 2, onChange: () => { } });
    } catch (error) { console.warn('3D 画面未载入，章节目录仍可使用。', error); stage = null; }
    if (!stage) return;
    stageBox.querySelector('canvas')?.remove(); stageBox.prepend(canvas);
    root.classList.remove('lt-flat');
    if (size.w) stage.resize(size.w, size.h, size.ratio);
  }

  // --- Chapter cards ---
  // A card takes the shape of its picture, so every cover is seen whole. Main chapters are larger. What the card is and
  // how far it has been read stand below the picture, never on it. Sizes in the style sheet are for a main card of 57em.
  let cardMap = new Map(), pointed = null, heads_ = [];
  const theatres = allNodes.filter(node => node.sub === '多维演绎');
  function buildCards() {
    cards.replaceChildren();
    cardMap = new Map(cycles[cycle].nodes.map(node => [node, card(node)]));
  }
  // A scene cover may be missing from a deployment. The client's own picture stands in, then the region's.
  const region_ = node => `/api/v1/lifetree-assets/bg-${regionPicture(node.regionId)}.webp`;
  function coverOf(node, img, done) {
    const left = [...new Set([node.coverUrl, node.plainCover, region_(node)].filter(Boolean))];
    img.onload = () => { node.coverUrl = left[0]; done?.(left[0]); };
    img.onerror = () => { left.shift(); if (left.length) img.src = left[0]; else img.remove(); };
    return left[0];
  }
  function picture(src, cls = '') {
    const img = el('img', cls); img.alt = ''; img.draggable = false; img.decoding = 'async'; img.dataset.src = src;
    img.onerror = () => img.remove();
    return img;
  }
  function card(node) {
    const theatre = theatres.indexOf(node) + 1, done = percentOf(node), cover = picture(''), art = el('span', 'lt-card-art', cover, done > 0 && el('i', 'lt-card-read'));
    const box = button(`lt-card ${node.isMain ? 'lt-main' : 'lt-strip'}`, '', event => {
      if (moved) return;
      if (node === selected && !view.wide) goIn(node); else if (view.wide) { select(node); setWide(false); } else select(node, { focus: event.detail === 0 });
    }, el('i', 'lt-card-frame'), stopped(node) && el('i', 'lt-card-lantern'), art, stopped(node) && el('span', 'lt-card-on', '继续阅读'), el('span', 'lt-card-name', node.emblemUrl && picture(node.emblemUrl), el('span', '', el('strong', '', node.code && el('b', '', node.code), node.shortTitle),
      el('small', '', el('em', 'lt-card-next', '下一章'), siteText(node.sub || node.kind), !node.available ? el('span', 'lt-card-miss', ' · 未收录') : done > 0 && el('span', 'lt-card-done', done === 100 ? ' · 已读完' : ` · 已读 ${done}%`)))));
    const item = { box, cover, key: '', lift: 0, ratio: 2 };
    const shape = (img, src) => {
      if (!img.naturalWidth) return;
      const portrait = Boolean(node.isPortraitCover && src === node.plainCover);
      const r = portrait ? PORTRAIT.ratio : img.naturalWidth / img.naturalHeight;
      item.ratio = r; item.crop = portrait ? PORTRAIT : null;
      box.classList.toggle('lt-portrait', portrait);
      box.style.setProperty('--ratio', r.toFixed(4));
    };
    const initSrc = coverOf(node, cover, src => shape(cover, src));
    cover.dataset.src = initSrc;
    const initPortrait = Boolean(node.isPortraitCover && initSrc === node.plainCover);
    if (initPortrait) box.classList.add('lt-portrait');
    box.style.setProperty('--ratio', initPortrait ? PORTRAIT.ratio.toFixed(4) : node.isMain ? 2.02 : /\/cover-/.test(initSrc) ? 1.78 : 2.28); box.style.setProperty('--read', done / 100);
    box.dataset.node = node.id;
    if (theatre) {
      const torn = picture(`/api/v1/lifetree-assets/theatre${theatre}.webp`, 'lt-torn');
      torn.onload = () => { box.classList.add('lt-theatre'); shape(torn); };
      art.append(torn);
    }
    box.hidden = true;
    box.onpointerenter = box.onfocus = () => { pointed = node; };
    box.onpointerleave = box.onblur = () => { if (pointed === node) pointed = null; };
    cards.append(box);
    item.images = [...box.querySelectorAll('img')];
    return item;
  }

  // --- Camera and chapter line ---
  const size = { w: 0, h: 0, ratio: 1 }, camera = createCamera();
  // `slot` is the place on the line in front of the reader. Everything that moves eases towards its `…To`.
  const view = { slot: selected.slot, slotTo: selected.slot, play: false, wide: Boolean(state.wide), spread: 0, zoom: 1, zoomTo: 1, pan: 0, panTo: 0, yaw: 0, yawTo: 0, pitch: 0, pitchTo: 0, axis: 0, horizon: 0,
    // `speed` is chapters per second. `pulse` pulls the camera back at a new region, `flash` covers a change of cycle, `arrive` is the first approach.
    // `era` is 1 while the timeline is open, `time` is the place in it.
    era: timeline ? 1 : 0, time: 0, timeTo: 0, speed: 0, pulse: 0, flash: 0, arrive: state.arrived || start.pass ? 0 : 1, waited: 0, dive: 0, diveTo: 0,
    // `gate`: the dive goes into the model, not into the cover. `out` holds it there until the model is drawn.
    gate: false, out: 0,
    // `pass` is the place on the way between the cycles: 0 in the first, 1 in the second. `run` plays it by itself.
    pass: cycle === 2 ? 1 : 0, passTo: cycle === 2 ? 1 : 0, run: 0 };
  view.spread = view.wide ? 1 : 0;
  let layout = {};
  // The overview reads like a page: every region has a heading and rows from left to right. Heights are in rows.
  let page = { x: [], y: [], heads: [], height: 1 };
  function paginate() {
    const { cols } = layout; if (!cols) return;
    page = { x: [], y: [], heads: [], height: 0 };
    for (const region of cycles[cycle].regions) {
      page.heads.push(page.height + .30); page.height += .52;
      region.nodes.forEach((node, i) => { page.x.push((i % cols + .5) / cols * 2 - 1); page.y.push(page.height + Math.floor(i / cols) + .5); });
      page.height += Math.ceil(region.nodes.length / cols) + .12;
    }
  }
  function measure() {
    const box = stageBox.getBoundingClientRect();
    if (!box.width || !box.height) return;
    size.w = box.width; size.h = box.height; size.ratio = Math.min(devicePixelRatio || 1, 1.75);
    stage?.resize(size.w, size.h, size.ratio);
    const phone = matchMedia('(max-width:760px)').matches, low = !phone && size.h < 480;
    root.dataset.phone = phone;
    const right = phone || !drawerOpen ? size.w : drawer.offsetLeft, top = phone ? 62 : low ? 54 : bar.offsetTop + bar.offsetHeight + 8;
    root.style.setProperty('--lt-right', `${Math.round(size.w - right)}px`);
    const low_ = dock.offsetHeight, bottom = size.h - low_ - (phone ? 4 : 0), room = bottom - top;
    // The current card is as large as the free picture allows. The model rises behind it.
    // Covers are about twice as wide as high, so the width follows from that. `world` is the same width in the scene.
    const card = phone ? clamp(Math.min(size.w * .86, room * 1.5), 120, 470) : clamp(Math.min(right * .46, room * (low ? 1.7 : 1.35)), 120, 800);
    const radius = phone ? 4.3 : 5, near = RANGE / (RANGE - radius), world = phone ? 3.1 : 3.5, unit = card / world / near, tall = card * .52;
    const sill = bottom - tall * .5 - (phone ? clamp((room - tall) * .24, 8, 90) : low ? 6 : clamp((room - tall) * .16, 10, 56));
    // The overview: rows of equal cells under the bar.
    const farCard = phone ? 106 : clamp(size.w * .108, 124, 190), left = phone ? 14 : size.w * .025, cols = clamp(Math.floor((right - left * 2) / (farCard * 1.12)), 3, 12);
    layout = { phone, unit, radius, card, world, step: phone ? .78 : .74, top, bottom, axis: right / 2 / size.w,
      horizon: mix(top, bottom, .40) / size.h, sill, farHorizon: (top + bottom) / 2 / size.h, farCard, cols, cell: (right - left * 2) / cols, row: farCard * .56 + 54, half: room / 2 };
    root.style.setProperty('--lt-card', `${Math.round(card)}px`); root.style.setProperty('--lt-k', (card / farCard).toFixed(3)); root.style.setProperty('--lt-small-k', (card / farCard / 3).toFixed(4));
    root.style.setProperty('--lt-top', `${Math.round(top)}px`); root.style.setProperty('--lt-low', `${Math.round(size.h - bottom)}px`);
    coilUp(); treeTurn(); paginate(); limitPan(); placeLantern();
  }
  // On an upright phone the chapters ahead can climb the picture in a coil. Which one, and by how much it differs from
  // its own measures in percent, comes from the style sheet, where the workbench changes it while the page is open.
  let coil = null, ticks = 0;
  function coilUp() {
    const style = getComputedStyle(document.documentElement), read = name => parseFloat(style.getPropertyValue(`--u-coil-${name}`)), own = layout.phone && size.h > size.w && COILS[style.getPropertyValue('--lt-coil').trim()];
    const part = name => { const value = read(name); return (Number.isNaN(value) ? 100 : value) / 100; };
    coil = own ? { ...own, far: read('far') || 9, open: read('open') || 4, tall: own.tall * part('high'), climb: own.climb * part('gap'), step: own.step * part('gap'), hold: [own.hold[0] * part('wide'), own.hold[1]], narrow: own.narrow * part('near'), shrink: own.shrink * part('shrink'), lean: own.lean * part('lean') } : null;
    root.classList.toggle('lt-coiled', Boolean(coil));
  }
  // How the Tree of Life turns while the reader walks: `data-tree`, nothing for the sway it always had.
  let treeWay = '', treePace = 1, towerShade = 1;
  function treeTurn() {
    const style = getComputedStyle(document.documentElement), pace = parseFloat(style.getPropertyValue('--u-tree-pace'));
    treeWay = { a: 'whole', b: 'rings', c: 'drag' }[style.getPropertyValue('--lt-tree').trim()] || ''; treePace = Number.isNaN(pace) ? 1 : pace / 100;
    const shade = parseFloat(style.getPropertyValue('--u-tower-shade')); towerShade = Number.isNaN(shade) ? 1 : shade / 100;
  }
  const rowOf = slot => page.y[slot] ?? 0;
  function limitPan() {
    if (!layout.cols) return;
    const room = layout.half / (layout.row * view.zoomTo);
    view.panTo = room * 2 > page.height ? page.height / 2 : clamp(view.panTo, room, page.height - room);
  }
  function lineNow() {
    const spread = smooth(0, 1, view.spread), px = layout.unit, close = (90 - layout.radius) / 90, rise = layout.row / px * close;
    // Height of the line so that the current card's centre lands on `sill` through the gallery camera.
    const near = RANGE / (RANGE - layout.radius), y = LOOK_Y - (layout.sill - layout.horizon * size.h) / (px * near) + layout.radius * Math.sin(BASE_PITCH) * .9;
    // The coil ends on the axis of the model, just under the bar.
    const high = coil && (LOOK_Y + (layout.horizon * size.h - layout.top - 14) / px - y) * coil.tall;
    return { coil: coil && { ...coil, high }, current: placeNow(), step: coil?.step ?? layout.step, spread, rise: climbPerChapter(cycle, cycles[cycle].nodes.length), y, count: cycles[cycle].nodes.length, radius: layout.radius, drop: layout.world * .27,
      grid: slot => [page.x[slot] * layout.cols * layout.cell / 2 / px * close, LOOK_Y + (view.pan - page.y[slot]) * rise], rowRise: rise, half: layout.cols * layout.cell / 2 / px * close };
  }

  // Around a coil the light falls off towards the far side.
  const duskAt = facing => .74 + .26 * facing;
  // Covers near the reader light the scene with their own colour. The nearest three are enough.
  let lights = [], behind = [];
  function placeCards(line) {
    lights = []; behind = [];
    let room = layout.phone ? 2 : 8; const now = performance.now();
    const wide = line.spread > .5, seen = layout.phone ? 1.8 : 2.2, veil = (view.gate ? 1 - smooth(.02, .34, view.dive) : 1) * (!crossing() ? 1 - smooth(.15, .75, scene?.back || 0) : cycle === 1 ? 1 - smooth(.16, .34, view.pass) : smooth(.95, 1, view.pass)), unit = layout.world / layout.card, far = layout.farCard / layout.world / layout.unit;
    for (const [node, item] of cardMap) {
      const { box } = item, d = node.slot - line.current, away = Math.abs(d), isCurrent = node === selected;
      const lift = node === pointed && !drag ? 1 : 0;
      item.lift = mix(item.lift, lift, .22);
      let p = null, alpha = 0;
      // Ahead on a coil the covers stand along the ring and turn with it. Past the edge they show their picture on the inside.
      const ahead = coil && d > 0, size_ = ahead ? mix(coilAt(d, line).size, 1, line.spread) : 1, tiny = Boolean(ahead) && size_ < .34, small = wide && layout.phone, round = d * line.step, facing = Math.cos(round);
      // Far away a chapter is only a bright stretch of the line. It opens into its cover as the reader draws it near.
      const open = ahead ? mix(1 - smooth(.8, coil.open + .8, d), 1, line.spread) : 1;
      let hidden_ = false;
      if (view.era > .97) { if (!box.hidden) box.hidden = true; continue; }
      // A jump starts three chapters away. The card that has the focus is placed from there on.
      if (wide || away < (box === document.activeElement ? 3.6 : seen + .5) || (ahead && d < coil.far)) {
        const point = linePoint(node.slot, line), out = item.lift * .35 * (1 - line.spread);
        const turn = (ahead ? round - Math.PI * Math.round(round / Math.PI) : round * .62) * (1 - line.spread);
        point[1] -= line.drop * size_ * (1 - open);
        point[0] += Math.sin(turn) * out; point[2] += Math.cos(turn) * out;
        // In the overview a card under the pointer grows only as far as the row below leaves room for its caption.
        p = camera.place(point, turn, unit * size_ * (tiny || small ? 3 : 1) * mix(1, far, line.spread) * (1 + item.lift * mix(.05, .18, line.spread)), size.w, size.h);
        // On the way into the overview the rows are still packed together, and many pass that will not stay. Only those
        // that stand in the picture once it has opened are shown.
        const rest = layout.farHorizon * size.h + (page.y[node.slot] - view.pan) * layout.row * view.zoom, stays = y => y > layout.top - layout.farCard && y < size.h + layout.farCard;
        const shownRow = p && stays(p.y) && stays(rest);
        // Cards fade as they turn to the side of the model, before they pass behind it.
        if (p) alpha = veil * (1 - smooth(.25, .7, view.arrive)) * (1 - smooth(0, .7, view.era)) * Math.max((ahead ? 1 - smooth(coil.far * .72, coil.far, d) : 1 - smooth(seen * .5, seen, away)) * (1 - line.spread), shownRow ? smooth(.45, 1, line.spread) : 0);
        if (ahead && facing < 0 && line.spread < .02 && alpha > .04 && stage && item.cover.naturalWidth && item.cover.isConnected) {
          const em = unit * size_, w = Math.min(node.isMain ? 57 : 48, (node.isMain ? 29 : 27) * item.ratio) * layout.card / 57 * em;
          hidden_ = true; behind.push({ img: item.cover, crop: item.crop, at: point, turn, w, h: w / item.ratio, shade: duskAt(facing), alpha, open });
        }
      }
      // A card costs a phone several milliseconds to lay out and paint for the first time. The overview brings in a few
      // on each frame, and each comes up on its own, so the picture keeps moving.
      if (!wide) item.born = 0;
      if (wide && box.hidden && alpha > .04 && box !== document.activeElement) { if (room > 0) { room--; item.born = now; } else alpha = 0; }
      if (item.born) alpha *= Math.max(.05, smooth(0, 140, now - item.born));
      // A focused card is never hidden on its way in, or it would lose the focus.
      if (p && !wide && away < 1.6 && alpha > .04) {
        const [x, y, z] = linePoint(node.slot, line), em = layout.world / 57 * size_, w = node.isMain ? Math.min(57, 29 * item.ratio) : Math.min(48, 27 * item.ratio);
        lights.push({ away, at: [x, y, z], color: (moodOf(node) || [.5, .7, .9]).map(v => mix(v, 1, .18)), half: [w * em / 2, w * em / item.ratio / 2], k: alpha * (1 - line.spread) * mix(1, .30, smooth(0, 1, away)) * (1 - view.dive) });
      }
      const shown = alpha > .04 || (p !== null && box === document.activeElement);
      if (box.hidden === shown) box.hidden = !shown;
      // Covers a few chapters away are fetched before they are seen, or on a slow line the card arrives as a dark board.
      if (shown || (!wide && away < AHEAD)) {
        for (const img of item.images) if (img.dataset.src) { if (!shown || (ahead && away > 2)) img.fetchPriority = 'low'; img.src = img.dataset.src; }
        item.images = [];
      }
      if (!shown) continue;
      const at = `${p.matrix} translate(-50%,-50%)`, depth = lift && wide ? 2001 : isCurrent ? 2000 : Math.round(p.scale * 1000) - Math.round(away * 4);
      const dusk = ahead ? duskAt(facing) : .42, shade = Math.min(1, dusk + (1 - dusk) * (1 - smooth(.2, 2.2, away)) + line.spread + item.lift), sway = wide ? 0 : clamp(-d * 2.6 - view.yaw * 20 + view.speed * .12, -4, 4), key = `${at}|${alpha.toFixed(2)}|${depth}|${shade.toFixed(2)}|${sway.toFixed(1)}|${hidden_}|${open.toFixed(3)}`;
      if (item.key === key) continue;
      item.key = key;
      box.classList.toggle('lt-after', d > 0); box.classList.toggle('lt-deep', away > 1.5 || size_ < .8); box.classList.toggle('lt-tiny', tiny && !small); box.classList.toggle('lt-small', small); box.classList.toggle('lt-behind', hidden_); box.classList.toggle('lt-opening', open < .995); box.style.setProperty('--open', open.toFixed(3));
      box.style.transform = at; box.style.opacity = alpha.toFixed(2); box.style.zIndex = depth; box.style.setProperty('--shade', shade.toFixed(2)); box.style.setProperty('--sway', sway.toFixed(2));
    }
    lights.sort((a, b) => a.away - b.away);
    // Region headings of the overview
    heads_.forEach((head_, i) => {
      const p = line.spread > .5 && page.heads[i] !== undefined ? camera.place([-line.half, LOOK_Y + (view.pan - page.heads[i]) * line.rowRise, layout.radius], 0, 1, size.w, size.h) : null;
      const shown = p && p.y > layout.top - 40 && p.y < layout.bottom + 40; if (head_.hidden === Boolean(shown)) head_.hidden = !shown;
      if (shown) { head_.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translateY(-50%)`; head_.style.opacity = smooth(.5, 1, line.spread).toFixed(2); }
    });
  }

  // The stages of a chapter as lamps on the model, while that chapter is in front.
  const lit_ = new Map();
  function lampsNow(line) {
    if (cycle !== 1 || crossing() || view.era > .5 || line.spread > .5 || !hasGate(selected)) return null;
    if (lit_.layout !== layout) { lit_.clear(); lit_.layout = layout; }
    if (!lit_.has(selected)) {
      // They hang in the free part of the picture, between the bar and the cover. The front of the model is nearer than its axis.
      const height = y => (layout.horizon * size.h - y) / layout.unit / SCALE / 1.2, low = height(layout.sill - layout.card * .26 - 12), high = height(layout.top + 14);
      lit_.set(selected, { low, tall: clamp(high - low, .2, 1), items: lampsOf(window.PGRStageDirectory.entrancesOf(selected.bookId, ctx, stats)) });
    }
    const k = (1 - smooth(.30, .62, Math.abs(line.current - selected.slot))) * (1 - line.spread);
    return { field: lit_.get(selected), slot: selected.slot, k };
  }

  let frameId = 0, last = 0, scene = null, staged = false, day_ = '';
  // A long scene shows how far the reader has come in it, as the way between the cycles does.
  function showScene() {
    const on = Boolean(scene?.back > .02 && !crossing());
    if (on) meter.firstChild.style.width = `${((view.slot % 1 || (view.slot > selected.slot ? 1 : 0)) * 100).toFixed(1)}%`;
    const count = scene?.years >= 0 ? `第 ${Math.max(1, Math.round(scene.years * 365)).toLocaleString('en')} 天` : '';
    if (days.textContent !== count && count) days.textContent = count; days.classList.toggle('lt-on', Boolean(count));
    // White words over a bright sky need a darker ground.
    const bright = scene ? smooth(.34, .74, (scene.mid[0] + scene.mid[1] + scene.mid[2]) / 765 * (1 - scene.dark) + scene.white * .4).toFixed(1) : '0.0';
    if (bright !== day_) { day_ = bright; root.style.setProperty('--lt-day', bright); }
    if (on === staged) return;
    staged = on; root.toggleAttribute('data-scene', on);
    if (!on && !passing) showChapter();
  }
  // The way from one chapter to the next: out of the finished cover, its lamp lights, on to the next, into it.
  let step_ = stride && 'wait', drawn = 0, lit = 0;
  function strideOn(now) {
    if (step_ === 'wait') {
      // A cover that cannot be had is taken out of the card.
      const cover = cardMap.get(selected).box.querySelector('.lt-card-art img');
      if (stage?.loaded && (!cover || cover.naturalWidth) && ++drawn > 2) { step_ = 'lamp'; lit = now; view.diveTo = 0; cardMap.get(selected).box.prepend(el('i', 'lt-card-lantern lt-kindled')); } else if (performance.now() > stride.until) { step_ = 'end'; stride.done(false); }
    } else if (step_ === 'lamp') {
      const k = smooth(0, 340, now - lit); stage.kindle(cycle, selected.slot, k * percentOf(selected) / 100);
      if (k === 1 && view.dive < .12) { step_ = 'walk'; select(byId.get(stride.to)); }
    } else if (step_ === 'walk' && Math.abs(view.slot - selected.slot) < .12) { step_ = 'end'; view.diveTo = 1; root.classList.add('lt-diving'); setTimeout(() => stride.done(true), 380); }
  }
  // On a phone the search fills the screen. Nothing behind it can be seen then, unless its ground lets light through.
  function hidden() {
    const box = document.querySelector('.sfd[open]>.sfd-box'); if (!box) return false;
    const style = getComputedStyle(box), a = box.getBoundingClientRect(), b = stageBox.getBoundingClientRect();
    return /^rgb\(/.test(style.backgroundColor) && style.opacity === '1' && getComputedStyle(box.parentElement).opacity === '1' && style.clipPath === 'none' && /^0px$/.test(style.borderRadius) && a.left <= b.left && a.top <= b.top && a.right >= b.right && a.bottom >= b.bottom;
  }
  function frame(now) {
    frameId = requestAnimationFrame(frame);
    if (!size.w) return;
    if (stride) strideOn(now);
    if (++ticks % 20 === 0) { if (layout.phone) coilUp(); treeTurn(); }
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    limitPan();
    let settling = false;
    if (view.run) { view.passTo = clamp(view.passTo + view.run * dt / PLAY, 0, 1); if (view.passTo === (view.run > 0 ? 1 : 0)) view.run = 0; }
    const before = placeNow(), held_ = view.slot;
    // The line follows a finger closely and glides when it is released.
    for (const [name, to, speed] of [['slot', view.slotTo, drag ? 26 : 7.5], ['spread', view.wide && !era ? 1 : 0, 5.5], ['pass', view.passTo, drag ? 24 : 8], ['zoom', view.zoomTo, 9], ['pan', view.panTo, drag ? 26 : 9], ['yaw', view.yawTo, 4], ['pitch', view.pitchTo, 4], ...view.gate ? [] : [['dive', view.diveTo, 7]], ['era', era ? 1 : 0, 5], ['time', view.timeTo, 6], ['axis', era ? .5 : layout.axis, 7], ['horizon', era ? .5 : mix(layout.horizon, layout.farHorizon, smooth(0, 1, view.spread)), 9]]) {
      if (Math.abs(to - view[name]) > .0003) { view[name] = view.placed ? mix(view[name], to, 1 - Math.exp(-dt * speed)) : to; settling = true; } else view[name] = to;
    }
    // A step by key or card plays a scene at its own pace. Under wheel and finger it follows them.
    if (view.play && !drag && isScene(held_, lengths[cycle]) && Math.abs(view.slotTo - held_) < 1.05) { const most = dt * (stride ? 1.3 : .6); if (Math.abs(view.slot - held_) > most) { view.slot = held_ + Math.sign(view.slotTo - held_) * most; settling = true; } }
    if (view.gate && !(view.out && !stage?.loaded && now - view.out < 1200)) {
      if (view.out) { view.out = 0; unveil(); }
      if (view.dive !== view.diveTo) { view.dive = clamp(view.dive + Math.sign(view.diveTo - view.dive) * dt / APPROACH, 0, 1); settling = true; } else if (!view.dive) { view.gate = false; root.classList.remove('lt-gate'); }
    } else if (view.gate) settling = true;
    view.placed = true;
    if ((view.passTo === 0 || view.passTo === 1) && Math.abs(view.passTo - view.pass) < .012) view.pass = view.passTo;
    const after = placeNow();
    if (passing) showPass();
    // The approach waits for the model, though never for long, so that it does not end on an empty stage.
    if (view.arrive === 1 && !stage?.loaded && now - (view.waited ||= now) < 1200) settling = true;
    else for (const [name, speed] of [['pulse', 2.6], ['flash', 3.4], ['arrive', 1.5]]) if (view[name]) { view[name] = view[name] < .004 ? 0 : view[name] * Math.exp(-dt * speed); settling = true; }
    // Travel leans the camera into the turn and draws it back.
    view.speed = mix(view.speed, clamp((after - before) / dt, -16, 16), 1 - Math.exp(-dt * 9)); if (Math.abs(view.speed) < .01) view.speed = 0;
    // Cards keep their pixels while they move and are drawn sharp once they rest.
    root.classList.toggle('lt-moving', settling);
    // Asked again on every frame, so the first one that shows again is a new picture.
    if (!settling && stage?.loaded && hidden()) return;
    const line = lineNow(), k = line.spread, near = 1 - k;
    root.classList.toggle('lt-far', k > .5);
    scene = cycle !== 3 && view.era < .5 && k < .999 ? crossing() ? passAt(view.pass) : sceneAt(view.slot, boards[cycle]) : null; showScene();
    const rush = Math.min(1, Math.abs(view.speed) / 12), away = Math.sin(Math.min(1, view.pulse) * Math.PI) * .26 + rush * .13, arrive = view.arrive * view.arrive * (3 - 2 * view.arrive);
    // Entering a chapter flies into its picture until it fills the screen.
    // Through the gate the camera itself goes forward, right up to the model.
    const into = view.gate ? 1 + 4.6 * smooth(0, 1, view.dive) ** 1.6 : 1, dive = view.gate ? 0 : view.dive, p = view.pass, across = crossing(), zoom = view.zoom * mix(1, layout.phone ? .50 : .42, scene?.back || 0) * mix(1, mix(across ? 1 : 1 - away, .34, arrive), near) * mix(1, Math.max(size.w / layout.card, size.h / layout.card / .6) * 1.15, dive * dive);
    // The ground shakes with the scroll, never by the clock.
    const shaken = scene?.shake ? Math.sin(view.slot * 900) * .0032 * scene.shake : 0;
    const horizon = shaken + (dive ? mix(view.horizon, .5 - (layout.sill / size.h - view.horizon) * zoom, Math.min(1, dive * 1.4)) : view.horizon);
    camera.update({ range: mix(RANGE / view.zoom / into, 90, k), yaw: view.yaw * near, pitch: (BASE_PITCH + view.pitch) * near + .004, roll: (clamp(view.speed * .006, -.05, .05) - (scene?.tilt || 0) * .075) * near, lookY: LOOK_Y, axis: view.axis, horizon, unit: layout.unit * zoom * into / size.h, aspect: size.w / size.h });
    placeCards(line);
    if (!scrubbing) slider.value = trackAt(line.current);
    if (across && cycle === 2) line.part = 0;
    if (scene?.back && !across) line.part = mix(line.current / (line.count - 1), scene.look, scene.back);
    const seen_ = across && cycle === 1 ? cycles[1].nodes[clamp(Math.round(line.current), 0, line.count - 1)] : selected, dim = !across ? 1 : cycle === 1 ? 1 - smooth(.10, .30, p) : smooth(.95, 1, p);
    // The timeline is read along the trunk of the Tree of Life, which turns as the reader moves through the ages.
    const past = view.era > .5, trunk = past && { ...line, coil: null, current: view.time * 16, step: .3, count: 0, part: view.time };
    stage?.render({ camera, time: now / 1000, cycle: past ? 2 : cycle, region: past ? era_?.scene || 'weiyang' : regionPicture(seen_.regionId), line: trunk || line, reach: Math.max(.01, mix(coil ? coil.far * 1.2 : layout.phone ? 11 : 15, line.count * 2.4, k) * dim * (1 - .97 * Math.max(scene?.back || 0, view.gate ? smooth(0, .4, view.dive) : 0))), axis: view.axis, horizon, yaw: view.yaw, sway: Math.sin(now / 5200) * .035, light: past ? era_?.light : moodOf(seen_) || moodOf(selected), scene, lights: past ? [] : lights, behind: past ? [] : behind, lamps: lampsNow(line), rush: rush * near * (across ? .5 : 1), flash: across ? 0 : view.flash, inside: gated(selected) ? view.gate ? Math.max(.001, view.dive) : 0 : null,
      ground: (layout.sill - layout.card * (layout.phone ? .33 : .16)) / size.h, sill: layout.sill / size.h, away: scene?.back || 0, phone: layout.phone, treeWay: past ? '' : treeWay, treePace, towerShade, readCount: cycle === 3 ? 0 : cycles[cycle].nodes.filter(node => node.status === 'complete').length });
  }

  // --- Selection ---
  // `travel`: the reader is moving along the line, so the place under the pointer is kept and the panel waits.
  let settle = 0;
  function select(node, { focus = false, travel = false } = {}) {
    if (!node) return;
    const jump = node.cycle !== cycle, region = node.regionId !== selected.regionId;
    selected = node;
    if (jump) { cycle = node.cycle; buildCycle(); }
    view.run = 0; view.pass = view.passTo = cycle === 2 ? 1 : 0; if (passing) endPass();
    if (!travel || jump) {
      view.slotTo = node.slot; view.play = !jump && Math.abs(view.slot - node.slot) < 1.05;
      // Long jumps start a few chapters away. Winding past thirty covers would only be noise.
      if (jump || Math.abs(view.slot - node.slot) > (coil && node.slot > view.slot ? coil.far : 5)) view.slot = clamp(node.slot + (view.slot > node.slot && !jump ? 3 : -3), -1, cycles[cycle].nodes.length);
    }
    if (rowOf(node.slot) !== view.row || jump) { view.row = rowOf(node.slot); view.panTo = view.row; limitPan(); if (jump) view.pan = view.panTo; }
    if (jump) view.flash = 1; else if (region && !view.wide) view.pulse = 1;
    if (region) showPlate();
    view.arrive = Math.min(view.arrive, .3);
    updateSelection(); clearTimeout(settle);
    if (travel) settle = setTimeout(rest, 140); else rest();
    if (focus) {
      const box = cardMap.get(node)?.box;
      if (box) box.hidden = false;
      (box || stageBox).focus({ preventScroll: true });
    }
  }
  function rest() {
    if (disposed) return;
    renderDrawer(); persist();
    for (const delta of [1, -1]) { const near = neighbour(selected, delta); if (near) moodOf(near); }
    live.textContent = selected.extra ? `${nameOf(selected)}，番外 ${selected.regionName}` : `${nameOf(selected)}，${selected.regionName}，第 ${selected.globalOrder} 章，共 ${allNodes.length} 章`;
  }
  // Moves along the line by a fraction of a chapter. Whatever is nearest becomes the current chapter.
  function travel(slot) {
    const nodes = cycles[cycle].nodes; view.play = false;
    view.slotTo = clamp(slot, -.45, endOf(cycle) + (endOf(cycle) < nodes.length ? .45 : 0));
    const node = nodes[clamp(Math.round(view.slotTo), 0, nodes.length - 1)];
    if (node !== selected) select(node, { travel: true });
  }
  // --- The way between the cycles ---
  // It has its own place, 0 to 1, that wheel, finger and keys move back and forth. Nothing in it runs by the clock, so
  // it can be stopped or drawn back anywhere. Only the arrow buttons and the timeline play it. In the first half the
  // line winds back while the tower goes into the ground. The cycle changes in the dark. Then a door opens.
  let passing = false, spoken = '', opened_ = false;
  const crossing = () => cycle !== 3 && !(view.pass === view.passTo && view.pass === (cycle === 2 ? 1 : 0));
  function placeNow() {
    if (!crossing()) return view.slot;
    return cycle === 1 ? mix(view.slot, fork, smooth(.03, .47, view.pass)) : view.slot;
  }
  // Does a step from the current chapter lead onto the way?
  const leads = delta => !view.wide && (delta > 0 ? selected === lastFirst : selected === cycles[2].nodes[0]);
  function movePass(delta) {
    if (!passing) {
      if (selected.cycle === 2 || selected === lastFirst) origin = lastFirst;
      beginPass();
    }
    view.run = 0; view.passTo = clamp(view.passTo + delta, 0, 1);
  }
  // Put away without moving the focus: another view takes over.
  function shutDrawer() { if (!drawerOpen) return; drawerOpen = false; drawer.classList.add('lt-closed'); drawer.inert = true; info.setAttribute('aria-expanded', 'false'); measure(); }
  function beginPass() {
    passing = true; spoken = ''; root.dataset.pass = ''; plate.className = 'lt-plate'; passBox.hidden = false; view.slotTo = view.slot = selected.slot; view.pulse = view.flash = 0;
    shutDrawer();
    // The covers that fly by are fetched now.
    for (const [node, item] of cardMap) if (cycle === 1 && node.slot >= fork - 2 && node.slot <= selected.slot + 2) { for (const img of item.images) if (img.dataset.src) img.src = img.dataset.src; item.images = []; }
  }
  function playPass(direction) { movePass(0); view.run = direction; if (view.passTo === (direction > 0 ? 1 : 0)) view.run = 0; }
  // Whoever lets go near an end arrives there.
  function restPass() { if (view.passTo < .05) view.passTo = 0; else if (view.passTo > .95) view.passTo = 1; }
  function endPass() { passing = false; delete root.dataset.pass; passBox.hidden = true; showChapter(); }

  function turnPass(node) {
    const held = cards.contains(document.activeElement);
    selected = node; cycle = node.cycle; buildCycle(); view.slot = view.slotTo = node.slot; view.row = rowOf(node.slot); view.panTo = view.pan = view.row; limitPan();
    updateSelection(); rest(); if (held) stageBox.focus({ preventScroll: true });
  }
  function showPass() {
    const p = view.pass;
    if (cycle === 1 && p >= .5) turnPass(cycles[2].nodes[0]); else if (cycle === 2 && p < .5) turnPass(origin);
    if (!crossing()) { endPass(); rest(); if (cycle === 2) showPlate(); return; }
    // Someone who has not finished chapter 33 sees the picture without being told what it means.
    const told = opened_ || reset?.stats.complete, half = p < .5, part = half ? 'before' : p < .97 ? 'dawn' : 'after', key = part + told + origin.id;
    passYear.style.opacity = told ? (smooth(.07, .15, p) * (1 - smooth(.40, .47, p))).toFixed(3) : 0;
    const year = `约 ${Math.round(mix(2227, 2191, smooth(.05, .42, p)))} 年`; if (passYear.textContent !== year) passYear.textContent = year;
    passWords.style.opacity = (smooth(.85, .90, p) * (1 - smooth(.95, .985, p))).toFixed(3);
    passHint.style.opacity = (1 - smooth(.10, .17, p)).toFixed(3);
    meter.firstChild.style.width = `${(p * 100).toFixed(1)}%`;
    if (key === spoken) return;
    spoken = key;
    passHint.textContent = `${layout.phone ? '继续向左滑' : '继续滚动或拖动'}，${told ? '把时间推回去' : '走向二周目'}`;
    passWords.replaceChildren(...told ? [el('span', '', '空中花园'), el('strong', '', '9:00 A.M.'), el('span', '', '约 2191 年，夏')] : [el('strong', '', '二周目')]);
    chapter.textContent = told ? { before: '时间倒流', dawn: '回到那个早上', after: '二周目' }[part] : part === 'before' ? '一周目的尽头' : '二周目'; chapter.title = ''; fitTitle();
    tags.replaceChildren(el('span', 'lt-place', '一周目 → 二周目')); facts.textContent = ''; progress.textContent = '前后滑动都可以，随时能停';
    jump.hidden = false;
    for (const b of [back, on]) { b.disabled = false; const label = Number(b.dataset.step) < 0 ? '倒回一周目' : '播放到二周目'; b.setAttribute('aria-label', label); b.title = label; }
    // Chapter 33 is followed by side stories. The reader chooses between them and the second cycle.
    const more = lastFirst.slot - origin.slot; door.hidden = !(half && more); if (more) { door.lastChild.textContent = layout.phone ? '先读番外' : `先读 ${more} 篇番外`; door.setAttribute('aria-label', `先读 ${more} 篇番外`); }
    live.textContent = `${chapter.textContent}。${told && part === 'dawn' ? '空中花园，上午 9:00，约 2191 年夏。' : ''}`;
  }
  function setWide(on) {
    if (passing) select(selected);
    // The overview is about the whole line, so the notes of one chapter leave with their button.
    if (on) shutDrawer();
    view.wide = on; root.dataset.wide = on; measure(); view.zoomTo = 1; view.row = rowOf(selected.slot); view.panTo = view.row; limitPan();
    if (on) view.pan = view.panTo; else { view.slotTo = selected.slot; view.slot = selected.slot; }
    // Named by what it does next. A phone shows the picture alone.
    const name = on ? '近看' : '总览'; overview.setAttribute('aria-label', name); overview.title = name; overview.lastChild.textContent = name;
    persist();
  }
  const neighbour = (node, delta) => (node.extra ? extras : allNodes)[node.globalOrder - 1 + delta] || null;
  function toCard() { const { box } = cardMap.get(selected); box.hidden = false; box.focus({ preventScroll: true }); }
  // What pressing the chapter in front does: back to the line where the reader stopped, or in from its start.
  function goIn(node) { if (stopped(node)) { persist(); resume.run(); } else if (node.available) enter(node); else openRoles?.(); }
  function enter(node) {
    if (view.diveTo) return;
    persist(); greeted();
    const open = colour => { if (!disposed) openStory(node, colour); else if (colour) unveil(); };
    if (view.wide || document.hidden) { open(); return; }
    if (gated(node)) {
      const colour = mistColour(moodOf(node));
      view.gate = true; view.diveTo = 1; view.dive = 0; root.classList.add('lt-gate'); root.inert = true;
      closeMist(colour, true, () => open(colour), APPROACH * 1000 - 620); return;
    }
    view.diveTo = 1; root.classList.add('lt-diving'); setTimeout(open, 430);
  }
  // Through the model and the mist into the chapter's map. It needs the 3D picture.
  const gated = node => Boolean(stage && node.cycle === 1 && hasGate(node));
  const firstToRead = nodes => nodes.includes(nextNode) ? nextNode : nodes.find(node => node.available && node.status !== 'complete') || nodes[0];
  const switchCycle = id => { if (id !== cycle) select(firstToRead(cycles[id].nodes)); };

  // One chapter on or back. Between two chapters it leads to the nearer one first, and after the last it shows the last picture.
  function stepBy(delta) {
    const to = neighbour(selected, delta);
    if ((view.slotTo - selected.slot) * delta < -.02) select(selected);
    else if (to) select(to);
    else if (delta > 0 && endOf(cycle) > selected.slot) { view.slotTo = endOf(cycle); view.play = true; persist(); }
  }

  // --- Rail, title and tabs ---
  // Regions share the track's width evenly, so short regions keep a usable button. The handle follows that scale.
  let railButtons = [], spans = [], scrubbing = false;
  const trackAt = slot => { const at = Math.max(0, spans.findLastIndex(span => slot >= span.from - .5)), { from, count } = spans[at]; return Math.round((at + clamp((slot - from + .5) / count, 0, 1)) / spans.length * 1000); };
  const slotAt = value => { const at = Math.min(spans.length - 1, Math.floor(value / 1000 * spans.length)), { from, count } = spans[at]; return Math.min(from + count - 1, from + Math.floor((value / 1000 * spans.length - at) * count)); };
  // The place where the reader stopped, as a lantern above the track. Beside the handle it would only repeat it, so it
  // shows the way back once the reader has gone elsewhere.
  let lantern = null;
  function buildLantern() {
    const here = cycles[cycle].nodes.find(latest); lantern = null;
    if (here) {
      const box = button('lt-lantern', `上次读到：${nameOf(here)}`, () => select(here));
      box.onfocus = () => nameLantern(true); box.onblur = () => nameLantern(false);
      lantern = { node: here, box };
    }
    lanterns.replaceChildren(...lantern ? [lantern.box] : []); nameLantern(false); placeLantern();
  }
  // The handle's centre starts 8 pixels inside the track.
  function placeLantern() {
    const width = lanterns.clientWidth; if (!lantern || !width) return;
    const { node, box } = lantern, x = lantern.x = trackAt(node.slot) / 1000 * width, reached = Math.abs(x - trackAt(selected.slot) / 1000 * width) < 24;
    box.style.left = `${x.toFixed(1)}px`;
    if (reached && document.activeElement === box) slider.focus({ preventScroll: true });
    box.hidden = reached;
  }
  function nameLantern(on) {
    lanternName.hidden = !on; lantern?.box.classList.toggle('lt-lantern-near', on);
    if (on) { lanternName.textContent = lantern.box.getAttribute('aria-label'); lanternName.style.left = `${lantern.x + 8}px`; lanternName.classList.toggle('lt-lantern-late', lantern.x > lanterns.clientWidth / 2); }
  }
  const nearLantern = ({ clientX, pointerType }) => Boolean(lantern && !lantern.box.hidden)
    && Math.abs(slider.getBoundingClientRect().left + 8 + lantern.x - clientX) <= (pointerType === 'mouse' ? 10 : 22);
  function buildCycle() {
    root.dataset.cycle = cycle;
    cycleButtons.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.cycle) === cycle)));
    let from = 0;
    spans = cycles[cycle].regions.map(region => { const span = { from, count: region.nodes.length }; from += span.count; return span; });
    railButtons = cycles[cycle].regions.map(region => {
      const b = button('lt-region', '', () => select(firstToRead(region.nodes)), icon(region.icon || region.id, 16), el('span', '', region.name));
      b.title = [region.range, region.subtitle].filter(Boolean).join(' · '); b.dataset.region = region.id;
      return b;
    });
    regionBox.replaceChildren(...railButtons); buildLantern();
    buildCards(); paginate();
    heads_ = cycles[cycle].regions.map(region => {
      const read = region.nodes.filter(node => node.status === 'complete').length;
      return el('h3', 'lt-group', icon(region.icon || region.id, 20), region.name, region.range && region.range !== region.name && el('span', '', region.range), el('span', '', `${read} / ${region.nodes.length} 已读`));
    });
    cards.append(...heads_);
  }
  function updateSelection() {
    if (!passing) showChapter(); wearMood();
    slider.setAttribute('aria-valuetext', nameOf(selected));
    for (const b of railButtons) {
      if (b.dataset.region === selected.regionId) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    for (const [node, { box }] of cardMap) {
      box.classList.toggle('lt-current', node === selected);
      box.classList.toggle('lt-upcoming', waiting(node));
      if (node === selected) box.setAttribute('aria-current', 'true'); else box.removeAttribute('aria-current');
    }
  }

  // --- Region name behind the cards ---
  // Width in em, with `gap` between the letters. Chinese names have two letters, an English word has ten.
  const ruler = document.createElement('canvas').getContext('2d');
  const wide = (text, gap) => ruler.measureText(text).width / 100 + ([...text].length - 1) * gap;
  function showPlate() {
    const region = cycles[cycle].regions.find(item => item.id === selected.regionId);
    const next = el('h2', 'lt-plate lt-plate-on', el('strong', '', region.name), region.range && region.range !== region.name && el('span', '', region.range), region.subtitle && el('span', '', region.subtitle));
    ruler.font = `900 100px ${getComputedStyle(root).fontFamily}`;
    next.style.setProperty('--long', Math.max(...region.name.split(/\s+/).map(word => wide(word, .2))).toFixed(2));
    plate.replaceWith(next); plate = next;
    // The letters come in from far apart only where that fits on one line. Otherwise they would be cut, or change lines on the way.
    const name = next.firstChild, size = parseFloat(getComputedStyle(name).fontSize); next.classList.toggle('lt-plate-long', size * wide(region.name, .9) > next.clientWidth - 24);
    // A name of several lines also has to fit between the bars.
    const over = [...next.children].reduce((sum, part) => sum + part.offsetHeight, 0) - next.clientHeight;
    if (over > 0) name.style.fontSize = `${Math.floor(size * (1 - over / name.offsetHeight))}px`;
  }
  // The main colour of a chapter's cover, for the light in the scene. Strong colours count for more than grey.
  const moods = new Map();
  function moodOf(node) {
    if (moods.has(node)) return moods.get(node);
    moods.set(node, null);
    const img = new Image(), src = coverOf(node, img, () => {
      const c = el('canvas'); c.width = c.height = 14;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 14, 14);
      const d = x.getImageData(0, 0, 14, 14).data, sum = [0, 0, 0]; let weight = 0;
      for (let i = 0; i < d.length; i += 4) {
        const hi = Math.max(d[i], d[i + 1], d[i + 2]) / 255, lo = Math.min(d[i], d[i + 1], d[i + 2]) / 255, w = .01 + (hi - lo) ** 1.6 * hi;
        weight += w; sum.forEach((v, j) => { sum[j] += (d[i + j] / 255) ** 2.2 * w; });
      }
      const mean = sum.map(v => v / weight), peak = Math.max(...mean, .001), floor = Math.min(...mean) / peak * .85;
      moods.set(node, mean.map(v => clamp((v / peak - floor) / (1 - floor), .06, 1))); if (node === selected) wearMood();
    });
    img.src = src;
    return null;
  }

  // The same colour marks the interface. It is lifted until dark text on it reads well.
  function wearMood() {
    let mood = moodOf(selected); if (!mood) return;
    const red = smooth(.35, .7, mood[0] - Math.max(mood[1], mood[2])); mood = [mood[0], mix(mood[1], .46, red), mix(mood[2], .10, red)];
    const light = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], goal = .40, now = light(mood), to = Math.max(.14, now < goal ? (goal - now) / (1 - now) : 0), dim = Math.min(1, .62 / mix(now, 1, to));
    root.style.setProperty('--lt-now', `rgb(${mood.map(v => Math.round((mix(v, 1, to) * dim) ** (1 / 2.2) * 255)).join(' ')})`);
  }

  // --- The current chapter: title and buttons follow every step ---
  function showChapter() {
    const node = selected, done = percentOf(node); placeLantern();
    // On the way to the next chapter the name goes with the picture: the one that is finished, then the next.
    if (stride) {
      const next = node.id === stride.to; tags.replaceChildren(el('span', next ? 'lt-upnext' : 'lt-kind', next ? '下一章' : '已读完'));
      chapter.textContent = titleOf(node); fitTitle(); return;
    }
    tags.replaceChildren(...[el('span', 'lt-place', node.regionName), waiting(node) && !stopped(node) && el('span', 'lt-upnext', node.status === 'reading' ? '继续阅读' : '下一章'),
      node.recommended && el('span', 'lt-rec', icon('star', 12), '推荐'), node.voiced && el('span', 'lt-voice', '全语音'), node.skippable && el('span', 'lt-skip', '可跳过'), !node.isMain && el('span', 'lt-kind', siteText(node.sub || node.kind))].filter(Boolean));
    chapter.textContent = titleOf(node); chapter.title = chapter.textContent; fitTitle();
    facts.textContent = [node.wordCount, node.readTime].filter(value => /^[\d.]+(?:万字|小时)$/.test(value)).map(sized).join(' · ') || (node.stats.total ? `${node.stats.total} 节` : '');
    progress.textContent = !node.available ? '本库未收录' : node.status === 'complete' ? '已读完' : node.status === 'reading' ? `已读 ${done}%` : '未开始';
    meter.firstChild.style.width = `${done}%`;
    jump.hidden = true;
    for (const b of [back, on]) {
      const delta = Number(b.dataset.step), to = neighbour(node, delta), more = !to && delta > 0 && endOf(cycle) > node.slot, label = delta < 0 ? '上一章' : more ? '最后一幕' : '下一章';
      if (!to && !more && document.activeElement === b) toCard();
      b.disabled = !to && !more; b.setAttribute('aria-label', to ? `${label}：${nameOf(to)}` : label); b.title = to ? `${label}：${nameOf(to)}` : '';
    }
    door.hidden = true;
    info.classList.toggle('lt-has-tips', node.tips.length > 0);
    info.setAttribute('aria-label', node.tips.length ? '章节资料，含阅读提示' : '章节资料');
  }

  // --- Drawer: a panel beside the picture on wide screens, a sheet above the buttons on a phone ---
  function setDrawer(open) {
    if (open && view.wide) return;
    drawerOpen = open; if (open && unwritten) renderDrawer(); drawer.classList.toggle('lt-closed', !open); drawer.inert = !open; info.setAttribute('aria-expanded', String(open));
    measure(); persist();
    (open ? drawer.querySelector('.lt-close') : info).focus({ preventScroll: true });
  }
  const block = (name, title, tone, ...content) => el('section', 'lt-block', el('h4', tone, icon(name, 16), title), ...content);
  function tips(node) {
    if (!node.tips.length) return null;
    const many = node.tips.length > 1;
    const list = el(many ? 'ol' : 'ul', '', ...node.tips.map(tip => el('li', '', tip.label && el('b', '', tip.label), tip.text, ...figures(node, tip))));
    return el('section', 'lt-tips', el('h4', '', icon('bulb', 17), '阅读提示'), list);
  }
  // A real link, so opening it in another tab works too. The picture loads only when asked for.
  function figures(node, { figures: names = [], text }) {
    return names.map((name, i) => {
      const link = el('a', '', names.length > 1 ? `查看配图 ${i + 1}` : '查看配图');
      link.href = `/api/v1/lifetree-assets/${name}.jpg`; link.target = '_blank';
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault(); openFigure(link, `${nameOf(node)} · ${names.length > 1 ? `配图 ${i + 1}` : '配图'}`, text);
      });
      return link;
    });
  }
  // The guide writes 1.1万字 and 0.7小时. {1} is the same count in thousands, for languages that count so.
  function sized(value) { const n = parseFloat(value); return value.endsWith('字') ? globalThis.PGRText?.lang === 'en' ? siteText('{0}千字', Math.round(n * 10)) : siteText('{0}万字', n) : siteText('{0}小时', n); }
  // Nobody sees the notes while they are closed. They are written when they open, not at every chapter that passes.
  let unwritten = false;
  function renderDrawer() {
    unwritten = !drawerOpen; if (unwritten) return;
    const node = selected;
    // A playable character leads to that character's page, anybody else to their file and lines.
    const cast = peopleOf(node, imageUrl), people = cast.length ? block('users', '相关人物', '', el('div', 'lt-people', ...cast.map(item => {
      const face = el('i', 'lt-face', item.image ? '' : item.name[0]);
      if (item.image) { const img = el('img'); img.src = item.image; img.alt = ''; img.loading = 'lazy'; img.onerror = () => { face.textContent = item.name[0]; }; face.append(img); }
      const tile = button('lt-person', `${[item.name, item.trade].filter(Boolean).join(' · ')}，${item.character ? '角色剧情' : '人物档案和台词'}`, () => { persist(); if (item.character) openRoles?.(item.character); else openPerson?.(item.person, node.book); }, face, el('span', '', item.name), item.trade && el('small', '', item.trade));
      tile.dataset.person = item.character || item.person;
      return tile;
    }))) : null;
    const added = node.attached.length ? block('door', '附加剧情', '', ...node.attached.map(({ book, label, stats: count }) => {
      const row = button('lt-row', '', () => openBook(book), el('span', '', label), el('small', '', count.complete ? '已读完' : count.read ? `已读 ${count.percent}%` : `${count.total} 节`), icon('next', 16));
      row.dataset.book = book.id;
      return row;
    })) : null;
    // Where the chapter stands in the world's own time. The order of reading is not the order of events.
    const times = timelineOf(node), when = times.length ? block('era', '故事里的时间', '', ...times.map(item => button('lt-row lt-when', '', () => setEra(true, item.id), el('span', '', item.when), el('small', '', item.now ? '本章发生时' : '本章回忆'), icon('next', 16)))) : null;
    const route = onMap(node.book), place = route && el('a', 'lt-row lt-on-map', el('span', '', '跟着这一章走一遍'), el('small', '', '打开世界地图'), icon('external', 16));
    if (place) { place.href = route; place.target = '_blank'; place.rel = 'noopener noreferrer'; }
    const places = [...new Map((node.book?.chapters || []).flatMap(placesIn).map(item => [item.id, item])).values()].map(({ name, href }) => {
      const link = el('a', 'lt-spot', siteText(name)); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label', `在世界地图上看${siteText(name)}`); return link;
    });
    const where = (place || places.length > 0) && block('compass', '故事里的地点', '', place, places.length > 0 && el('div', 'lt-spots', ...places));
    const about = node.note && el('p', 'lt-none', node.note);
    const parts = [added, tips(node), when, where, about, people].filter(Boolean);
    const credit = el('p', 'lt-credit', `阅读顺序参考自${STATION.name}（${STATION.author}），感谢整理。`, stationLink('', '打开剧情小站', icon('external', 14)));
    const body = el('div', 'lt-body', ...parts.length ? parts : [el('p', 'lt-none', '这一章没有更多资料。')], credit);
    body.tabIndex = 0; body.setAttribute('role', 'region'); body.setAttribute('aria-label', `${nameOf(node)}的资料`);
    const inside = drawer.contains(document.activeElement);
    drawer.replaceChildren(el('i', 'lt-handle'), el('header', 'lt-panel-head', el('h4', '', nameOf(node)), button('lt-close', '收起章节资料', () => setDrawer(false), icon('close', 20))), body);
    if (inside) drawer.querySelector('.lt-close').focus({ preventScroll: true });
  }

  // --- Search ---
  let menuBox = null;
  function toggleMenu(open = !menuBox) {
    menuButton.setAttribute('aria-expanded', String(open));
    if (!open) { menuBox?.remove(); menuBox = null; return; }
    if (menuBox) return;
    const items = [...tools, PGRSiteNews.title && { id: 'news', icon: 'bell', name: '公告', note: PGRSiteNews.title, run: () => { menuButton.focus({ preventScroll: true }); PGRSiteNews.open(); } },
      layout.phone && mapButton && { id: 'map-site', icon: 'compass', name: '地图站', note: '在世界地图上看剧情发生在哪', run: () => mapButton.click() },
      layout.phone && { id: 'reading-guide', icon: 'book', name: '指南', note: '按什么顺序读、怎么读', run: () => openGuide(menuButton) },
      layout.phone && { id: 'about', icon: 'info', name: '关于', note: '制作、联系和致谢', run: () => openAbout(menuButton) },
      layout.phone && canSpeak && { id: 'language', icon: 'languages', name: '语言', note: 'Language', run: () => openLanguage(menuButton) },
      window.PGRSiteMusic?.ready && { id: 'music', icon: 'sound', name: PGRSiteMusic.on ? '关掉背景音乐' : '打开背景音乐', note: '目录和每张地图放游戏里的曲子', run: () => { PGRSiteMusic.turn(!PGRSiteMusic.on); menuButton.focus({ preventScroll: true }); } },
      openMarks && { id: 'marks', icon: 'history', name: '设置阅读进度', note: '在游戏里读过的，在这里标出来', run: () => { menuButton.focus({ preventScroll: true }); openMarks(); } },
      window.PGRReader?.canAdd() && { id: 'install', icon: 'home', name: '安装为应用', note: '添加到桌面，像 App 一样打开', run: install }].filter(Boolean);
    menuBox = el('nav', 'lt-search lt-menu', ...items.map(item => {
      const face = [icon(item.icon, 20), el('span', '', el('b', '', item.name), item.note && el('small', '', item.note))];
      const b = button('lt-menu-item', '', () => { toggleMenu(false); persist(); item.run(); }, ...face);
      b.dataset.gd = item.id; b.toggleAttribute('data-news', item.id === 'news' && PGRSiteNews.unread);
      return b;
    }));
    menuBox.setAttribute('aria-label', '更多');
    root.append(menuBox); menuBox.querySelector('button').focus();
  }
  // The search (story-find.mjs) sends the reader to a chapter here.
  root.addEventListener('pgr-chapter', event => { const node = byId.get(event.detail); if (era) setEra(false); if (node) select(node, { focus: true }); });
  root.addEventListener('pointerdown', event => { if (menuBox && !menuBox.contains(event.target) && !menuButton.contains(event.target)) toggleMenu(false); });

  // --- Dialogs ---
  // Escape closes the dialog only; the directory behind it stays open.
  function showDialog(dialog, focus, opener) {
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', event => { event.stopPropagation(); dialog.remove(); opener.focus(); });
    dialog.addEventListener('cancel', event => event.stopPropagation());
    root.append(dialog); dialog.showModal(); focus.focus();
  }
  function openFigure(link, title, text) {
    const dialog = el('dialog', 'lt-figure'), img = el('img'), close = button('lt-close', '关闭配图', () => dialog.close(), icon('close', 20));
    const view = button('lt-figure-view', '放大配图', () => {
      const large = dialog.classList.toggle('lt-large');
      view.setAttribute('aria-label', large ? '缩小配图' : '放大配图');
      if (large) view.scrollTo((view.scrollWidth - view.clientWidth) / 2, (view.scrollHeight - view.clientHeight) / 2);
    }, img);
    dialog.setAttribute('aria-label', title);
    img.alt = `${title}：${text}`; img.src = link.href;
    img.onerror = () => view.replaceWith(el('p', 'lt-figure-miss', '没有找到这张配图。'));
    dialog.append(el('header', '', el('h2', '', title), close), view);
    showDialog(dialog, close, link);
  }
  // One page over the directory. `closed` runs once it is gone.
  function openPage(kind, name, body, opener, closed) {
    const dialog = el('dialog', 'lt-page'), title = el('h2', '', name);
    dialog.dataset.page = kind; title.id = 'lt-page-title'; title.tabIndex = -1; dialog.setAttribute('aria-labelledby', title.id);
    dialog.append(el('header', 'lt-page-head', title, button('lt-close', `关闭${name}`, () => dialog.close(), icon('close', 20))), body);
    if (closed) dialog.addEventListener('close', closed);
    // For the notices, which stand outside.
    document.body.dataset.ltPage = kind; dialog.addEventListener('close', () => { if (document.body.dataset.ltPage === kind) delete document.body.dataset.ltPage; });
    showDialog(dialog, title, opener);
    return dialog;
  }
  function openGuide(opener = guideButton) {
    greeted();
    // Every part of the directory has to be in view. What the reader had open comes back afterwards.
    if (passing) select(selected);
    const wide = view.wide, notes = drawerOpen;
    if (wide) setWide(false);
    if (drawerOpen) setDrawer(false);
    const places = { card: () => cardMap.get(selected)?.box.querySelector('.lt-card-art'), cycles: () => tabs, rail: () => rail, menu: () => menuButton, search: () => searchButton, info: () => info, era: () => eraButton };
    openTour({ root, el, button, icon, opener, find: key => places[key]?.(), around: () => [head, tabs, ...bar.querySelectorAll('.lt-tool')],
      picture: kind => { const node = kind === 'extra' && cycles[3].nodes[0] || selected; return node.coverUrl || region_(node); },
      closed: () => { if (disposed) return; if (wide) setWide(true); if (notes) setDrawer(true); } });
  }
  // The very page of the reading options (About.tsx), like the credits after a film.
  function openAbout(opener = aboutButton) {
    const body = el('div', 'lt-page-body lt-about'), first = cycles[1].nodes[0];
    // The first chapter's picture, which tells nobody anything they have not read.
    openPage('about', '关于', body, opener, window.PGRReader.about(body)).style.setProperty('--about-picture', `url("${first.coverUrl || region_(first)}")`);
  }
  // The same rows as in the reading options (Language.tsx), on a strip from the edge. Another first language reloads the
  // page; the strip is still there afterwards, so that the reader sees what it became.
  const AGAIN = 'pgr-language-strip';
  const again = on => { try { if (on) sessionStorage.setItem(AGAIN, '1'); else sessionStorage.removeItem(AGAIN); } catch { /* opened again by hand */ } };
  function openLanguage(opener = speakButton, still = false) {
    const body = el('div', 'lt-page-body lt-speak'), leave = window.PGRReader.language(body, language);
    const dialog = openPage('language', '语言', body, opener, () => { again(false); leave(); });
    if (still) dialog.dataset.still = '';
    body.addEventListener('click', event => again(Boolean(event.target.closest('button')) && event.target.closest('.so-row') === body.querySelector('.so-row')), true);
  }
  // The browser's own window where it offers one, or @khmyznikov/pwa-install dialog (TurnTour.tsx).
  function install() {
    menuButton.focus({ preventScroll: true });
    window.PGRReader.openInstall();
  }
  // Said once, to whoever opens the directory for the first time. It stays until it is answered or a chapter is opened.
  const GREETED = 'pgr-directory-greeted';
  let greeting = null;
  function greeted() {
    try { localStorage.setItem(GREETED, '1'); } catch { /* said again next time */ }
    greeting?.remove(); greeting = null;
  }
  function greet() {
    try { if (localStorage.getItem(GREETED)) return; } catch { return; }
    firstVisit();
    greeting = el('aside', 'lt-first', el('p', '', el('b', '', FIRST.name), FIRST.text),
      el('div', '', button('lt-first-guide', '', () => openGuide(), icon('book', 18), el('span', '', '看阅读指南')), button('lt-first-ok', '', () => { greeted(); toCard(); }, el('span', '', '知道了'))));
    greeting.setAttribute('aria-label', '阅读顺序');
    root.append(greeting);
  }
  greet();
  // Then, once, that the site can be installed (install-ask.mjs). Everything else that comes up by itself goes first.
  function remind() {
    if (disposed || !mayAsk(resume)) { reminding = false; return; }
    reminding = true;
    if (!stride && !root.dataset.stride && !document.hidden && root.dataset.era !== 'true' && !window.PGRSiteNews?.waiting && !window.PGRSiteMusic?.telling && !document.querySelector('.pgr-notice:not([data-leaving]),dialog[open],pgr-dialog[open],.lt-first,.lt-menu,.lt-gate,.lt-drawer:not(.lt-closed),.sfd')) {
      asked();
      const leave = closed => { quiet(closed); strip.remove(); }, words = window.PGRReader.addWhy();
      const strip = el('aside', 'lt-first lt-ask', el('p', '', el('b', '', '安装为应用'), words),
        el('div', '', button('lt-first-ok', '', () => { leave(false); install(); }, icon('home', 18), el('span', '', window.PGRScreen.canInstall ? '安装' : '怎么安装')), button('lt-ask-close', '关闭', () => { leave(true); toCard(); }, icon('close', 18))));
      strip.setAttribute('aria-label', '安装为应用');
      root.append(strip); reminding = false;
      return;
    }
    setTimeout(remind, 1000);
  }
  // The browser offers to install when it likes: the reminder and an open menu follow.
  function offered() { if (menuBox) { toggleMenu(false); toggleMenu(true); } if (!reminding) { reminding = true; setTimeout(remind, 1000); } }
  let reminding = true;
  setTimeout(remind, 1500); window.addEventListener('pgr-install', offered);
  try { if (canSpeak && sessionStorage.getItem(AGAIN)) { again(false); queueMicrotask(() => { if (!disposed) openLanguage(speakButton, true); }); } } catch { /* opened again by hand */ }

  // --- The world timeline, over the same stage ---
  let era = timeline, era_ = null, chronicle = null;
  function setEra(open, focus) {
    if (open === Boolean(chronicle)) { if (open) chronicle.show(focus); return; }
    if (passing) select(selected);
    era = open; root.dataset.era = open;
    if (cycle !== 2) view.flash = 1;
    toggleMenu(false);
    for (const part of [bar, dock, stageBox]) part.inert = open;
    drawer.inert = open || !drawerOpen;
    if (open) {
      chronicle = mountTimeline({ root, el, icon, button, nodes: everything, coverOf, imageUrl, state, focus,
        onMove: (place, scene) => { view.timeTo = place; era_ = scene; },
        go: node => { setEra(false); select(node); toCard(); }, enter: node => { persist(); openStory(node); }, close: () => setEra(false),
        replay: !reset ? null : () => { setEra(false); if (view.wide) setWide(false); opened_ = true; select(reset); origin = reset; view.slot = reset.slot; view.flash = 0; stageBox.focus({ preventScroll: true }); playPass(1); } });
    } else { chronicle.dispose(); chronicle = null; eraButton.focus({ preventScroll: true }); }
    if (open !== timeline) onTimeline?.(open);
    timeline = open;
  }

  // --- Pointer, wheel and keys ---
  // Dragging moves the line itself: the card under the finger stays under it. A flick carries on.
  const pointers = new Map();
  let moved = false, pinch = 0, drag = null;
  function zoomBy(factor) {
    view.zoomTo = clamp(view.zoomTo * factor, .7, 1.6);
    if (!view.wide && view.zoomTo < .76) setWide(true); else if (view.wide && view.zoomTo > 1.5) setWide(false);
  }
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const cardStep = () => layout.radius * Math.sin(layout.step) * layout.unit * 1.45;
  // Sideways moves along the line. On a phone, up opens the chapter's notes. The title takes the same gestures as the picture.
  const press = event => {
    if (event.button) return;
    if (!pointers.size) moved = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, fromX: event.clientX, fromY: event.clientY });
    if (pointers.size === 2) { pinch = spread(); moved = true; drag = null; }
  };
  const move = event => {
    if (event.pointerType === 'mouse' && !drag) {
      // The scene leans a little towards the pointer.
      view.yawTo = (event.clientX / size.w - view.axis) * -.16; view.pitchTo = clamp((event.clientY / size.h - .5) * .07, -.04, .05);
    }
    const p = pointers.get(event.pointerId);
    if (!p) return;
    if (event.pointerType === 'mouse' && !event.buttons) { lift(event); return; }
    const dx = event.clientX - p.x, dy = event.clientY - p.y;
    p.x = event.clientX; p.y = event.clientY;
    if (pointers.size === 2) { const now = spread(); if (pinch) zoomBy(now / pinch); pinch = now; return; }
    if (!moved && Math.hypot(p.x - p.fromX, p.y - p.fromY) < 6) return;
    if (!moved) {
      moved = true; event.currentTarget.setPointerCapture(event.pointerId);
      const upright = layout.phone && !view.wide && Math.abs(p.y - p.fromY) > Math.abs(p.x - p.fromX);
      if (upright && !passing) { if (p.y < p.fromY !== drawerOpen) setDrawer(!drawerOpen); return; }
      drag = { slot: view.slotTo, speed: 0, at: event.timeStamp, upright }; stageBox.classList.add('lt-dragging');
    }
    if (!drag) return;
    const dt = Math.max(1, event.timeStamp - drag.at), step = view.wide ? -dy / (layout.row * view.zoomTo) : -(drag.upright ? dy : dx) / (cardStep() * view.zoomTo);
    drag.at = event.timeStamp; drag.speed = mix(drag.speed, step / dt, .5);
    if (view.wide) { view.panTo += step; limitPan(); return; }
    if (drag.upright && !passing) return;
    // On the way itself an upward pull leads on as well.
    if (alongPass(step, -(drag.upright ? dy : dx) / (size.w * (layout.phone ? 1.7 : .95)), drag.slot + step)) { drag.passed = true; return; }
    drag.slot += step * ease(drag.slot, step, lengths[cycle]); travel(drag.slot);
  };
  // Moves on the way between the cycles, or steps onto it when `slot` lies past the end of a cycle. `step` is in chapters,
  // `share` in parts of the way. Returns false where ordinary chapters take over, so that one drag can do all of it.
  function alongPass(step, share, slot) {
    if (!passing && (view.wide || !(cycle === 1 ? slot > lastFirst.slot && selected === lastFirst : cycle === 2 && slot < 0 && selected.slot === 0))) return false;
    if (passing && drag && (share < 0 ? view.passTo === 0 && view.pass < .02 : view.passTo === 1 && view.pass > .98)) { view.pass = view.passTo; endPass(); drag.slot = selected.slot; return false; }
    movePass(share); return true;
  }
  for (const box of [stageBox, head]) { box.addEventListener('pointerdown', press); box.addEventListener('pointermove', move); }
  function lift(event) {
    if (!pointers.delete(event.pointerId)) return;
    pinch = 0;
    if (pointers.size) return;
    stageBox.classList.remove('lt-dragging');
    if (!drag) return;
    const { slot, speed, at } = drag, carry = event.timeStamp - at < 80 ? clamp(speed * 260, -6, 6) : 0, end = endOf(cycle);
    const passed = drag.passed;
    drag = null;
    if (passing) { if (Math.abs(carry) > .16) movePass(carry * .05); restPass(); return; }
    if (passed) return;
    if (view.wide) { view.panTo += carry; limitPan(); return; }
    // Pulling past either end turns to the other cycle.
    const over = slot < -.6 ? -1 : slot > end + .6 ? 1 : 0;
    if (over && neighbour(selected, over)) { select(neighbour(selected, over)); return; }
    // The line stays where it is left. A flick carries it on, in a scene only a little.
    travel(clamp(slot + (isScene(clamp(slot, 0, end), lengths[cycle]) ? clamp(carry * .4, -.3, .3) : carry), 0, end));
  }
  // A press can end over the panel or the bar, outside the stage.
  window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift);
  // The click that ends a drag must not open a chapter.
  stageBox.addEventListener('click', event => { if (moved && event.detail) { event.stopPropagation(); event.preventDefault(); } }, true);
  // The wheel moves through the story: two or three notches to a chapter, ten through a scene, and stops where the reader does. Ctrl zooms, as a pinch does.
  let wheelRest = 0, push = 0;
  const wheel = event => {
    event.preventDefault();
    const by = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * [1, 33, 400][event.deltaMode];
    if (event.ctrlKey || event.metaKey) { zoomBy(Math.exp(-clamp(by, -120, 120) * .004)); return; }
    if (view.wide) { view.panTo += by / (layout.row * view.zoomTo); limitPan(); return; }
    const step = clamp(by / 100, -1, 1), end = endOf(cycle), edge = step < 0 ? view.slotTo < .001 : view.slotTo > end - .001;
    if (alongPass(step, step / PASS, edge || passing ? view.slotTo + step : view.slotTo)) { push = 0; clearTimeout(wheelRest); wheelRest = setTimeout(restPass, 170); return; }
    push = edge ? push + step : 0;
    if (Math.abs(push) >= 2) { const to = neighbour(selected, Math.sign(push)); push = 0; if (to) { select(to); return; } }
    travel(advance(view.slotTo, step, lengths[cycle])); clearTimeout(wheelRest); wheelRest = setTimeout(() => { push = 0; }, 400);
  };
  for (const box of [stageBox, dock]) box.addEventListener('wheel', wheel, { passive: false });
  // A tap on the lantern goes to its chapter. Once the pointer moves, it draws the handle as ever. The browser reports
  // the tap on the track itself only after the finger has gone, so the aim is kept until then.
  let aimed = null;
  slider.addEventListener('pointerdown', event => { const near = nearLantern(event); aimed = near ? { x: event.clientX } : null; nameLantern(near); });
  slider.addEventListener('pointermove', event => { if (aimed && Math.abs(event.clientX - aimed.x) > 6) aimed = null; if (!aimed) nameLantern(nearLantern(event)); });
  slider.addEventListener('pointerup', () => { if (aimed) select(lantern.node); });
  slider.addEventListener('pointercancel', () => { aimed = null; nameLantern(false); });
  slider.addEventListener('pointerleave', () => nameLantern(false));
  slider.addEventListener('input', () => { if (aimed) { slider.value = trackAt(view.slot); return; } scrubbing = true; if (passing) select(selected); const node = cycles[cycle].nodes[slotAt(Number(slider.value))]; if (node !== selected && layout.phone) navigator.vibrate?.(6); if (view.wide) select(node); else travel(node.slot); });
  slider.addEventListener('change', () => { scrubbing = false; });
  const steps = { ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1 };
  root.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || !(event.target === slider || stageBox.contains(event.target))) return;
    moved = false;
    const nodes = cycles[cycle].nodes, go = steps[event.key];
    const along = go && (passing || leads(go));
    const run = along ? () => { movePass(go / PASS); if (view.passTo < .04 || view.passTo > .96) restPass(); } : go ? () => stepBy(go) : { Home: () => select(nodes[0]), End: () => select(nodes.at(-1)), PageDown: () => select(nodes[Math.min(nodes.length - 1, selected.slot + 10)]), PageUp: () => select(nodes[Math.max(0, selected.slot - 10)]),
      '+': () => (view.wide ? setWide(false) : zoomBy(1.18)), '=': () => (view.wide ? setWide(false) : zoomBy(1.18)), '-': () => (view.wide ? zoomBy(1 / 1.18) : setWide(true)), i: () => setDrawer(!drawerOpen), I: () => setDrawer(!drawerOpen),
      Enter: passing ? () => jump.click() : event.target === stageBox ? () => goIn(selected) : null }[event.key];
    if (!run) return;
    event.preventDefault(); event.stopPropagation();
    const onCard = event.target !== stageBox && event.target !== slider;
    run();
    if (onCard && along) stageBox.focus({ preventScroll: true });
    else if (onCard && !/^[-+=iI]$/.test(event.key)) toCard();
  });
  // Phone sheet: pull its header down to put it away.
  let pull = null;
  drawer.addEventListener('pointerdown', event => { pull = layout.phone && event.target.closest('.lt-handle,.lt-panel-head') && !event.target.closest('button') ? event.clientY : null; });
  drawer.addEventListener('pointermove', event => { if (pull !== null && event.clientY - pull > 24) { pull = null; setDrawer(false); } });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuBox) { event.preventDefault(); event.stopPropagation(); toggleMenu(false); menuButton.focus(); }
    else if (event.key === 'Escape' && drawerOpen && (layout.phone || drawer.contains(event.target))) { event.preventDefault(); event.stopPropagation(); setDrawer(false); }
  });

  // --- Start ---
  drawer.classList.toggle('lt-closed', !drawerOpen); drawer.inert = !drawerOpen; info.setAttribute('aria-expanded', String(drawerOpen));
  buildCycle(); updateSelection(); renderDrawer();
  measure(); setWide(view.wide); view.placed = false; state.arrived = true; mountStage();
  if (timeline) setEra(true);
  // The reader comes back to the very place they left, which need not be a chapter.
  if (!view.wide && kept?.id === selected.id && (Math.abs(kept.slot - selected.slot) <= .5 || kept.slot > selected.slot && kept.slot <= endOf(cycle) && selected === cycles[cycle].nodes.at(-1))) view.slot = view.slotTo = kept.slot;
  if (emerge && emerge === selected.bookId && !timeline && !view.wide && hasGate(selected)) { view.gate = true; view.dive = 1; view.out = performance.now(); root.classList.add('lt-gate'); veil(); } else unveil?.();
  // Arriving from the last page of a cycle, the reader stands at the beginning of the way.
  if (start.pass && !timeline) { if (view.wide) setWide(false); movePass(.055); }
  if (stride) { root.dataset.stride = ''; root.inert = true; view.dive = view.diveTo = .5; } else pace.build = performance.now() - began;
  const observer = new ResizeObserver(measure); observer.observe(stageBox); observer.observe(dock);
  frameId = requestAnimationFrame(frame);

  return {
    dispose() { if (disposed) return; persist(); disposed = true; window.removeEventListener('pgr-install', offered); pace.slow ||= Boolean(stage?.slow); cancelAnimationFrame(frameId); clearTimeout(settle); clearTimeout(wheelRest); observer.disconnect(); window.removeEventListener('pgr-news', newsDot); window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift); stage?.dispose(); root.querySelector('dialog')?.remove(); delete document.body.dataset.ltPage; },
    focus() { if (!chronicle) stageBox.focus({ preventScroll: true }); },
    closeTimeline() { setEra(false); },
  };
}
