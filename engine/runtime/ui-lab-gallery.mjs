// 样片：工作台“组件”里装着的那一页（/__lab/gallery，在自己的地址 preview-parts 上）。只由样片服务给出，不进网站。
// 已有的组件不另画：预览里真找到的那一个，连同外面几层的写法（ui-lab-uses.mjs 抄来），穿网站自己的样式摆出来，所以设置一改就跟着变。新组件用它自己的程序画。
// 手机和电脑的样式按窗口多宽来分：这一页就真的那么宽，只把前面一栏露出来给人看。说什么、点什么都由小窗口（ui-lab-parts.mjs）给，这里只摆。
import { lab } from './ui-lab.mjs';
import { COMPONENTS } from './ui-lab-components.mjs';

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run, cls = '') => { const node = el('button', cls, name); node.type = 'button'; node.onclick = run; return node; };
const home = location.origin.replace('//preview-parts.localhost', '//127.0.0.1'), tell = what => parent.postMessage({ gallery: what }, home), page = el('main', 'ug-root'), said = el('p', 'ug-own ug-said'); said.role = 'status'; said.hidden = true;
const mineFirst = document.querySelector('link[href*=ui-lab-gallery]'); let room = 390, data = null; const big = new Set(), all = new Set(), shown = new Map(), sources = new WeakMap();

// 网站这一页穿的样式和写在最外面的记号，原样拿来
async function wearSite() {
  const site = new DOMParser().parseFromString(await fetch('/').then(r => r.text()), 'text/html'), first = document.querySelector('link[rel=stylesheet]');
  for (const { name, value } of site.documentElement.attributes) if (name.startsWith('data-') && !document.documentElement.hasAttribute(name)) document.documentElement.setAttribute(name, value);
  await Promise.all([...site.querySelectorAll('link[rel=stylesheet]')].map(({ attributes }) => new Promise(done => { const link = el('link'); for (const { name, value } of attributes) link.setAttribute(name, value); link.onload = link.onerror = done; first.before(link); })));
}

// --- 摆一个已有的 ---
function rebuild(look) {
  const out = el('div', 'ug-live'), top = document.documentElement; for (const [name, value] of Object.entries(look.root)) if (name.startsWith('data-') && !top.hasAttribute(name)) top.setAttribute(name, value); let at = out; for (const [tag, attributes, vars] of look.wrap) { const node = document.createElement(tag); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); if (vars) node.style.cssText = vars; node.style.setProperty('display', 'contents', 'important'); at.append(node); at = node; }
  const holder = el('template'); holder.innerHTML = look.html; const node = holder.content.firstElementChild, put = (name, value) => node.style.setProperty(name, value, 'important'); at.append(node); out.firstChild.inert = true;
  if (look.loose) { put('position', 'relative'); put('inset', 'auto'); put('translate', 'none'); if (!look.box) put('transform', 'none'); } put('margin', '0'); put('animation', 'none'); put('max-width', 'none'); put('width', look.box ? look.w + 'px' : 'fit-content'); if (look.box) { put('display', 'block'); put('height', '110px'); put('min-height', '0'); put('opacity', '1'); }
  sources.set(node, look); return [out, node];
}
/** 先按内容要多宽就多宽；和网页上对不上的，说明它是被外面撑开的，用原来的宽。 */
function settle() { for (const out of page.querySelectorAll('.ug-live:not([data-set])')) { const node = [...out.querySelectorAll('*')].find(one => sources.has(one)); if (!node) continue; out.dataset.set = ''; const { w } = sources.get(node); if (Math.abs(node.offsetWidth - w) > 1.5) node.style.setProperty('width', w + 'px', 'important'); } }
/** 原来就比这一栏宽的，缩到放得下；“放大”能放大就放大。 */
function size(out, node, look, id) { const fits = (room - 60) / Math.max(look.w, 1), zoom = Math.min(big.has(id) ? 2.5 : 1, fits); node.parentElement.style.zoom = zoom; return { zoom, more: Math.min(2.5, fits) > 1.2 }; }

