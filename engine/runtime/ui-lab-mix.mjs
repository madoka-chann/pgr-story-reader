// 样片：几个词叠着用，每个词带自己的参数。没动过的参数跟着现在这套设计走（ui-lab-tokens.mjs 里的时长、距离、缓急…），拉过的才算自己定的。
// 动作用浏览器自带的动画当场演给人看；排法当场穿到选中的东西上。这里只是演示，正式怎么写由 Claude 看 ui-lab-terms.json 里每个词的 tech 来定。只由样片服务给出，不进网站。
import { KNOBS, TERMS } from './ui-lab-words.mjs';
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const MOVES = new Set(['fade', 'slide-up', 'slide-side', 'scale-in', 'expand-collapse', 'stagger', 'hide-on-scroll', 'auto-dismiss', 'fade-through', 'lateral-slide', 'container-transform', 'forward-back', 'duration', 'easing', 'spring', 'delay', 'pulse', 'press-feedback', 'state-change-motion', 'smooth-scroll']);
const takes = id => TERMS.get(id)?.takes ?? [];
/** 这几个词里有没有能演的动作。 */
export const plays = uses => uses.some(one => (MOVES.has(one.term) || takes(one.term).includes('time')) && !['smooth-scroll', 'state-change-motion'].includes(one.term));
/** 一个参数现在是多少：自己定的，或跟着这套设计的。 */
export function follow(id) {
  const { token, or } = KNOBS[id]; if (!token) return or; const root = document.documentElement; if (token === 'move') return root.dataset.move || or;
  const now = parseFloat(getComputedStyle(root).getPropertyValue('--u-' + token)); return Number.isFinite(now) ? now : or;
}
export const valueOf = (use, id) => use.set?.[id] ?? follow(id);

