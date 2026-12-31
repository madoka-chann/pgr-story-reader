// 样片的小窗口（/__lab，只由 scripts/ui-lab-serve.cjs 给出，不进网站）：上面选一套、撤销、看原来的；左边实时预览；右边是全部选项。
// 窗口大就全部展开、排成几栏，窄了就收成一栏、点开才展开（用户 2026-12-24 要求）。选项本身在 ui-lab.mjs，和手机上的小条是同一份。
import { lab } from './ui-lab.mjs';
import { GROUPS, MOBILE, PARTS, TOKENS, UNIT, moved } from './ui-lab-tokens.mjs';
import { QUICK, TRAITS, hasTag, toggleTag } from './ui-lab-marks.mjs';
import { COMPONENTS, WANTS } from './ui-lab-components.mjs';
import { openTray } from './ui-lab-tray.mjs';
import { inOrder, useBox } from './ui-lab-mix.mjs';
import { EDGES, FITS, SORTS, grouped, SETS as WORDS, TERMS, findTerms, insertInto, shrink, sketch, titled, wordBox } from './ui-lab-words.mjs';
import { MORE, PLACES as ROUTE } from './ui-lab-places.mjs';
import { openWalk } from './ui-lab-walk.mjs';
import { openFinal } from './ui-lab-final.mjs';
import { openParts } from './ui-lab-parts.mjs';
import { PHONES, SCREENS, air, grip, homeOf, keepFraming, onPhone, phone, settle as settleWindow, usePhone } from './ui-lab-view.mjs';
const { ask, use: keepUses } = inOrder(lab.ask); lab.ask = ask; // 交出去之前先把词存好

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run, cls = '') => { const node = el('button', cls, name); node.type = 'button'; node.onclick = run; return node; };
const { box, panel, row, note, tune, phoneLine, reset } = lab;

// --- 撤销和重做。拖一下滑块算一步 ---
let past = [], ahead = [], settling = 0, held = null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 一步里记着两样：整套设计的数，和单子上拆出来的几样拉到多少
const tunes = {}, sending = {}, giveTune = id => { clearTimeout(sending[id]); sending[id] = setTimeout(() => { lab.ask({ op: 'tune', id: Number(id), tune: tunes[id] }).then(() => { delete sending[id]; }); }, 50); };
const shot = () => [lab.save(), Object.fromEntries(Object.entries(tunes).filter(([, own]) => Object.keys(own).length).map(([id, own]) => [id, { ...own }]))], wearShot = ([own, all]) => { for (const id of Object.keys(tunes)) { const to = all[id] ?? {}; if (!same(tunes[id], to)) { tunes[id] = { ...to }; giveTune(id); } } lab.load(own); };
const settle = () => { clearTimeout(settling); settling = 0; if (held || same(past.at(-1), shot())) return; past.push(shot()); if (past.length > 200) past.shift(); ahead = []; mark(); };
lab.changed = () => { if (!held) { clearTimeout(settling); settling = setTimeout(settle, 350); } };
const back = key('撤销', () => { settle(); if (past.length < 2) return; ahead.push(past.pop()); wearShot(past.at(-1)); mark(); }), forth = key('重做', () => { settle(); if (!ahead.length) return; past.push(ahead.pop()); wearShot(past.at(-1)); mark(); });
const step = way => (way === 'forth' ? forth : back).click(); past.push(shot()); back.title = 'Ctrl+Z'; forth.title = 'Ctrl+Y';
addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.target.matches('textarea,.ub-keep input')) return;
  const letter = event.key.toLowerCase(); if (letter === 'z' && !event.shiftKey) back.click(); else if (letter === 'y' || letter === 'z') forth.click(); else return;
  event.preventDefault();
}, true);
// 按住看这一套原来的样子，松开就回来
const peek = key('按住看原来', () => {}), hold = on => { if (on === Boolean(held)) return; if (on) { settle(); held = lab.save(); const [id, all] = held, rest = { ...all }; delete rest[id]; lab.load([id, rest]); } else { const kept = held; lab.load(kept); held = null; } peek.toggleAttribute('data-on', on); };
peek.onpointerdown = event => { peek.setPointerCapture(event.pointerId); hold(true); }; for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) peek.addEventListener(type, () => hold(false));
peek.onkeydown = event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); hold(true); } }; peek.onkeyup = () => hold(false); addEventListener('pagehide', () => hold(false));

