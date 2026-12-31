// 样片：浏览时点一块、框一块，进单子交给 Claude；点中的当场拆成几样能拉的；鼠标指到哪，小窗口就提示哪些设置管着它。只由样片服务（scripts/ui-lab-serve.cjs）给出，不进网站。
// 选中、写一句、连图交出去、放回几版来挑，参考 impeccable 的 live 模式（Apache 2.0，https://github.com/pbakaus/impeccable ），代码是自己写的。拍图用它带的 modern-screenshot（MIT）。
// 按键和点击在最外层就拦下，所以弹窗开着也能点；自己画的东西不挡鼠标，放在最上层。
import { PARTS, TOKENS } from './ui-lab-tokens.mjs';
import { COMPONENTS, WANTS, adopt, componentAt } from './ui-lab-components.mjs';
import { dress, inOrder, play, useBox, wear } from './ui-lab-mix.mjs';
import { EDGES, TERMS, insertInto, sketch, titled, wordBox } from './ui-lab-words.mjs';
/** 常用的话：点一下写上，再点一下拿掉，能连着选几个；要交得按“交给 Claude”。用户自己存的另外记在样片服务里。 */
export const QUICK = ['太大了', '太小了', '太挤了', '太空了', '没对齐', '看不清', '颜色不搭', '和旁边统一', '不好点到', '去掉它', '做三版给我挑'];
const AGAINST = [['太大了', '太小了'], ['太挤了', '太空了']], pieces = text => text.split(/[，\n]/).map(one => one.trim()).filter(Boolean);
export const hasTag = (text, tag) => pieces(text).includes(tag);
/** 写上或拿掉一句常用的话，自己写的不动。意思相反的只留后点的那个。 */
export function toggleTag(text, tag) {
  const without = one => { while (hasTag(text, one)) { const at = [...text.matchAll(/[^，\n]+/g)].find(found => found[0].trim() === one), from = at.index, to = from + at[0].length; text = from ? text.slice(0, from - 1) + text.slice(to) : text.slice(to + 1); } };
  if (hasTag(text, tag)) { without(tag); return text; } const other = AGAINST.find(pair => pair.includes(tag))?.find(one => one !== tag); if (other) without(other); return text.trim() ? text.trimEnd().replace(/[，]$/, '') + '，' + tag : tag;
}
/** 拆出来的东西能调哪几样。 */
export const TRAITS = { size: '大小', width: '宽', height: '高矮', 'font-size': '字的大小', 'padding-inline': '左右留空', 'padding-block': '上下留空', gap: '里面隔多远', 'border-radius': '圆角', color: '字的颜色', 'background-color': '底色' };
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
// 加上去的示意也不算网页自己的东西，只是拍图时要拍进去
export const OWN = '.um-layer,.um-card,.ul-lab,.ug-root,script,style,pgr-sketch';
const MINE = '.um-layer,.um-card,.ul-lab,.ug-root,script,style', plain = text => text.replace(/\s+/g, ' ').trim();
const HEADING = ['Heading', '标题'], KIND = { button: ['Button', '按钮'], a: ['Link', '链接'], img: ['Image', '图'], video: ['Video', '视频'], input: ['Text input', '输入框'], select: ['Select', '下拉选择'], textarea: ['Textarea', '多行输入框'], svg: ['Icon', '图标'], h1: HEADING, h2: HEADING, h3: HEADING, h4: HEADING, p: ['Text', '一段字'], li: ['List item', '一行'], dialog: ['Dialog', '弹窗'], nav: ['Navigation', '一排键'], header: ['Header', '顶上一条'], footer: ['Footer', '底下一条'] };
const words = node => plain(node.innerText ?? node.textContent ?? '').slice(0, 80), short = text => text.length > 14 ? text.slice(0, 13) + '…' : text;
export const nameOf = node => { if (node === document.body) return '整个画面'; const [kind, zh] = KIND[node.localName] ?? (node.childElementCount ? ['Container', '一块'] : ['Text', '字']), said = plain(node.ariaLabel || node.alt || node.title || node.placeholder || words(node)); return said ? `${kind}「${short(said)}」` : `${kind} ${zh}`; };
export const seen = node => node.checkVisibility({ visibilityProperty: true }) && node.getBoundingClientRect().width > 0;

// --- 记住是哪一块：从它往外写，写到全页只有这一个为止 ---
const safe = name => /^[a-zA-Z_][\w-]*$/.test(name);
function addressOf(node) {
  const steps = [];
  for (let at = node; at && at !== document.documentElement; at = at.parentElement) {
    if (at.id && safe(at.id)) { steps.unshift('#' + at.id); break; }
    let step = at.localName + (at.classList[0] && safe(at.classList[0]) ? '.' + at.classList[0] : '');
    const like = at.parentElement ? [...at.parentElement.children].filter(one => one.localName === at.localName) : [];
    if (like.length > 1) step += `:nth-of-type(${like.indexOf(at) + 1})`;
    steps.unshift(step);
    if (document.querySelectorAll(steps.join('>')).length === 1) break;
  }
  return steps.join('>');
}
/** 再找到它。一行行的内容会换位置，所以字也要对得上；对不上就找同一种、同样字的。 */
function find(mark) {
  let node = null; try { node = document.querySelector(mark.at); } catch { return null; }
  const fits = one => seen(one) && (!mark.text || words(one) === mark.text);
  if (node && fits(node)) return node;
  return mark.text && [...document.querySelectorAll(mark.like)].find(fits) || (node && seen(node) ? node : null);
}

