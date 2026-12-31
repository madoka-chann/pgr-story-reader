// 样片“走一遍”，小窗口里的这一半：上一处、播放、下一处，和走到哪一处。预览里怎么找变了的地方、怎么换着看，在 ui-lab-stand.mjs。
// 只走这次改的那一项管到的界面，路线就是“会影响哪些界面”那份名单。几个预览都说画面出来了，才一起换、才开始计时。
import { PLACES } from './ui-lab-places.mjs';
import { SCREENS } from './ui-lab-view.mjs';

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run) => { const node = el('button', '', name); node.type = 'button'; node.onclick = run; return node; };
const STAY = 2400, PASS = 1100, LONGEST = 16000; // 看清一处要多久；没什么可看的多久就走；等多久算打不开
const SAID = {
  changed: ({ many }) => `变了 ${many} 处`, moved: ({ many }) => `${many} 处的大小或位置变了`, posed: ({ when }) => `${when}时才用到，已经摆成那样`, later: ({ when }) => `${when}时才变，这里摆不出来`, same: ({ many }) => `管 ${many} 处，还没改过`,
  part: ({ many }) => many ? `有 ${many} 个` : '没有它', none: () => '看不出变化', motion: () => '动起来才看得到：先按原来的演一遍，再按现在的', unmoved: () => '动起来才看得到，去“筛选”或“搜索”看', phone: () => '只管手机，不变', apart: () => '手机单独调过，不跟着变', absent: () => '没有单独的这一页', trouble: () => '没打开',
};
const EMPTY = new Set(['none', 'unmoved', 'phone', 'apart', 'absent', 'trouble']);

/** route(item)：这一项要走的几处；where()：现在在哪；views()：开着哪几个预览；go(place)：翻过去；tell(data)：告诉每个预览；task(item)：要告诉预览的那几样；drawn()：画一下。 */
export function openWalk({ route, where, views, go, tell, task, drawn }) {
  let item = null, on = false, playing = false, turn = 0, phase = '', got = {}, shown = new Set(), path = null, timer = 0, said = '', from = null;
  const prev = key('上一处', () => step(-1)), play = key('播放', () => playing ? pause() : start()), next = key('下一处', () => step(1)), count = el('span', 'ub-count2'), node = el('div', 'ub-walk', prev, play, next, count);
  node.role = 'group'; node.ariaLabel = '走一遍'; count.role = 'status'; prev.title = '左方向键也行'; next.title = '右方向键也行'; play.title = '空格也行';
  const stops = () => path ?? (item ? route(item) : []), // 走着的时候次序和处数不变，边走边查清的不算
     at = list => list.indexOf(where());
  function draw() {
    const list = stops(), i = at(list); prev.disabled = !list.length || i === 0 || i < 0; next.disabled = !list.length || i === list.length - 1; play.disabled = !list.length; play.textContent = playing ? '暂停' : '播放'; play.setAttribute('aria-pressed', String(playing));
    const now = !item ? '改一个设置，或选一个组件，就能一处处看它变了什么' : !list.length ? `${item.name}：哪一页都没找到` : `${item.name}：${i < 0 ? '' : `第 ${i + 1} 处，`}共 ${list.length} 处`; if (count.textContent !== now) count.textContent = now; drawn();
  }
  /** 去一处，在那里先看原来、再看现在。已经在那一处，就再看一次。 */
  function to(place) {
    if (!item) return; path = stops(); if (!path.includes(place)) path = Object.keys(PLACES).filter(one => one === place || path.includes(one)); clearTimeout(timer); turn++; on = true; phase = 'turn'; got = {}; shown = new Set(); said = `正在翻到“${PLACES[place].name}”…`; from = document.activeElement;
    go(place); timer = setTimeout(ready, LONGEST); draw();
  }
  const step = by => { const list = stops(), i = at(list), place = i < 0 ? list[0] : list[i + by]; if (place) to(place); else pause(); };
  function start() { const list = stops(), i = at(list); if (!list.length) return; playing = true; if (on && phase !== 'still') draw(); else to(!on && i >= 0 ? list[i] : list[i + 1] ?? list[0]); }
  function pause() { if (!playing) return; playing = false; if (phase === 'still') clearTimeout(timer); draw(); }
  /** 不走了，预览里的框收掉。那一项还记着，随时能接着走。 */
  function leave() { playing = false; path = null; clearTimeout(timer); if (on) { on = false; phase = ''; said = ''; turn++; tell({ walk: null }); } draw(); }
  function ready() {
    clearTimeout(timer); const all = views(), of = id => got[id] ?? { kind: 'trouble' }, groups = new Map(); for (const id of all) { const text = SAID[of(id).kind](of(id)); groups.set(text, [...groups.get(text) ?? [], SCREENS[id][0]]); }
    said = `${PLACES[where()].name}：` + [...groups].map(([text, names]) => groups.size > 1 ? `${names.join('、')}${text}` : text).join('；') + '。' + (all.length && all.every(id => of(id).kind === 'trouble') ? '先跳过它。' : '');
    // 预览里弹出的面板会把键盘接走；刚才在这边按的，还回这边，方向键才能接着用
    if (document.activeElement?.localName === 'iframe' && from?.localName !== 'iframe') { document.activeElement.blur(); if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true }); }
    phase = 'show'; timer = setTimeout(still, 9000); tell({ walk: { turn } }); if (all.every(id => shown.has(id) || of(id).kind === 'absent' || of(id).kind === 'trouble')) still(); draw();
  }
  function still() {
    clearTimeout(timer); phase = 'still'; const list = stops(), last = at(list) === list.length - 1; if (playing && last) playing = false;
    if (playing) timer = setTimeout(() => step(1), views().every(id => EMPTY.has(got[id]?.kind ?? 'trouble')) ? PASS : STAY); draw();
  }
  const same = (a, b) => a && b && a.id === b.id && a.part === b.part && String(a.ids) === String(b.ids);
  return {
    node, to, leave, pause, draw, get item() { return item; }, get on() { return on; }, get busy() { return playing || on && phase !== 'still'; }, get said() { return said; },
    /** 换成走这一项。只是换，不翻页。 */
    take(next) { const was = same(item, next); if (on) leave(); if (was) return; item = next; draw(); },
    /** 翻页时捎给预览的话。停稳以后预览自己重开了，就只翻页，不再演一遍。 */
    get task() { return on && phase === 'turn' ? { turn, ...task(item) } : undefined; },
    hear(news, view) {
      if (news.touched) { pause(); return; } if (!on || news.turn !== turn) return;
      if (news.shown) { shown.add(view); if (phase === 'show' && views().every(id => shown.has(id) || EMPTY.has(got[id]?.kind) && ['absent', 'trouble'].includes(got[id].kind) || !got[id])) still(); return; }
      if (phase !== 'turn') return; got[view] = news; if (views().every(id => got[id])) ready();
    },
    /** 空格和左右方向键。正在打字、拉滑块时不抢，别的按钮上的空格还是按那个按钮。 */
    press(event) {
      if (!item || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing || event.target.closest?.('input,textarea,select,[contenteditable=true]')) return; const space = event.key === ' ', way = { ArrowLeft: prev, ArrowRight: next }[event.key];
      if (!space && !way || space && event.target.closest?.('button,summary,a') && !node.contains(event.target)) return; event.preventDefault(); event.stopPropagation(); if (event.repeat) return; if (space) { if (!play.disabled) play.click(); } else if (!way.disabled) way.click();
    },
  };
}