// --- 指到哪，这里就提示哪些设置管着它。按一下 Ctrl 固定住，面板只留跟它有关的 ---
let focus = null, pinned = false, answer = null;
const aimName = el('b'), aimList = el('span', 'ub-names'), aimKey = key('固定住', () => holdAim(!pinned)), aimPages = el('div', 'ub-pages'), aimBar = el('div', 'ub-aim', aimName, aimKey, aimList); aimBar.role = 'status'; aimKey.title = '按一下 Ctrl 也行';
const related = () => focus ? [...focus.tokens.flatMap(id => /tall|flat/.test(answer?.page) ? ['m-' + id, id] : id), ...focus.parts].map(id => panel.querySelector(`.ul-line[data-id="${id}"]`)).filter(Boolean) : [];
function drawAim() {
  const all = related(), names = all.filter(node => !TOKENS[node.dataset.id]?.of); for (const node of panel.querySelectorAll('.ul-line[data-id]')) node.toggleAttribute('data-rel', all.includes(node));
  box.toggleAttribute('data-only', pinned && all.length > 0); aimBar.toggleAttribute('data-pinned', pinned); box.toggleAttribute('data-pinned', pinned); aimKey.hidden = !focus; aimKey.textContent = pinned ? '放开，看全部' : '固定住';
  aimName.textContent = focus ? focus.name : '鼠标指到哪，这里就提示哪些设置管着它'; aimList.textContent = !focus ? '按一下 Ctrl 固定住；按住 Ctrl 点它或拖个框，拆开来调。' : all.length ? `${names.length} 样：` + names.map(node => TOKENS[node.dataset.id]?.label ?? node.querySelector('.ul-name').textContent).join('、') : '还没有设置管着它。按住 Ctrl 点它，拆开来调。';
  if (lit && !pinned) {
    const pages = Object.keys(SCREENS).filter(id => lit.pages[id]).map(id => [id, lit.pages[id]]), on = pages.filter(([, { many }]) => many > 0), later = pages.filter(([, one]) => one.later > 0), whens = [...new Set(later.flatMap(([, one]) => one.whens.split('、')))].join('、'), { yes, blank } = reachOf(lit);
    aimName.textContent = lit.name; aimList.textContent = [on.length && '它管的地方在预览里亮着：' + on.map(([id, { many }]) => `${SCREENS[id][0]} ${many} 处`).join('，'), later.length && `${on.length ? '虚线框的' : '这一页上虚线框的'}，${whens}时才变`].filter(Boolean).join('。') || (!pages.length ? '在找它管哪些地方…' : !yes.length && !blank.length ? '它换的是整体的样子，没有单独的一处能框出来。' : `现在这一页看不到它。动一下，预览会翻到“${lit.elsewhere}”`);
  }
  if (walk.on && walkSays && !lit && !pinned) { aimName.textContent = walk.item.name; aimKey.hidden = true; aimList.textContent = walk.said; }
  drawPages();
  if (pinned) for (const node of folds) if (node.querySelector('[data-rel]')) { node.removeAttribute('name'); node.open = true; }
}
/** 页面说指到了什么。固定着的时候，只听固定的那一页说话。 */
function hearAim(hover, page, tell) {
  if (pinned && !hover?.pinned && answer?.page !== page) return; if (!hover) { if (pinned && answer?.page === page) { pinned = false; drawAim(); spread(); } return; }
  if (!lit?.live) shine(null); // 设置和网页，最后指到的那个算数
  if (hover.part && hover.pinned) walk.take(partItem(hover.part)); walkSays = false; const was = pinned; focus = hover; pinned = Boolean(hover.pinned); answer = { page, tell }; drawAim(); if (was && !pinned) spread(); if (was !== pinned) peekSet(pinned);
}
// --- 反过来：鼠标停在一个设置上，预览里它管的地方就亮起来。停一下才亮，路过不吵醒预览 ---
let lit = null, lighting = 0; const wantLit = () => lit && { ...lit, pages: undefined };
const idsOf = id => ({ pc: HANDS.has(id) ? [] : moved(id, lab.own), hand: moved(id, lab.own, true) });
function shine(id, live = false) {
  clearTimeout(lighting); if (!id) { if (!lit) return; lit = null; } else { if (lit?.id === id && lit.live === live) return; const { label } = TOKENS[id] ?? {}, line = panel.querySelector(`.ul-line[data-id="${id}"]`); lit = { id, live, ids: idsOf(id), name: (label ?? line.querySelector('.ul-name').textContent), phone: HANDS.has(id), elsewhere: PLACES[placeOf(id)], pages: lit?.id === id ? lit.pages : {} }; }
  const want = wantLit(); for (const one in frames) post(one, { shine: want }); if (out.size) air.postMessage({ to: 'all', shine: want }); drawAim();
}
const hearLit = ({ id, ...found }, page) => { if (lit?.id !== id) return; lit.pages[page] = found; drawAim(); };
// 它还会影响哪些界面。每一页都是预览真翻到了才数的，按哪一套、哪种屏幕、哪一页记着；网站换过样式就从头数
const REACH = 'pgr-ui-lab-reach'; let reached = { of: '', map: {} }; try { const own = JSON.parse(localStorage.getItem(REACH)); if (own?.map) reached = own; } catch { /* 头一次 */ }
const knows = (view, place) => reached.map[lab.chosen + '-' + view]?.[place], handy = id => id !== 'pc';
function hearReach(found, view) { const { where: place, map, sys } = found; if (Object.hasOwn(MORE, place)) { parts.learn(found, view); return; } if (!map || !Object.hasOwn(PLACES, place)) return; (reached.map[sys + '-' + view] ??= {})[place] = map; try { localStorage.setItem(REACH, JSON.stringify(reached)); } catch { /* 这次记着就行 */ } if (lit) drawAim(); drawHere(); parts.learn(found, view); }
/** yes：会影响的几页，2 是指到、选中时才变；blank：还没查过的。只管手机的不看电脑，手机单独调过的只看电脑。总数连跟着它的几样一起看。 */
function reachOf({ ids, pages }) {
  const of = id => ids[handy(id) ? 'hand' : 'pc'], views = shown.filter(id => of(id).length), yes = [], blank = [];
  for (const place of Object.keys(PLACES)) { const maps = views.map(id => knows(id, place)), hits = views.flatMap((id, i) => of(id).map(one => maps[i]?.[one])).filter(Boolean); if (place === where) for (const id of views) { const now = pages[id]; if (now?.many) hits.push(1); else if (now?.later) hits.push(2); } /* 眼前这一页，预览里亮着的最准 */ if (hits.length) yes.push([place, Math.min(...hits)]); else if (!maps.length || maps.some(map => !map)) blank.push(place); }
  return { yes, blank };
}
// --- 走一遍：刚改的那一项，或选中的组件，一处处看过去（ui-lab-walk.mjs）---
/** 哪一页都框不出来的（比如整体的摆法），只能每一页都翻去看。 */
const pagesOf = one => { const found = reachOf(one); return found.yes.length || found.blank.length ? found : { yes: [], blank: Object.keys(PLACES) }; };
const setItem = (id, ids = [id]) => ({ id, ids, name: TOKENS[id]?.label ?? panel.querySelector(`.ul-line[data-id="${id}"] .ul-name`).textContent }), partItem = part => ({ part, name: COMPONENTS[part].name });
const seeOf = ({ part, ids }) => { if (part) return { pc: ['c-' + part], hand: ['c-' + part] }; const all = ids.map(idsOf); return { pc: [...new Set(all.flatMap(one => one.pc))], hand: [...new Set(all.flatMap(one => one.hand))] }; };
const valueOf = (id, value) => value === undefined ? '' : PARTS[id] ? PARTS[id][1][value] ?? '' : TOKENS[id]?.type === 'color' ? String(value) : `${value}${{ ms: ' 毫秒' }[UNIT[TOKENS[id]?.type]] ?? ''}`;
let walkSays = false; // 上面那两行写走到哪了，还是写鼠标指到的那一块：后来的那个算数
const walk = openWalk({
  where: () => where, views: () => shown.filter(id => frames[id] || out.has(id)), drawn: () => drawAim(),
  route: item => { const { yes, blank } = pagesOf({ ids: seeOf(item), pages: {} }), on = new Set([...yes.map(([place]) => place), ...blank]); return Object.keys(PLACES).filter(place => on.has(place)); },
  go: place => { clearTimeout(turning); aim = null; walkSays = true; shine(null); visit(place, false, true); }, tell: data => { for (const id in frames) post(id, data); if (out.size) air.postMessage({ to: 'all', ...data }); },
  task: item => { const { id, ids, part, name } = item, own = lab.own; return { name, part, see: seeOf(item), ...(part ? {} : { mask: ids, phone: HANDS.has(id), changed: ids.some(one => one in own), was: valueOf(id, lab.usual(id)), now: valueOf(id, own[id] ?? lab.usual(id)) }) }; },
}); aimBar.append(walk.node, aimPages);
// 指着一个设置再移到这一条上：没改过的也能走。正走着的时候不换
aimBar.addEventListener('pointerenter', () => { if (lit && !lit.live && !pinned && !walk.on) walk.take(setItem(lit.id)); });
addEventListener('keydown', event => walk.press(event), true);
// 开始写字就停下
panel.addEventListener('focusin', event => { if (event.target.matches('textarea')) walk.pause(); });
let drawnPages = '';
function drawPages() {
  const of = lit && !pinned ? lit : walk.item && { ...walk.item, ids: seeOf(walk.item), pages: {} }, { yes, blank } = of ? pagesOf(of) : { yes: [], blank: [] }, now = JSON.stringify([of && (of.id ?? of.part), yes, blank, where]); if (now === drawnPages) return; drawnPages = now; const kept = aimPages.contains(document.activeElement) && document.activeElement.dataset.reach;
  const chip = (place, kind) => { const node = key(PLACES[place], () => { if (lit) walk.take(setItem(lit.id)); shine(null); walk.to(place); }); node.dataset.reach = place; node.dataset.kind = kind; node.setAttribute('aria-current', String(place === where)); node.title = (kind === 'later' ? '在这一页，指到、按下或选中时才变。' : kind === 'blank' ? '还没查过。' : '') + (place === where ? '点一下，再看一次原来和现在' : '点一下翻过去，先看原来，再看现在'); return node; };
  aimPages.replaceChildren(...yes.length ? [el('span', '', '会影响'), ...yes.map(([place, sort]) => chip(place, sort === 2 ? 'later' : 'now'))] : [], ...blank.length ? [el('span', '', '还没查过'), ...blank.map(place => chip(place, 'blank'))] : []); if (kept) aimPages.querySelector(`[data-reach=${kept}]`)?.focus();
}
const lineAt = event => event.target.closest?.('.ul-line[data-id]')?.dataset.id;
// 停下来才换：从一个设置移到上面那排界面，路过别的设置不算。到了那一条上面就一直留着
panel.addEventListener('pointermove', event => { if (event.buttons) return; clearTimeout(lighting); if (aimBar.contains(event.target)) return; const id = lineAt(event); if (id !== lit?.id) lighting = setTimeout(() => shine(id), id ? 140 : 220); });
panel.addEventListener('pointerleave', event => { if (!event.buttons) shine(null); });
// 上面那排界面名字重画时会丢一下键盘再接回来，不算离开
panel.addEventListener('focusin', event => { if (!aimBar.contains(event.target) && event.target.matches(':focus-visible')) shine(lineAt(event)); }); panel.addEventListener('focusout', event => { if (!event.relatedTarget && !aimBar.contains(event.target)) shine(null); });
panel.addEventListener('input', event => { const id = lineAt(event); if (id) shine(id, true); }); panel.addEventListener('change', event => { const id = lineAt(event); if (id && lit?.id === id) shine(id, false); });
addEventListener('blur', () => { if (!aimBar.matches(':hover') && !lit?.live) shine(null); }); // 点了名字翻页，预览里弹出的面板会把键盘接走，那不算离开
function holdAim(to) { if (!focus) return; pinned = to; peekSet(to); answer?.tell(to); drawAim(); if (!to) spread(); else related()[0]?.scrollIntoView({ block: 'nearest' }); }
// 只认左边的 Ctrl，按一下就松才算：右边那个常拿来按住说话。正在打字时也不算
let tapped = 0; addEventListener('keydown', event => { tapped = event.key !== 'Control' || event.location === 2 || event.target.matches?.('textarea,input:not([type=range],[type=checkbox])') ? 0 : event.repeat ? tapped : performance.now(); }, true); addEventListener('pointerdown', () => { tapped = 0; }, true);
addEventListener('keyup', event => { if (event.key === 'Control' && tapped && performance.now() - tapped < 500) holdAim(!pinned); tapped = 0; }, true);