// --- 摆一个新的：用它自己的程序，说明里写了哪几种状态就摆哪几种 ---
async function fresh(one, out, broken) {
  const at = `/__lab/ui/${one.bare}`; if (!document.querySelector(`link[data-of="${one.v}"]`)) { document.querySelector(`link[data-part="${one.bare}"]`)?.remove(); const link = el('link'); link.rel = 'stylesheet'; link.href = `${at}.css?v=${one.v}`; link.dataset.of = one.v; link.dataset.part = one.bare; document.head.append(link); }
  try { const { make, default: build } = await import(`${at}.js?v=${one.v}`); out.replaceChildren(...one.states.map(([name, props]) => el('div', 'ug-state', el('span', 'ug-own', name), make(build(props))))); if (!out.querySelector('.' + one.id)) throw Error(`最外面那层没有 ${one.id} 这个 class`); }
  catch (error) { const why = await fetch(`${at}.js`).then(r => r.ok ? '' : r.text(), () => ''); broken((why || error.message).split('\n').filter(Boolean).slice(0, 2).join(' ').slice(0, 200)); }
}

const MOST = 6;
/** 用在哪里。点一处，预览翻过去框出来。没查过的、还到不了的，分开写，不当成没用到。 */
function usesBox(one, again) {
  const box = el('div', 'ug-own ug-uses'), list = all.has(one.id) ? one.uses : one.uses.slice(0, MOST), out = [box]; box.append(...list.map(use => { const node = key('', () => tell({ go: use })); node.append(el('b', '', use.tab ? `${use.page} · ${use.tab}` : use.page), use.text); node.title = '预览翻过去，框出来'; return node; }));
  if (one.uses.length > list.length) box.append(key(`还有 ${one.uses.length - list.length} 处`, () => { all.add(one.id); again(); }));
  if (!one.uses.length) out.shift(); const soft = text => out.push(el('p', 'ug-own ug-soft', text));
  if (!one.uses.length) soft(one.blank.length ? '还没查完，先没看到它。' : '查过的几页上没看到它。'); return out;
}
function item(one) {
  const node = el('section', 'ug-item'), again = () => { const next = item(one); node.replaceWith(next); settle(); shown.set(one.id, [shown.get(one.id)?.[0], next]); }, title = el('b', '', one.name), head = el('header', 'ug-own ug-head', title); node.dataset.part = one.id; node.append(head); const own = one.bare !== undefined, waits = own && !one.say; node.toggleAttribute('data-new', waits);
  if (own) {
    const out = el('div', 'ug-live'), wrong = el('div', 'ug-own'), keys = el('div', 'ug-own ug-keys'), faults = [...one.faults], yes = key('用它', () => tell({ say: 'yes', id: one.bare }), 'ug-main'), pick = key('改一改', () => take(out.querySelector('.' + one.id) ?? out)), draw = () => { wrong.replaceChildren(...faults.map(text => el('p', 'ug-fault', text))); yes.disabled = faults.length > 0 || !data.keeps; yes.title = faults.length ? '补齐上面几样才能用' : ''; };
    if (one.say === 'no') { node.append(el('p', 'ug-own ug-soft', '不要了，等 Claude 删掉它的文件。'), el('div', 'ug-own ug-keys', key('还是留着看看', () => tell({ say: '', id: one.bare })))); return node; }
    if (one.why && waits) node.append(el('p', 'ug-own ug-soft', '已有的为什么不够：' + one.why)); if (one.when) node.append(el('p', 'ug-own ug-soft', '什么时候用：' + one.when)); if (one.phone) node.append(el('p', 'ug-own ug-soft', '手机单独的数值：' + one.phone));
    node.append(out, wrong, ...(waits && !one.uses.length ? [] : usesBox(one, again))); if (waits) keys.append(yes, pick, key('不要', () => tell({ say: 'no', id: one.bare }))); else keys.append(pick); node.append(keys); draw(); fresh(one, out, why => { faults.push('画不出来：' + why); draw(); }); return node;
  }
  if (one.look) {
    const [out, live] = rebuild(one.look); let now = size(out, live, one.look, one.id); const more = key('', () => { if (big.has(one.id)) big.delete(one.id); else big.add(one.id); now = size(out, live, one.look, one.id); word(); }), word = () => { more.textContent = big.has(one.id) ? '缩回去' : '放大'; }; word(); if (now.more) head.append(more); if (now.zoom < .98 && !big.has(one.id)) title.append(el('small', 'ug-soft', '　缩小摆的'));
    out.dataset.pick = ''; out.tabIndex = 0; out.role = 'button'; out.ariaLabel = `想改${one.name}，写一条单子`; out.title = '想改它，点一下写单子'; const go = () => take(live); out.onclick = go; out.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); } }; node.append(out);
  } else node.append(el('p', 'ug-own ug-soft', one.uses.length ? '太大了，这里摆不下，点下面到预览里看。' : '还没在预览里见到它，所以摆不出来。'));
  node.append(...usesBox(one, again)); return node;
}

