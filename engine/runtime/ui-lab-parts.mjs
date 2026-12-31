// 样片：小窗口里的“组件”（用户 2026-12-24 要求）：等你看的新组件、已有的组件、各用在哪里。摆出来的那一页是 ui-lab-gallery.mjs，装在这里；这一半管记着查到了什么、点了以后做什么。
// 能单独拿成一个窗口（ui-lab-view.mjs 的 ?view=parts）：那边只摆，找到什么、点了做什么还都在这里，用频道说话。
// 用在哪里是预览真翻到了才找的（ui-lab-uses.mjs），按哪一套、哪种屏幕、哪一页记着；网站换过样式就从头找。
import { COMPONENTS, adopt } from './ui-lab-components.mjs';
import { EVERY } from './ui-lab-places.mjs';
import { SCREENS, air, homeOf } from './ui-lab-view.mjs';

const KEPT = 'pgr-ui-lab-uses', KIND = 'pgr-ui-lab-parts', el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
export function openParts({ lab, jump, took, takeOut, changed }) {
  let kept = { of: '', uses: {}, looks: {}, sheets: [] }, kind = 'tall', frame = null, ready = false, away = false, asked = false, told = '', word = {}, wanted = '', site = ''; try { const own = JSON.parse(localStorage.getItem(KEPT)); if (own?.uses && own.looks && own.sheets) kept = own; if (sessionStorage.getItem(KIND) === 'pc') kind = 'pc'; } catch { /* 头一次 */ }
  const save = () => { try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch { /* 这次记着就行 */ } }, at = view => kept.uses[lab.chosen + '-' + view] ?? {};
  const keys = [['tall', '手机'], ['pc', '电脑']].map(([id, name]) => { const node = el('button', '', name); node.type = 'button'; node.onclick = () => turn(id); node.dataset.kind = id; return node; }), stage = el('div', 'ub-gallery'), carry = el('button', 'ub-carry', '拿出去'), row = el('div', 'ul-row', ...keys, carry), node = el('section', 'ub-parts', row, stage); node.ariaLabel = '组件'; row.role = 'group'; row.ariaLabel = '看哪种屏幕上的';
  carry.type = 'button'; carry.onclick = () => { if (away) air.postMessage({ to: 'parts', close: true }); else takeOut(); };
  function turn(id) { if (kind === id) return; kind = id; try { sessionStorage.setItem(KIND, id); } catch { /* 这次记着就行 */ } drop(); draw(); changed(); }
  const post = what => { if (!ready) return; if (away) air.postMessage({ to: 'parts', gallery: what }); else frame.contentWindow?.postMessage({ gallery: what }, homeOf('parts')); }, live = () => away || node.checkVisibility(); function drop() { frame?.remove(); frame = null; asked = false; ready = false; told = ''; }
  const fresh = () => lab.news?.parts ?? [], waits = () => fresh().filter(one => !one.say).length;
  function listOf() {
    const known = at(kind), places = Object.entries(EVERY), blank = places.filter(([id]) => !known[id]).map(([, { name }]) => name), usesOf = id => places.flatMap(([place, { name }]) => (known[place]?.uses[id] ?? []).map((use, nth) => ({ ...use, place, part: id, nth, page: name })));
    const own = one => ({ ...one, bare: one.id, id: 'ui-' + one.id, uses: usesOf('ui-' + one.id), blank }), news = fresh().map(own);
    return { wait: news.filter(one => one.say !== 'yes'), have: [...news.filter(one => one.say === 'yes'), ...Object.entries(COMPONENTS).filter(([, one]) => !one.own).map(([id, { name }]) => ({ id, name, look: kept.looks[kind]?.[id], uses: usesOf(id), blank }))], stray: places.flatMap(([place, { name }]) => (known[place]?.stray ?? []).map(one => ({ ...one, place, page: name }))), sheets: kept.sheets, blank, keeps: Boolean(lab.news?.keeps), scouting: blank.length ? '正在一页页找' : '' };
  }
  /** 装着的那一页真有那么宽（手机 390，电脑 1280），样式才对；只露出放得下的那一栏。 */
  function size() { if (away || !frame || !node.checkVisibility()) return; const wide = stage.clientWidth, [, w] = SCREENS[kind], room = kind === 'pc' ? Math.min(wide, 640) : Math.min(wide, w), high = Math.max(420, innerHeight - Math.max(60, stage.getBoundingClientRect().top + (scrollY || 0)) - 14); stage.style.height = high + 'px'; frame.style.width = Math.max(room, w) + 'px'; frame.style.height = Math.max(high, kind === 'pc' ? 560 : 420) + 'px'; post({ room }); }
  function draw() {
    adopt(fresh()); for (const one of keys) one.setAttribute('aria-pressed', String(one.dataset.kind === kind)); if (!live()) return;
    if (site !== (lab.news?.fresh?.site ?? '')) { site = lab.news?.fresh?.site ?? ''; drop(); }
    if (away) { if (!asked) { asked = true; air.postMessage({ to: 'parts', kind }); } } else if (!frame) { frame = el('iframe'); frame.title = '组件'; frame.src = homeOf('parts') + '/__lab/gallery'; stage.replaceChildren(frame); size(); return; }
    const list = listOf(), now = JSON.stringify(list); if (ready && now !== told) { told = now; post({ list }); } if (ready && wanted) { post({ open: wanted }); wanted = ''; }
  }
  async function say(id, verdict) {
    const name = fresh().find(one => one.id === id)?.name ?? id, r = await fetch('/__lab/parts', { method: 'POST', body: JSON.stringify({ id, say: verdict }) }).then(r => r.ok ? r.json() : null, () => null);
    word = !r ? { said: '没记下来，再点一次试试。' } : r.faults.length ? { said: '还不能用：' + r.faults[0] } : verdict ? { said: verdict === 'yes' ? `“${name}”算正式组件了。` : `“${name}”不要了。`, undo: id } : { said: '撤销了。' }; post(word); clearTimeout(say.off); say.off = setTimeout(() => { word = {}; post({ said: '' }); }, 12000);
  }
  function hear(now) {
    if (now.kind) turn(now.kind); if (now.ready) { ready = true; told = ''; size(); draw(); if (word.said) post(word); } if (now.go) jump(now.go); if (now.took) took(); if ('say' in now) say(now.id, now.say);
  }
  addEventListener('message', ({ data, origin, source }) => { if (data?.gallery && frame && origin === homeOf('parts') && source === frame.contentWindow) hear(data.gallery); });
  return {
    node, draw, size, waits, hear,
    /** 单独的窗口开了、关了。开着时这里只留“放回来” */
    away(on) { drop(); away = on; carry.textContent = on ? '放回来' : '拿出去'; for (const one of keys) one.hidden = on; stage.hidden = on; draw(); },
    /** 预览翻到一页，找到的都送来了 */
    learn({ where, sys, uses, looks, stray, sheets }, view) { if (!uses) return; for (const text of sheets ?? []) if (!kept.sheets.includes(text)) kept.sheets.push(text); (kept.uses[sys + '-' + view] ??= {})[where] = { uses, stray }; const had = kept.looks[view] ??= {}, order = Object.keys(EVERY); for (const [id, look] of Object.entries(looks)) if (!had[id] || order.indexOf(look.place) <= order.indexOf(had[id].place)) had[id] = look; /* 样子用排在最前那一页上的 */ save(); draw(); },
    knows: (view, place) => Boolean(at(view)[place]),
    get views() { return live() ? [kind] : []; },
    /** 网站换过样式，以前找的不算了 */
    reset(of) { if (kept.of === of) return; kept = { of, uses: {}, looks: {}, sheets: [] }; draw(); },
    open(id) { wanted = id; draw(); },
  };
}