// --- 哪些设置管着这一块 ---
// 名字的定义不算用上；平时不画的也不算：外框的颜色（真画外框的那条另有写法）、光标的颜色、粗细是 0 的边
const HIDDEN = /(^|;)\s*(?:--[\w-]+:|outline-color:|caret-color:|border(?:-[a-z]+)*:\s*0(?:px)?\s)[^;]*/g;
/** 把用到 --u-名字的、按 data- 选项分开写的样式挑出来记着；换了屏幕大小或多了样式才重来。中间转过一道名字的也认。 */
let book = null, bookOf = '';
export function rules() {
  const { sys = '' } = document.documentElement.dataset, now = [sys, innerWidth, innerHeight, document.styleSheets.length, ...[...document.styleSheets].map(one => one.href?.slice(-24))].join(); if (book && bookOf === now) return book;
  const all = [], names = new Map(); bookOf = now;
  const walk = list => { for (const rule of list) { if (rule.media && !matchMedia(rule.media.mediaText).matches) continue; if (rule.selectorText && rule.style.length) { const css = rule.style.cssText, other = /\[data-sys="?(\w+)/.exec(rule.selectorText)?.[1]; if (other && other !== sys && !rule.selectorText.includes(',')) continue; /* 别套设计的写法 */ all.push([rule.selectorText, css]); for (const [, name, value] of css.matchAll(/(--[\w-]+):([^;]*)/g)) if (value.includes('var(')) names.set(name, (names.get(name) ?? '') + value); } if (rule.cssRules) walk(rule.cssRules); } };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* 别处来的样式读不到 */ } }
  const trace = (css, out, passed) => { for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) { const id = name.slice(4); if (name.startsWith('--u-') && id in TOKENS) out.add(id); else if (names.has(name) && !passed.has(name)) { passed.add(name); trace(names.get(name), out, passed); } } return out; };
  const choice = new RegExp(`\\[data-(${Object.keys(PARTS).join('|')})(?:[*^$~|]?=[^\\]]*)?\\]`, 'g'), useful = [];
  for (const [selector, css] of all) {
    const tokens = trace(css.replace(HIDDEN, ''), new Set(), new Set()), parts = new Set([...selector.matchAll(choice)].map(found => found[1]));
    if (tokens.size) useful.push([selector, tokens, null]);
    // 没选中的那几种摆法也算管着它，所以去掉选项再比一次
    if (parts.size) useful.push([selector.replace(choice, '').replace(/:not\(\)/g, ''), null, parts]);
  }
  return book = { all, useful };
}
const known = new WeakMap(), rank = id => TOKENS[id].steps ? 0 : TOKENS[id].type === 'color' ? 2 : 1; // 大小最先，颜色最后
function settingsOf(node) {
  if (node === document.body) return { tokens: [], parts: [] };
  const { useful } = rules(); if (known.get(node)?.of === book) return known.get(node);
  const tokens = new Set(), parts = new Set(), look = one => { for (const [selector, some, more] of useful) { let on = false; try { on = one.matches(selector); } catch { /* 伪元素这类 */ } if (on) { some?.forEach(id => tokens.add(id)); more?.forEach(id => parts.add(id)); } } };
  // 先看它自己，再看它里面的，最后往外看两层。图外面总套着一层框，那层不算，不然够不到管图片大小的
  look(node); for (const one of [...node.querySelectorAll('*')].filter(seen).slice(0, 12)) look(one);
  for (let at = node.parentElement, far = node.localName === 'img' ? -1 : 0; at && far < 2; at = at.parentElement, far++) look(at);
  const found = { of: book, tokens: [...tokens].sort((a, b) => rank(a) - rank(b)).slice(0, 14), parts: [...parts].slice(0, 8) }; known.set(node, found); return found;
}

// --- 拆开：它自己，和里面看得见的几种东西，各有哪几样能拉 ---
// 一条样式拆成两问：现在就这样的有谁；指到、按下、选中以后才会这样的有谁
const GHOST = /::?(before|after|placeholder|backdrop|marker|-webkit-[\w-]+|-moz-[\w-]+)/g, ALIVE = /:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g, PICKED = /\[(aria-(?:pressed|selected|checked|expanded))="?true"?\]/g, cases = new Map();
/** 逗号隔开的一条样式，一段一段分开。 */
export function splitRule(selector) {
  const pieces = []; let deep = 0, from = 0;
  for (let i = 0; i <= selector.length; i++) { const c = selector[i]; if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--; else if (c === undefined || c === ',' && !deep) { pieces.push(selector.slice(from, i).trim()); from = i + 1; } }
  return pieces;
}
function casesOf(selector) {
  let own = cases.get(selector); if (own) return own;
  own = splitRule(selector).map(one => { const bare = one.replace(GHOST, '').replace(/:not\(:(hover|active|focus|focus-visible|focus-within)\)/g, '') || '*', alive = [...bare.matchAll(ALIVE)].map(found => found[1]), loose = bare.replace(ALIVE, ':nth-child(n)').replace(PICKED, '[$1]').replace(/:checked/g, ':is([type=radio],[type=checkbox],option)');
    return { now: alive.length ? '' : bare, later: loose === bare ? '' : loose, when: alive.includes('hover') ? '指到' : alive.includes('active') ? '按下' : alive.length ? '键盘停在上面' : '选中' }; });
  cases.set(selector, own); return own;
}
export const pickAll = css => { try { return [...document.querySelectorAll(css)]; } catch { return []; /* 拆开就不成句的 */ } };
/** 看得见、没被别的面板压住的才算。far：滚下去才看得到的也算。同一个东西只量一次。 */
export function eye(far) {
  const told = new Map(), top = node => { const r = node.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) { if (!far) return false; for (let at = node.parentElement; at && at !== document.body; at = at.parentElement) if ((at.scrollHeight > at.clientHeight + 4 || at.scrollWidth > at.clientWidth + 4) && /auto|scroll/.test(getComputedStyle(at).overflow)) return can(at); return false; }
    if (getComputedStyle(node).pointerEvents === 'none') return true;
    return [[.5, .5], [.08, .5], [.92, .5], [.5, .08], [.5, .92]].some(([x, y]) => { const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width * x)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height * y))); return hit && (node.contains(hit) || hit.contains(node)); }); };
  const can = node => { let own = told.get(node); if (own === undefined) told.set(node, own = node !== document.body && node !== document.documentElement && !node.closest(OWN + ',[inert]') && seen(node) && top(node)); return own; }; return can;
}
/** 一个设置（或一起变的几样）管着这一页的哪些地方。先是现在就这样的，再是以后才会这样的；when 写着后一种是什么时候。 */
export function ruled(ids, can = eye()) {
  const now = new Set(), when = new Map(), mine = rules().useful.filter(([, tokens, parts]) => ids.some(id => tokens?.has(id) || parts?.has(id))).flatMap(([selector]) => casesOf(selector));
  for (const one of mine) if (one.now) for (const node of pickAll(one.now)) if (now.size < 80 && !now.has(node) && can(node)) now.add(node);
  for (const one of mine) if (one.later) for (const node of pickAll(one.later)) if (now.size + when.size < 80 && !now.has(node) && !when.has(node) && can(node)) when.set(node, one.when);
  return Object.assign([...now, ...when.keys()], { when });
}
export const ruledBy = (...ids) => ruled(ids);
/** 这一页用得上哪些设置：1 是现在就用着，2 是指到、选中以后才用。盖在别的页上的只数 within 里面。趁空闲一点点数，不让画面顿；翻走了就算了。 */
async function survey(within, late) {
  const rooms = within ? pickAll(within).filter(seen) : null; if (rooms && !rooms.length) return null; const map = {}, can = eye(true), { useful } = rules(), rest = () => new Promise(done => setTimeout(done, 16)); let from = performance.now();
  for (const [turn, mark] of [['now', 1], ['later', 2]]) for (const [selector, tokens, parts] of useful) {
    const ids = [...tokens ?? [], ...parts ?? []].filter(id => !(id in map)); if (!ids.length) continue;
    for (const one of casesOf(selector)) if (one[turn] && pickAll(one[turn]).some(node => (!rooms || rooms.some(room => room.contains(node))) && can(node))) { for (const id of ids) map[id] = mark; break; }
    if (performance.now() - from > 5) { await rest(); if (late()) return null; from = performance.now(); }
  }
  // 组件出现在哪几页，也记在同一份里
  for (const [id, { at }] of Object.entries(COMPONENTS)) if (pickAll(at).some(node => (!rooms || rooms.some(room => room.contains(node))) && can(node))) map['c-' + id] = 1;
  return map;
}
const COMMON = /^(flex|inline|grid|block|items|justify|text|bg|border|rounded|p[xytblr]?|m[xytblr]?|gap|w|h|min|max|size|font|leading|tracking|shrink|grow|overflow|whitespace|transition|outline|select|cursor|shadow|ring|absolute|relative|fixed|sticky|z|opacity|group|peer|sr|dark|hover|focus|disabled|aria)(-|$)/;
/** 同一种东西的写法，改一个就全变。挑最说明它是什么的那个名字；没有名字就从外面那层说起。 */
export function kindOf(node, deep = 0) {
  const names = [...node.classList].filter(name => safe(name) && !COMMON.test(name)).map(name => [name, document.getElementsByClassName(name).length]).sort((a, b) => a[1] - b[1]);
  // 只有选中的那一个才有的名字（只中一个，而别的名字中很多）不要
  const [name] = names.find(([, many]) => many > 1) ?? names[0] ?? []; if (name) return '.' + name;
  if (node.parentElement && node !== document.body && deep < 4) return kindOf(node.parentElement, deep + 1) + '>' + node.localName;
  return node.localName;
}
const hex = color => { const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number); return a === 0 || b === undefined || !/^rgb/.test(color) ? null : '#' + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, '0')).join('') + (a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : ''); };
function traitsOf(node, whole) {
  const style = getComputedStyle(node), r = node.getBoundingClientRect(), out = [], put = (id, value) => { if (value !== null && value !== undefined && !Number.isNaN(value)) out.push([id, typeof value === 'number' ? Math.round(value) : value]); }, number = name => parseFloat(style.getPropertyValue(name));
  const picture = ['img', 'video', 'svg', 'canvas'].includes(node.localName), text = [...node.childNodes].some(one => one.nodeType === 3 && one.data.trim()), ground = hex(style.backgroundColor), framed = ground || picture || parseFloat(style.borderTopWidth) > 0 || style.backgroundImage !== 'none';
  if (picture || framed && !text && node.childElementCount < 2) { if (Math.abs(r.width - r.height) < 2) put('size', r.width); else { put('width', r.width); put('height', r.height); } } else if (whole && ['button', 'input', 'a'].includes(node.localName)) put('height', r.height);
  if (text) { put('font-size', number('font-size')); }
  if (number('padding-left') || number('padding-top') || whole && !picture) { put('padding-inline', number('padding-left')); put('padding-block', number('padding-top')); }
  if (/flex|grid/.test(style.display) && node.childElementCount > 1) put('gap', number('column-gap') || number('row-gap') || 0);
  if (framed) { const round = number('border-top-left-radius'); put('border-radius', style.borderTopLeftRadius.endsWith('%') ? r.width * round / 100 : Math.min(round, r.height / 2)); }
  if (text) put('color', hex(style.color)); if (ground) put('background-color', ground); return out;
}
function splitOf(node, inside) {
  const kinds = new Map(), add = (one, whole) => { if (kinds.size >= 6) return; const kind = kindOf(one); if (kinds.has(kind)) return; const traits = traitsOf(one, whole); if (traits.length) kinds.set(kind, { kind, name: whole ? '整块' : nameOf(one), traits }); };
  if (inside) for (const one of inside) add(one); else add(node, true);
  for (const one of (inside ?? [node]).flatMap(part => [...part.querySelectorAll('*')]).slice(0, 80)) if (seen(one) && !one.closest('svg>*')) add(one);
  return [...kinds.values()];
}