// --- 单子：浏览时按住 Ctrl 点一块、框一片，都进这里。拆开的几样当场能拉；勾选几条或一次全交给 Claude；改好了在这里挑 ---
const mode = kind => () => lab.ask({ op: 'mode', on: lab.news?.marking !== kind && kind }), marker = key('选元素', mode('any')), picker = key('选组件', mode('part')), ready = () => (lab.news?.marks ?? []).filter(mark => mark.state === 'new' && cards.get(mark.id)?.take.checked).map(mark => mark.id), give = key('交给 Claude', () => { const ids = ready(); saved.then(() => lab.ask({ op: 'send', ids })); }, 'ub-give'), told = el('small', 'ub-told'), list = el('ol', 'ub-list'), book = el('section', 'ub-marks', el('header', '', el('h3', '', '单子'), told, give), list), cards = new Map();
const tray = openTray(lab); book.ariaLabel = '单子'; told.role = 'status'; picker.title = '组件是一整件东西，比如一个人物头像、一个开关。选中一个，同样的都亮起来，写的话对它们都算'; marker.title = '元素是鼠标底下最小的一块，比如头像里的那张图。只说这一处，也能拖一个框';
const WAYS = { here: ['当前会话', '在现在这个对话里直接改，最稳。'], agent: ['派助手', '当前会话派一个助手去查、去出几版，改还是当前会话来。'], session: ['新会话', '另开一个会话单独做，在自己的分支里；做完由当前会话检查。适合能单独完成的大改动。有时应用要你在对话里点一下卡片才开，那时单子上会写“等你”。'] };
const wayKeys = Object.entries(WAYS).map(([id, [name, tip]]) => { const node = key(name, () => lab.ask({ op: 'way', way: id })); node.title = tip; node.dataset.way = id; return node; }), wayTip = el('small'), wayRow = el('div', 'ub-way', el('span', '', '交给谁'), el('div', 'ul-row', ...wayKeys), wayTip); wayRow.role = 'group'; wayRow.ariaLabel = '交给谁做';
// 右边一次只看一页：调设置、写单子、看组件、加东西。选取时自己翻到单子，固定住一块时自己翻到设置
const TAB = 'pgr-ui-lab-tab', TABS = { set: '设置', tasks: '单子', parts: '组件', add: '加东西' }; let tab = Object.hasOwn(TABS, sessionStorage.getItem(TAB) ?? '') ? sessionStorage.getItem(TAB) : 'set', heardMode = null; box.dataset.tab = tab;
const tabKeys = Object.entries(TABS).map(([id, name]) => { const node = key(name, () => { cameFrom = ''; openTab(id); if (id !== 'add' && lab.news?.marking?.startsWith('add:')) lab.ask({ op: 'mode', on: false }); }); node.dataset.to = id; return node; }), tabBar = el('div', 'ub-tabs', ...tabKeys); tabBar.role = 'group'; tabBar.ariaLabel = '右边看哪一页';
/** 固定住一块就去看设置，放开了回到原来那页。 */
let cameFrom = ''; function peekSet(on) { if (on) { if (tab !== 'set') cameFrom = tab; openTab('set'); } else if (cameFrom) { const to = cameFrom; cameFrom = ''; if (tab === 'set') openTab(to); } }
/** 翻到一页。预览下面那块空处只在看设置时放设置，所以要重排。 */
function openTab(to) { if (tab === to) return; tab = to; try { sessionStorage.setItem(TAB, to); } catch { /* 这次记着就行 */ } box.dataset.tab = to; scrollTo({ top: 0 }); fit(); drawMarks(); if (to === 'parts') parts.draw(); }
const STATE = { new: '还没交', sent: '交出去了', taken: 'Claude 收到了', done: '改好了，看看', kept: '选定了，等写进网站' };
let saved = Promise.resolve(); // 最后一次存字；存好了才交，免得交出去的是旧的
let newest = null, gone = 0, unfolded = 0; // unfolded：展开着滑块的那一条，只展开一条
function card(mark) {
  const go = key('', () => { unfolded = mark.id; drawMarks(); if (mark.place === 'parts') { showPart(mark.part.id); return; } aim = mark; visit(mark.place || where, false); }, 'ub-go'), state = el('span', 'ub-state'), drop = key('删掉', () => { gone = mark.id; lab.ask({ op: 'drop', id: mark.id }); }), note = el('textarea'), reply = el('p', 'ub-reply'), tries = el('div', 'ul-row'), ok = key('可以了', () => lab.ask({ op: 'ok', id: mark.id })), take = el('input'), split = el('div', 'ub-split'), gives = el('div', 'ub-gives'), wish = el('p', 'ub-wish'), aimIt = key('只看它的设置', () => { const on = pinned && focus?.of === mark.id; if (on) { holdAim(false); return; } if (pinned) answer?.tell(false); focus = { of: mark.id, name: mark.name, tokens: mark.tokens, parts: mark.choices ?? [] }; answer = null; holdAim(true); }, 'ub-aimit'), quick = el('div', 'ul-row ub-quick');
  take.type = 'checkbox'; take.checked = true; take.ariaLabel = `选上 ${mark.id}`; take.onchange = () => drawMarks(); note.rows = 1; note.placeholder = mark.put ? '还想它怎样：' + (TERMS.get(mark.put.term)?.needs?.join('；') ?? '') : mark.part ? '想拿它做什么' : '写一句，不写就是请 Claude 拆成零件'; note.ariaLabel = `标记 ${mark.id} 写什么`; let wait = 0, typed = 0; const save = () => { clearTimeout(wait); if (!typed) return; const now = typed, text = note.value; saved = saved.then(() => lab.ask({ op: 'note', id: mark.id, note: text })).then(() => { if (typed === now) typed = 0; }); }; // 真打过字才存：字也可能是在别处的卡片上写好、交出去的
  note.oninput = () => { typed++; drawQuick(); clearTimeout(wait); wait = setTimeout(save, 500); }; note.onblur = save;
  const uses = useBox({ change: own => { uses.busy = Date.now(); keepUses(mark.id, own); }, show: () => lab.ask({ op: 'play', id: mark.id }) }), words = wordBox({ on: () => mark.members ? 'many' : 'part', add: uses.add });
  const node = el('li', '', el('div', 'ub-head', take, go, state, drop), wish, note, quick, uses, words, reply, el('div', 'ub-tries', tries, ok, aimIt), split, gives), pulls = [], brief = el('p', 'ub-brief'); node.firstChild.after(brief);
  let bare = Boolean(mark.area) || mark.like === 'body', had = null; const count2 = (mark.split ?? []).filter(one => one.traits.length).length, open2 = key('', () => { bare = !bare; drawMarks(); }, 'ub-more');
  if (mark.members) split.append(...mark.members.map(name => el('p', '', name)));
  // 拆出来的几样，一样一行
  for (const [n, one] of (mark.split ?? []).entries()) {
    if (!one.traits.length) continue; split.append(el('b', '', one.name));
    for (const [id, value] of one.traits) {
      const at = `${n}.${id}`, name = TRAITS[id], now = () => tunes[mark.id]?.[at] ?? value, put = to => { const own = { ...tunes[mark.id] }; if (to === value || to === '') delete own[at]; else own[at] = to; tunes[mark.id] = own; giveTune(mark.id); pull(); lab.changed(); };
      const undo = key('还原', () => put(value), 'ul-again'), row = el('div', 'ul-line', el('span', 'ul-name', name)); undo.ariaLabel = `${one.name}${name}还原`; let pull;
      if (typeof value === 'number') {
        const range = el('input'), number = el('input'); range.type = 'range'; number.type = 'number'; for (const input of [range, number]) { input.min = 0; input.max = Math.max(24, Math.ceil(value * 2.5)); input.ariaLabel = `${one.name}，${name}`; } range.oninput = () => put(Number(range.value)); number.onchange = () => put(number.value === '' ? '' : Number(number.value));
        row.append(range, number, undo); pull = () => { range.value = number.value = now(); undo.style.visibility = at in (tunes[mark.id] ?? {}) ? 'visible' : 'hidden'; };
      } else { const well = el('input'); well.type = 'color'; well.ariaLabel = `${one.name}，${name}`; well.oninput = () => put(well.value + value.slice(7)); row.classList.add('ub-color'); row.append(well, el('span'), undo); pull = () => { well.value = now().slice(0, 7); undo.style.visibility = at in (tunes[mark.id] ?? {}) ? 'visible' : 'hidden'; }; }
      pulls.push(pull); split.append(row);
    }
  }
  // 常用的话：点一下写上，再点拿掉，能选几个。自己写的能存成常用
  const say = text => { note.value = toggleTag(note.value, text); note.dispatchEvent(new Event('input')); save(); };
  const keep = key('存成常用', () => lab.ask({ op: 'quick', text: note.value, on: true })); let shownQuick = '';
  const drawQuick = () => { const own = lab.news?.quick ?? [], text = note.value.trim(); if (shownQuick !== own.join('\n')) { shownQuick = own.join('\n'); quick.replaceChildren(); } const tag = one => { const node = key(one, () => say(one)); node.dataset.tag = one; return node; }; if (!quick.firstChild) quick.append(...QUICK.map(tag), ...own.map(one => el('span', '', tag(one), Object.assign(key('×', () => lab.ask({ op: 'quick', text: one, on: false })), { ariaLabel: `不再常用：${one}` }))), keep); for (const node of quick.querySelectorAll('[data-tag]')) node.setAttribute('aria-pressed', String(hasTag(note.value, node.dataset.tag))); keep.hidden = !text || text.length > 60 || text.split('，').every(one => QUICK.includes(one) || own.includes(one)); };
  const resend = key('再交一次', () => { clearTimeout(wait); typed = 0; const text = note.value; saved.then(() => lab.ask({ op: 'send', id: mark.id, note: text })); }); resend.title = '卡住了、没人接手，就再交一次。会按“交给谁”现在选的那种来；已经有人在改的，Claude 会先去问那边，不会做两份。';
  return { node, note, take, draw(now) {
    const said = mark.note; mark = now; if (!sending[now.id]) tunes[now.id] = now.tune ?? {}; for (const pull of pulls) pull(); take.hidden = now.state !== 'new'; aimIt.hidden = !(now.tokens.length + (now.choices?.length ?? 0)); node.dataset.state = now.state; go.textContent = `${now.id}　${now.name}`; go.title = '在预览里看这一块，展开它的滑块'; split.hidden = unfolded !== now.id || bare; go.ariaExpanded = String(unfolded === now.id); open2.hidden = !count2 || !(now.area || now.like === 'body'); open2.textContent = bare ? `里面认出了 ${count2} 样，点开能单独调` : '收起里面的几样'; gives.hidden = unfolded !== now.id || Boolean(now.members || now.put);
    if (!gives.hidden) { const key2 = [now.picture, now.state].join(); if (had !== key2) { had = key2; const image = el('img'); if (now.picture) { image.src = `/__lab/pic/${now.id}.webp?${Date.now()}`; image.alt = '交给 Claude 的图'; } gives.replaceChildren(now.picture ? image : '', el('div', '', el('small', '', `${now.state === 'new' ? '会交给' : '交给了'} Claude：${now.picture ? '这张图、' : ''}你写的话、它在哪一页哪个位置、${now.area ? '框里的内容' : '它的内容'}和现在的大小颜色${now.ruled ? `、管着它的 ${now.ruled} 条样式` : ''}。`), open2)); } } state.textContent = now.who && now.state === 'taken' ? `${now.who} 在改` : now.state === 'sent' && now.way !== 'here' && WAYS[now.way] ? `交出去了，${WAYS[now.way][0]}` : STATE[now.state]; if (!typed && (document.activeElement !== note || said !== now.note)) note.value = now.note;
    wish.hidden = !now.part && !now.want && !now.put; if (now.put) wish.textContent = (now.put.how === 'over' ? '放在' + EDGES[now.put.edge] : now.put.how === 'at' ? '浮在点的地方' : now.put.how === 'on' ? `贴在${now.put.near}上` : `插在${now.put.near}${now.put.how === 'before' ? '前面' : '后面'}`) + '。按住示意能换地方。'; if (!now.part && now.want) wish.textContent = WANTS[now.want][0]; if (!now.part && !now.want && !now.put && !now.members && !now.area && now.like) { wish.hidden = false; wish.textContent = '元素' + (now.within ? `，在“${now.within}”组件里` : '') + '。只说这一处'; } if (now.part) wish.textContent = `组件：${now.part.name}` + (now.want ? `。${WANTS[now.want][0]}` + (now.to?.length ? `：${now.to.map(one => one.name).join('、')}` : '') : ''); if (now.uses?.length && unfolded !== now.id) { wish.textContent = [wish.hidden ? '' : wish.textContent, '用到：' + now.uses.map(use => ({ swap: '换成', add: '加上' }[use.as] ?? '') + TERMS.get(use.term)?.name).join('＋')].filter(Boolean).join(' '); wish.hidden = false; } reply.textContent = now.reply ? 'Claude：' + now.reply : ''; reply.hidden = !now.reply; drawQuick(); quick.hidden = now.state === 'kept' || Boolean(now.put); words.hidden = !['new', 'done'].includes(now.state) || unfolded !== now.id || Boolean(now.laid); if (Date.now() - (uses.busy ?? 0) > 700) uses.draw(now.uses); if (unfolded !== now.id) uses.hidden = true; else if (now.uses?.length) uses.hidden = false; ok.hidden = now.state !== 'done';
    tries.replaceChildren(...now.tries?.length ? [['原来', null], ...now.tries.map((name, n) => [name, n])].map(([name, n]) => { const b = key(name, () => lab.ask({ op: 'pick', id: now.id, n })); b.setAttribute('aria-pressed', String((now.pick ?? null) === n)); return b; }) : []);
    // 交出去还没做完的，能再交一次：没人接手、开不起来的时候，不用删掉重标。要你点一下的，写明去哪点
    const out = ['sent', 'taken'].includes(now.state), held = now.state === 'taken' && now.hold; if (out) tries.append(resend); if (held) { state.textContent = '等你'; reply.textContent = 'Claude：' + now.hold; reply.hidden = false; } state.toggleAttribute('data-hold', Boolean(held));
    node.toggleAttribute('data-open', unfolded === now.id); const used = now.uses?.length ? '用到：' + now.uses.map(use => TERMS.get(use.term)?.name).join('＋') : ''; brief.textContent = [now.note, used].filter(Boolean).join('　') || '还没写字'; brief.toggleAttribute('data-none', !now.note && !used);
  } };
}
function drawMarks() {
  tray.draw(lab.news ?? {});
  const { marks = [], marking, claude } = lab.news ?? {}, before = newest; marker.setAttribute('aria-pressed', String(marking === 'any')); picker.setAttribute('aria-pressed', String(marking === 'part')); if (heardMode !== marking) { heardMode = marking; if (marking) walk.pause(); if (marking) openTab(marking.startsWith('add:') ? 'add' : 'tasks'); } for (const node of tabKeys) node.setAttribute('aria-pressed', String(node.dataset.to === tab)); const ready2 = marks.filter(mark => mark.state === 'done').length; tabKeys[1].textContent = ['单子', marks.length || '', ready2 ? `· ${ready2} 张改好了` : ''].filter(Boolean).join(' '); tabKeys[1].toggleAttribute('data-ready', ready2 > 0); const waits = parts.waits(); tabKeys[2].textContent = waits ? `组件 ${waits}` : '组件'; tabKeys[2].toggleAttribute('data-ready', waits > 0); drawShelf(marking); box.toggleAttribute('data-marking', Boolean(marking)); none.hidden = marks.length > 0;
  const way = lab.news?.way ?? 'here'; for (const node of wayKeys) node.setAttribute('aria-pressed', String(node.dataset.way === way)); wayTip.textContent = WAYS[way][1]; foot.hidden = !marks.length && tray.box.hidden;
  for (const [id, one] of cards) if (!marks.some(mark => mark.id === id)) { one.node.remove(); cards.delete(id); delete tunes[id]; }
  const last = marks.at(-1)?.id ?? 0; if (before === null || last > before || !marks.some(mark => mark.id === unfolded)) unfolded = last;
  for (const mark of marks) { let one = cards.get(mark.id); if (!one) cards.set(mark.id, one = card(mark)); one.draw(mark); if (one.node.parentNode !== list) list.append(one.node); }
  if (marks.some((mark, i) => list.children[i] !== cards.get(mark.id).node)) list.append(...marks.map(mark => cards.get(mark.id).node));
  if (past.length === 1 && !settling) past[0] = shot(); // 重开小窗口：单子上原来拉过的数，撤销不该抹掉
  newest = lab.news?.marks ? Math.max(0, ...marks.map(mark => mark.id)) : null; const fresh = marks.find(mark => mark.id === newest);
  if (before !== null && newest > before && COMPONENTS[fresh.part?.id]) walk.take(partItem(fresh.part.id));
  if (before !== null && newest > before && !fresh.put && performance.now() - inParts > 4000) openTab('tasks');
  if (before !== null && newest > before && !fresh.note) { const { node, note } = cards.get(newest); if (!fresh.put) node.scrollIntoView({ block: 'nearest' }); if (fresh.part) { /* 字写在它旁边的框里 */ } else if (fresh.preview && !fresh.put) note.focus({ preventScroll: true }); }
  const many = ready().length, waiting = marks.filter(mark => mark.state === 'new').length, out = marks.some(mark => mark.state === 'sent'); give.disabled = !many; give.textContent = !many ? '交给 Claude' : many === waiting ? `全部交给 Claude（${many}）` : `交选中的（${many}）`;
  if (gone && !marks.some(mark => mark.id === gone)) told.replaceChildren(`删掉了 ${gone} 号。`, key('撤销', () => { gone = 0; lab.ask({ op: 'back' }); }));
  else told.textContent = out && !claude ? 'Claude 现在没在等，去对话里说一声“看标记”。' : claude ? 'Claude 在等，交了就开始改。' : marking === 'part' ? '组件是一整件，同样的一起算。点一个，或到“组件”里挑。Shift 接着点、拖框能选几个，往对比台拖能比。按 Esc 停。' : marking === 'any' ? '元素是最小的一块，只说这一处。点一下是一块，拖一个框是一片。按 Esc 停。' : waiting ? '还能接着点。写不写字都行。' : '';
}
addEventListener('keydown', event => { if (event.key === 'Escape' && lab.news?.marking && !event.target.matches('textarea')) lab.ask({ op: 'mode', on: false }); });

