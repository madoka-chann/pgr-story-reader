// The world timeline: its bar, the search, and the four styles a reader can look at it in. Every style gets the same
// facts and the same place, so a change of style stays at the same event. Data: life-tree-timeline.mjs.
import { EVENTS } from './life-tree-timeline.mjs';
import { eraOf, everythingShown, factsOf, namesOf } from './life-tree-timeline-facts.mjs';
import { mountDial } from './life-tree-timeline-dial.mjs';
import { mountRulers } from './life-tree-timeline-rulers.mjs';
import { mountSheet } from './life-tree-timeline-sheet.mjs';
import { mountList } from './life-tree-timeline-list.mjs';

const STYLE = 'pgr-timeline-style';
// The first one is for whoever has not chosen.
const STYLES = [
  { id: 'dial', name: '拨到那一刻', note: '一次看一件事，左右拨', mount: mountDial },
  { id: 'rulers', name: '两把尺', note: '读的顺序对着故事时间', mount: mountRulers },
  { id: 'sheet', name: '一页年历', note: '全部摊在一张纸上', mount: mountSheet },
  { id: 'list', name: '列表', note: '从头到尾往下读', mount: mountList },
];
const chosen = () => { let id = null; try { id = localStorage.getItem(STYLE); } catch { /* the first one */ } return STYLES.find(style => style.id === id) || STYLES[0]; };

// The events a chapter takes place in (`now`) or looks back on. The times of an unread chapter give the story away, so
// it only has one way into the timeline.
export const timelineOf = node => {
  const own = namesOf(node), has = list => list.some(ref => own.includes(ref));
  const events = EVENTS.filter(event => has(event.now) || has(event.from)).map(event => ({ id: event.id, when: event.when, now: has(event.now) })).sort((a, b) => b.now - a.now);
  return node.stats.complete || everythingShown() ? events : events.slice(0, 1).map(event => ({ ...event, when: '读完后显示时间' }));
};