const STYLES = ['display', 'position', 'width', 'height', 'padding', 'margin', 'gap', 'font-size', 'font-weight', 'line-height', 'color', 'background-color', 'border', 'border-radius', 'box-shadow', 'opacity'];
/** say(指到的)：告诉小窗口鼠标在哪一块上，管着它的有哪些设置。 */
/** tow({x,y,names,drop})：正拖着东西往对比台去；inside 的预览由小窗口接着画。返回 true 表示有人接。 */
/** shots：在预览里，按住不动一会儿再拖，就框一块截图。framing(true) 告诉装着预览的窗口在框了：鼠标拖出预览以后由它接着报位置。 */
export function openMarks({ ask: send, near, scale, place, say, tow, shots, framing, open, room }) {
  const { ask, use } = inOrder(send);
  let adding = null, goal = null, grab = null, batch = [], pull = null, on = false, parts = false, aiming = null, held = false, tap = false, marks = [], quick = [], hover = null, pinned = null, down = null, drag = null, card = null, flash = null, flashing = 0, press = null, shot = null, lit = null, stood = null, layers = '', running = false;
  const layer = el('div', 'um-layer'), frame = el('div', 'um-frame'), kind = el('b'), title = el('span'), size = el('small'), hint = el('small', 'um-hint'), tag = el('div', 'um-tag', kind, title, size, hint), cut = el('div', 'um-cut'), pins = el('div'), peers = el('div'), glow = el('div'), badge = el('div', 'um-badge'), rule = el('div', 'um-line'), look = el('link');
  layer.popover = 'manual'; layer.setAttribute('aria-hidden', 'true'); layer.append(glow, peers, cut, rule, frame, pins, tag, badge); look.rel = 'stylesheet'; look.href = '/__lab/ui-lab-marks.css'; document.head.append(look); document.body.append(layer);
  // 弹窗后开的会盖在上面，所以多了一个就把自己重新放到最上层
  const opened = () => document.querySelectorAll('dialog[open],:popover-open').length, raise = () => { if (layer.matches(':popover-open')) { if (opened() === layers) return; layer.hidePopover(); } layer.showPopover(); layers = opened(); };
  const under = (x, y) => { const node = document.elementsFromPoint(x, y).find(one => !one.closest(OWN) && one !== document.documentElement), icon = node?.closest('svg'); return icon ? icon.closest('button,a') ?? icon : node; };
  // 选组件时：指到的那一种，和这一页上同一种的
  let chosen = null; const partOf = node => { if (!node) return null; if (chosen?.from === node && chosen.node.isConnected) return chosen; const own = componentAt(node), css = own.css || kindOf(own.node), all = [...(own.node.closest('dialog[open]') ?? document).querySelectorAll(css)].filter(one => seen(one) && !one.closest(OWN + ',[inert]')); return chosen = { ...own, from: node, name: own.name || nameOf(own.node), css, all: all.length ? all : [own.node] }; };
  const rectOf = ([x, y], [z, w]) => new DOMRect(Math.min(x, z), Math.min(y, w), Math.abs(z - x), Math.abs(w - y)), busy = () => on || grab || goal || sketches.size > 0 || aiming || batch.length > 0 || pull || held || pinned || flash || press?.ready || shot || lit || stood;
  // 预览是缩小了看的，提示的字和框线放大回来，才和小窗口里的字一样大
  const upright = () => Math.max(1, Math.min(2.6, 1 / scale()));
  /** 框旁边那张小条：选中的是组件还是元素、多大、点下去管到哪。 */
  let tagOf = [];
  function tagFor(target, part) {
    if (goal) return ['', goal.said, '']; if (aiming && target === hover) return ['换这里', nameOf(target), '']; if (target === pinned) return ['固定住了', nameOf(target), '再按一下 Ctrl 放开']; if (flash) return ['', nameOf(target), ''];
    const many = part ? part.all.length : 0; if (part?.id) return ['组件', part.name, (many > 1 ? `这一页有 ${many} 个，一起算。` : '') + '按住 Ctrl 只选里面一块']; if (part) return ['元素', part.name, '还不是登记过的组件' + (many > 1 ? `，这一页有 ${many} 个同样的` : '')];
    if (target === document.body) return ['', '整个画面', '']; const own = componentAt(target); return ['元素', nameOf(target), !own.id ? '只说这一处' : own.node === target ? `它是一个“${own.name}”组件，要一起改就用“选组件”` : `在“${own.name}”组件里，只说这一处`];
  }
  function drawTag(r, target, part, at) {
    const zoom = upright(), key = [target, part?.node, part?.all.length, goal?.said, Boolean(aiming), pinned, flash, Boolean(at), zoom, innerWidth]; if (key.some((one, i) => one !== tagOf[i])) { tagOf = key; const [a, b, c] = at ? ['截图', '拖动，框出要截的地方', ''] : tagFor(target, part); kind.textContent = a; kind.hidden = !a; title.textContent = b; hint.textContent = c; hint.hidden = !c; size.hidden = Boolean(at || goal); tag.dataset.kind = a; tag.style.fontSize = 12.5 * zoom + 'px'; }
    const now = `${Math.round(r.width)}×${Math.round(r.height)}`; if (size.textContent !== now) size.textContent = now;
    const w = tag.offsetWidth, h = tag.offsetHeight, gap = 6 * zoom, y = r.top - h - gap >= 2 ? r.top - h - gap : r.bottom + gap + h <= innerHeight ? r.bottom + gap : Math.max(2, r.top + gap); tag.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left - 2)) + 'px'; tag.style.top = y + 'px';
  }
  /** 一个设置管着的地方，全亮出来；这一页没有就说一声。 */
  function drawLit() {
    if (!lit && !stood) { if (glow.firstChild) glow.replaceChildren(); badge.hidden = true; return; }
    if (lit && performance.now() - lit.when > 350) { lit.when = performance.now(); const ids = lit.ids[hand.matches ? 'hand' : 'pc'], off = ids.length ? '' : lit.phone ? '只管手机，电脑不变' : '手机单独调过，不跟着它变'; lit.nodes = off ? [] : ruled(ids); const later = lit.nodes.when?.size ?? 0, sure = lit.nodes.length - later, whens = [...new Set(lit.nodes.when?.values())].join('、'); const said = `${lit.name}：` + (off || (lit.nodes.length ? [sure && `这一页管 ${sure} 处`, later && `${sure ? '另有' : '这一页有'} ${later} 处${whens}时才变`].filter(Boolean).join('，') : `这一页看不到${lit.elsewhere ? `，动一下会翻到“${lit.elsewhere}”` : ''}`)); if (badge.textContent !== said) badge.textContent = said; badge.toggleAttribute('data-none', !lit.nodes.length); if (lit.many !== said) { lit.many = said; lit.tell({ many: sure, later, whens }); } }
    if (!lit) { if (badge.textContent !== stood.said) badge.textContent = stood.said; badge.toggleAttribute('data-none', !stood.nodes.length); } badge.dataset.step = lit ? '' : stood.step;
    const zoom = upright(), { nodes, live } = lit ?? { ...stood, live: true }, here = nodes.filter(one => one.isConnected); badge.hidden = false; badge.style.fontSize = 13 * zoom + 'px'; while (glow.childElementCount > here.length) glow.lastChild.remove();
    here.forEach((one, i) => { const r = one.getBoundingClientRect(), box = glow.children[i] ?? glow.appendChild(el('span', 'um-lit')); box.toggleAttribute('data-wide', r.width * r.height > innerWidth * innerHeight * .3); box.toggleAttribute('data-live', live); box.toggleAttribute('data-later', Boolean(nodes.when?.has(one))); Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', outlineWidth: 2 * zoom + 'px', outlineOffset: (box.hasAttribute('data-wide') ? -2 * zoom : 1) + 'px', borderRadius: lit ? '' : getComputedStyle(one).borderRadius }); /* 走一遍时框跟着它自己的圆角，不把角盖住 */ });
    // 走一遍时小条不盖住变了的地方：顶上有就放到底下
    if (lit || !stood) badge.removeAttribute('data-low'); else { const w = badge.offsetWidth / 2, h = badge.offsetHeight + 16; badge.toggleAttribute('data-low', here.some(one => { const r = one.getBoundingClientRect(); return r.height < innerHeight * .4 && r.top < h && r.bottom > 0 && r.left < innerWidth / 2 + w && r.right > innerWidth / 2 - w; })); }
  }
  const hand = matchMedia('(max-width:620px),(max-height:500px)');
  const dock = el('div', 'um-dock', '拖到这里，放上对比台'); layer.append(dock); dock.hidden = true;
  function draw() {
    batch = batch.filter(one => one.node.isConnected);
    keepSketches(); if (!busy()) { running = false; drawLit(); if (layer.matches(':popover-open')) layer.hidePopover(); return; }
    raise(); if (pinned && !pinned.isConnected) { pinned = null; tellHover(); }
    drawLit(); const part = parts && !aiming && !held && !flash && hover !== document.body ? partOf(hover) : null, target = flash ?? (goal ? goal.node : null) ?? part?.node ?? (on || held || aiming ? hover : null) ?? pinned, same = part && !card ? part.all.filter(one => one !== part.node).slice(0, 60) : aiming ? aiming.filter(one => one.isConnected) : [];
    const many = batch.length + (card?.of?.isConnected ? 1 : 0); same.unshift(...batch.map(one => one.node), ...(many > batch.length ? [card.of] : []));
    while (peers.childElementCount > same.length) peers.lastChild.remove(); same.forEach((one, i) => { const r = one.getBoundingClientRect(), box = peers.children[i] ?? peers.appendChild(el('span', 'um-peer')); box.toggleAttribute('data-in-batch', i < many); Object.assign(box.style, { left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' }); }); const cutting = press?.drag ?? drag ?? shot?.area, was = frame.hidden; frame.hidden = !target?.isConnected || Boolean(cutting) || Boolean(press?.ready) || Boolean(pull) || Boolean(goal && !goal.line) || Boolean((adding || grab) && !goal); frame.toggleAttribute('data-pinned', target === pinned);
    tag.hidden = frame.hidden && !(press?.ready && !press.drag); layer.toggleAttribute('data-part', Boolean(part?.id));
    if (!frame.hidden) { const r = target.getBoundingClientRect(); if (was) for (const one of [frame, tag]) one.style.transition = 'none'; Object.assign(frame.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px', borderWidth: 2 * upright() + 'px' }); drawTag(r, target, part); if (was) { void frame.offsetWidth; for (const one of [frame, tag]) one.style.transition = ''; } }
    else if (!tag.hidden) { tag.style.transition = 'none'; drawTag(new DOMRect(...press.from, 0, 0), null, null, true); tag.style.transition = ''; }
    rule.hidden = !goal?.line; if (goal?.line) Object.assign(rule.style, Object.fromEntries(Object.entries(goal.line).map(([k, v]) => [k, v + 'px'])));
    cut.hidden = !cutting; cut.toggleAttribute('data-shot', Boolean(press?.drag)); cut.toggleAttribute('data-taken', Boolean(shot)); if (cutting) Object.assign(cut.style, { left: cutting.x + 'px', top: cutting.y + 'px', width: cutting.width + 'px', height: cutting.height + 'px' });
    const here = on || held ? marks.filter(mark => mark.path === location.pathname) : [];
    while (pins.childElementCount > here.length) pins.lastChild.remove();
    here.forEach((mark, i) => {
      const pin = pins.children[i] ?? pins.appendChild(el('span', 'um-pin')), node = find(mark); pin.hidden = !node; if (!node) return;
      const r = node.getBoundingClientRect(); if (pin.textContent !== String(mark.id)) pin.textContent = mark.id; pin.dataset.state = mark.state; pin.style.left = Math.min(innerWidth - 26, Math.max(2, r.left + r.width * mark.point[0] - 12)) + 'px'; pin.style.top = Math.min(innerHeight - 26, Math.max(2, r.top + r.height * mark.point[1] - 12)) + 'px';
    });
    requestAnimationFrame(draw);
  }
  const run = () => { if (!running) { running = true; draw(); } };

  // --- 指到哪，小窗口就提示哪。按一下 Ctrl 固定住，再按一下放开 ---
  let told = null, telling = 0;
  function tellHover() { clearTimeout(telling); telling = setTimeout(() => { const node = pinned ?? hover, key = node && [node, Boolean(pinned)]; if (told?.[0] === key?.[0] && told?.[1] === key?.[1]) return; told = key; if (!node || node === document.body) { if (!node) say(null); return; } const { tokens, parts } = settingsOf(node); say({ name: nameOf(node), tokens, parts, part: componentAt(node).id, pinned: Boolean(pinned) }); }, pinned ? 0 : 70); }
  const pinIt = (node = hover) => { pinned = pinned ? null : node && node !== document.body ? node : null; tellHover(); run(); };

  // --- 拍一张给 Claude 看。拍不成就只交文字 ---
  let camera; const lens = () => camera ??= new Promise(done => { const s = el('script'); s.src = '/__lab/shot.js'; s.onload = () => done(window.modernScreenshot); s.onerror = () => done(null); document.head.append(s); });
  /** 照着网页重画一张。隐藏的不画（地图页九成是隐藏的，一起画要等五秒）；view 是只拍眼前这一屏，屏幕外浮着的也不画。 */
  async function render(node, { view, skip = MINE, ...how }) {
    const tool = await lens(); if (!tool) return null; const gone = one => { if (one.nodeType !== 1 || one === node) return false; if (one.matches(skip)) return true; if (!(one instanceof HTMLElement) || /^(br|wbr|source|track|option)$/.test(one.localName)) return false; if (!one.checkVisibility()) return true; const style = getComputedStyle(one); if (!/absolute|fixed/.test(style.position)) return false; if (style.opacity === '0') return true; const r = one.getBoundingClientRect(); return Boolean(view) && (r.right < -40 || r.bottom < -40 || r.left > innerWidth + 40 || r.top > innerHeight + 40); };
    // 地图是显卡画的，过了这一帧就读不出来：等它画完，同一帧里抄下来
    const drawn = [...(node.localName === 'canvas' ? [node] : node.querySelectorAll('canvas'))].filter(one => one.width && one.checkVisibility()), blank = copy => { const tiny = el('canvas'); tiny.width = tiny.height = 8; const g = tiny.getContext('2d'); g.drawImage(copy, 0, 0, 8, 8); return g.getImageData(0, 0, 8, 8).data.every((n, i) => i % 4 === 3 || n < 3); };
    const copy = one => new Promise(done => { let tries = 0; const again = () => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => { try { const own = el('canvas'); own.width = one.width; own.height = one.height; own.getContext('2d').drawImage(one, 0, 0); if (!blank(own) || ++tries > 10) { one.toDataURL = () => own.toDataURL(); done(); } else again(); } catch { done(); } }))); again(); });
    await Promise.all(drawn.map(copy));
    try {
      // 背景有好几层、只写了一个“不重复”时，浏览器抄出来只有第一层算数，要一层写一个
      const each = one => { if (one.localName === 'img') one.loading = 'eager'; const style = one.style, many = style?.backgroundPositionX.split(',').length; if (many > 1) for (const name of ['backgroundRepeat', 'backgroundSize', 'backgroundClip', 'backgroundOrigin']) if (style[name] && !style[name].includes(',')) style[name] = Array(many).fill(style[name]).join(); };
      return await Promise.race([tool.domToCanvas(node, { font: false, timeout: 1500, ...how, ...(view ? { width: innerWidth, height: innerHeight } : {}), onCloneEachNode: each, filter: one => !gone(one) }), new Promise(done => setTimeout(done, 12000))]);
    } finally { for (const one of drawn) delete one.toDataURL; }
  }
  async function shoot(node, area) {
    try {
      const whole = area || node === document.body; let at = whole ? document.body : node;
      while (!whole && at.parentElement && at.parentElement !== document.body && at.getBoundingClientRect().height < 200 && at.parentElement.getBoundingClientRect().height < 900) at = at.parentElement;
      const r = whole ? new DOMRect(0, 0, innerWidth, innerHeight) : at.getBoundingClientRect(), o = area ?? node.getBoundingClientRect(), scale = area ? 1 : Math.min(1, 1400 / Math.max(r.width, r.height)); let solid = '#101820';
      for (let n = at; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/, 0\)$|transparent/.test(c)) { solid = c; break; } }
      let canvas = await render(at, { view: Boolean(whole), scale, backgroundColor: solid }); if (!canvas) return '';
      if (area) { const part = el('canvas'); part.width = Math.round(o.width); part.height = Math.round(o.height); part.getContext('2d').drawImage(canvas, -o.x, -o.y); canvas = part; } else if (!whole) { const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.strokeStyle = '#ff2f6d'; g.lineWidth = 3; g.strokeRect(o.left - r.left, o.top - r.top, o.width, o.height); }
      const url = canvas.toDataURL('image/webp', .85); return url.length < 3e6 ? url : '';
    } catch { return ''; }
  }
  /** 框住的一块，按两倍大小拍下来，复制、存图都用它。 */
  async function photoOf(area) {
    try {
      const density = Math.max(2, devicePixelRatio), whole = await render(document.body, { view: true, scale: density, backgroundColor: getComputedStyle(document.body).backgroundColor }); if (!whole) return null;
      const part = el('canvas'); part.width = Math.round(area.width * density); part.height = Math.round(area.height * density); part.getContext('2d').drawImage(whole, -area.x * density, -area.y * density); return part;
    } catch { return null; }
  }
  const webp = canvas => { const url = canvas?.toDataURL('image/webp', .9) ?? ''; return url.length < 3e6 ? url : ''; };
  /** 截好了：旁边出一条，复制、存下来、写一句，或放上对比台。 */
  function openShot(area) {
    card?.keep?.(); card?.remove(); const own = shot = { area, photo: photoOf(area) }, { width: w, height: h } = area, view = el('div', 'um-shot-view', '在拍…'), said = el('small'), button = (label, act) => { const b = el('button', '', label); b.type = 'button'; b.onclick = act; return b; };
    const close = () => { if (shot !== own) return; shot = null; card?.remove(); card = null; }, end = text => { said.textContent = text; setTimeout(close, 1300); }, blob = () => own.photo.then(canvas => new Promise((done, fail) => canvas ? canvas.toBlob(done) : fail(Error('没拍成'))));
    const save = async () => { const link = el('a'); link.href = URL.createObjectURL(await blob()); link.download = `截图-${w}×${h}-${new Date().toTimeString().slice(0, 8).replaceAll(':', '')}.png`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 5000); }, or = act => () => act().catch(() => { said.textContent = '没拍成，再框一次试试。'; });
    const copy = or(async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); end('复制好了，去别处粘贴。'); } catch { await save(); end('浏览器不让复制，已存成图片。'); } }), at = [area.x + w / 2, area.y + h / 2];
    card = el('div', 'um-card um-shot', el('b', '', `截图 ${w}×${h}`), view, el('div', '', button('复制', copy), button('存成图片', or(async () => { await save(); end('存好了，在下载文件夹里。'); })), button('写一句给 Claude', () => { const [node, inner] = inside(area); close(); pick(node, ...at, area, inner, null, own.photo); }), button('放到对比台', async () => { const [node, inner] = inside(area), mark = describe(node, ...at, area, inner); close(); const { ids } = await ask({ op: 'tray', marks: [{ ...mark, name: '截图', size: [w, h] }] }) ?? {}, picture = webp(await own.photo); if (ids && picture) ask({ op: 'picture', id: ids[0], picture }); }), button('不要了', close)), said);
    said.role = 'status'; card.role = 'group'; card.ariaLabel = '截图'; card.keep = close; card.type = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } }; card.copy = copy;
    own.photo.then(canvas => { view.replaceChildren(canvas ?? '没拍成，再框一次试试。'); if (shot === own) { place2(); card.querySelector('button').focus({ preventScroll: true }); } }); const place2 = () => put(area, document.querySelector('dialog:modal') ?? document.body, card, Math.max(1, Math.min(1 / scale(), (innerWidth - 16) / 300)));
    place2(); card.querySelector('button').focus({ preventScroll: true }); run();
  }
  /** 只拍它自己，两倍大，放到对比台上比。 */
  async function portrait(node) {
    try {
      const r = node.getBoundingClientRect(); let solid = '#101820'; for (let n = node; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/, 0\)$|transparent/.test(c)) { solid = c; break; } }
      const canvas = await render(node, { skip: OWN, scale: Math.min(2, 1600 / Math.max(r.width, r.height)), width: r.width, height: r.height, backgroundColor: solid, style: { margin: '0', translate: 'none', transform: 'none' } });
      const url = canvas?.toDataURL('image/webp', .9) ?? ''; return url.length < 3e6 ? url : '';
    } catch { return ''; }
  }
  /** 框住的一片：正好装下它的那一层，和框里面的东西。 */
  function inside(area) {
    const holds = r => r.left <= area.left + 2 && r.right >= area.right - 2 && r.top <= area.top + 2 && r.bottom >= area.bottom - 2, within = r => r.width > 0 && r.left >= area.left - 4 && r.right <= area.right + 4 && r.top >= area.top - 4 && r.bottom <= area.bottom + 4;
    let node = under(area.x + area.width / 2, area.y + area.height / 2) ?? document.body; while (node !== document.body && !holds(node.getBoundingClientRect())) node = node.parentElement ?? document.body;
    const parts = []; for (const one of node.querySelectorAll('*')) if (!parts.some(part => part.contains(one)) && !one.closest(OWN) && seen(one) && within(one.getBoundingClientRect())) parts.push(one);
    return [node, parts.slice(0, 40)];
  }
  /** 记下一块：在哪、什么样、拆成哪几件、哪些设置管着它。 */
  function describe(node, x, y, area, parts, part) {
    const r = node === document.body ? new DOMRect(0, 0, innerWidth, innerHeight) : node.getBoundingClientRect(), style = getComputedStyle(node), target = parts?.length === 1 ? parts[0] : node, { tokens, parts: choices } = settingsOf(target);
    return { path: location.pathname, query: location.search, place: place(), at: addressOf(node), like: node.localName + (node.classList[0] && safe(node.classList[0]) ? '.' + node.classList[0] : ''), text: words(node), name: area ? `框的一块${parts.length ? `，里面有 ${nameOf(parts[0])}` : ''}` : nameOf(node), point: [+((x - r.left) / r.width).toFixed(3), +((y - r.top) / r.height).toFixed(3)],
      area: area ? [area.x, area.y, area.width, area.height].map(Math.round) : null, tokens, choices, split: node === document.body && !area ? [] : splitOf(node, area ? parts : null), rules: node === document.body ? [] : rules().all.filter(([selector]) => { try { return node.matches(selector); } catch { return false; } }).map(([selector]) => selector).slice(-24), preview: !near(), within: node === document.body || part ? '' : componentAt(node).name,
      size: [Math.round(r.width), Math.round(r.height)], screen: [innerWidth, innerHeight], look: { ...document.documentElement.dataset }, part: part ? { id: part.id, name: part.name, css: part.css, many: part.all.length } : null, styles: Object.fromEntries(STYLES.map(name => [name, style.getPropertyValue(name)])), html: (parts?.length ? parts.map(one => one.outerHTML).join('\n') : node.outerHTML).slice(0, 3000) };
  }
  const middle = node => { const r = node.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, tell = list => list.map(({ node, part }) => describe(node, ...middle(node), null, null, part));
  /** 放上对比台：at 是台面上的位置，没有就自己找空处。 */
  async function lay(list, at) { const { ids } = await ask({ op: 'tray', marks: tell(list), at }) ?? {}; if (!ids) return; for (const [i, { node }] of list.entries()) { const picture = await portrait(node); if (picture) ask({ op: 'picture', id: ids[i], picture }); } }
  /** 一次选了几个：写一句管全部。 */
  async function together(list, note, want, state, uses) { const { ids } = await ask({ op: 'bunch', marks: tell(list), note, want, state, uses }) ?? {}; if (!ids) return; for (const [i, { node }] of list.entries()) { const picture = await portrait(node); if (picture) ask({ op: 'picture', id: ids[i], picture }); } }
  async function pick(node, x, y, area, parts, part, photo, leaf = node) {
    const mark = describe(node, x, y, area, parts, part), r = node === document.body ? new DOMRect(0, 0, innerWidth, innerHeight) : node.getBoundingClientRect();
    // 先记下来，图随后补上，不让人等
    const { id } = await ask({ op: 'add', mark }) ?? {}; if (!id) return; if (part) need(r, node, part, id, leaf); else if (near()) write(area ?? r, node, mark.name, id, area);
    const picture = photo ? webp(await photo) : await shoot(node, area); if (picture) ask({ op: 'picture', id, picture });
  }
  /** 网页够大时，字就写在旁边；预览太小，字写在小窗口的单子上。不写也行，接着点下一个。 */
  function put(r, node, box, zoom = 1) {
    (node.closest('dialog:modal') ?? document.body).append(box); if (zoom !== 1) box.style.zoom = zoom; box.style.setProperty('--um-tall', (innerHeight - 16) / zoom + 'px'); const { width: w, height: h } = box.getBoundingClientRect(), wide = room?.() ?? innerWidth, beside = r.right + w + 16 < wide;
    const x = beside ? r.right + 10 : Math.max(8, Math.min(wide - w - 8, r.left)), y = beside ? Math.max(8, Math.min(innerHeight - h - 8, r.top)) : r.bottom + h + 14 < innerHeight ? r.bottom + 10 : Math.max(8, r.top - h - 10); box.style.left = x / zoom + 'px'; box.style.top = y / zoom + 'px';
    // 加了词、写了几行，卡片会变高：往上让，别伸到画面外面
    box.fits?.disconnect(); box.fits = new ResizeObserver(() => { const now = box.getBoundingClientRect(), over = now.bottom - innerHeight + 8; if (over > .5 && now.top > 8) box.style.top = Math.max(8, now.top - over) / zoom + 'px'; }); box.fits.observe(box);
  }
  /** 选错了一层，不用重来：从点中的那一小块往外，一层层列出来，点哪个就换成哪个。 */
  function layersOf(leaf, node, part, id) {
    const list = [{ node: leaf, part: null }]; for (let at = leaf; at && at !== document.body; at = at.parentElement) { const own = componentAt(at); if (own.id && own.node === at) list.push({ node: at, part: partOf(at) }); }
    if (part && !part.id) list.push({ node, part }); if (list.length < 2) return ''; const box = el('div', 'um-quick um-layers');
    box.append(...list.slice(0, 4).map(one => { const b = el('button', '', el('i', '', one.part?.id ? '组件' : '元素'), one.part?.name ?? nameOf(one.node)), same = one.node === node && Boolean(one.part) === Boolean(part); b.type = 'button'; b.setAttribute('aria-pressed', String(same)); b.onclick = () => { if (same) return; ask({ op: 'drop', id }); card?.remove(); card = null; aiming = null; hover = one.node; pick(one.node, ...middle(one.node), null, null, one.part, null, leaf); }; return b; })); box.role = 'group'; box.ariaLabel = '选的是哪一层'; return box;
  }
  /** 选中一个组件：旁边出一个框，写要什么。预览缩小了，框就放大到看得清。 */
  function need(r, node, part, id, leaf) {
    card?.remove(); let want = '', to = []; const text = el('textarea'), uses = el('p', 'um-uses', '在查它用在哪几页…'), aims = el('p', 'um-uses'), button = (label, act) => { const b = el('button', '', label); b.type = 'button'; b.onclick = act; return b; };
    const close = () => { card?.remove(); card = null; aiming = null; }, give = (op, more) => { ask({ op: 'want', id, want, to: to.map(one => one.said) }).then(() => ask({ op, id, note: text.value.trim(), ...more })); close(); }, keep = () => give('note');
    const tell = () => { text.placeholder = want ? WANTS[want][1] : '想拿它做什么'; aims.hidden = want !== 'swap'; aims.textContent = to.length ? `要换 ${to.length} 处：${to.map(one => one.said.name).join('、')}` : '现在去点要换的地方。'; for (const b of wants.children) b.setAttribute('aria-pressed', String(b.dataset.want === want)); aiming = want === 'swap' ? to.map(one => one.node) : null; run(); };
    const wants = el('div', 'um-quick um-wants', ...Object.entries(WANTS).map(([key, [name]]) => { const b = button(name, () => { want = want === key ? '' : key; tell(); if (want !== 'swap') text.focus(); }); b.dataset.want = key; return b; }));
    const words = usesOf(id), nameKey = open && part.id ? button(part.name, () => { keep(); open(part.id); }) : el('b', '', part.name); if (nameKey.type) { nameKey.className = 'um-name'; nameKey.title = '到“组件”里看它，还用在哪些地方'; } text.rows = 2; text.setAttribute('aria-label', '标记 ' + id + ' 写什么');
    card = el('div', 'um-card um-need', nameKey, layersOf(leaf, node, part, id), uses, wants, aims, text, words, wordBox({ on: 'part', add: words.add }), el('div', '', button('马上交给 Claude', () => give('send')), button('放进单子', keep), button('放到对比台', () => { ask({ op: 'drop', id }); close(); lay([{ node, part }]); }), button('不要了', () => { ask({ op: 'drop', id }); close(); })));
    card.role = 'group'; card.ariaLabel = '用这个组件提需求'; card.keep = keep; card.of = node;
    // 再点一次同一处就是不换了
    card.aim = (one, said) => { const i = to.findIndex(old => old.node === one); if (i >= 0) to.splice(i, 1); else if (to.length < 12 && !node.contains(one)) to.push({ node: one, said }); tell(); };
    card.type = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); keep(); } if (event.key === 'Escape') { event.preventDefault(); keep(); } };
    tell(); put(r, node, card, Math.max(1, Math.min(1 / scale(), (innerWidth - 16) / 300))); text.focus({ preventScroll: true });
    ask({ op: 'uses', css: part.css }).then(found => { uses.textContent = found?.pages.length ? `用在 ${found.pages.length} 处：${found.pages.join('、')}` : '代码里没查到别处用它。'; });
  }
  // --- 加一个东西：小窗口里选了词，点哪里就先放一个示意，能拖着换位置 ---
  const sketches = new Map(), LOOSE = new Set(['over', 'on', 'at']);
  /** 这个词放在这一点上，会落在哪：插在谁的前后、贴在谁上面，还是浮在画面哪一边。 */
  function spotFor(term, x, y) {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return null; const raw = under(x, y) ?? document.body;
    if (!['flow', 'on'].includes(term.fit)) { const edge = term.fit === 'side' ? x < innerWidth / 2 ? 'left' : 'right' : term.fit === 'bar' ? y < innerHeight / 2 ? 'top' : 'bottom' : term.fit, node = raw.closest('dialog[open]') ?? document.body; return { node, how: 'over', edge, said: titled(term) + '：' + EDGES[edge] }; }
    const part = raw === document.body ? { id: '', node: raw } : componentAt(raw), own = part.node, named = nameOf(own);
    if (term.fit === 'on') return own === document.body ? null : { node: own, how: 'on', said: titled(term) + '：贴在' + named + '上' };
    // 点在一块的空处，就插到离得最近的那一样旁边；点在一样东西上，看点的是哪半边
    const kids = raw === own && !own.closest('button,a') && (!part.id || COMPONENTS[part.id].box) ? [...own.children].filter(one => seen(one) && !one.closest(OWN)) : []; let node = own;
    if (kids.length) { const far = one => { const r = one.getBoundingClientRect(); return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); }; node = kids.reduce((best, one) => far(one) < far(best) ? one : best); }
    // 自己定位的东西（地图上的键这类）旁边插不进去，就浮在点的地方
    const style = getComputedStyle(node), box = node.parentElement && getComputedStyle(node.parentElement); if (node === document.body || !box || /absolute|fixed/.test(style.position) || node.closest('svg,canvas,video')) return { node, how: 'at', said: titled(term) + '：放在这里' };
    const r = node.getBoundingClientRect(), row = /flex/.test(box.display) ? !box.flexDirection.startsWith('column') : /grid/.test(box.display) ? box.gridTemplateColumns.split(' ').length > 1 : /^inline/.test(style.display), after = row ? x > r.x + r.width / 2 : y > r.y + r.height / 2;
    return { node, how: after ? 'after' : 'before', said: titled(term) + '：插在' + nameOf(node) + (after ? '后面' : '前面'), line: row ? { left: (after ? r.right : r.left) - 2, top: r.top, width: 4, height: r.height } : { left: r.left, top: (after ? r.bottom : r.top) - 2, width: r.width, height: 4 } };
  }
  /** 浮着的那几种摆到位。外面那层有变形时 fixed 不从画面左上角算起，所以摆完再量一次补上。 */
  function hang(node, term, { how, edge }, to, point, uses) {
    const r = to.getBoundingClientRect(), { style } = node; style.width = ['full', 'bottom', 'bar'].includes(term.fit) && !/toast|notice/.test(term.draw) ? innerWidth + 'px' : ''; style.height = ['side', 'full'].includes(term.fit) ? innerHeight + 'px' : ''; if (node.getAnimations().length) return; const cover = uses?.[0]?.as === 'self' && uses[0].set.cover; if (cover) style[term.fit === 'side' ? 'width' : 'height'] = (term.fit === 'side' ? innerWidth : innerHeight) * cover / 100 + 'px'; const w = node.offsetWidth, h = node.offsetHeight; let x = (innerWidth - w) / 2, y = (innerHeight - h) / 2; const gap = w < innerWidth ? 16 : 0;
    if (how === 'over') { if (edge === 'left') [x, y] = [0, 0]; if (edge === 'right') [x, y] = [innerWidth - w, 0]; if (edge === 'top') y = gap; if (edge === 'bottom') y = innerHeight - h - gap; if (edge === 'corner') [x, y] = [innerWidth - w - 18, innerHeight - h - 18]; }
    else { if (how === 'at') [x, y] = [r.left + r.width * point[0] - w / 2, r.top + r.height * point[1] - h / 2]; else if (/badge|tag|mark/.test(term.draw)) [x, y] = [r.right - w * .6, r.top - h * .4]; else [x, y] = [term.draw === 'tip' ? r.left + (r.width - w) / 2 : r.left, term.draw === 'tip' && r.top > h + 10 ? r.top - h - 8 : r.bottom + 8 + h < innerHeight ? r.bottom + 8 : r.top - h - 8]; x = Math.max(4, Math.min(innerWidth - w - 4, x)); y = Math.max(4, Math.min(innerHeight - h - 4, y)); }
    const now = node.getBoundingClientRect(), was = [parseFloat(style.left) || 0, parseFloat(style.top) || 0], next = [was[0] + x - now.x, was[1] + y - now.y]; if (Math.abs(next[0] - was[0]) > .5) style.left = next[0] + 'px'; if (Math.abs(next[1] - was[1]) > .5) style.top = next[1] + 'px';
  }
  /** 插进一格一格里、比一格宽的，自己占一整行；横着排的不让它被挤扁。 */
  function fitIn(node) { const { style } = node; style.flex = 'none'; if (/grid/.test(getComputedStyle(node.parentElement).display)) { style.width = 'max-content'; style.maxWidth = 'none'; const need = node.offsetWidth; style.maxWidth = ''; style.alignSelf = 'center'; const cell = Math.min(...[...node.parentElement.children].filter(one => one !== node && seen(one)).map(one => one.offsetWidth)); if (need > cell) style.gridColumn = '1/-1'; } }
  // 叠着用的词：排法当场穿上，参数一动就演一遍
  const dressed = new Map(), soon = new Map(); function showUses() {
    const own = marks.filter(mark => mark.uses?.length && ['new', 'sent', 'taken'].includes(mark.state)); for (const [id, was] of dressed) if (!own.some(mark => mark.id === id)) { for (const node of was.nodes) wear(node, []); dressed.delete(id); }
    for (const mark of own) {
      const key = JSON.stringify([mark.uses, mark.play, mark.at]), was = dressed.get(mark.id); if (was?.key === key && was.nodes.every(one => one.isConnected)) continue;
      const nodes = mark.put ? [] : (mark.spots ?? [mark]).filter(one => one.path === location.pathname).map(find).filter(Boolean); for (const node of was?.nodes ?? []) if (!nodes.includes(node)) wear(node, []); for (const node of nodes) wear(node, mark.uses); dressed.set(mark.id, { key, nodes });
      if (was && was.key !== key || !was && marks.fresh?.has(mark.id)) { clearTimeout(soon.get(mark.id)); soon.set(mark.id, setTimeout(() => { const now = marks.find(one => one.id === mark.id), shown = sketches.get(mark.id); if (now) for (const node of mark.put ? [shown?.node].filter(Boolean) : dressed.get(mark.id)?.nodes ?? []) play(node, now.uses, now.put?.edge); }, 260)); }
    }
  }
  let ghost = null; const homeOf = to => to.closest('dialog:modal') ?? document.body, floating = term => { const node = sketch(term); node.toggleAttribute('data-live', true); node.toggleAttribute('data-over', true); node.style.left = node.style.top = '0px'; return node; };
  function keepSketches() {
    // 还没落下的：插在页面里的只画一条线，浮着的直接看到样子
    const term = grab ? grab.term : adding, hung = goal && LOOSE.has(goal.how) && term; if (ghost && (!hung || ghost.term !== term)) { ghost.node.remove(); ghost = null; }
    if (hung) { ghost ??= { term, node: floating(term) }; ghost.node.style.pointerEvents = 'none'; ghost.node.style.opacity = '.75'; if (ghost.node.parentNode !== homeOf(goal.node)) homeOf(goal.node).append(ghost.node); const r = goal.node.getBoundingClientRect(); hang(ghost.node, term, goal, goal.node, [(goal.at[0] - r.left) / r.width, (goal.at[1] - r.top) / r.height]); }
    const here = marks.filter(mark => mark.put && mark.path === location.pathname && ['new', 'sent', 'taken'].includes(mark.state) && TERMS.has(mark.put.term));
    for (const [id, own] of sketches) if (!here.some(mark => mark.id === id)) { own.node.remove(); sketches.delete(id); }
    for (const mark of here) {
      const what = TERMS.get(mark.put.term), loose = LOOSE.has(mark.put.how), key = JSON.stringify([mark.at, mark.put, mark.point]); let own = sketches.get(mark.id);
      if (!own || own.key !== key) { own?.node.remove(); const node = loose ? floating(what) : sketch(what); node.toggleAttribute('data-live', true); node.title = mark.id + ' 号，' + what.name + '。按住能拖走，点一下写字'; if (/^(line|banner|topbar|tabbar|progress)$/.test(what.draw) && !loose) node.style.width = '100%'; sketches.set(mark.id, own = { id: mark.id, node, key, term: what, to: null, tried: 0 }); }
      if (!own.node.isConnected || !own.to?.isConnected) { if (Date.now() - own.tried < 400) continue; own.tried = Date.now(); own.to = find(mark); if (!own.to) { own.node.remove(); continue; } if (loose) homeOf(own.to).append(own.node); else { own.to[mark.put.how](own.node); fitIn(own.node); } }
      dress(own.node, mark.uses?.find(one => one.as === 'self')); own.node.style.opacity = grab?.id === mark.id && goal ? '.35' : ''; if (loose) { own.node.hidden = !seen(own.to); if (!own.node.hidden) hang(own.node, what, mark.put, own.to, mark.point, mark.uses); }
    }
  }
  async function set(term, x, y, id) {
    const to = spotFor(term, x, y); goal = null; if (!to) return; const mark = { ...describe(to.node, x, y), name: '加 ' + titled(term), split: [], tokens: [], choices: [], put: { term: term.id, how: to.how, edge: to.edge ?? '', near: nameOf(to.node) }, uses: term.takes?.length ? [{ term: term.id, as: 'self', set: {} }] : [] };
    if (id) await ask({ op: 'move', id, mark }); else ({ id } = await ask({ op: 'add', mark }) ?? {}); if (!id) return;
    for (let i = 0; i < 40 && !sketches.get(id)?.node.isConnected; i++) await new Promise(done => setTimeout(done, 50)); run(); fill(id, term);
    const picture = await shoot(LOOSE.has(to.how) ? document.body : to.node.parentElement ?? to.node); if (picture) ask({ op: 'picture', id, picture });
  }
  /** 一条标记叠着用的词。小窗口里改了，这里也跟着。 */
  let usesShown = null; function usesOf(id) { const box = useBox({ change: uses => { box.busy = Date.now(); use(id, uses); }, show: () => ask({ op: 'play', id }) }); box.of = id; box.draw(marks.find(one => one.id === id)?.uses); return usesShown = box; }
  /** 示意旁边的框：放下它时该问清楚的几句，点一下写进去。 */
  function fill(id, term) {
    const own = sketches.get(id); if (!own?.node.isConnected) return; card?.keep?.(); card?.remove(); const text = el('textarea'), button = (label, act) => { const b = el('button', '', label); b.type = 'button'; b.onclick = act; return b; }, close = () => { card?.remove(); card = null; }, give = op => { const note = text.value.trim(); if (op === 'send' || note !== (marks.find(one => one.id === id)?.note ?? '')) ask({ op, id, note }); close(); };
    const uses = usesOf(id); text.rows = 2; text.value = marks.find(one => one.id === id)?.note ?? ''; text.placeholder = '还想它怎样，不写也行'; text.setAttribute('aria-label', '标记 ' + id + ' 写什么');
    card = el('div', 'um-card um-need', el('b', '', '加 ' + titled(term)), el('p', 'um-uses', term.plain + '。虚线里是示意，按住能拖到别处。'), el('div', 'um-quick', ...(term.needs ?? []).map(one => button(one, () => insertInto(text, one.replace(/[？?。]$/, '') + '：')))), text, uses, wordBox({ on: 'part', add: uses.add }), el('div', '', button('马上交给 Claude', () => give('send')), button('放进单子', () => give('note')), button('不要了', () => { ask({ op: 'drop', id }); close(); })));
    card.role = 'group'; card.ariaLabel = '说说要加的东西'; card.put = true; card.keep = () => give('note'); card.type = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing || event.key === 'Escape') { event.preventDefault(); give('note'); } };
    const r = own.node.getBoundingClientRect(), zoom = Math.max(1, Math.min(1 / scale(), (innerWidth - 16) / 300)); put(r, own.to, card, zoom);
    // 占了大半个画面的，框就靠在离它远的那个角
    if (r.height > innerHeight / 2) { const { width: w, height: h } = card.getBoundingClientRect(); card.style.top = (innerHeight - h - 8) / zoom + 'px'; if (r.left > 8 || r.right + w + 16 < innerWidth) card.style.left = (r.left > 8 ? 8 : innerWidth - w - 8) / zoom + 'px'; }
    text.focus({ preventScroll: true });
  }
  // --- 一次选几个：Shift 接着点，或拖一个框 ---
  const said = { text: '', want: '', uses: [] }, dressAll = () => { for (const { node } of batch) wear(node, said.uses); };
  function toggle(node, part) { const i = batch.findIndex(one => one.node === node); if (i >= 0) { wear(node, []); batch.splice(i, 1); } else if (batch.length < 24) batch.push({ node, part }); bunch(); }
  function drop() { for (const { node } of batch) wear(node, []); batch = []; said.text = said.want = ''; said.uses = []; if (card?.many) { card.remove(); card = null; } }
  function bunch() {
    if (card && !card.many) card.keep(); card?.remove(); card = null; if (!batch.length) { drop(); return; }
    const text = el('textarea'), button = (label, act) => { const b = el('button', '', label); b.type = 'button'; b.onclick = act; return b; }, names = batch.map(one => one.part.name), done = state => { const list = batch, { text: note, want, uses } = said; drop(); together(list, note.trim(), want, state, uses); }, words = useBox({ change: uses => { said.uses = uses; dressAll(); }, show: () => { for (const { node } of batch) play(node, said.uses); } }); words.draw(said.uses); dressAll();
    const wants = el('div', 'um-quick um-wants', ...Object.entries(WANTS).filter(([id]) => id !== 'swap').map(([id, [name]]) => { const b = button(name, () => { said.want = said.want === id ? '' : id; for (const one of wants.children) one.setAttribute('aria-pressed', String(one.dataset.want === said.want)); text.focus(); }); b.dataset.want = id; b.setAttribute('aria-pressed', String(said.want === id)); return b; }));
    text.rows = 2; text.value = said.text; text.placeholder = '写一句，管全部'; text.oninput = () => { said.text = text.value; }; text.setAttribute('aria-label', '对选中的几个写什么');
    card = el('div', 'um-card um-need', el('b', '', `选了 ${batch.length} 个`), el('p', 'um-uses', [...new Set(names)].map(name => { const many = names.filter(one => one === name).length; return many > 1 ? `${name} ×${many}` : name; }).join('、') + '。按住 Shift 接着点，再点一次去掉。'), wants, text, words, wordBox({ on: 'many', add: words.add }), el('div', '', button('一起交给 Claude', () => done('sent')), button('放进单子', () => done('new')), button('放到对比台', () => { const list = batch; drop(); lay(list); }), button('不选了', drop)));
    card.role = 'group'; card.ariaLabel = '对选中的几个提需求'; card.many = true; card.keep = () => { if (said.text.trim() || said.uses.length) done('new'); else drop(); }; card.type = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); done('new'); } if (event.key === 'Escape') drop(); };
    const { node } = batch.at(-1), r = node.getBoundingClientRect(), zoom = Math.max(1, Math.min(1 / scale(), (innerWidth - 16) / 300)); put(r, node, card, zoom);
    // 放到屏幕另一头，别压着还要接着点的东西
    const { width: w, height: h } = card.getBoundingClientRect(); card.style.left = Math.max(8, r.x + r.width / 2 > innerWidth / 2 && innerWidth > w * 2 ? 8 : innerWidth - w - 8) / zoom + 'px'; card.style.top = (r.y + r.height / 2 > innerHeight / 2 ? 8 : innerHeight - h - 8) / zoom + 'px'; run(); text.focus({ preventScroll: true });
  }
  /** 框里的组件；没有认识的，就要框里的东西。 */
  function caught(area) {
    const [holder, loose] = inside(area), css = Object.values(COMPONENTS).filter(one => !one.box).map(one => one.at).join(), known = [...holder.querySelectorAll(css)].filter(one => { const r = one.getBoundingClientRect(); return seen(one) && !one.closest(OWN + ',[inert]') && r.left >= area.left - 4 && r.right <= area.right + 4 && r.top >= area.top - 4 && r.bottom <= area.bottom + 4; });
    return (known.length ? known.filter(one => !known.some(other => other !== one && other.contains(one))) : loose).slice(0, 24);
  }
  function write(r, node, name, id, area) {
    card?.remove(); const text = el('textarea'), button = (label, act) => { const b = el('button', '', label); b.type = 'button'; b.onclick = act; return b; }, close = () => { card?.remove(); card = null; }, keep = () => { if (text.value.trim()) ask({ op: 'note', id, note: text.value }); close(); };
    const words = usesOf(id), press = () => { for (const b of card.querySelectorAll('[data-tag]')) b.setAttribute('aria-pressed', String(hasTag(text.value, b.dataset.tag))); }; text.oninput = press; text.rows = 2; text.placeholder = '写一句，也能点下面的，能选几个'; text.setAttribute('aria-label', '标记 ' + id + ' 写什么');
    card = el('div', 'um-card', el('b', '', id + '　' + name), area || node === document.body ? '' : layersOf(node, node, null, id), text, el('div', 'um-quick', ...[...QUICK, ...quick].map(one => { const b = button(one, () => { text.value = toggleTag(text.value, one); press(); }); b.dataset.tag = one; return b; })), words, wordBox({ on: 'part', add: words.add }), el('div', '', button('放进单子', keep), button('马上交给 Claude', () => { ask({ op: 'send', id, note: text.value.trim() }); close(); }), button('不要了', () => { ask({ op: 'drop', id }); close(); })));
    card.role = 'group'; card.ariaLabel = '写标记'; card.keep = keep; press(); if (!area && node !== document.body) card.of = node;
    card.type = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); keep(); } if (event.key === 'Escape') close(); };
    put(r, node, card); text.focus();
  }

  // --- 鼠标。开着“标记”，或者平时按住 Ctrl：点一下是一样，拖一框是一片。别的时候只看指到哪，不拦 ---
  // 右边的 Ctrl 常拿来按住说话，不当成选取用的那个
  let voiced = false; const ctrl = event => event.ctrlKey && !voiced;
  const inOwn = event => event.target.closest?.('.um-card,.ul-lab,.ug-root'), mine = event => (on || grab || event.target.closest?.('pgr-sketch') || aiming || ctrl(event) || down) && event.isTrusted && !inOwn(event), stop = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  // 按住不动一会儿就进截图，再拖就是框；框不会出这个预览。没拖就松手，还是普通的点
  const edge = ([x, y]) => [Math.max(0, Math.min(innerWidth, x)), Math.max(0, Math.min(innerHeight, y))], letGo = () => { clearTimeout(press?.timer); if (press?.drag) framing(false); press = null; delete document.documentElement.dataset.shooting; };
  function startPress(event) { letGo(); if (!shots || event.button || !event.isTrusted || ctrl(event) || event.shiftKey || grab || adding || aiming || event.target.closest('input,textarea,select,[role=slider],[contenteditable=true],pgr-sketch')) return; press = { from: [event.clientX, event.clientY], target: event.target, id: event.pointerId, timer: setTimeout(() => { press.ready = true; document.documentElement.dataset.shooting = ''; lens(); run(); }, 380) }; }
  const endPress = () => { const { drag: area } = press; letGo(); if (!area) return false; swallow = Date.now(); if (area.width > 8 && area.height > 8) openShot(new DOMRect(...[area.x, area.y, area.width, area.height].map(Math.round))); return true; };
  function movePress(event) {
    const at = [event.clientX, event.clientY], far = Math.hypot(at[0] - press.from[0], at[1] - press.from[1]) * scale(); if (!press.ready) { if (far > 4) letGo(); return false; } if (!press.drag && far < 4) { stop(event); return true; }
    // 网页自己可能已经当成拖地图了，告诉它这一下不算
    if (!press.drag) { const { target, id } = press; if (!down) target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType: 'mouse' })); down = drag = pull = null; framing(true); }
    press.drag = rectOf(press.from, edge(at)); stop(event); return true;
  }
  addEventListener('pointermove', event => {
    if (press && event.isTrusted && movePress(event)) return; if (!event.isTrusted || inOwn(event)) return; const at = [event.clientX, event.clientY]; if (held !== ctrl(event)) { held = ctrl(event); run(); }
    if (grab || adding) { stop(event); if (grab && !grab.moved && Math.hypot(at[0] - grab.from[0], at[1] - grab.from[1]) < 6) return; if (grab) grab.moved = true; aimAt(grab?.term ?? adding, ...at); return; }
    if (down) { if (pull) { pull.at = at; tow({ x: at[0], y: at[1], names: pull.list.map(one => one.part.name) }) || carry(at); } else if (!aiming && (drag || Math.hypot(at[0] - down[0], at[1] - down[1]) > 6)) { const node = !drag && !event.shiftKey && !ctrl(event) && under(...down), own = node && (batch.find(one => one.node.contains(node)) ?? (parts && partOf(node).id && { node: partOf(node).node, part: partOf(node) })); if (own) { pull = { list: batch.some(one => one.node === own.node) ? [...batch] : [own], at }; try { event.target.setPointerCapture(event.pointerId); } catch { /* 拿不到也能拖，只是出了这一页就断 */ } run(); } else drag = rectOf(down, at); } } else { const node = under(...at) ?? null; if (node !== hover) { hover = node; if (!pinned) tellHover(); } }
    if (mine(event)) stop(event);
  }, true);
  function aimAt(term, x, y) { goal = spotFor(term, x, y); if (goal) goal.at = [x, y]; run(); }
  addEventListener('mousemove', event => { if (press?.drag) stop(event); }, true);
  addEventListener('pointerdown', event => { tap = false; if (shot && event.isTrusted && !inOwn(event)) { stop(event); card.keep(); swallow = Date.now() + 400; return; } if (!inOwn(event)) startPress(event); if (!mine(event)) return; stop(event); if (event.button) return; const held = [...sketches.values()].find(one => one.node === event.target); if (held && !aiming) { grab = { ...held, from: [event.clientX, event.clientY], moved: false }; try { event.target.setPointerCapture(event.pointerId); } catch { /* 拿不到也能拖 */ } return; } if (!aiming && !card?.many) card?.keep(); down = [event.clientX, event.clientY]; drag = null; run(); }, true);
  addEventListener('pointerup', event => { if (press && event.isTrusted && endPress()) { stop(event); return; } if (grab && event.isTrusted) { stop(event); const own = grab; grab = null; swallow = Date.now(); if (own.moved) set(own.term, event.clientX, event.clientY, own.id); else fill(own.id, own.term); return; } if (adding && down && event.isTrusted) { stop(event); down = null; swallow = Date.now(); set(adding, event.clientX, event.clientY); return; } if (!down || !event.isTrusted) return; stop(event); const from = down, area = drag; down = drag = null; if (pull) { const { list } = pull, at = [event.clientX, event.clientY], taken = tow({ x: at[0], y: at[1], drop: true }); pull = null; carry(null); if (taken) { towing = list; } else if (docked(at)) { if (list.length > 1) drop(); lay(list); } swallow = Date.now(); return; }
    if (area && area.width > 8 && area.height > 8 && (event.shiftKey || parts)) { for (const node of caught(area)) if (!batch.some(one => one.node === node) && batch.length < 24) batch.push({ node, part: partOf(node) }); bunch(); swallow = Date.now(); return; }
    if (event.shiftKey && !aiming && !area) { const node = under(...from); if (node && node !== document.body) { const own = parts ? partOf(node) : { id: '', node, name: nameOf(node), css: kindOf(node), all: [node] }; toggle(own.node, own); } swallow = Date.now(); return; }
    if (batch.length) card?.many ? card.keep() : drop(); if (area && area.width > 8 && area.height > 8) { const [node, parts] = inside(area); pick(node, area.x + area.width / 2, area.y, area, parts); } else { const node = under(...from), part = parts && !ctrl(event) && partOf(node); if (!node) { /* 点在外面 */ } else if (aiming) { if (node !== document.body) card.aim(node, { path: location.pathname, at: addressOf(node), name: nameOf(node), html: node.outerHTML.slice(0, 1500) }); } else if (part) pick(part.node, ...from, null, null, part, null, node); else pick(node, ...from); } swallow = Date.now(); }, true);
  // 单独的网页没有小窗口接着，就在右边亮一条，放上去或拖出窗口都算
  let towing = null; const docked = ([x, y]) => x > innerWidth - 150 || x < 0 || y < 0 || y > innerHeight, carry = at => { dock.hidden = !at; if (at) { dock.toggleAttribute('data-over', docked(at)); dock.textContent = pull.list.length > 1 ? `${pull.list.length} 样，拖到这里放上对比台` : '拖到这里，放上对比台'; } };
  let swallow = 0; addEventListener('pointercancel', event => { if (event.isTrusted) letGo(); down = drag = pull = grab = goal = null; carry(null); }, true); addEventListener('pointerout', event => { if (!down && !event.relatedTarget && !pinned) { hover = null; } }, true);
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'selectstart']) addEventListener(type, event => { if (event.isTrusted && !inOwn(event) && (mine(event) || press?.ready && type !== 'click' && type !== 'mouseup' || Date.now() - swallow < 60)) stop(event); }, true);
  // 字打在框里时，网页自己的快捷键和抢焦点都不该管
  function early(event) { if (event.type === 'keydown' && (shot || press?.ready) && (event.key === 'Escape' || shot && event.ctrlKey && event.key.toLowerCase() === 'c')) { stop(event); if (event.key !== 'Escape') card.copy(); else { letGo(); if (shot) card.keep(); } return; } if (!card?.contains(event.target)) return; if (event.type === 'keydown' && event.target.press) event.target.press(event); if (event.type === 'keydown' && (event.target.localName === 'textarea' || event.key === 'Escape')) card.type(event); event.stopImmediatePropagation(); }
  addEventListener('keydown', event => { if (event.key === 'Control') { if (event.location === 2) voiced = true; else if (!event.repeat) { tap = performance.now(); held = true; run(); } return; } tap = false; if (event.key === 'Escape' && !card?.contains(event.target)) { if (grab) { stop(event); grab = goal = null; } else if (pull) { stop(event); pull = null; down = null; carry(null); tow({ x: -1, y: -1, drop: true, stop: true }); } else if (batch.length) { stop(event); drop(); } else if (pinned) { stop(event); pinIt(); } else if (on) { stop(event); ask({ op: 'mode', on: false }); } } }, true);
  addEventListener('keyup', event => { if (event.key !== 'Control') return; voiced = held = false; if (tap && performance.now() - tap < 500 && !inOwn(event)) pinIt(); tap = false; }, true); addEventListener('blur', () => { voiced = held = tap = false; });

  // 翻一遍全部样式要七十多毫秒，趁没事先翻好，免得鼠标第一次过来时顿一下
  look.onload = () => requestIdleCallback(() => rules());
  return {
    /** 按键和焦点先从这里过。网页的监听可能装得更早，所以由最早加载的 ui-lab.mjs 来听。 */
    early,
    /** 有东西要收才返回 true，叫醒预览的人据此决定要不要重画 */
    away() { if (down || grab || press?.ready || !(goal || hover || held)) return false; goal = null; hover = null; held = false; return true; },
    /** 小窗口里按了 Ctrl、或点了“固定住 / 放开” */
    pin(want) { if (want === undefined || want !== Boolean(pinned)) pinIt(); },
    /** 小窗口说放在台上哪里了；at 是 null 就是没放成 */
    landed(at) { const list = towing ?? pull?.list; towing = pull = down = drag = null; if (!list || !at) return; if (list.length > 1) drop(); lay(list, at); },
    /** 小窗口里拖着一个词过来；drop 是松手，x 小于 0 是又拖走了 */
    bring({ term: id, x, y, drop }) { const term = TERMS.get(id); if (!term) return; if (drop) { adding = null; set(term, x, y); } else { adding = x < 0 ? null : term; if (adding) aimAt(term, x, y); else goal = null; run(); } },
    /** 框截图时鼠标出了预览，窗口报来的位置；up 是松手了 */
    frame({ x, y, up }) { if (!press?.drag) return; press.drag = rectOf(press.from, edge([x, y])); if (up) endPress(); },
    /** 小窗口里指到一个设置：把它管的地方亮出来；null 是移开了。返回 true 表示要重画 */
    shine(want, tell) { if (!want) { if (!lit) return false; lit = null; return true; } if (lit?.id === want.id) { lit.live = want.live; return true; } lit = { ...want, tell, nodes: [], many: '', when: -1e4 }; run(); return true; },
    survey,
    /** 走一遍：停在这一处时，框着变了的地方，写着是原来还是现在；null 是走完了 */
    stand(next) { if (!next && !stood) return; stood = next; run(); },
    /** 组件专区里点了一个：和选中它一样，出框写字 */
    take(node) { pick(node, ...middle(node), null, null, partOf(node)); },
    /** 整个画面拍一张 */
    snap() { pick(document.body, innerWidth / 2, 40); },
    update(news) { adopt(news?.parts); const had = new Set(marks.map(one => one.id)); marks = news.marks ?? []; marks.fresh = new Set(marks.filter(one => !had.has(one.id)).map(one => one.id)); showUses(); if (usesShown?.isConnected && Date.now() - (usesShown.busy ?? 0) > 700) usesShown.draw(marks.find(one => one.id === usesShown.of)?.uses); quick = news.quick ?? []; const now = Boolean(news.marking); parts = news.marking === 'part'; adding = TERMS.get(/^add:(.+)$/.exec(news.marking ?? '')?.[1]) ?? null; if (!adding && !grab) goal = null; if (now !== on) { on = now; down = drag = null; if (!on && !card?.put) { card?.keep?.(); drop(); } document.documentElement.toggleAttribute('data-marking', on); if (on) lens(); } run(); },
    async show(id) { const mark = marks.find(one => one.id === id), node = mark && find(mark); if (!node) return false; node.scrollIntoView({ block: 'center', inline: 'nearest' }); flash = node; run(); clearTimeout(flashing); flashing = setTimeout(() => { flash = null; }, 1800); return true; },
  };
}