// --- 预览 ---
const PLACES = Object.fromEntries(Object.entries(ROUTE).map(([id, { name }]) => [id, name]));
const VIEWS = 'pgr-ui-lab-views';
const WHERE = 'pgr-ui-lab-where'; let where = Object.hasOwn(PLACES, sessionStorage.getItem(WHERE) ?? '') ? sessionStorage.getItem(WHERE) : 'search', aim = null, shown; try { shown = JSON.parse(localStorage.getItem(VIEWS)); } catch { /* the first time */ } if (!Array.isArray(shown)) shown = innerWidth >= 1500 ? ['tall', 'flat'] : ['tall'];
const views = el('div', 'ub-views'), stage = el('div', 'ub-stage'), under = el('div', 'ub-under'), frames = {};
const task = again => aim ? { where: aim.place, path: aim.place ? undefined : aim.path, query: aim.query, show: aim.id } : { where, again, look: where !== 'options', ...(walk.task ? { walk: walk.task } : {}) }, sizes = {}, inner = id => frames[id]?.querySelector('iframe'), post = (id, data) => inner(id)?.contentWindow?.postMessage(data, homeOf(id)), send = (id, again = false) => post(id, { ...task(again), ...((Object.hasOwn(MORE, where) || knows(id, where)) && parts.knows(id, where) ? { look: false } : {}), ...(spotted ? { find: spotted } : {}), big: false, scale: sizes[id] });
const group = (name, keys) => { const node = el('div', 'ub-group', el('span', '', name), el('div', 'ul-row', ...keys)); node.role = 'group'; node.ariaLabel = name; return node; };
// 组件专区（ui-lab-parts.mjs）。点一处用到它的地方，几个预览都翻过去框出来；在专区里写单子时，不翻到单子那页去
let spotted = null, inParts = -1e4; const parts = openParts({ lab, jump(find) { clearTimeout(turning); aim = null; const name = COMPONENTS[find.part]?.name ?? '没登记的'; if (find.part) walk.take(partItem(find.part)); shine(null); /* 沉浸式在手机上总是横着，只开着竖的那个就看不到 */ if (MORE[find.place]?.wide && !shown.some(id => id !== 'tall')) screenKeys.find(one => one.dataset.screen === 'flat').click(); visit(find.place, true, false, { ...find, name }); }, takeOut: () => blocked(put('parts', partsAt()) ? 0 : 1), took() { inParts = performance.now(); }, changed() { touched = performance.now(); } }), showPart = id => { if (out.has('parts')) windows.parts?.focus(); else openTab('parts'); parts.open(id); };
const none = el('p', 'ub-none', '还没有单子。点左上的“选组件”或“选元素”，再点预览里的东西；也可以平时按住 Ctrl 点。'), foot = el('footer', 'ub-foot', wayRow, give); list.before(none); book.append(foot);
// 鼠标出了预览，里面的网页不知道，由这里告诉它把框收起。没有框可收的预览听到了也不会重画
addEventListener('pointerover', event => { if (event.target.localName !== 'iframe') for (const id in frames) post(id, { away: true }); });
const visit = (to, again, step, find = null) => { if (!step) walk.leave(); spotted = find; where = to; sessionStorage.setItem(WHERE, to); for (const id in frames) send(id, again); air.postMessage({ to: 'all', go: { ...task(again), ...(find ? { find } : {}) } }); mark(); };
addEventListener('message', ({ data, origin, source }) => {
  const id = Object.keys(frames).find(one => homeOf(one) === origin && inner(one).contentWindow === source); if (!id) return;
  if (data?.hover !== undefined) hearAim(data.hover, 'in-' + id, pin => post(id, { pin }));
  if (data?.framing !== undefined) { unframe?.(); unframe = data.framing ? keepFraming(inner(id), task => post(id, task)) : null; }
  if (data?.lit) hearLit(data.lit, id); if (data?.reach) hearReach(data.reach, id); if (data?.stale) needFresh();
  if (data?.walked) walk.hear(data.walked, id); if (data?.tow) carry(id, data.tow);
  if (data?.step) step(data.step); if (data?.component) showPart(data.component);
  if (data === 'ready') { send(id); if (lit) post(id, { shine: wantLit() }); }
});
// 预览里拖出来的，跟着鼠标画，松手看是不是在台上。开始拖以后预览都不接鼠标，由这里一路跟到松手；预览自己先收到松手也算
let load = null, unframe = null;
function carry(id, { x, y, names, drop, stop }) {
  const r = frames[id].querySelector('iframe').getBoundingClientRect(), at = [r.x + x * sizes[id], r.y + y * sizes[id]];
  if (drop) { land(stop ? null : at); return; }
  if (!load) { load = { id, what: names.length > 1 ? `${names.length} 样` : names[0], node: el('div', 'ub-ghost') }; document.body.append(load.node); stage.toggleAttribute('data-dragging', true); openTab('tasks'); tray.aim(true); drawMarks(); }
  follow(at);
}
const follow = at => { load.node.textContent = load.what + (tray.spot(...at) ? '，松手放这里' : '，拖到右边的对比台'); load.node.style.translate = `${at[0] + 12}px ${at[1] + 12}px`; };
function land(at) { if (!load) return; const { id, node } = load, landed = at && tray.spot(...at); load = null; node.remove(); stage.removeAttribute('data-dragging'); tray.aim(false); post(id, { landed }); drawMarks(); }
addEventListener('pointermove', event => { if (!load) return; if (!event.buttons) land(null); else follow([event.clientX, event.clientY]); }, true);
addEventListener('pointerup', event => { if (load) land([event.clientX, event.clientY]); }, true); addEventListener('keydown', event => { if (load && event.key === 'Escape') { event.stopImmediatePropagation(); land(null); } }, true);
const placeKeys = Object.entries(PLACES).map(([id, name]) => { const node = key(name, () => { aim = null; visit(id); }); node.dataset.place = id; return node; });
const screenKeys = Object.entries(SCREENS).map(([id, [name]]) => { const node = key(name, () => { if (out.has(id)) { air.postMessage({ to: id, close: true }); return; } shown = shown.includes(id) ? shown.filter(one => one !== id) : [...shown, id]; try { localStorage.setItem(VIEWS, JSON.stringify(shown)); } catch { /* this time only */ } fit(); mark(); }); node.dataset.screen = id; return node; });