/** 写单子：和预览里选中一个组件是同一个框，写好进单子。单子上记的是它原来在哪一页，不是这里。 */
function take(node) { tell({ took: true }); lab.pick(node); }
lab.sending = task => { if (task.op !== 'add' || !task.mark?.part?.id) return task; const look = [...document.querySelectorAll(`[data-part="${task.mark.part.id}"] .ug-live *`)].map(one => sources.get(one)).find(Boolean); return { ...task, mark: { ...task.mark, preview: true, ...(look ? { path: look.path, query: look.query, place: look.place, at: COMPONENTS[task.mark.part.id].at.split(',')[0] } : { path: '/', place: 'parts', at: '.' + task.mark.part.id }) } }; };
lab.room = () => room;

function draw() {
  const { wait, have, stray, scouting, blank } = data, titled = (name, small = '') => { const node = el('h2', 'ug-own ug-title', name); if (small) node.append(el('small', '', small)); return node; }, keep = (id, one, build) => { const now = JSON.stringify([one, room, data.keeps]), had = shown.get(id); if (had?.[0] === now) return had[1]; const node = build(one); shown.set(id, [now, node]); return node; }, before = document.body.scrollTop;
  page.replaceChildren(...wait.length ? [titled('等你看的'), ...wait.map(one => keep(one.id, one, item))] : [], titled('已有的'), ...blank.length ? [el('p', 'ug-own ug-soft ug-gap', `${scouting}，还没查：${blank.join('、')}。这些界面上的用处，下面没算。`)] : [], ...have.map(one => keep(one.id, one, item)), ...stray.length ? [titled('没登记的', '像组件，但还认不出来'), keep('?', stray, list => el('section', 'ug-item', el('div', 'ug-own ug-uses', ...list.map(one => { const node = key('', () => tell({ go: one })); node.append(el('b', '', one.tab ? `${one.page} · ${one.tab}` : one.page), one.text); return node; }))))] : []); document.body.scrollTop = before; settle();
}
let litOff = 0; function show(id) { const node = page.querySelector(`[data-part="${id}"]`); if (!node) return; node.scrollIntoView({ block: 'start' }); document.body.scrollTop -= 12; for (const one of page.querySelectorAll('[data-lit]')) one.removeAttribute('data-lit'); node.dataset.lit = ''; clearTimeout(litOff); litOff = setTimeout(() => delete node.dataset.lit, 2500); }
addEventListener('message', ({ origin, data: got }) => {
  const now = got?.gallery; if (origin !== home || !now) return; if (now.room) { room = now.room; document.documentElement.style.setProperty('--ug-room', room + 'px'); }
  if (now.list) { data = now.list; for (const text of data.sheets) if (![...document.querySelectorAll('style')].some(one => one.textContent === text)) mineFirst.before(el('style', '', text)); draw(); } if ('said' in now) { said.hidden = !now.said; said.replaceChildren(now.said ?? '', ...now.undo ? [key('撤销', () => tell({ say: '', id: now.undo }))] : []); } if (now.open) show(now.open);
});
await wearSite(); document.body.append(said, page); tell({ ready: true });