// --- 演一遍 ---
const EASE = { a: ['cubic-bezier(.2,.7,.2,1)', 'cubic-bezier(.4,0,.9,.4)'], b: ['cubic-bezier(.45,0,.3,1)', 'cubic-bezier(.45,0,.3,1)'], c: ['cubic-bezier(.3,1.5,.5,1)', 'cubic-bezier(.4,0,.9,.4)'], d: ['linear', 'linear'] };
/** 真的弹簧：冲过一点再停稳。弹多少越大，来回越久。 */
export function spring(percent) { const damp = Math.max(.25, 1 - percent / 80), w = 8 / damp, d = w * Math.sqrt(1 - Math.min(.999, damp) ** 2), points = Array.from({ length: 31 }, (_, i) => { const t = i / 30; return i === 30 ? 1 : +(1 - Math.exp(-damp * w * t) * (Math.cos(d * t) + damp * w / d * Math.sin(d * t))).toFixed(3); }); return `linear(${points.join()})`; }
/** 几个词合成一个动作：从什么样子来、多快、多缓、等多久。后加的词说了算。 */
export function mix(uses, edge) {
  const start = {}, own = { time: follow('time'), out: follow('out'), ease: follow('ease'), wait: 0, each: 0, stay: 0, pulse: null, press: null, over: null, move: false };
  for (const use of uses) {
    const v = id => valueOf(use, id), from = side => { const far = (use.set?.far ?? follow('far')) + 'px', back = '-' + far; return { right: `${far} 0`, left: `${back} 0`, bottom: `0 ${far}`, top: `0 ${back}` }[side]; }, keys = takes(use.term);
    for (const id of ['time', 'out', 'ease']) if (keys.includes(id) && (use.set?.[id] !== undefined || ['duration', 'easing'].includes(use.term))) { own[id] = v(id); if (id === 'ease') own.over = null; }
    if (!MOVES.has(use.term)) { if (keys.includes('time')) { own.move = true; const side = { left: 'left', right: 'right', bottom: 'bottom', top: 'top' }[edge]; Object.assign(start, side ? { opacity: 0, translate: from(side) } : { opacity: 0, translate: `0 ${follow('far') / 3}px` }); } continue; }
    const enter = { fade: { opacity: 0 }, 'fade-through': { opacity: 0 }, 'slide-up': { opacity: 0, translate: from('bottom') }, 'slide-side': { opacity: 0, translate: from(v('from')) }, 'forward-back': { opacity: 0, translate: from('right') }, 'scale-in': { opacity: 0, scale: String(v('size') / 100) }, 'expand-collapse': { clipPath: 'inset(0 0 100% 0)' }, 'hide-on-scroll': { translate: '0 -110%' }, 'lateral-slide': { opacity: 0, translate: v('from') === 'left' ? '-100% 0' : '100% 0' }, 'container-transform': { opacity: 0, scale: '.3' }, stagger: { opacity: 0, translate: `0 ${follow('far') / 2}px` } }[use.term]; if (enter) { Object.assign(start, enter); own.move = true; }
    if (use.term === 'stagger') own.each = v('each'); if (use.term === 'delay') own.wait = v('wait'); if (use.term === 'spring') own.over = spring(v('bounce')); if (use.term === 'auto-dismiss') { own.stay = v('stay') * 1000; own.move = true; } if (use.term === 'pulse') own.pulse = [v('times'), Math.max(120, v('time') * 2)]; if (use.term === 'press-feedback') own.press = [v('deep') / 100, v('tap')];
  }
  if (!own.pulse && !own.press || uses.some(one => ['duration', 'easing', 'spring', 'delay', 'auto-dismiss'].includes(one.term))) { own.move = true; if (!Object.keys(start).length) Object.assign(start, { opacity: 0, translate: `0 ${follow('far')}px` }); }
  return { ...own, start };
}
const playing = new WeakMap();
/** 出来、停一下、收起、再回来，回到原样。返回动画的结束。 */
export async function play(node, uses, edge) {
  playing.get(node)?.(); if (!plays(uses)) return; const running = []; let stopped = false; playing.set(node, () => { stopped = true; for (const one of running) one.cancel(); });
  const { start, time, out, ease, over, wait, each, stay, pulse, press, move } = mix(uses, edge), from = start, rest = Object.fromEntries(Object.keys(from).map(key => [key, { opacity: getComputedStyle(node).opacity, translate: '0 0', scale: '1', clipPath: 'inset(0 0 0 0)' }[key]]));
  const parts = each ? [...(node.shadowRoot?.firstElementChild ?? node).children].filter(one => one.getClientRects().length).slice(0, 12) : [], targets = parts.length > 1 ? parts : [node], go = (one, frames, options) => { const it = one.animate(frames, { fill: 'both', ...options }); running.push(it); return it.finished.catch(() => {}); }, pause = time => new Promise(done => setTimeout(done, time));
  if (move) {
    await Promise.all(targets.map((one, i) => go(one, [from, rest], { duration: time, delay: wait + i * each, easing: over ?? EASE[ease][0] }))); if (stopped) return;
    await pause(stay ? Math.min(stay, 4000) : 650); if (stopped) return; await Promise.all(targets.map(one => go(one, [rest, from], { duration: out, easing: EASE[ease][1] }))); if (stopped) return; await pause(250); if (stopped) return;
    await Promise.all(targets.map((one, i) => go(one, [from, rest], { duration: time, delay: i * each, easing: over ?? EASE[ease][0] })));
  }
  if (pulse && !stopped) await go(node, [{ scale: 1, opacity: 1 }, { scale: 1.06, opacity: .55 }, { scale: 1, opacity: 1 }], { duration: pulse[1], iterations: pulse[0], easing: 'ease-in-out' });
  if (press && !stopped) for (let i = 0; i < 2 && !stopped; i++) { await go(node, [{ scale: 1 }, { scale: press[0], opacity: .8 }], { duration: press[1] / 2 }); await go(node, [{ scale: press[0], opacity: .8 }, { scale: 1 }], { duration: press[1], easing: EASE.a[0] }); await pause(200); }
  if (!stopped) for (const one of running) one.cancel();
}

/** 示意自己的那几样：占多大、后面盖不盖、几格。 */
export function dress(node, use) {
  const set = use?.set ?? {}, { veil } = set, grid = node.shadowRoot.querySelector('.grid'); node.toggleAttribute('data-veil', veil === 'dim' || veil === 'block' || veil === undefined && takes(use?.term).includes('veil') && KNOBS.veil.or !== 'none');
  if (grid) { grid.style.gridTemplateColumns = set.cols ? `repeat(${set.cols},1fr)` : ''; grid.style.gap = set.gap === undefined ? '' : set.gap + 'px'; }
}