// --- 加东西：一架子词，点一个再点页面，或直接拖进预览 ---
let set = 'weight', about = null;
const seek = el('input'), sets = el('div', 'ul-row', ...[...Object.entries(SORTS).map(([id, [name, steps]]) => ({ id, name: '按' + name, about: steps.join(' → ') })), ...WORDS.filter(one => one.kind === 'thing')].map(one => { const b = key(one.name, () => { set = one.id; seek.value = ''; fillShelf(); }); b.dataset.set = one.id; b.title = one.about; return b; })), tiles = el('div', 'ub-tiles'), told2 = el('p', 'ub-about'), shelf = el('section', 'ub-shelf', el('header', '', seek, sets), told2, tiles); shelf.ariaLabel = '加东西'; told2.role = 'status'; seek.type = 'text'; seek.placeholder = '找一个：弹窗、开关、目录…'; seek.ariaLabel = '找一个能加的东西'; seek.oninput = () => fillShelf(); seek.onkeydown = event => { if (event.key === 'Escape' && seek.value) { event.stopPropagation(); seek.value = ''; fillShelf(); } };
const explain = term => { about = term; const adding = lab.news?.marking === 'add:' + term?.id; told2.replaceChildren(...term ? [el('b', '', titled(term)), adding ? el('em', '', '现在去页面上点要放的地方。按 Esc 不放了。') : FITS[term.fit] + '。', term.plain + '。' + (term.when ?? ''), el('small', '', '打扰程度：' + SORTS.weight[1][term.weight - 1] + '。'), ...(term.confuse ? [el('small', '', term.confuse)] : [])] : ['点一个，再点页面上要放的地方；也能直接拖进预览。']); };
let over = ''; // 正拖在哪个预览上面；只跟它和刚离开的那个说
function bring(term, x, y, drop) {
  const now = Object.keys(frames).find(id => { const r = inner(id).getBoundingClientRect(); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; }) ?? '';
  if (over && over !== now) post(over, { bring: { term: term.id, x: -1, y: -1 } }); over = now; if (!now) return;
  const r = inner(now).getBoundingClientRect(); post(now, { bring: { term: term.id, x: (x - r.left) / sizes[now], y: (y - r.top) / sizes[now], drop } });
}
function tile(term) {
  const face = el('span', 'ub-face', sketch(term)), node = key('', () => { if (Date.now() - dropped < 300) return; const on = lab.news?.marking !== 'add:' + term.id && 'add:' + term.id; lab.ask({ op: 'mode', on }); about = term; }, 'ub-tile'); node.append(face, el('span', 'ub-term', el('b', '', term.en), el('small', '', term.name))); node.dataset.term = term.id; face.ariaHidden = 'true'; node.title = term.plain; node.onpointerenter = node.onfocus = () => explain(term);
  let start = null, moving = null, dropped = 0; const end = () => { start = null; moving?.remove(); moving = null; stage.removeAttribute('data-dragging'); };
  node.onpointerdown = event => { if (!event.button) { start = [event.clientX, event.clientY]; node.setPointerCapture(event.pointerId); } };
  node.onpointermove = event => { if (!start) return; if (!moving) { if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) < 6) return; document.body.append(moving = el('div', 'ub-ghost', titled(term) + '，拖到预览里松手')); stage.toggleAttribute('data-dragging', true); } moving.style.translate = `${event.clientX + 12}px ${event.clientY + 12}px`; bring(term, event.clientX, event.clientY); };
  node.onpointerup = event => { if (moving) { dropped = Date.now(); bring(term, event.clientX, event.clientY, true); bring(term, -1, -1); } end(); }; node.onpointercancel = () => { if (moving) bring(term, -1, -1); end(); };
  return node;
}
function fillShelf() {
  const found = seek.value.trim() ? findTerms(seek.value).filter(term => term.kind === 'thing') : null; for (const b of sets.children) b.setAttribute('aria-pressed', String(!found && b.dataset.set === set));
  tiles.replaceChildren(...found ? found.length ? [el('div', '', ...found.map(tile))] : [el('p', '', '没有这个词。点“选元素”框一块地方，照你的说法写也行。')] : (SORTS[set] ? grouped([...TERMS.values()].filter(term => term.kind === 'thing'), set) : WORDS.find(one => one.id === set).groups.map(group => [group.name, group.terms.map(term => TERMS.get(term.id))])).flatMap(([name, terms]) => [el('h4', '', name), el('div', '', ...terms.map(tile))])); shelf.hidden = tab !== 'add'; for (const face of tiles.querySelectorAll('.ub-face')) shrink(face.firstChild, face.clientWidth - 10, 60); drawShelf(lab.news?.marking);
}
function drawShelf(marking) { shelf.hidden = tab !== 'add'; if (shelf.hidden || !shelf.isConnected) return; if (!tiles.firstChild) { fillShelf(); return; } for (const node of tiles.querySelectorAll('.ub-tile')) node.setAttribute('aria-pressed', String(marking === 'add:' + node.dataset.term)); explain(TERMS.get(/^add:(.+)/.exec(marking ?? '')?.[1]) ?? about); }

