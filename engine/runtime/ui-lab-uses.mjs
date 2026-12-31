// 样片：预览翻到一页以后，在真的网页里找每个组件用在哪几处、叫什么、在什么位置，再把第一个连同外面几层的写法抄下来，给“组件”专区摆。只由样片服务给出。
// 都是在网页上现找的，没有手写的名单；找到什么写什么。抄下来的只留在这个浏览器里，不进 Git。
import { COMPONENTS } from './ui-lab-components.mjs';
import { OWN, eye, kindOf, nameOf, pickAll, seen } from './ui-lab-marks.mjs';
import { PARTS } from './ui-lab-tokens.mjs';

const CONTROL = 'button,input:not([type=hidden]),select,textarea,[role=button],[role=switch],[role=slider],[role=tab]', LAB = new Set(['sys', 'key', 'cut', 'frost', 'marking', ...Object.keys(PARTS)]);
export const zhOf = name => name.replace(/^[\x00-\x7f]+/, '') || name;
const wordsOf = node => (node.getAttribute('aria-label') || node.title || node.innerText || '').replace(/\s+/g, ' ').trim();
/** 眼前这一页上能看到的，和它们所在的那一块。 */
function scene(within) {
  const rooms = within ? pickAll(within).filter(seen) : [document.body], can = eye(true), room = new DOMRect(0, 0, innerWidth, innerHeight);
  return { room, all: css => pickAll(css).filter(node => rooms.some(one => one.contains(node)) && !node.closest(OWN) && can(node)).slice(0, 150) };
}
function sideOf(list, room) {
  const all = list.map(node => node.getBoundingClientRect()), left = Math.min(...all.map(r => r.left)), right = Math.max(...all.map(r => r.right)), top = Math.min(...all.map(r => r.top)), bottom = Math.min(room.bottom, Math.max(...all.map(r => r.bottom)));
  if (top >= room.bottom) return '往下翻，'; if (left >= room.right) return '往旁边翻，'; const third = (at, from, size) => Math.max(0, Math.min(2, Math.floor((at - from) / size * 3)));
  const y = third((top + bottom) / 2, room.top, room.height), x = right - left > room.width * .5 ? 1 : third((left + right) / 2, room.left, room.width); return [['左上角', '上面', '右上角'], ['左边', '中间', '右边'], ['左下角', '下面', '右下角']][y][x] + '的';
}
/** 挨在一起的算一处：往外几层，第一个还装着别的同类的，就是它们共同的那一块。 */
function together(nodes) {
  const many = new Map(), up = (node, run) => { for (let at = node.parentElement, n = 0; at && at !== document.body && n < 4; at = at.parentElement, n++) if (run(at)) return at; return null; };
  for (const node of nodes) up(node, at => { many.set(at, (many.get(at) ?? 0) + 1); }); const groups = new Map();
  for (const node of nodes) { const home = up(node, at => many.get(at) > 1) ?? node; if (!groups.has(home)) groups.set(home, []); groups.get(home).push(node); } return [...groups.values()];
}
const SHORT = 8, labelOf = (id, node) => { const said = id === 'line' ? '' : wordsOf(node); return said.length <= SHORT && /\p{L}/u.test(said) ? `“${said}”` : ''; };
function usesOf(id, nodes, room) {
  const zh = zhOf(COMPONENTS[id].name);
  return together(nodes).map(list => { const names = [...new Set(list.map(node => labelOf(id, node)).filter(Boolean))], some = names.slice(0, 2).join(''), rest = list.length > names.slice(0, 2).length; return { list, text: sideOf(list, room) + some + (list.length > 1 ? `${some && rest ? '等' : ''} ${list.length} 个${zh}` : zh), key: kindOf(list[0]) + some, many: list.length }; });
}
const strayOf = all => { const known = Object.values(COMPONENTS).filter(one => !one.box).map(one => one.at).join(), kinds = new Map(); for (const node of all(CONTROL)) { if (node.closest(known) || node.querySelector(known)) continue; const kind = kindOf(node); if (!kinds.has(kind)) kinds.set(kind, []); kinds.get(kind).push(node); } return kinds; };