// --- 排法当场穿上 ---
const STYLE = {
  'side-by-side': v => ({ display: 'flex', 'flex-direction': 'row', gap: v('gap') + 'px' }), stack: v => ({ display: 'flex', 'flex-direction': 'column', gap: v('gap') + 'px' }), grid: v => ({ display: 'grid', 'grid-template-columns': `repeat(${v('cols')},minmax(0,1fr))`, gap: v('gap') + 'px' }), wrap: v => ({ display: 'flex', 'flex-wrap': 'wrap', gap: v('gap') + 'px' }), 'horizontal-scroll': v => ({ display: 'flex', 'flex-wrap': 'nowrap', 'overflow-x': 'auto', gap: v('gap') + 'px' }), 'space-between': () => ({ display: 'flex', 'justify-content': 'space-between' }),
  whitespace: v => ({ padding: v('pad') + 'px' }), gap: v => ({ gap: v('gap') + 'px' }), margin: v => ({ 'margin-inline': v('pad') + 'px' }), 'line-length': v => ({ 'max-width': v('chars') + 'em' }), truncate: v => ({ display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': String(v('lines')), overflow: 'hidden' }), 'aspect-ratio': v => ({ 'aspect-ratio': v('ratio'), height: 'auto' }), enlarge: v => ({ zoom: v('big') / 100 }), shrink: v => ({ zoom: v('small') / 100 }), 'de-emphasize': () => ({ opacity: '.6' }), emphasize: () => ({ 'font-weight': '700' }),
};
const worn = new WeakMap();
/** 换上这几个词的排法；没有就还原成本来写在它身上的。 */
export function wear(node, uses) {
  const own = worn.get(node) ?? new Map(), next = Object.assign({}, ...uses.map(use => STYLE[use.term]?.(id => valueOf(use, id)) ?? {}));
  for (const [name, old] of own) if (!(name in next)) { node.style.setProperty(name, ...old); own.delete(name); }
  for (const [name, value] of Object.entries(next)) { if (!own.has(name)) own.set(name, [node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]); if (node.style.getPropertyValue(name) !== String(value)) node.style.setProperty(name, value, 'important'); }
  if (own.size) worn.set(node, own); else worn.delete(node);
}

/** 拉滑块时攒一下再存。别的动作（交给 Claude、改字）先等词存好，不会晚一步才到。 */
export function inOrder(send) {
  let wait = 0, late = null, going = null; const settle = () => { clearTimeout(wait); if (late) { const task = late; late = null; const now = going = send(task).finally(() => { if (going === now) going = null; }); } return going; };
  return { ask(task) { const first = settle(); return first ? first.then(() => send(task)) : send(task); }, use(id, uses) { if (late && late.id !== id) settle(); clearTimeout(wait); late = { op: 'use', id, uses }; wait = setTimeout(settle, 60); } };
}

// --- 挑好的词，和各自的参数 ---
const css = new CSSStyleSheet(); css.replaceSync(`:host{all:initial;display:block;margin:4px 0 6px;color:#eaf5fb;font:13px/1.45 "Microsoft YaHei UI",system-ui,sans-serif;} :host([hidden]){display:none!important;} *{box-sizing:border-box;} button{min-height:26px;padding:0 9px;border:0;border-radius:6px;background:#24394c;color:#fff;font:inherit;cursor:pointer;} button:hover{background:#34506a;} :focus-visible{outline:2px solid #67d9ff;outline-offset:1px;}
.top{position:sticky;top:0;z-index:1;padding:2px 0;background:var(--um-back,#0f1c29);display:flex;align-items:center;gap:6px;color:#a9bccb;} .top span{flex:1;min-width:0;} .play{background:#ff4d7d;color:#22040d;font-weight:600;} .play:hover{background:#ff7d9f;} .use{margin-top:5px;padding:5px 8px;border-radius:7px;background:#ff4d7d1f;} .head{display:flex;align-items:center;gap:6px;} .head b{flex:1;font-weight:600;} .head button{padding:0 8px;background:none;color:#a9bccb;}
.row{display:grid;grid-template-columns:74px minmax(0,1fr) auto 34px;align-items:center;gap:0 6px;min-height:26px;} .row>span{color:#a9bccb;font-size:12.5px;} .row output{min-width:54px;font-size:12px;text-align:right;white-space:nowrap;} .row output.own{color:#ffc766;font-weight:600;} .row button{min-height:22px;padding:0 3px;background:none;color:#a9bccb;font-size:12px;} .row select{grid-column:2/4;min-width:0;height:24px;border:1px solid #47617a;border-radius:5px;background:#0a141e;color:inherit;font:inherit;font-size:12.5px;} .row select.own{color:#ffc766;} .row small{grid-column:2/-1;color:#a9bccb;font-size:11.5px;line-height:1.35;} input[type=range]{width:100%;margin:0;accent-color:#ff4d7d;}`);
/** change(这几个词) 存起来；show() 演一遍。draw(uses) 重画，正拉着的那一条不动。 */
export function useBox({ change, show }) {
  const node = el('div', 'uw-uses'), root = node.attachShadow({ mode: 'open' }), list = el('div'), run = el('button', 'play', '演一遍'), told = el('span'); root.adoptedStyleSheets = [css]; run.type = 'button'; run.onclick = () => show(); root.append(el('div', 'top', told, run), list); node.hidden = true; let uses = [], shape = '', pulls = [];
  const put = (i, id, value) => { uses = uses.map((use, n) => { if (n !== i) return use; const set = { ...use.set }; if (value === undefined) delete set[id]; else set[id] = value; return { ...use, set }; }); for (const pull of pulls) pull(); change(uses); };
  function knob(i, id) {
    const { name, pick, unit, min, max, step, token, tell } = KNOBS[id], back = el('button', '', '还原'), label = el('span', '', name), said = `${TERMS.get(uses[i].term)?.name}，${name}`; back.type = 'button'; back.title = '跟着现在这套设计'; back.ariaLabel = said + '还原'; back.onclick = () => put(i, id);
    if (pick) { const box = el('select'), auto = el('option'); auto.value = ''; box.ariaLabel = said; box.append(auto, ...Object.entries(pick).map(([value, text]) => { const one = el('option', '', text); one.value = value; return one; })); box.onchange = () => put(i, id, box.value || undefined); pulls.push(() => { const own = uses[i]?.set?.[id]; auto.textContent = id === 'with' ? 'Claude 来定' + ({ css: '（CSS）', waapi: '（浏览器自带的）', 'view-transition': '（浏览器自带的）', motion: '（Framer Motion）' }[TERMS.get(uses[i]?.term)?.tech?.best] ?? '') : (token ? '跟着这套：' : '平常：') + pick[follow(id)]; box.value = own ?? ''; box.className = own === undefined ? '' : 'own'; back.style.visibility = own === undefined ? 'hidden' : ''; }); return el('div', 'row', label, box, back, ...tell ? [el('small', '', tell)] : []); }
    const range = el('input'), now = el('output'); Object.assign(range, { type: 'range', min, max, step, ariaLabel: said }); range.oninput = () => put(i, id, Number(range.value)); pulls.push(() => { const own = uses[i]?.set?.[id], value = own ?? follow(id); range.max = Math.max(max, value); if (Number(range.value) !== value) range.value = value; now.textContent = `${value} ${unit}`; now.className = own === undefined ? '' : 'own'; now.title = own === undefined ? token ? '跟着现在这套设计' : '平常用的数' : '自己定的'; back.style.visibility = own === undefined ? 'hidden' : ''; }); return el('div', 'row', label, range, now, back, ...tell ? [el('small', '', tell)] : []);
  }
  node.draw = next => {
    uses = next ?? []; node.hidden = !uses.length; const now = uses.map(use => use.term + (use.as ?? '')).join(); told.textContent = uses.length > 1 ? `${uses.length} 个词叠着用` : '用到的词'; run.hidden = !plays(uses);
    if (now !== shape) { shape = now; pulls = []; list.replaceChildren(...uses.map((use, i) => { const term = TERMS.get(use.term), off = el('button', '', '×'); off.type = 'button'; off.ariaLabel = `不用“${term?.name}”`; off.onclick = () => { const left = uses.filter((_, n) => n !== i); node.draw(left); change(left); }; const box = el('div', 'use', el('div', 'head', el('b', '', ({ swap: '换成', add: '加上' }[use.as] ?? '') + (term?.name ?? use.term)), ...use.as === 'self' ? [] : [off]), ...takes(use.term).map(id => knob(i, id))); box.title = term?.plain ?? ''; return box; })); }
    for (const pull of pulls) pull();
  };
  node.add = use => { if (uses.length >= 8 || uses.some(one => one.term === use.term && one.as === use.as)) return; const next = [...uses, use]; node.draw(next); node.scrollTop = node.scrollHeight; change(next); };
  return node;
}