// --- 预览拿到单独的窗口里。窗口关掉就自己回来 ---
const out = new Set(), windows = {}, alone = window.name === 'pgr-lab-board', trouble = el('small', 'ub-trouble'); trouble.role = 'status'; trouble.hidden = true;
air.onmessage = ({ data }) => {
  if (data.step) { step(data.step); return; } if (data.component) { showPart(data.component); return; }
  if (data.walked) { walk.hear(data.walked, data.page); return; } if (data.stale) needFresh(); if (data.lit) { hearLit(data.lit, data.page); return; } if (data.reach) { hearReach(data.reach, data.page); return; }
  if (data.gallery) { parts.hear(data.gallery); return; }
  if ('hover' in data) { hearAim(data.hover, data.page, pin => air.postMessage({ to: data.page, pin })); return; }
  if (data.who && alone) air.postMessage({ view: 'board' }); if (data.board && alone) close();
  if (Object.hasOwn(SCREENS, data.view ?? '')) { out.add(data.view); if (!shown.includes(data.view)) shown = [...shown, data.view]; air.postMessage({ to: data.view, go: task(false) }); fit(); mark(); }
  if (data.view === 'parts') { out.add('parts'); parts.away(true); fit(); }
  if (out.delete(data.gone)) { if (data.gone === 'parts') parts.away(false); fit(); mark(); }
};
addEventListener('pagehide', () => { if (alone) air.postMessage({ gone: 'board' }); });
/** 在 [左, 上, 宽, 高] 开一个窗口；开着的就挪过去。浏览器拦下时返回 false。 */
function put(id, at) {
  const [x, y, w, h] = at.map(Math.round), name = 'pgr-lab-' + id;
  if (out.has(id)) { const it = windows[id] && !windows[id].closed ? windows[id] : open('', name); it?.moveTo(x, y); it?.resizeTo(w, h); return Boolean(it); }
  const it = open('/__lab?' + (id === 'board' ? '' : `view=${id}&`) + 'at=' + [x, y, w, h], name, `popup,left=${x},top=${y},width=${w},height=${h}`); if (it) windows[id] = it; return Boolean(it);
}
const blocked = many => { trouble.hidden = !many; trouble.textContent = many ? `浏览器拦下了 ${many} 个窗口。点地址栏右边的小图标，选“始终允许”弹出窗口，再点一次。` : ''; };
const room = { get x() { return screen.availLeft ?? 0; }, get y() { return screen.availTop ?? 0; }, get w() { return screen.availWidth; }, get h() { return screen.availHeight; } };
const partsAt = () => { const w = Math.min(520, room.w), h = Math.min(900, room.h); return [room.x + room.w - w, room.y, w, h]; };
function takeOut(id, x, y) { const [, w, h] = SCREENS[id], size = Math.min(1, (room.h - 110) / h, room.w * .7 / w), wide = w * size + 16, high = h * size + 90; blocked(put(id, [Math.max(room.x, Math.min(x ?? room.x + room.w - wide, room.x + room.w - wide)), Math.max(room.y, Math.min(y ?? room.y, room.y + room.h - high)), wide, high]) ? 0 : 1); }
// 几种排法，写的是占屏幕的几分之几：左、上、宽、高
const LAYOUTS = {
  并排: { board: [0, 0, .36, 1], tall: [.36, 0, .24, 1], flat: [.6, 0, .4, .4], pc: [.6, .4, .4, .6] },
  只看手机: { board: [0, 0, .42, 1], tall: [.42, 0, .25, 1], flat: [.67, 0, .33, .4] },
  电脑为主: { pc: [0, 0, .66, .76], board: [.66, 0, .34, 1] },
  上面看下面调: { tall: [0, 0, .2, .64], flat: [.2, 0, .36, .64], pc: [.56, 0, .44, .64], board: [0, .64, 1, .36] },
};
function arrange(plan) {
  const at = ([x, y, w, h]) => [room.x + room.w * x, room.y + room.h * y, room.w * w, room.h * h], views = Object.keys(SCREENS).filter(id => plan[id]);
  for (const id of out) if (!plan[id] && id !== 'parts') air.postMessage({ to: id, close: true });
  shown = views; let missing = views.filter(id => !put(id, at(plan[id]))).length;
  // 普通标签页自己挪不动，换成一个能挪的窗口；都开出来了，这一页才让开
  if (alone) { moveTo(...at(plan.board).slice(0, 2)); resizeTo(...at(plan.board).slice(2)); } else if (!missing && put('board', at(plan.board))) { location.href = '/__lab?moved'; return; } else missing++;
  blocked(missing); fit(); mark();
}
const layoutKeys = Object.entries(LAYOUTS).map(([name, plan]) => { const icon = el('i', 'ub-plan', ...Object.entries(plan).map(([id, [x, y, w, h]]) => { const part = el('b'); part.dataset.of = id; Object.assign(part.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }); return part; })), node = key('', () => arrange(plan), 'ub-layout'); icon.ariaHidden = 'true'; node.append(icon, name); return node; });
const gather = key('都收回来', () => air.postMessage({ to: 'all', close: true }));
/** 抓着预览上面那条拖开，松手就在那里开一个窗口。 */
function dragOut(bar, id) {
  let from = null, ghost = null; const end = () => { from = null; stage.removeAttribute('data-dragging'); ghost?.remove(); ghost = null; };
  bar.addEventListener('pointerdown', event => { if (event.button || event.target.closest('button')) return; from = [event.clientX, event.clientY]; stage.toggleAttribute('data-dragging', true); bar.setPointerCapture(event.pointerId); event.preventDefault(); });
  bar.addEventListener('pointermove', event => { if (!from) return; const far = Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 40; if (far && !ghost) document.body.append(ghost = el('div', 'ub-ghost', `松手，${SCREENS[id][0]}就单独一个窗口`)); if (ghost) { ghost.hidden = !far; ghost.style.translate = `${event.clientX + 12}px ${event.clientY + 12}px`; } });
  bar.addEventListener('pointerup', event => { const go = ghost && !ghost.hidden; end(); if (go) takeOut(id, event.screenX - 80, event.screenY - 14); }); bar.addEventListener('pointercancel', end);
}
// 手机多大：放在“预览”那一行的尽头，不另占一行，预览才够高
const phoneSize = el('select', 'ub-phone', ...Object.entries(PHONES).map(([id, [name, w, h]]) => { const one = el('option', '', name); one.value = id; one.title = `${w} × ${h}`; return one; })); phoneSize.ariaLabel = '手机大小'; phoneSize.title = '手机大小，横竖两个预览一起换'; phoneSize.onchange = () => { usePhone(phoneSize.value); fit(); mark(); }; onPhone(() => { fit(); mark(); });
const looks = [group('预览', [...screenKeys, phoneSize]), group('看哪里', placeKeys)];
views.append(group('窗口', [...layoutKeys, gather]), trouble, ...looks, stage);
/** 横竖和电脑一起看时，竖的靠左，宽的叠在右边，都缩到放得下；宽的下面还空着，就挪几组选项过去。 */
// 左边会吸在顶上，滑下去以后量到的位置不是它原来的位置，要从外面那层算起，不然预览会越滑越小
const topOf = node => node.getBoundingClientRect().top, stageTop = () => { const room = views.parentElement; return topOf(stage) - topOf(views) + topOf(room) + scrollY + parseFloat(getComputedStyle(room).paddingTop); };
function fit() {
  for (const fold of [...loose].reverse()) if (fold.parentNode === under) tune.insertBefore(fold, inTune[inTune.indexOf(fold) + 1] ?? null); // 先各回原来的位置
  const roomy = innerWidth >= 820, on = roomy ? Object.keys(SCREENS).filter(id => shown.includes(id) && !out.has(id)) : [], wides = on.filter(id => id !== 'tall');
  for (const id in frames) if (!on.includes(id)) { frames[id].remove(); delete frames[id]; }
  for (const id of on) if (!frames[id]) { const frame = el('iframe'); frame.title = SCREENS[id][0]; frame.src = homeOf(id) + '/'; frame.allow = 'clipboard-write'; const bar = grip(id, () => post(id, { snap: true }), '拿出去', () => takeOut(id)); dragOut(bar, id); bar.title = '抓着这条拖开，就单独一个窗口'; frames[id] = el('div', 'ub-view', bar, el('div', 'ub-screen', frame)); frames[id].dataset.view = id; stage.append(frames[id]); }
  box.toggleAttribute('data-roomy', roomy); stage.hidden = !on.length; for (const node of looks) node.hidden = !roomy && !out.size; gather.hidden = !out.size; if (!on.length) { views.style.width = roomy ? '350px' : ''; return; }
  const GRIP = 30, high = Math.max(260, innerHeight - stageTop() - 14) - GRIP * Math.max(1, wides.length), most = innerWidth * (wides.length ? on.includes('tall') ? .56 : .44 : .4);
  const [, w0, h0] = SCREENS.tall, tall = on.includes('tall') ? Math.min(1, high / h0, most * (wides.length ? .4 : 1) / w0) : 0, wide = wides.length ? Math.min(h0, most - tall * w0 - 12, ...[(high - 12 * (wides.length - 1)) / wides.reduce((sum, id) => sum + SCREENS[id][2] / SCREENS[id][1], 0)]) : 0;
  for (const id of on) { const [, w, h] = SCREENS[id], scale = id === 'tall' ? tall : wide / w, node = frames[id].lastChild, frame = node.firstChild; sizes[id] = scale; frames[id].style.width = w * scale + 'px'; node.style.width = w * scale + 'px'; node.style.height = h * scale + 'px'; frame.style.width = w + 'px'; frame.style.height = h + 'px'; frame.style.transform = `scale(${scale})`; }
  stage.append(under); under.style.width = wide + 'px'; under.hidden = !(tall && wide) || tab !== 'set' || box.hasAttribute('data-hunting');
  views.style.width = Math.max(350, tall * w0 + (tall && wide ? 12 : 0) + wide) + 'px'; stage.dataset.both = String(Boolean(tall && wide));
  if (under.hidden) return;
  const left = tall * h0 + GRIP - wides.reduce((sum, id) => sum + SCREENS[id][2] / SCREENS[id][1] * wide + 12 + GRIP, 0);
  for (const fold of movable) { const next = fold.nextSibling; under.prepend(fold); if (under.scrollHeight > left) tune.insertBefore(fold, next); }
}
// 改哪样，预览就翻到看得见它的那一页
const SEEN = { 统一: 'search', 选中和开着: 'options', 按钮: 'home', 面板和弹窗: 'search', 开关和滑块: 'options', 间距: 'search', 图片: 'search', 动画: 'filter' }, PART = { kit: 'options', opt: 'options', lay: 'home', act: 'lines', pan: 'filter', tip: 'notice', move: 'filter', pace: 'filter' };
const HANDS = new Set(MOBILE.flatMap(([, list, parts]) => [...Object.keys(list), ...parts])); let turning = 0;
const titleOf = id => GROUPS.find(([, list]) => (TOKENS[id]?.of ?? id) in list)?.[0], placeOf = id => PART[id] ?? SEEN[titleOf(id)] ?? 'search';
// 一下可能改好几样（换一种样子，几个大小跟着换），算成一项
let changing = null; function noteItem(id) { if (changing) return; changing = { ...lab.own }; queueMicrotask(() => { const was = changing, ids = Object.keys({ ...was, ...lab.own }).filter(one => was[one] !== lab.own[one]); changing = null; if (lab.chosen !== 'now') walk.take(setItem(id, ids.includes(id) ? ids : [id, ...ids])); }); }
lab.touched = id => {
  noteItem(id);
  const title = titleOf(id), to = placeOf(id), again = title === '动画' || id === 'move' || id === 'pace' || id === 'tip';
  // 只管手机的，得有一个手机预览开着才看得见
  if (HANDS.has(id) && !shown.some(one => one !== 'pc')) { const one = MOBILE.find(([name]) => name === '横过来').slice(1).some(list => Array.isArray(list) ? list.includes(id) : id in list) ? 'flat' : 'tall'; screenKeys.find(node => node.dataset.screen === one).click(); }
  // 眼前这一页就看得见它，留在这一页；别的页看得更清楚（这里要指到、按下才变）才翻。总数差不多每页都管，看着哪页就留在哪页
  clearTimeout(turning); if (!again) { const { yes, blank } = reachOf({ ids: idsOf(id), pages: lit?.id === id ? lit.pages : {} }), here = yes.find(([place]) => place === where); if (title === '统一' ? here || blank.includes(where) : here && here[1] === Math.min(...yes.map(([, sort]) => sort))) return; }
  if (to !== where || again) turning = setTimeout(() => { aim = null; visit(to, again); }, 200);
};