const plainOf = (node, page) => Object.fromEntries([...node.attributes].filter(({ name }) => /^(class|id|role|open|type|aria-[\w-]+|data-[\w-]+)$/.test(name) && !(page && LAB.has(name.slice(5))) && !/^data-(um|ug)-/.test(name)).map(({ name, value }) => [name, value.slice(0, 400)]));
// 图的网址去掉前面的地址，换到专区那个地址上一样找得到
const bare = text => text.replaceAll(location.origin, '');
/** 抄一个：它自己的写法、外面一层层是什么、原来多宽。整块的面板只抄外壳。 */
function lookOf(id, node, where) {
  const box = COMPONENTS[id].box && node.querySelectorAll('*').length > 30, copy = node.cloneNode(!box), style = getComputedStyle(node), wrap = [], r = node.getBoundingClientRect(); for (const one of copy.querySelectorAll('script,style,iframe,video,canvas,' + OWN)) one.remove();
  const real = box ? [] : node.querySelectorAll('input'); copy.querySelectorAll('input').forEach((one, i) => { if (real[i]?.type !== 'password') one.setAttribute('value', real[i]?.value ?? ''); one.toggleAttribute('checked', Boolean(real[i]?.checked)); });
  for (const one of [copy, ...copy.querySelectorAll('*')]) for (const { name } of [...one.attributes]) if (/^(on|data-(um|ug)-)/.test(name)) one.removeAttribute(name);
  for (let at = node.parentElement; at && at !== document.documentElement; at = at.parentElement) { const vars = [...at.style].filter(name => name.startsWith('--')).map(name => `${name}:${bare(at.style.getPropertyValue(name))}`).join(';'); wrap.unshift([at.localName, plainOf(at), vars]); }
  const html = bare(copy.outerHTML); if (html.length > 20000) return null;
  return { wrap, html, root: plainOf(document.documentElement, true), w: Math.round(r.width), h: Math.round(r.height), loose: /absolute|fixed|sticky/.test(style.position), box, path: location.pathname, query: location.search, place: where };
}
/** 这一页上各个组件用在哪几处；tab 是阅读选项里翻到的那一页。 */
export function gather(where, within, tab = '') {
  const { room, all } = scene(within), uses = {}, looks = {};
  for (const [id, { at }] of Object.entries(COMPONENTS)) { const nodes = all(at); if (!nodes.length) continue; uses[id] = usesOf(id, nodes, room).map(({ text, key, many }) => ({ text, key, many, tab })); const look = nodes.slice(0, 3).map(node => lookOf(id, node, where)).find(Boolean); if (look) looks[id] = look; }
  const stray = [...strayOf(all)].map(([kind, list]) => ({ kind, tab, text: sideOf(list, room) + (/「.*」/.exec(nameOf(list[0]))?.[0] ?? nameOf(list[0])) + (list.length > 1 ? `等 ${list.length} 个` : '') })); // 网页开起来以后自己加的样式，不在网页文件里，也要带上
  const sheets = [...document.querySelectorAll('style')].filter(one => !one.closest(OWN.replace(',script,style', ''))).map(one => one.textContent).filter(text => text.length > 40); return { uses, looks, stray, sheets };
}
/** 再找到其中一处。页面上的东西会变，先按写法对，对不上按第几处，还没有就给第一处。 */
export function meet({ part, kind, key, nth }, within) {
  const { room, all } = scene(within); if (kind) return strayOf(all).get(kind) ?? []; if (!COMPONENTS[part]) return []; const list = usesOf(part, all(COMPONENTS[part].at), room), like = list.filter(one => one.key === key); return (like.length === 1 ? like[0] : list[nth]?.key === key ? list[nth] : like[0] ?? list[nth] ?? list[0])?.list ?? [];
}