export function mountTimeline(options) {
  const { root, el, icon, button, state, focus, close } = options;
  let style = chosen(), view = null, finder = null;
  // The place is kept while the reader moves, because the page around the timeline can go at any time.
  const keep = at => { if (at) state.eraAt = at; }, leave = run => run && (node => { keep(view.at()); run(node); });
  const enter = leave(options.enter), go = leave(options.go), facts = factsOf({ ...options, enter, go });

  // --- Bar ---
  const back = button('', '返回目录', close); window.PGRNativeStageDetail.backKey(back);
  const picks = STYLES.map(entry => { const b = button('lt-era-style', '', event => setStyle(entry, event.detail > 0), el('span', '', entry.name), el('small', '', entry.note)); b.dataset.style = entry.id; b.title = entry.note; return b; });
  const styles = el('div', 'lt-era-styles', ...picks); styles.id = 'lt-era-styles'; styles.setAttribute('role', 'group'); styles.setAttribute('aria-label', '年表的样式');
  // Where the bar has no room for all four, they open from one button.
  const styled = el('b'), opener = button('lt-era-styles-open', '', () => openStyles(), el('span', '', el('small', '', '世界年表'), styled), icon('next', 14)); opener.setAttribute('aria-controls', styles.id);
  function openStyles(on = !styles.hasAttribute('data-open')) { styles.toggleAttribute('data-open', on); opener.setAttribute('aria-expanded', String(on)); if (on) picks[STYLES.indexOf(style)].focus({ preventScroll: true }); }
  const all = button('lt-tool lt-era-all', '', () => { const at = view.at(); facts.showEverything(!facts.open); label(); view.refresh(at); }, icon('eye'), el('span', 'lt-era-words', el('b'), el('small', '', '会看到全部剧透')));
  function label() {
    all.setAttribute('aria-pressed', String(facts.open)); all.querySelector('b').textContent = facts.open ? '隐藏未读内容' : '显示未读内容'; all.querySelector('small').hidden = facts.open;
    styled.textContent = style.name; opener.setAttribute('aria-label', `年表样式：${style.name}`); for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.style === style.id));
  }
  // Finding an event by what is remembered of it. Only what the page already shows is searched. The directory's own
  // search box is the pattern.
  const search = button('lt-tool lt-search-open', '在年表里找一件事', () => toggleSearch(), icon('search')); search.setAttribute('aria-expanded', 'false');
  function toggleSearch(on = !finder) {
    search.setAttribute('aria-expanded', String(on)); finder?.remove(); finder = null;
    if (!on) return;
    const { told, whole, sources, nameOf } = facts, input = el('input'), results = el('div', 'lt-results'); input.type = 'search'; input.placeholder = '人物、地点或章节'; input.setAttribute('aria-label', '在年表里找一件事');
    input.oninput = () => {
      const q = input.value.trim().toLowerCase(), has = value => value.toLowerCase().includes(q);
      const rank = event => has(event.title) ? 0 : whole(event) && has(event.text) ? 1 : has(event.when) || sources(event).some(node => has(nameOf(node))) ? 2 : 3;
      const found = q ? EVENTS.filter(told).map(event => [rank(event), event]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]) : [];
      results.replaceChildren(...found.map(([, event]) => button('lt-result', '', () => { toggleSearch(false); view.show(event.id); }, el('span', '', event.title), el('small', '', eraOf(event).name))));
      const words = [!q ? '输入记得的人物、地点或章节。' : !found.length && `没有找到“${input.value.trim()}”。`, !facts.open && '只找已经读到的。要找全部，先点“显示未读内容”。'].filter(Boolean).join('');
      if (words) results.append(el('p', '', words));
    };
    // 输入法选字的回车不算；Safari 这时 isComposing 已经是 false，只能看 229。
    input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); results.querySelector('button')?.click(); } };
    finder = el('div', 'lt-search', input, results); finder.setAttribute('role', 'search');
    layer.append(finder); input.oninput(); input.focus();
  }

  const live = el('p', 'lt-live'); live.setAttribute('aria-live', 'polite');
  const bar = el('header', 'lt-era-bar', back, el('h2', '', '世界年表'), opener, styles, search, all), layer = el('div', 'lt-era', bar, live);
  root.append(layer);

  // --- The style in use ---
  function mount(at) {
    const box = el('div', `lt-era-view lt-era-${style.id}`); layer.dataset.style = style.id; delete layer.dataset.lane;
    bar.after(box); label();
    view = { box, ...style.mount({ ...options, enter, go, facts, box, layer, bar, at, keep, say: text => { if (live.textContent !== text) live.textContent = text; } }) };
  }
  function unmount() { view.dispose(); view.box.remove(); }
  function setStyle(next, byHand) {
    openStyles(false); const at = view.at();
    if (next !== style) { keep(at); unmount(); style = next; try { localStorage.setItem(STYLE, style.id); } catch { /* the choice lasts for this visit */ } mount(at && { id: at.id }); }
    // Keys go on trying the styles. A finger or a pointer is done choosing.
    if (byHand) view.focus(); else (opener.checkVisibility() ? opener : picks[STYLES.indexOf(style)]).focus({ preventScroll: true });
  }

  layer.addEventListener('keydown', event => {
    const open = styles.hasAttribute('data-open');
    if (event.key === 'Escape' && (finder || open)) { event.preventDefault(); event.stopPropagation(); if (open) { openStyles(false); opener.focus(); } else { toggleSearch(false); search.focus(); } return; }
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('.lt-search')) return;
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key], i = picks.indexOf(event.target);
    if (open) { if (by && i >= 0) { event.preventDefault(); event.stopPropagation(); picks[(i + by + picks.length) % picks.length].focus(); } return; }
    if (view.keys?.(event)) { event.preventDefault(); event.stopPropagation(); }
  });
  layer.addEventListener('pointerdown', event => {
    if (finder && !finder.contains(event.target) && !search.contains(event.target)) toggleSearch(false);
    if (!styles.contains(event.target) && !opener.contains(event.target)) openStyles(false);
  });

  openStyles(false); facts.point(focus); mount(focus ? { id: focus } : state.eraAt);
  if (focus) view.show(focus); else view.focus();
  return { show: id => { if (id) view.show(id); }, dispose() { keep(view.at()); unmount(); layer.remove(); } };
}
