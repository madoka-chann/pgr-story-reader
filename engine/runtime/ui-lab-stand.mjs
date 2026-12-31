// 样片“走一遍”，预览里的这一半：翻到一处以后，等画面出来，找出这一项改了哪些地方，先给看原来的，再换成现在的。小窗口那一半在 ui-lab-walk.mjs。
// “原来”只是临时不穿这一项：存着的数、别的窗口、手机都不动。哪里变了是真比出来的：两种样子各量一遍，不一样的才算。
import { COMPONENTS } from './ui-lab-components.mjs';
import { OWN, pickAll, eye, ruled, rules, seen, splitRule } from './ui-lab-marks.mjs';
import { PLACES } from './ui-lab-places.mjs';

const pause = ms => new Promise(done => setTimeout(done, ms)), hand = matchMedia('(max-width:620px),(max-height:500px)');
const MOTION = new Set(['show', 'hide', 'slide', 'tap', 'pace', 'move']); // 动起来才看得到的
const WAS = 1000, REPLAY = ['filter', 'search', 'options'];

// --- 量一遍。会往里传的（字的颜色、大小）分开记：外面变了里面跟着变，只算外面那一个 ---
const PAINT = ['background-color', 'background-image', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius', 'box-shadow', 'backdrop-filter', 'opacity', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'row-gap', 'column-gap', 'clip-path', 'display', 'flex-direction', 'position', 'object-fit', 'justify-content', 'align-items', 'text-decoration-line'];
const TEXT = ['color', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-shadow', 'text-align', 'fill', 'stroke'], EDGE = ['top', 'right', 'bottom', 'left'];
const read = (style, names) => names.map(name => style.getPropertyValue(name)).join('|'), edges = style => EDGE.map(side => { const wide = style.getPropertyValue(`border-${side}-width`); return parseFloat(wide) ? wide + style.getPropertyValue(`border-${side}-color`) + style.getPropertyValue(`border-${side}-style`) : ''; }).join('|');
const paint = style => read(style, PAINT) + edges(style);
const ghost = (node, which) => { const style = getComputedStyle(node, which); return style.content === 'none' || style.content === 'normal' ? '' : paint(style) + read(style, ['width', 'height', 'color']); };
const measure = (nodes, close) => nodes.map(node => { const style = getComputedStyle(node), r = node.getBoundingClientRect(); return [paint(style) + (close.has(node) ? ghost(node, '::before') + ghost(node, '::after') : ''), read(style, TEXT), [r.x, r.y, r.width, r.height]]; });
/** 换了样子以后，站里自己的过渡会让它慢慢变；量的时候要的是变完的。 */
function hurry(run) { const had = new Set(document.getAnimations()); run(); for (const one of document.getAnimations()) if (one instanceof CSSTransition && !had.has(one)) one.cancel(); }

export function openStand({ marks, wear, turnTo, say }) {
  let turn = 0, plan = null, posed = [];
  // --- 指到、按下、选中才有的样子：照原来的写法另抄一份，写给挂了牌子的那几个 ---
  const poses = new CSSStyleSheet(), STATE = { 指到: 'hover', 按下: 'hover active', 键盘停在上面: 'focus', 选中: 'picked' }; let posesOf = null;
  function pose(list) {
    const { all } = rules(); if (posesOf !== all) {
      posesOf = all; const out = []; for (const [selector, css] of all) for (const one of splitRule(selector)) if (/:(hover|active|focus|checked)|\[aria-(pressed|selected|checked|expanded)=/.test(one.replace(/:not\([^()]*\)/g, ''))) out.push(one.replace(/:(hover|active)(?![\w-])/g, '[data-um-pose~=$1]').replace(/:focus(-visible|-within)?(?![\w-])/g, '[data-um-pose~=focus]').replace(/\[aria-(?:pressed|selected|checked|expanded)="?true"?\]|:checked/g, '[data-um-pose~=picked]') + `{${css}}`);
      poses.replaceSync(out.join('\n')); if (!document.adoptedStyleSheets.includes(poses)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, poses];
    }
    for (const [node, when] of list) for (let at = node; at && at !== document.body; at = at.parentElement) { at.dataset.umPose = [at.dataset.umPose, STATE[when]].filter(Boolean).join(' '); posed.push(at); }
  }
  const relax = () => { for (const node of posed) delete node.dataset.umPose; posed = []; };
  function clear() { plan = null; relax(); wear(null); marks.stand(null); }

  async function until(test, most, mine) { for (const end = performance.now() + most; ;) { if (mine !== turn) return false; if (test()) return true; if (performance.now() > end) return false; await pause(60); } }
  /** 画面真正出来了：该有的看得见了，图到了，打开的动作做完了。 */
  async function ready({ ready: css, gone }, mine) {
    if (!await until(() => pickAll(css).some(seen) && !(gone && pickAll(gone).some(seen)), 9000, mine)) return false; const near = node => { const r = node.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
    await until(() => document.fonts.status === 'loaded' && ![...document.images].some(one => !one.complete && seen(one) && near(one)), 3000, mine);
    await until(() => !document.getAnimations().some(one => one.playState === 'running' && Number.isFinite(one.effect?.getComputedTiming().endTime) && !one.effect.target?.closest?.('.pgr-notice-time,' + OWN)), 1500, mine); return mine === turn;
  }
  /** 阅读选项分好几页：这一页没有就挨页翻，都没有就翻回第一页。 */
  async function look(where, find, mine) {
    let found = find(); if (found.length || where !== 'options') return found; const tabs = pickAll('.so-tabs button').filter(seen);
    for (const tab of tabs) { tab.click(); await pause(280); if (mine !== turn) return []; found = find(); if (found.length) return found; } tabs[0]?.click(); await pause(280); return [];
  }
  const inside = (over, nodes) => { if (!over) return nodes; const rooms = pickAll(over).filter(seen); return nodes.filter(node => rooms.some(room => room.contains(node))); };
  /** 两种样子各量一遍，返回变了的。painted：样子变了；moved：只有大小、位置变了。 */
  function compare(over, close, mask) {
    const rooms = over ? pickAll(over).filter(seen) : [document.body], nodes = rooms.flatMap(room => [room, ...room.querySelectorAll('*')]).filter(node => node !== document.body && !node.closest(OWN + ',svg *') && seen(node)).slice(0, 2500), can = eye(true);
    let was, now; hurry(() => wear(mask)); was = measure(nodes, close); hurry(() => wear(null)); now = measure(nodes, close);
    const wrote = new Map(), painted = [], sized = [], shifted = [];
    nodes.forEach((node, i) => { const [a, b, r] = was[i], [c, d, q] = now[i], text = b === d ? '' : b + d; if (text) wrote.set(node, text); if (a !== c || text && wrote.get(node.parentElement) !== text) painted.push(node); else if (Math.abs(r[2] - q[2]) >= 1 || Math.abs(r[3] - q[3]) >= 1) sized.push(node); else if (Math.abs(r[0] - q[0]) >= 1 || Math.abs(r[1] - q[1]) >= 1) shifted.push(node); });
    const outer = list => { const all = new Set(list); return list.filter(node => { for (let at = node.parentElement; at; at = at.parentElement) if (all.has(at)) return false; return true; }); }, few = list => { const out = []; for (const node of list) { if (out.length === 60) break; if (can(node)) out.push(node); } return out; };
    const first = few(painted); return first.length ? { painted: first } : { painted: [], moved: few(outer(sized.length ? sized : shifted)) };
  }

  /** 翻到了。找好要看的地方、滚到看得见，告诉小窗口；先不换，等几个预览都好了一起换。 */
  async function arrive(where, walk) {
    clear(); const mine = turn = walk.turn, tell = found => { if (mine === turn) say({ turn: mine, ...found }); }, place = PLACES[where];
    // 电脑上筛选就摆在搜索里，没有单独的一页
    if (where === 'filter' && await until(() => pickAll('.sfd-person,.sfd-place').some(seen), 9000, mine) && !pickAll('.sfd-sheet,.sfd-filter').some(seen)) { tell({ kind: 'absent' }); return; }
    if (!await ready(place, mine)) { tell({ kind: 'trouble' }); return; }
    const { name, part, mask = [], was, now, changed } = walk, ids = walk.see[hand.matches ? 'hand' : 'pc'], put = (kind, nodes, more = {}) => {
      plan = { where, kind, nodes, name, mask, was, now, ...more }; const on = nodes.filter(node => { const r = node.getBoundingClientRect(); return r.bottom > 8 && r.right > 8 && r.top < innerHeight - 8 && r.left < innerWidth - 8; }); if (nodes.length && !on.length) nodes[0].scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); tell({ kind, many: nodes.length, when: more.when });
    };
    if (part) { const can = eye(true), found = await look(where, () => inside(place.over, pickAll(COMPONENTS[part].at)).filter(can), mine); if (mine === turn) put('part', found.slice(0, 60)); return; }
    if (!ids.length) { put(walk.phone ? 'phone' : 'apart', []); return; }
    let hits; await look(where, () => { hits = ruled(ids, eye(true)); return inside(place.over, [...hits]); }, mine); if (mine !== turn) return;
    const all = inside(place.over, [...hits]), sure = all.filter(node => !hits.when.has(node)), later = all.filter(node => hits.when.has(node)), close = new Set(all);
    if (changed) {
      if (ids.some(id => MOTION.has(id))) { put(REPLAY.includes(where) ? 'motion' : 'unmoved', []); return; }
      let found = compare(place.over, close, mask); if (found.painted.length) { put('changed', found.painted); return; }
      // 现在看不出的，把指到、按下、选中的样子摆出来再比一次
      if (later.length) { const strike = list => { relax(); pose(list.map(node => [node, hits.when.get(node)])); return compare(place.over, close, mask).painted; }, some = strike(later.slice(0, 20)), list = later.filter(one => some.some(node => one.contains(node))).slice(0, 3), again = list.length ? strike(list) : []; if (again.length) { put('posed', again, { when: hits.when.get(list[0]) }); return; } relax(); }
      if (found.moved.length) { put('moved', found.moved); return; } put(later.length ? 'later' : 'none', later, { when: hits.when.get(later[0]) }); return;
    }
    if (!sure.length && later.length) { pose(later.slice(0, 3).map(node => [node, hits.when.get(node)])); put('posed', later.slice(0, 3), { when: hits.when.get(later[0]) }); return; }
    put(sure.length ? 'same' : 'none', sure);
  }
  /** 动画的快慢要动起来才看得到：把这一页关掉再打开。 */
  async function replay(where) {
    const time = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u-hide')) || 0, click = css => pickAll(css).find(seen)?.click();
    if (where === 'filter') await turnTo('filter', true); else { click(where === 'options' ? '.sr-close' : '.sfd-close'); await pause(time + 200); await turnTo(where); } await pause(700);
  }
  /** 先原来，再现在。 */
  async function show(mine) {
    if (mine !== turn || !plan) return; const { where, kind, nodes, name, mask, was, now, when } = plan, stand = (said, step) => marks.stand({ nodes, said: `${name}：${said}`, step }), done = () => { if (mine === turn) say({ turn: mine, shown: true }); };
    const state = when ? `（${when}时）` : '', turns = kind === 'motion';
    if (['changed', 'moved', 'posed'].includes(kind) && was !== now || turns) {
      wear(mask); stand('原来' + (was ? ` ${was}` : '') + state, 'was'); if (turns) await replay(where); await pause(turns ? 200 : WAS); if (mine !== turn) return;
      wear(null); stand('现在' + (now ? ` ${now}` : '') + state, 'now'); if (turns) await replay(where); await pause(300); done(); return;
    }
    stand({ part: nodes.length ? `这一页有 ${nodes.length} 个` : '这一页没有', phone: '只管手机，电脑不变', apart: '手机单独调过，不跟着它变', same: `这一页管 ${nodes.length} 处，还没改过`, posed: `${when}时才用到，已经摆成那样`, later: `${when}时才变，这里看不出`, none: '这一页看不出变化', unmoved: '动起来才看得到，去“筛选”或“搜索”看' }[kind], 'now'); await pause(300); done();
  }
  return { arrive, show, /** 不走了，或被人碰了：框收掉，样子还回去 */ leave() { if (!turn) return; turn = 0; clear(); }, get turn() { return turn; } };
}