// --- 没翻过的页：趁停手时，用一个看不见的预览逐页数一遍，数完就撤掉。一动鼠标、一按键就歇着 ---
let touched = performance.now(), scout = null; const idle = () => !document.hidden && performance.now() - touched > (parts.views.length ? 1200 : 6000), tried = new Set();
for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'input']) addEventListener(type, () => { touched = performance.now(); }, { capture: true, passive: true });
const missing = () => { for (const view of new Set([...parts.views, ...shown])) for (const place of [...Object.keys(PLACES), ...parts.views.includes(view) ? Object.keys(MORE) : []]) if (!((Object.hasOwn(MORE, place) || knows(view, place)) && parts.knows(view, place)) && !tried.has(lab.chosen + view + place)) return { view, place }; return null; };
function dismiss() { if (!scout) return; clearTimeout(scout.wait); scout.frame.remove(); scout = null; }
function explore() {
  const next = walk.busy ? null : missing(); if (!next || !lab.news) { dismiss(); return; } if (!idle() && !scout?.going) return; if (scout?.going) return;
  if (scout?.view !== next.view) { dismiss(); const frame = el('iframe', 'ub-scout'); frame.tabIndex = -1; frame.ariaHidden = 'true'; frame.title = '在后台查设置管哪些界面'; frame.src = homeOf('look') + '/'; scout = { view: next.view, frame }; box.append(frame); }
  const old = scout.going === '', [, w, h] = SCREENS[MORE[next.place]?.wide && next.view === 'tall' ? 'flat' : next.view]; scout.frame.style.width = w + 'px'; scout.frame.style.height = h + 'px'; if (old) ask2(next.place);
  scout.going = next.place; const sys = lab.chosen; scout.wait = setTimeout(() => { if (!scout) return; if (sys === lab.chosen) tried.add(sys + scout.view + scout.going); scout.going = ''; }, 25000);
}
const ask2 = where => scout.frame.contentWindow.postMessage({ where, look: true, big: false, scale: 1 }, homeOf('look'));
addEventListener('message', ({ data, origin, source }) => {
  if (!scout || origin !== homeOf('look') || source !== scout.frame.contentWindow) return; if (data === 'ready' && scout.going) ask2(scout.going);
  if (data?.reach && data.reach.where === scout.going) { clearTimeout(scout.wait); tried.add(data.reach.sys + scout.view + scout.going); hearReach(data.reach, scout.view); scout.going = ''; }
});
setInterval(explore, 1000);

