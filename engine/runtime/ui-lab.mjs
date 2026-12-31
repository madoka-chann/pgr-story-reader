// 样片：用户 2026-12-26 从四套设计里选定“细线”，网站一直穿着它；这里能把每一样拆开自己调。选了哪几种样子写在 ui-harness.json，由 scripts/site-server.cjs 写到 <html> 上。
// 每套的摆法写在 <html> 上，名字和选项见 ui-lab-tokens.mjs 的 PARTS：data-sys 是颜色、圆角、强调色，data-key 是按钮，data-opt 是阅读选项的摆法，data-kit 是开关和滑块，data-lay 是主线地图竖着看的排法，data-sea、data-sew 是手机搜索竖着和横着的摆法，data-move 是动作的缓急，其余几个是手机搜索里各自能换的一样。
// 自己调过的数值写成 <html> 上的 --u-名字，盖过 ui-lab.css 里原来的。
import { EVERY, PLACES, pageKind } from './ui-lab-places.mjs';
import { GROUPS, KNOBS, LOOKS, MOBILE, PARTS, SETS, TOKENS, UNIT, clean, depth, fromText, ledTo, toText, tunedTo } from './ui-lab-tokens.mjs';
const KEY = 'pgr-ui-lab-system', TUNED = 'pgr-ui-lab-tuned', root = document.documentElement;
const SYSTEMS = { c: ['没有底板，只有字和线，选中的画一道红线。', Object.fromEntries(['key', ...Object.keys(PARTS)].map(id => [id, root.dataset[id]]))] };
let chosen = 'c', tuned = {}, news = null, blank = false; // blank：这个浏览器里什么都没存过
// 给小窗口（ui-lab-board.mjs）用的：里面的零件，和存取现在的样子。
export const lab = { get chosen() { return chosen; }, get own() { return mine(); }, get phone() { return news?.phone ?? ''; }, save: () => [chosen, tuned], usual: id => usual(id), get blank() { return blank; }, /** 这一样在这组数值下看到的是多少，没单独调过的算上跟来的 */ shown: (id, own) => own[id] ?? (PARTS[id] ? SYSTEMS[chosen][1][id] : original(id, own)), load([id, all]) { chosen = id; tuned = all; apply(); redraw(); }, get news() { return news; }, ask, /** 组件专区用：选中摆着的这一个 */ pick: node => openBook().then(it => { it.update(news); it.take(node); }) };
// 样片服务（scripts/ui-lab-serve.cjs）开着时：小窗口里改，电脑和手机上的网页当场跟着变。只有这台电脑能改，别的设备只跟着看。
// 电脑的网页上不放样片按钮，一直用小窗口（用户 2026-12-24 决定）；手机上有，小窗口开着时收起来。
// 用外面的工作台打开时，整套设计由它往 <html> 上写。这里让位，不然两边会互相盖掉；只留它没有的：面板收起的动作，和斜切、毛玻璃的标记。
const outside = Boolean(document.querySelector('script[src="/__lab/ui-lab.mjs"]'));
const board = 'labWindow' in root.dataset, gallery = 'labGallery' in root.dataset, shown = !outside && window !== parent && /^preview-\w+\./.test(location.hostname), live = !outside && (board || shown || document.cookie.includes(`pgr-lab-${location.port}=1`)), canTell = live && /^(127\.0\.0\.1|localhost)$/.test(location.hostname), me = Math.random().toString(36).slice(2);
// 读者看不到样片按钮（用户 2026-12-26 决定）。没开工作台又想在网页上调，网址后面加 ?lab
const asked = new URLSearchParams((window.PGRScreen?.page || window).location.search).has('lab');
let told = '', telling = 0;
const take = id => { if (Object.hasOwn(SYSTEMS, id ?? '')) chosen = id; };
if (!outside) try { blank = localStorage.getItem(KEY) === null; take(localStorage.getItem(KEY)); tuned = fromText(localStorage.getItem(TUNED) ?? '') ?? {}; } catch { /* the first visit, or no storage */ }
if (!outside) take(new URLSearchParams((window.PGRScreen?.page || window).location.search).get('sys'));
const mine = () => tuned[chosen] ?? {}, state = () => JSON.stringify([chosen, toText(tuned)]);
// 实时标记（ui-lab-marks.mjs，由样片服务给出，用到时才取）。Claude 放回来试的几版样式，每台设备都穿上。
function ask(task) { return fetch('/__lab/marks', { method: 'POST', body: JSON.stringify(lab.sending?.(task) ?? task) }).then(r => r.ok ? r.json() : null, () => null); }
let book = null, spot = '', big = false, scale = 1; // big：预览在单独的窗口里，够大，字能写在旁边
const openBook = () => { const from = '/__lab/ui-lab-marks.mjs'; return book ??= import(from).then(({ openMarks }) => openMarks({ ask, near: () => !shown || big, scale: () => scale, place: () => spot, say, tow, shots: shown, room: lab.room, open: shown && !gallery ? id => parent.postMessage({ component: id }, home) : null, framing: on => parent.postMessage({ framing: on }, home) })).then(it => marks = it); };
let marks = null; if (canTell || shown) for (const type of ['keydown', 'keyup', 'focusin']) addEventListener(type, event => marks?.early(event), true);
// 指到哪一块，告诉小窗口：预览告诉装着它的窗口，电脑上开着的网页用频道说
const home = location.origin.replace(/\/\/preview-\w+\.localhost/, '//127.0.0.1'); let pipe = null;
function say(hover) {
  if (shown) { parent.postMessage({ hover }, home); return; }
  if (!pipe) { pipe = new BroadcastChannel('pgr-lab'); pipe.onmessage = ({ data }) => { if (data.to === me) book?.then(it => it.pin(data.pin)); }; }
  pipe.postMessage({ hover, page: me });
}
// 拖着东西往对比台去：预览里由小窗口接着画，单独的网页自己画
function tow(where) { if (!shown || big) return false; parent.postMessage({ tow: where }, home); return true; }
const wearing = new CSSStyleSheet();
function hearMarks() {
  const css = (news.wear ?? []).join('\n'); if (css !== wearing.css) { wearing.css = css; wearing.replaceSync(css); if (!document.adoptedStyleSheets.includes(wearing)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, wearing]; }
  if (!board && (canTell || shown) && (book || news.boards || news.marking)) openBook().then(it => it.update(news));
}
// 拖滑块时一秒最多传二十次，最后一下总会传到。
function tell() {
  if (!canTell || telling || !news) return; // 先听到大家现在的样子，再说自己的
  telling = setTimeout(() => {
    telling = 0; const now = state(); if (now === told) return; told = now;
    fetch('/__lab/set', { method: 'POST', body: JSON.stringify({ from: me, sys: chosen, text: toText(tuned) }) }).catch(() => { told = ''; });
  }, 50);
}
// 网址里写了用哪一套的，以网址为准，传给别的网页；其余一打开就跟上大家现在的样子。
function follow() {
  if (!live) return;
  let feed = null, first = canTell && new URLSearchParams((window.PGRScreen?.page || window).location.search).has('sys');
  let heard = '';
  const hear = ({ data }) => {
    if (data === heard) return; heard = data; news = JSON.parse(data); const { set } = news;
    if (!set || first) { told = ''; tell(); } else if (set.from !== me && !telling && JSON.stringify([set.sys, set.text]) !== state()) {
      if (set.sys in SYSTEMS) chosen = set.sys; tuned = fromText(set.text) ?? {}; told = state(); apply();
    }
    first = false; hearMarks(); redraw(); nudge(); if (news.fresh && !board) renewed(news.fresh.site);
  };
  const watch = () => { if (document.hidden && !board) { feed?.close(); feed = null; heard = ''; } else if (!feed) { feed = new EventSource('/__lab/events' + (board ? '?board' : '')); feed.onmessage = hear; } };
  document.addEventListener('visibilitychange', watch); watch();
}
// 源码改了，样片服务已经重新组好一份。只动了样式的，当场换上，不用刷新；动了程序的，说一声要刷新
let version = '';
async function renewed(now) {
  if (!now || now === version) return; version = now; const text = await fetch(location.href, { cache: 'no-store' }).then(r => r.ok ? r.text() : '', () => ''); if (!text || version !== now) return;
  const next = new DOMParser().parseFromString(text, 'text/html'), full = (node, name) => new URL(node.getAttribute(name), location.origin).href, sheets = doc => [...doc.querySelectorAll('link[rel=stylesheet][href*="app-"]')], had = new Set([...document.scripts].filter(one => one.src).map(one => full(one, 'src')));
  const stale = [...next.querySelectorAll('script[src]')].some(one => !had.has(full(one, 'src'))), old = sheets(document), wanted = sheets(next).map(one => full(one, 'href'));
  if (old.length === wanted.length) await Promise.all(old.map((one, i) => full(one, 'href') === wanted[i] ? null : new Promise(done => { const fine = one.cloneNode(); fine.href = wanted[i]; fine.onload = () => { one.remove(); done(); }; fine.onerror = () => { fine.remove(); done(); }; one.after(fine); })));
  for (const id in originals) delete originals[id]; dress(); redraw(); nudge();
  if (!stale) return; if (shown) parent.postMessage({ stale: true }, home); else window.PGRNotice?.show('网页有新改动，刷新后才看得到。', { more: ['刷新', () => location.reload()], ms: 30000 });
}
let redraw = () => {}, nudge = () => {};
// 小窗口里的预览：改哪样，就翻到看得见它的那一页（ui-lab-board.mjs 发来）。预览在另一个地址上，存的东西和读者自己的分开。
let trip = 0;
// 预览翻到搜索时，搜索框会把光标要过去，小窗口里正打的字就丢了。翻页以后没点过这个预览、键盘也不在这里时不给；点过就照常，选元素时弹出的小卡才能接着写
// focus() 和全选文字的 select() 都会要。声音也一样：翻到沉浸式时几个预览会一起响，没在这个预览里点过就先不出声，网页照浏览器拦下时那样处理
if (shown) { const { play } = HTMLMediaElement.prototype; HTMLMediaElement.prototype.play = function () { return pressed || this.muted ? play.call(this) : Promise.reject(new DOMException('工作台翻过来的，还没点过', 'NotAllowedError')); }; }
let pressed = false; if (shown) addEventListener('pointerdown', event => { if (event.isTrusted) pressed = true; }, true);
if (shown) for (const [kind, name] of [[HTMLElement, 'focus'], [HTMLInputElement, 'select'], [HTMLTextAreaElement, 'select']]) { const run = kind.prototype[name]; kind.prototype[name] = function (...given) { if (pressed || document.hasFocus()) run.apply(this, given); }; }
// 走一遍时停在哪一处（ui-lab-stand.mjs，用到时才取）。veil：临时不穿的那几项，存着的数不动
let standing = null, veil = null, walking = 0; const openStand = () => { const from = '/__lab/ui-lab-stand.mjs'; return standing ??= Promise.all([openBook(), import(from)]).then(([marks, { openStand }]) => openStand({ marks, turnTo, wear(ids) { if (!ids?.length && !veil) return; veil = ids?.length ? new Set(ids) : null; dress(); }, say: walked => parent.postMessage({ walked }, home) })); };
/** 翻到以后等它停稳，数一数这一页用得上哪些设置，告诉小窗口。 */
const openUses = () => { const from = '/__lab/ui-lab-uses.mjs'; return import(from); };
async function reach(where) {
  const turn = trip, sys = chosen, late = () => turn !== trip || sys !== chosen; await new Promise(done => setTimeout(done, 900)); const { over, ready } = EVERY[where], up = css => [...document.querySelectorAll(css)].some(node => node.checkVisibility()); for (let i = 0; i < 15 && over && !late() && !up(over); i++) await new Promise(done => setTimeout(done, 200)); if (late()) return;
  // 只给组件找用处的那几页，不数设置
  if (!Object.hasOwn(PLACES, where)) { for (let i = 0; i < 60 && !late() && !up(ready); i++) await new Promise(done => setTimeout(done, 200)); if (late() || !up(ready)) return; await new Promise(done => setTimeout(done, 700)); if (late()) return; const it = await openBook(), { gather } = await openUses(); it.update(news); if (!late()) parent.postMessage({ reach: { where, sys, ...gather(where, over) } }, home); return; }
  // 电脑上筛选就摆在搜索里，没有单独的一页
  const it = await openBook(); it.update(news); const none = where === 'filter' && !up(over) && !up('.sfd-filter'), map = none ? {} : await it.survey(over, late); if (late()) return;
  // 组件用在哪几处也在这时找。阅读选项要挨页翻完才算找过，眼前的预览不翻，留给后台那个
  const { gather } = await openUses(), scout = location.hostname.startsWith('preview-look'), tabName = () => [...document.querySelectorAll('.so-tabs button')].find(one => one.checkVisibility() && one.getAttribute('aria-pressed') === 'true')?.textContent.trim() ?? '', found = none ? { uses: {}, looks: {}, stray: [] } : where !== 'options' ? gather(where, over) : scout ? gather(where, over, tabName()) : null;
  // 阅读选项分好几页：后台那个预览挨页翻着数，眼前的不翻
  if (where === 'options' && map && scout) for (const tab of [...document.querySelectorAll('.so-tabs button')].filter(one => one.checkVisibility()).slice(1)) { tab.click(); await new Promise(done => setTimeout(done, 300)); const more = await it.survey(over, late); if (late()) return; for (const [id, mark] of Object.entries(more ?? {})) map[id] = Math.min(mark, map[id] ?? 2); const { uses, looks, stray } = gather(where, over, tab.textContent.trim()); /* 每一页都有的（比如关闭键）只写一次 */ for (const [id, list] of Object.entries(uses)) { const had = found.uses[id] ??= []; had.push(...list.filter(use => !had.some(one => one.key === use.key && one.text === use.text))); } found.looks = { ...looks, ...found.looks }; found.stray.push(...stray.filter(use => !found.stray.some(one => one.kind === use.kind))); }
  if (!late()) parent.postMessage({ reach: { where, map, sys, ...found } }, home);
}
/** 组件专区里点了一处：翻到了就滚过去，框出来。点一下别处或过几秒收掉。 */
let unframe = null; function light(it, nodes, said) { const off = () => { clearTimeout(timer); removeEventListener('pointerdown', off, true); it.stand(null); nudge(); }, timer = setTimeout(off, 6000); addEventListener('pointerdown', off, true); unframe = off; it.stand({ nodes, step: 'find', said }); nudge(); }
async function frameUp({ place, tab, name, text, ...want }) {
  const turn = trip, late = () => turn !== trip, [it, { meet }] = await Promise.all([openBook(), openUses()]), { over } = EVERY[place]; it.update(news); let list = [];
  for (let i = 0; i < 40 && !late(); i++) { const page = tab && [...document.querySelectorAll('.so-tabs button')].find(one => one.checkVisibility() && one.textContent.trim() === tab); if (page && page.getAttribute('aria-pressed') !== 'true') { page.click(); await new Promise(done => setTimeout(done, 300)); } list = meet(want, over); if (list.length) break; await new Promise(done => setTimeout(done, 150)); }
  if (late()) return; list[0]?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  light(it, list, list.length ? `${name}：${tab ? `“${tab}”那页，` : ''}${text}` : '这一页上现在找不到它');
}
async function go({ where, again, path: page, query = '', show, find, look, walk }) {
  if (!walk) (await standing)?.leave();
  walking = walk?.turn ?? 0; pressed = false; unframe?.(); unframe = null;
  if (page && pageKind(page, query) !== pageKind(location.pathname, location.search)) { location.href = page + query; return; }
  // 手机上沉浸式总是横着的，竖着的预览里翻过去就不像真的了：留在原处，说一声
  if (EVERY[where]?.wide && innerWidth < innerHeight) await new Promise(done => { const timer = setTimeout(done, 400); addEventListener('resize', () => { clearTimeout(timer); done(); }, { once: true }); }); // 后台那个刚换过大小，消息比它先到
  if (EVERY[where]?.wide && innerWidth < innerHeight) { trip++; if (find) { const it = await openBook(); it.update(news); light(it, [], '沉浸式在手机上总是横着，到“手机横着”里看'); } return; }
  quiet = true; spot = where ?? ''; if (where && await turnTo(where, again)) return;
  if (walk && walk.turn !== walking) return; if (walk) { (await openStand()).arrive(where, walk); if (look) reach(where); return; }
  if (look && where) reach(where);
  if (find) frameUp(find);
  // 小窗口里点了一条标记：找到那一块，框出来
  if (show) { const it = await openBook(); it.update(news); for (let i = 0; i < 12 && !await it.show(show); i++) await new Promise(done => setTimeout(done, 200)); }
}
// 工作台自己翻页时点到的，不算读者做的：没有人真按过，就只记在这一页里，不存。读过、最近看的、搜过什么都不变
let quiet = shown, putBack = null; const unsaved = new Map();
if (shown) {
  const { getItem, setItem, removeItem } = Storage.prototype, held = (store, name) => store === localStorage && !String(name).startsWith('pgr-ui-lab');
  Storage.prototype.getItem = function (name) { return held(this, name) && unsaved.has(String(name)) ? unsaved.get(String(name)) : getItem.call(this, name); };
  Storage.prototype.setItem = function (name, value) { if (held(this, name)) { if (quiet) { unsaved.set(String(name), String(value)); return; } unsaved.delete(String(name)); } setItem.call(this, name, value); };
  Storage.prototype.removeItem = function (name) { if (held(this, name)) { if (quiet) { unsaved.set(String(name), null); return; } unsaved.delete(String(name)); } removeItem.call(this, name); };
}
/** 要换一页网址时返回 true：剩下的事等新的一页打开再做。 */
async function turnTo(where, again) {
  putBack?.(); putBack = null;
  const turn = ++trip, late = () => turn !== trip, all = css => [...document.querySelectorAll(css)].find(node => node.checkVisibility()), pause = ms => new Promise(done => setTimeout(done, ms));
  const find = async css => { for (let i = 0; i < 80 && !late(); i++) { const node = all(css); if (node) return node; await pause(100); } };
  const { path = '/', query = '', ready, gone } = EVERY[where];
  if (pageKind(path, query) !== pageKind(location.pathname, location.search)) { location.href = path + query; return true; }
  if (!Object.hasOwn(PLACES, where)) { await find(ready); if (!late() && gone && all(gone)) { all('.sr-close')?.click(); await pause(400); } return; }
  if (where === 'options') { const gear = await find('.sr-gear'); if (gear && !all('.sr-drawer')) gear.click(); return; }
  if (where === 'home') { all('.sfd-close')?.click(); return; }
  if (!all('.sfd-box')) { (await find('.lt-search-open'))?.click(); await find('.sfd-tabs button,.sfd-filter'); }
  if (late()) return;
  const sheet = all('.sfd-sheet'); if (sheet && (where !== 'filter' || again)) { all('.sfd-blank')?.click(); await pause(parseFloat(getComputedStyle(root).getPropertyValue('--u-hide')) + 120 || 300); }
  if (late()) return;
  const field = all('.sfd-input'), type = text => { if (field && field.value !== text) { field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); } };
  const tab = async name => { let key = [...document.querySelectorAll('.sfd-tabs button')].find(node => node.textContent.includes(name)); if (key && key.getAttribute('aria-pressed') !== 'true') key.click(); await pause(150); };
  if (where === 'filter') { if (!all('.sfd-sheet')) all('.sfd-filter')?.click(); return; }
  if (where === 'search') { type(''); await tab('全部'); return; }
  type('露西亚'); await tab('台词'); await find('.sfd-say button.sfd-line'); await pause(300); if (late()) return;
  const line = [...document.querySelectorAll('.sfd-say button.sfd-line')][3]; if (!line) return;
  if (!line.classList.contains('sfd-on')) line.click();
  if (where === 'notice') { await pause(250); if (!late()) [...document.querySelectorAll('.sfd-tools button')].find(node => node.textContent.startsWith('设为'))?.click();
    // 离开这一处时点回“撤销”，读没读过和原来一样。停着看的时候，提示条先不自己消失
    const notice = [...document.querySelectorAll('.pgr-notice')].findLast(node => node.undo && !('leaving' in node.dataset)); if (!notice) return; if (!late()) for (const clock of notice.querySelector('.pgr-notice-time').getAnimations()) clock.pause();
    putBack = () => { notice.undo(); for (const node of document.querySelectorAll('.pgr-notice')) if (node.textContent.startsWith('已撤销')) node.remove(); }; }
}
if (shown) {
  // 地图一直在画，几个预览同时开着会把电脑拖慢。没人碰的预览每秒只画十几次，被搜索盖住时两次；鼠标一过来、页面一变，马上恢复。
  const paint = requestAnimationFrame.bind(window), stop = cancelAnimationFrame.bind(window), waiting = new Map(); let awake = 0, count = 0, seen = 0, under = false;
  const covered = now => { if (now - seen > 400) { seen = now; under = Boolean(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.sfd,.lt-search,.sr-drawer,dialog')); } return under; };
  const start = (id, run) => { const real = paint(now => { waiting.delete(id); run(now); }); waiting.set(id, { drop: () => stop(real) }); };
  window.requestAnimationFrame = run => { const id = ++count, now = performance.now(); if (now < awake) start(id, run); else { window.PGRResting = true; // 告诉地图是故意画得慢，别当成电脑跟不上而自己降画质
     const timer = setTimeout(start, covered(now) ? 500 : 66, id, run); waiting.set(id, { drop: () => clearTimeout(timer), run }); } return id; };
  window.cancelAnimationFrame = id => { waiting.get(id)?.drop(); waiting.delete(id); };
  nudge = () => { for (const [id, { drop, run }] of waiting) if (run) { drop(); start(id, run); } }; // 马上画一次，画完照旧慢慢画
  const wake = () => { awake = performance.now() + 1500; window.PGRResting = false; nudge(); };
  wake(); for (const type of ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown', 'resize']) addEventListener(type, wake, { capture: true, passive: true });
  new MutationObserver(wake).observe(root, { childList: true, subtree: true });
  addEventListener('message', event => { if (event.origin !== home || !event.data) return; const task = event.data; if (task.where || task.path || task.walk || task.show || task.part || task.snap || task.bring?.x >= 0) wake(); if ('big' in task) { big = task.big; scale = task.scale || 1; }
    const then = act => it => { act(it); nudge(); };
    if (task.away) book?.then(it => { if (it.away()) nudge(); }); else if (task.frame) book?.then(then(it => it.frame(task.frame))); else if ('shine' in task) (task.shine ? openBook() : book)?.then(it => { if (it.shine(task.shine, found => parent.postMessage({ lit: { id: task.shine.id, ...found } }, home))) nudge(); }); else if ('pin' in task) book?.then(then(it => it.pin(task.pin))); else if ('landed' in task) book?.then(then(it => it.landed(task.landed))); else if (task.bring) openBook().then(then(it => { it.update(news); it.bring(task.bring); })); else if (task.snap) openBook().then(it => { it.update(news); it.snap(); }); else if (task.where || task.path) go(task); else if ('walk' in task) standing?.then(it => task.walk ? it.show(task.walk.turn) : it.leave());
  });
  addEventListener('click', event => { if (event.isTrusted && !news?.marking) spot = ''; }, true); // 自己翻到别处了
  // 真有人按了、滑了：以后存的都算数；正走着的话告诉小窗口先停。按下去就把框收掉，好看清也好点
  for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, event => { if (!event.isTrusted) return; if (!news?.marking) quiet = false; standing?.then(it => { if (!it.turn) return; parent.postMessage({ walked: { touched: true } }, home); if (type === 'pointerdown') it.leave(); }); }, { capture: true, passive: true });
  // 预览里弹出面板会把键盘接走，撤销和重做转给小窗口；真在那个框里打过字的，留给它自己撤销
  let typed = null; addEventListener('input', event => { if (event.isTrusted) typed = event.target; }, true);
  addEventListener('keydown', event => { const { key } = event; if ((event.ctrlKey || event.metaKey) && /^[zy]$/i.test(key) && event.target !== typed) { event.preventDefault(); parent.postMessage({ step: /y/i.test(key) || event.shiftKey ? 'forth' : 'back' }, home); } }, true);
  addEventListener('load', () => setTimeout(() => parent.postMessage('ready', home), 300));
}
// 这一套原来的数值，从样式里读，不另抄一份。总数没有自己的，用它代表的那一样的。
const originals = {};
function base(id) {
  if (!originals[chosen]) {
    const style = getComputedStyle(root), own = Object.keys(TOKENS).filter(name => !TOKENS[name].of && !TOKENS[name].as).map(name => [name, root.style.getPropertyValue('--u-' + name)]);
    for (const [name] of own) root.style.removeProperty('--u-' + name);
    const found = Object.fromEntries(own.map(([name]) => { const value = style.getPropertyValue('--u-' + name).trim(); return [name, TOKENS[name].type === 'color' ? value : parseFloat(value)]; }));
    for (const [name, value] of own) if (value) root.style.setProperty('--u-' + name, value);
    if (!Number.isFinite(found.side)) { addEventListener('load', () => { dress(); redraw(); }, { once: true }); return undefined; } // 样式还没到，等到了再算
    originals[chosen] = found;
  }
  return originals[chosen][TOKENS[id].as ?? id];
}
// 小屏幕：手机竖着，或横过来很矮。手机单独一份的数值只在这时盖过去
const hand = matchMedia('(max-width:620px),(max-height:500px)');
function dress() {
  if (outside) { const tuned = id => parseFloat(root.style.getPropertyValue('--u-' + id)) > 0; root.toggleAttribute('data-cut', tuned('cut')); root.toggleAttribute('data-frost', tuned('blur')); return; }
  const set = { sys: chosen, ...SYSTEMS[chosen][1] }, own = veil ? Object.fromEntries(Object.entries(mine()).filter(([id]) => !veil.has(id))) : mine();
  for (const part of ['sys', 'key', ...Object.keys(PARTS)]) { const value = own[part] ?? set[part]; if (value) root.dataset[part] = value; else delete root.dataset[part]; }
  const value = id => tunedTo(id, own, base, hand.matches);
  for (const [id, { type, of, as }] of Object.entries(TOKENS)) if (!of && !as) { if (value(id) !== undefined) root.style.setProperty('--u-' + id, value(id) + (UNIT[type] ?? '')); else root.style.removeProperty('--u-' + id); }
  root.toggleAttribute('data-cut', own.cut > 0); root.toggleAttribute('data-frost', value('blur') > 0);
}
function apply() {
  dress(); tell(); lab.changed?.();
  try { localStorage.setItem(KEY, chosen); localStorage.setItem(TUNED, toText(tuned)); } catch { /* kept for this page only */ }
}
if (outside) { dress(); new MutationObserver(dress).observe(root, { attributeFilter: ['style', 'data-sys'] }); } else { apply(); hand.addEventListener('change', dress); }

// 面板收起。站里多半是关掉就从页面上拿走，来不及动；这里把拿走的那块原样放回去，收完再去掉。放回去的点不到，也读不到。
const PANELS = '.sfd,.sfd-index,.lt-search,.lt-first,dialog.lt-page,dialog.lt-tour,dialog.lt-figure,dialog.pgr-news,dialog.sr-feedback,.sr-drawer,.sr-dismiss,.sd-detail-layer,.sd-extras-layer,.c13-detail,.gs-map-detail,.gs-native-detail,.ar-dialog', scrolled = new Map();
// 旧浏览器不认嵌套样式或没有 popover，收起动不起来，也盖不住后面。放回去只会留下一块点不动的，所以直接关掉。
const REPLAY = 'showPopover' in HTMLElement.prototype && CSS.supports('selector(&)');
document.addEventListener('scroll', ({ target }) => { if (target.nodeType === 1) scrolled.set(target, target.scrollTop); }, { capture: true, passive: true });
if (REPLAY) new MutationObserver(records => {
  for (const { target, removedNodes, nextSibling } of records) for (const node of removedNodes) {
    if (!root.dataset.sys || node.nodeType !== 1 || node.isConnected || !target.isConnected || 'leaving' in node.dataset) continue;
    if (!node.matches(PANELS)) continue;
    // 同一下里换成了另一块（点了别的关卡），旧的直接走，不在新的下面再滑一次。
    if (records.some(record => [...record.addedNodes].some(put => put.nodeType === 1 && put.classList[0] === node.classList[0]))) continue;
    target.insertBefore(node, nextSibling?.parentNode === target ? nextSibling : null);
    // 先定好最晚什么时候拿走，后面哪一步出错都不会留在页面上。
    node.dataset.leaving = ''; node.inert = true; setTimeout(() => node.remove(), 1000);
    // 动画多久就留多久。这时去读，浏览器得把整页的样式当场多算一遍，手机上会顿；等到画下一帧时再读。
    requestAnimationFrame(() => setTimeout(() => node.remove(), Math.max(0, ...[node, ...node.children].map(part => parseFloat(getComputedStyle(part).animationDuration) * 1000 || 0).filter(ms => ms < 1000))));
    if (node.localName === 'dialog') { node.popover = 'manual'; node.showPopover(); }
    for (const [box, top] of scrolled) if (node.contains(box)) box.scrollTop = top;
  }
  for (const box of scrolled.keys()) if (!box.isConnected) scrolled.delete(box);
}).observe(root, { childList: true, subtree: true });
/** 没单独调过时是多少：跟来的，或这一套原来的。手机没单独调过的，跟电脑一样。 */
function original(id, own = mine()) {
  const { of } = TOKENS[id]; return of ? own[of] ?? ledTo(of, own, base, true) ?? base(of) : ledTo(id, own, base) ?? base(id);
}
const painter = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function rgba(color) {
  painter.clearRect(0, 0, 1, 1); painter.fillStyle = '#000'; painter.fillStyle = color;
  const drawn = /^#/.test(painter.fillStyle) ? null : /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(painter.fillStyle);
  if (drawn) return [...drawn.slice(1, 4).map(Number), Number(drawn[4])];
  painter.fillRect(0, 0, 1, 1); const [r, g, b, a] = painter.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255];
}
const two = n => Math.round(n).toString(16).padStart(2, '0');
const usual = id => PARTS[id] ? SYSTEMS[chosen][1][id] : original(id);
function set(id, value) { lab.touched?.(id); setAll({ [id]: value }); }
function setAll(values) {
  const own = { ...mine() };
  for (const [id, value] of Object.entries(values)) if (value === undefined || value === usual(id)) delete own[id]; else own[id] = value;
  tuned = { ...tuned, [chosen]: own }; if (!Object.keys(own).length) delete tuned[chosen];
  apply();
}

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run, cls = '') => { const node = el('button', cls, name); node.type = 'button'; node.onclick = run; return node; };
function mount() {
  const box = el('div', 'ul-lab'), panel = el('div', 'ul-panel'), open = key('样片', () => { panel.hidden = !panel.hidden; open.setAttribute('aria-expanded', String(!panel.hidden)); }, 'ul-open');
  panel.hidden = true; panel.id = 'ul-panel'; open.setAttribute('aria-controls', panel.id); open.setAttribute('aria-expanded', 'false');
  box.setAttribute('role', 'region'); box.setAttribute('aria-label', '样片比较');
  const row = el('div', 'ul-row'), note = el('small'), draws = [];
  const buttons = Object.keys(SYSTEMS).map(id => { const b = key(SETS[id], () => { chosen = id; apply(); draw(); }); b.dataset.sys = id; return b; });
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', '整套设计'); row.append(...buttons);

  // 自己调：一样一行，改了马上看到
  const tune = el('div', 'ul-tune'), said = el('small', 'ul-said'), say = text => { said.textContent = text; };
  said.setAttribute('role', 'status');
  const again = (id, name, of) => { const b = key('还原', () => { set(id); draw(); }, 'ul-again'); b.setAttribute('aria-label', name + '还原'); const lead = TOKENS[id]?.from?.[0];
    draws.push(() => { const own = id in mine(); b.style.visibility = own || of || lead ? 'visible' : 'hidden'; if (of || lead) { b.disabled = !own; b.textContent = own ? '还原' : of ? '跟电脑' : lead in mine() && TOKENS[lead].from ? '跟着面板' : '跟着统一'; } }); return b; };
  // 改过的有个点，旁边能单独还原
  const line = (id, cls, ...content) => { const node = el('div', cls, ...content); node.dataset.id = id; return node; };
  const slider = (label, min, max, input) => { const node = el('input'); node.type = 'range'; node.min = min; node.max = max; node.setAttribute('aria-label', label); node.oninput = () => { input(Number(node.value)); draw(); }; return node; };
  function colorLine(id, { name, note: about }) {
    const well = el('input'), alpha = slider(name + '，不透明度', 0, 100, () => put()), percent = el('output');
    well.type = 'color'; well.setAttribute('aria-label', name);
    const put = () => { const a = Number(alpha.value); set(id, well.value + (a < 100 ? two(a * 2.55) : '')); };
    well.oninput = () => { if (alpha.value === '0') alpha.value = 100; put(); draw(); };
    draws.push(() => { const [r, g, b, a] = rgba(mine()[id] ?? original(id)); well.value = '#' + two(r) + two(g) + two(b); alpha.value = Math.round(a * 100); percent.textContent = alpha.value + '%'; });
    return line(id, 'ul-line', el('span', 'ul-name', name), well, alpha, percent, again(id, name), el('small', '', about));
  }
  function sizeLine(id, { name: short, label: name = short, note: about, min, max, of, from }) {
    const range = slider(name, min, max, value => set(id, value)), value = el('input'); value.type = 'number'; value.min = min; value.max = max; value.setAttribute('aria-label', name + '，填数'); value.onchange = () => { if (value.value !== '') set(id, clean(id, value.value)); draw(); };
    draws.push(() => { range.value = value.value = mine()[id] ?? original(id); });
    return line(id, of || from ? 'ul-line ul-of' : 'ul-line', el('span', 'ul-name', short), range, value, again(id, name, of), el('small', '', about));
  }
  // 分几档的，一档一个键
  function stepLine(id, { name, note: about, steps }) {
    const keys = Object.entries(steps).map(([many, label]) => { const b = key(`${label} ${many}张`, () => { set(id, Number(many)); draw(); }); b.dataset.step = id + '-' + many; b.title = `一行 ${many} 张`; return b; }), list = el('div', 'ul-row', ...keys);
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', name);
    draws.push(() => keys.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.step === id + '-' + (mine()[id] ?? original(id))))));
    return line(id, 'ul-line ul-part', el('span', 'ul-name', name), again(id, name), list, el('small', '', about));
  }
  function partLine(id) {
    const [name, choices] = PARTS[id], list = el('div', 'ul-row'), keys = Object.entries(choices).map(([value, label]) => { const b = key(label, () => { set(id, value); if (id === 'kit') for (const [size, to] of Object.entries(KNOBS[value])) set(size, to); draw(); }); b.dataset.part = id + '-' + value; return b; });
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', name); list.append(...keys);
    draws.push(() => keys.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.part === id + '-' + (mine()[id] ?? SYSTEMS[chosen][1][id])))));
    return line(id, 'ul-line ul-part', el('span', 'ul-name', name), again(id, name), list);
  }
  // 图片的现成搭配：一下换好几样，手机上单独调过的也收回来
  function looksLine() {
    const ids = [...new Set(Object.values(LOOKS).flatMap(Object.keys))], keys = Object.entries(LOOKS).map(([name, look]) => key(name, () => { lab.touched?.('cols'); setAll(Object.fromEntries(ids.flatMap(id => [[id, look[id]], ...'m-' + id in TOKENS ? [['m-' + id]] : []]))); draw(); })), list = el('div', 'ul-row', ...keys);
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', '现成的搭配');
    draws.push(() => keys.forEach((b, i) => { const look = Object.values(LOOKS)[i]; b.setAttribute('aria-pressed', String(ids.every(id => (mine()[id] ?? usual(id)) === (look[id] ?? usual(id)) && !('m-' + id in mine())))); }));
    return el('div', 'ul-line ul-part', el('span', 'ul-name', '现成的搭配'), list);
  }
  // 动画的数改了，在小条里当场演一遍，不用去把面板开开关关
  function tryout() {
    const stage = el('div', 'ul-try'), knob = el('i', 'ul-try-knob'), play = key('演一遍', () => run());
    let last = '', wait = 0;
    const run = () => { stage.querySelector('.ul-try-card')?.remove(); stage.append(el('span', 'ul-try-card', '面板')); clearTimeout(wait); wait = setTimeout(() => knob.toggleAttribute('data-on'), parseFloat(getComputedStyle(root).getPropertyValue('--u-show'))); };
    stage.append(knob); stage.setAttribute('aria-hidden', 'true');
    draws.push(() => { const now = ['show', 'hide', 'slide', 'tap'].map(id => mine()[id] ?? original(id)).join() + root.dataset.move; if (last && last !== now && stage.offsetParent) run(); last = now; });
    return el('div', 'ul-line ul-part', stage, el('div', 'ul-row', play));
  }
  const fold = (title, ...lines) => { const node = el('details', '', el('summary', '', title), ...lines); node.name = 'ul-fold'; node.addEventListener('toggle', () => { if (node.open) panel.scrollTo({ top: panel.scrollTop + node.getBoundingClientRect().top - panel.getBoundingClientRect().top }); }); return node; };
  const lines = list => Object.entries(list).map(([id, token]) => (token.type === 'color' ? colorLine : token.steps ? stepLine : sizeLine)(id, token));
  const [[together, leads], ...groups] = GROUPS, all = fold(together, el('small', '', '拉一下，下面跟着它的几样按原来的比例一起变。单独调过的不跟，点它的“还原”就重新跟上。'), ...lines(leads)); all.classList.add('ul-all');
  tune.append(el('h3', '', '自己调这一套'), all, el('section', 'ul-hand', el('h4', '', '手机'), el('small', '', '只管手机，电脑不变。写着“跟电脑”的还没单独调过，直接拉就行。'), ...MOBILE.map(([title, list, parts]) => fold(title, ...parts.map(partLine), ...lines(list)))),
    ...groups.map(([title, list]) => fold(title, ...title === '开关和滑块' ? [partLine('kit')] : title === '动画' ? [tryout(), partLine('move')] : title === '图片' ? [looksLine(), partLine('shp'), partLine('cap')] : [], ...lines(list))), fold('摆在哪里', partLine('opt')));
  // 拿走和拿回来
  const text = el('textarea'), load = key('用这些数值', () => {
    const found = fromText(text.value); if (!found) { say('没认出来。把“复制数值”得到的整段文字，或 Claude Design 里的 tokens.json 全文贴进来。'); return; }
    const before = chosen; let count = 0;
    for (const id of Object.keys(found)) { chosen = id; apply(); const list = found[id];
      // Claude Design 那份每一样都写着，没有总数：原来拉过的总数放回去，照那边的一样样来
      for (const lead of Object.keys(leads)) if (!(lead in list) && Object.keys(TOKENS).every(one => TOKENS[one].of || TOKENS[one].from?.[0] !== lead || one in list)) set(lead);
      for (const [name, value] of Object.entries(list).sort(([a], [b]) => depth(a) - depth(b))) { set(name, value); }
      const now = mine(), order = [...new Set([...Object.keys(list), ...Object.keys(now)])].filter(name => name in now); if (order.length) tuned = { ...tuned, [id]: Object.fromEntries(order.map(name => [name, now[name]])) }; // 按贴进来的先后存着
      count += order.length; }
    if (found[before] || !Object.keys(found).length) chosen = before;
    apply(); draw(); text.value = ''; say(count ? `用上了，有 ${count} 处和原来不同。` : '用上了，和原来的数值一样。');
  });
  text.rows = 3; text.placeholder = '把数值贴在这里'; text.setAttribute('aria-label', '贴数值');
  const copy = key('复制数值', async () => {
    const all = toText(tuned); if (!all) { say('还没有改过。'); return; }
    try { await navigator.clipboard.writeText(all); say('复制好了，发给 Claude 就能写进网站。'); } catch { text.value = all; text.select(); say('浏览器不让自动复制，请在上面的框里手动复制。'); }
  });
  const reset = key('整套还原', () => { const old = tuned[chosen]; if (!old) { say('这一套没有改过。'); return; } const which = chosen; tuned = { ...tuned }; delete tuned[which]; apply(); draw(); said.replaceChildren('已还原。', key('撤销', () => { tuned = { ...tuned, [which]: old }; apply(); draw(); say(''); })); });
  tune.append(fold('拿走，拿回来', el('small', '', '改的只存在这台设备的这个浏览器里。复制数值发给 Claude，就能写进网站。'), el('div', 'ul-row', copy, reset), text, el('div', 'ul-row', load)), said);
  const side = key('挪到上面', () => { side.textContent = box.toggleAttribute('data-up') ? '挪到下面' : '挪到上面'; }, 'ul-side');
  const away = key('先藏起来', () => { box.hidden = true; }); away.title = '刷新网页再出来';
  away.hidden = side.hidden = board;
  const phone = el('p', 'ul-phone');
  panel.append(el('p', '', '只用来比较，不是正式界面。点一下，整个网站一起换。'), el('div', 'ul-row ul-place', away, side), phone, el('h3', '', '整套设计'), row, note, tune);

  const draw = () => {
    // 手机上这一颗，小窗口开着时收起来，不挡着；关掉小窗口再出来。收着的不用画：预览里每收到一次新的样子都画一遍，会把地图叫醒，样式也白算
    if (box.toggleAttribute('data-held', !board && (live ? canTell || shown || news?.boards > 0 : !asked))) return;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.sys === chosen));
    note.textContent = SYSTEMS[chosen][0];
    if (panel.querySelector('.ub-under')) panel.querySelector('.ub-under').inert = tune.hidden;
    if (!tune.hidden) for (const each of draws) each();
    for (const node of panel.querySelectorAll('[data-id]')) node.toggleAttribute('data-own', node.dataset.id in mine());
    for (const node of panel.querySelectorAll('details')) { const many = node.querySelectorAll('[data-own]').length; if (many) node.firstChild.dataset.many = `改了 ${many} 处`; else delete node.firstChild.dataset.many; }
    lab.drawn?.();
    phone.textContent = board ? news?.phone ? `手机连同一个 Wi‑Fi，打开 ${news.phone}` : '这里改，打开着的网站当场跟着变。' : ''; phone.hidden = !board;
  };
  // The pages under it listen for keys and for presses outside their panels. Comparing must not close or move them.
  for (const type of ['pointerdown', 'mousedown', 'click', 'touchstart', 'keydown', 'wheel']) box.addEventListener(type, event => event.stopPropagation());
  redraw = draw; draw(); if (board) { panel.hidden = false; box.append(panel); Object.assign(lab, { box, panel, row, note, tune, phoneLine: phone, reset, said }); } else box.append(open, panel); document.body.append(box); follow();
}
if (outside) { /* 按钮也不放 */ } else if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