// --- Claude 改了源码：只动样式的当场换上，动了程序的才要刷新。改过的数和单子都存在样片服务里，刷新不会丢 ---
const freshSay = el('span'), freshKey = key('刷新', () => { air.postMessage({ to: 'all', reload: true }); location.reload(); }), freshBar = el('div', 'ub-fresh', freshSay, freshKey); freshBar.role = 'status'; freshBar.hidden = true; box.append(freshBar);
let known = null, stale = false, fading = 0;
function needFresh() { stale = true; clearTimeout(fading); freshSay.textContent = 'Claude 改了程序，刷新后才看得到。调过的数和单子都还在。'; freshKey.hidden = false; freshBar.hidden = false; }
function hearFresh(now) {
  if (!now) return; const was = known; known = now; const of = [now.css, now.js, now.site].join();
  if (now.css) parts.reset(of); if (now.css && reached.of !== of) { reached = { of, map: {} }; tried.clear(); touched = performance.now(); drawHere(); } // 样式换过，以前数的就不算了
  if (now.bad) { if (was?.bad !== now.bad) { clearTimeout(fading); freshSay.textContent = 'Claude 还没改完，先看着原来的。写好会自己换上。'; freshKey.hidden = true; freshBar.hidden = false; } return; }
  if (now.again) { clearTimeout(fading); freshSay.textContent = '这次改到了样片服务自己，要让 Claude 重开一次服务。'; freshKey.hidden = true; freshBar.hidden = false; return; }
  if (!was || was.css === now.css && was.js === now.js && was.site === now.site && !was.bad) return;
  if (was.css && was.css !== now.css) for (const one of document.querySelectorAll('link[href^="/__lab/"]')) { const next = one.cloneNode(); next.href = one.getAttribute('href').split('?')[0] + '?v=' + now.css; next.onload = () => one.remove(); one.after(next); }
  if (stale || was.js && was.js !== now.js) { needFresh(); return; }
  freshSay.textContent = 'Claude 的改动换上了，不用刷新。'; freshKey.hidden = true; freshBar.hidden = false; clearTimeout(fading); fading = setTimeout(() => { freshBar.hidden = !stale; }, 4000);
}

// --- 设置按名字找：设置的名字、说明、所在的组都算 ---
const hunt = el('input'), missed = el('p', 'ub-none', '没有叫这个的设置。换个说法，比如：圆角、间距、字的大小。'), only = el('input'), onlySay = el('small'), hunting = el('div', 'ub-hunt', hunt, el('label', '', only, '只看这一页用到的'), onlySay, missed); hunt.type = 'text'; hunt.placeholder = '找一个设置：圆角、头像、间距…'; hunt.ariaLabel = '找一个设置'; missed.hidden = true;
function drawHunt() {
  const want = hunt.value.trim().toLowerCase(); let many = 0;
  for (const fold of folds) { const title = fold.firstChild.textContent, whole = title.toLowerCase().includes(want); let some = 0; for (const node of fold.querySelectorAll('.ul-line')) { const hit = !want || whole || [node.querySelector('.ul-name')?.textContent, node.title, TOKENS[node.dataset.id]?.label].some(text => text?.toLowerCase().includes(want)); node.toggleAttribute('data-miss', !hit); if (hit) some++; } fold.toggleAttribute('data-miss', Boolean(want) && !whole && !some); if (want && some) { fold.removeAttribute('name'); fold.open = true; } many += some; }
  missed.hidden = many > 0; box.toggleAttribute('data-hunting', Boolean(want)); sayHere(); fit(); if (!want) spread();
}
hunt.oninput = drawHunt; hunt.onkeydown = event => { if (event.key === 'Escape' && hunt.value) { event.stopPropagation(); hunt.value = ''; drawHunt(); } };
// 只看这一页用到的：确定只管别的界面的才藏。这一页没查完的、哪一页都框不出来的，照常列着；找设置和固定住一块时不受它限制
const ONLY = 'pgr-ui-lab-only'; let overList = false, owed = false, away = 0, unsure = 0; only.type = 'checkbox'; only.checked = true; try { only.checked = localStorage.getItem(ONLY) !== 'no'; } catch { /* 当作开着 */ }
only.onchange = () => { try { localStorage.setItem(ONLY, only.checked ? 'yes' : 'no'); } catch { /* 这次记着就行 */ } drawHere(); };
function drawHere() {
  if (overList) { owed = true; return; } owed = false; let moved2 = false; away = unsure = 0; // 手还在设置上就先不动，免得正要拉的那一条跑掉
  for (const node of panel.querySelectorAll('.ul-line[data-id]')) {
    const { yes, blank } = reachOf({ ids: idsOf(node.dataset.id), pages: {} }), off = only.checked && !Object.hasOwn(MORE, where) && yes.length > 0 && !blank.includes(where) && !yes.some(([place]) => place === where) && !node.contains(document.activeElement);
    if (off) away++; else if (!yes.length) unsure++; if (off !== node.hasAttribute('data-away')) { node.toggleAttribute('data-away', off); moved2 = true; }
  }
  sayHere(); if (moved2) fit();
}
function sayHere() { const known = shown.every(view => knows(view, where)); onlySay.textContent = !only.checked || pinned ? '' : hunt.value.trim() ? '正在全部设置里找。' : (away ? `藏起了 ${away} 样，它们管的是别的界面。` : '') + (Object.hasOwn(MORE, where) ? '这一页不查设置，全列着。' : !known ? '这一页还没查完，没查到的先列着。' : unsure ? `有 ${unsure} 样说不准管哪一页，也列着。` : ''); }
const leaveList = event => { if (event.buttons) return; overList = event.type !== 'pointerleave' && !(event.type === 'pointerup' && event.pointerType === 'touch') && Boolean(event.target.closest?.('.ul-tune,.ub-under')); if (!overList && owed) drawHere(); };
for (const type of ['pointerover', 'pointerup']) addEventListener(type, leaveList); panel.addEventListener('pointerleave', leaveList);

// --- 拼起来 ---
const folds = [...tune.querySelectorAll('details')], inTune = [...tune.children].filter(node => node !== lab.said), loose = folds.filter(node => node.parentNode === tune), big = matchMedia('(min-width:640px)'), movable = ['拿走，拿回来', '摆在哪里', '动画', '开关和滑块', '间距', '选中和开着'].map(name => loose.find(node => node.firstChild.textContent === name));
// 定稿并进“拿走，拿回来”，有样片服务存得下时才有
const final = openFinal({ lab, said: lab.said, changed: () => mark() }), bag = movable[0], bagSay = bag.querySelector('small'); bag.classList.add('ub-bag'); bagSay.after(final.node, lab.said, final.past);
const count = el('span', 'ub-count'), top = el('header', 'ub-top', el('div', 'ub-group', el('span', '', '整套设计'), row), el('div', 'ub-group ub-do', el('div', 'ul-row', picker, marker, back, forth, peek), count), note, phoneLine);
top.querySelector('.ub-do').append(reset); reset.textContent = '整套还原';
const spread = () => { for (const [i, node] of folds.entries()) { if (big.matches) node.removeAttribute('name'); node.open = big.matches || i === 0; } if (!big.matches) for (const node of folds) node.name = 'ul-fold'; };
big.addEventListener('change', spread); spread();
for (const node of tune.querySelectorAll('.ul-line')) { const about = node.querySelector(':scope>small'); if (about) node.title = about.textContent; }
tune.querySelector('h3').remove(); panel.replaceChildren(top, el('div', 'ub-main', views, el('div', 'ub-side', el('div', 'ub-stick', tabBar, aimBar), shelf, tray.box, book, parts.node, hunting, tune)));
function mark() {
  drawHere(); walk.draw();
  final.hear(lab.news?.finals); final.draw(); const gap = final.gap(); bag.toggleAttribute('data-final', !final.node.hidden); if (!final.node.hidden && bag.firstChild.textContent !== '定稿') { bag.firstChild.textContent = '定稿'; bagSay.textContent = '定稿留一份，以后能退回，网站正式的样子不变。没定稿的只存在这个浏览器里。'; fit(); } if (gap) bag.firstChild.dataset.many = gap; else delete bag.firstChild.dataset.many;
  back.disabled = past.length < 2; forth.disabled = !ahead.length; const many = Object.keys(lab.own).length; peek.disabled = !many && !held; reset.hidden = !many; count.textContent = (many ? `改了 ${many} 处` : '还没改过') + (gap ? '，' + gap : '');
  for (const node of placeKeys) node.setAttribute('aria-pressed', String(node.dataset.place === where)); phoneSize.value = phone; for (const node of screenKeys) node.setAttribute('aria-pressed', String(shown.includes(node.dataset.screen))); for (const node of screenKeys) { const away = out.has(node.dataset.screen); node.toggleAttribute('data-out', away); node.title = away ? '在单独的窗口里，点一下收回来' : ''; }
}
lab.drawn = () => { mark(); drawMarks(); parts.draw(); drawAim(); hearFresh(lab.news?.fresh); }; lab.drawn(); fit(); if (alone) { document.title = '样片'; settleWindow(); air.postMessage({ view: 'board' }); } air.postMessage({ who: true }); requestAnimationFrame(fit); addEventListener('resize', () => { fit(); parts.size(); }); new ResizeObserver(() => { box.style.setProperty('--ub-top', top.offsetHeight + 12 + 'px'); fit(); }).observe(top);
