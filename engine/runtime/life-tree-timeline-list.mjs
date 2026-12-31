// The world timeline as a list, read along the trunk of the Tree of Life. One shared past, then two columns from the
// moment the second cycle splits from the first. Events that happen in both stand side by side.
import { ERAS, EVENTS, SOURCES } from './life-tree-timeline.mjs';
import { byId, eraOf } from './life-tree-timeline-facts.mjs';

export function mountList({ facts, box: view, bar, el, icon, button, state, at, onMove, go, replay, keep }) {
  const { chapters, nameOf, done, shown, told, whole, seen } = facts, boxes = new Map();
  let branch = state.branch || 1, frame = 0, ready = false, settled = null;
  function fill(event, body) {
    const known = told(event), full = whole(event), twin = event.twin && byId.get(event.twin), ask = label => button('lt-era-ask', '', () => { facts.ask(event); draw(boxes.get(event.id)); if (twin) draw(boxes.get(twin.id)); arrange(); boxes.get(event.id).box.querySelector('.lt-era-chapter').focus(); }, icon('eye', 16), label);
    body.replaceChildren(...[
      known && el('p', 'lt-era-basis', el('b', event.basis === 'text' ? '' : 'lt-guess', event.basis === 'text' ? '原文写明' : '推测')),
      el('h4', '', known ? event.title : '还没读到的一段'),
      full ? el('p', 'lt-era-text', event.text) : el('p', 'lt-era-wait', facts.waiting(event)),
      !full && ask(known ? '显示经过' : '显示这一段'),
      full && event.note && el('p', 'lt-era-note', event.note),
      facts.chapterList(event, 6, '发生于'),
      facts.mapLink(event),
      full && twin && told(twin) && button('lt-era-twin', '', () => show(twin.id), icon('swap', 16), `${twin.era === 'first' ? '一周目' : '二周目'}的同一件事`),
      full && event.back && button('lt-era-twin', '', () => show('fork'), icon('back', 16), '时间回到岔路口'),
      full && event.back && replay && button('lt-era-twin lt-era-replay', '', replay, icon('play', 16), '看时间倒流'),
    ].filter(Boolean));
  }
  function cover(event) {
    const node = chapters(event.now).find(entry => shown(event) || done(entry));
    if (!node) return null;
    const img = facts.picture(node, true);
    const box = button('lt-era-cover', `${nameOf(node)}，在目录里查看`, () => go(node), img);
    box.tabIndex = -1;
    return box;
  }
  function item(event, place) {
    const box = el('article', `lt-era-item${event.mark ? ' lt-era-mark' : ''}`);
    box.dataset.event = event.id; box.tabIndex = -1; boxes.set(event.id, { box, event, place });
    return box;
  }
  // Along the trunk the words stand on one side and the date with the chapter's picture on the other.
  function draw({ box, event, place }) {
    box.hidden = !seen(event);
    if (box.hidden) { box.replaceChildren(); return; }
    const body = el('div', 'lt-era-card'), when = told(event) && el('p', 'lt-era-when', event.when), art = cover(event);
    box.replaceChildren(...(place === 'trunk' ? [el('div', 'lt-era-side', when, art), body] : [when, art, body].filter(Boolean)));
    fill(event, body);
  }
  const head = era => {
    const span = el('span', '', era.span), lead = el('p', '', era.lead);
    const box = el('header', 'lt-era-head', el('h3', '', era.name), span, lead);
    leads.push([era, span, lead]);
    return box;
  };
  const leads = [], of = id => EVENTS.filter(event => event.era === id), sections = [];
  const section = (era, ...body) => { const box = el('section', 'lt-era-section', ...body); box.dataset.era = era.id; sections.push([era, box]); return box; };

  // Both branches in rows: whatever happens only once is stacked between the moments they share.
  function branches() {
    const [first, second] = ['first', 'second'].map(of), rows = [];
    const cell = (events, side) => { const box = el('div', 'lt-era-cell', ...events.map(event => item(event, 'branch'))); box.dataset.branch = side; return box; };
    let i = 0, j = 0;
    while (i < first.length || j < second.length) {
      const a = [], b = [];
      while (i < first.length && !first[i].twin) a.push(first[i++]);
      while (j < second.length && !second[j].twin) b.push(second[j++]);
      if (a.length || b.length) rows.push(el('div', 'lt-era-row', cell(a, 1), cell(b, 2)));
      if (i < first.length || j < second.length) rows.push(el('div', 'lt-era-row lt-era-both', cell(first.slice(i, ++i), 1), cell(second.slice(j, ++j), 2)));
    }
    return rows;
  }
  const [one, two] = ['first', 'second'].map(id => ERAS.find(era => era.id === id));
  const tabs = el('div', 'lt-era-tabs', ...[1, 2].map(id => { const b = button('', '', () => setBranch(id), id === 1 ? '一周目' : '二周目'); b.dataset.branch = id; return b; }));
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '选择分支');
  const fork = el('div', 'lt-era-fork');
  fork.innerHTML = '<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path class="lt-one" d="M50 0C50 26 25 14 25 40"/><path class="lt-two" d="M50 0C50 26 75 14 75 40"/></svg>';
  const pair = section(one, fork, tabs, el('div', 'lt-era-row lt-era-heads', ...[one, two].map((era, i) => { const box = el('div', 'lt-era-cell', head(era)); box.dataset.branch = i + 1; return box; })), ...branches());
  const intro = el('p', 'lt-era-intro', '按故事里的时间排列剧情，没读到的只写段数。“原文写明”指日期或间隔出自文中，“推测”指只能由前后文推出。');
  const page = el('div', 'lt-era-page', intro,
    ...ERAS.filter(era => !era.branch).slice(0, 7).map(era => section(era, head(era), ...of(era.id).map(event => item(event, 'trunk')))),
    pair,
    ...['beyond', 'days'].map(id => { const era = ERAS.find(entry => entry.id === id); return section(era, head(era), el('div', 'lt-era-grid', ...of(id).map(event => item(event, 'grid')))); }),
    el('footer', 'lt-era-foot', el('p', '', '分支与年份参考了玩家整理的世界线，原文与它不同时以原文为准，并在条目里注明。整理结果并非官方设定。'),
      el('p', '', ...SOURCES.map(source => { const a = el('a', '', source.name); a.href = source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }))));

  // --- Index ---
  const index = el('nav', 'lt-era-index', ...ERAS.map(era => { const b = button('', '', () => { if (era.branch) setBranch(era.branch); jump(era.id); }, el('b', '', era.name), el('small', '', era.span)); b.dataset.era = era.id; return b; }));
  index.setAttribute('aria-label', '时代');
  const scroller = el('div', 'lt-era-scroll', page); scroller.tabIndex = 0; scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', '世界年表');
  sections.sort(([a], [b]) => ERAS.indexOf(a) - ERAS.indexOf(b));
  view.append(index, scroller);

  // Whatever is unread and stands together is one line: how much there is, and nothing else about it.
  function gather(events, last) {
    let count = 0;
    const close = () => { if (count) last.after(el('p', 'lt-era-gap', count === EVENTS.length ? '还没有读完的章节。读完一章，它发生的时间就会出现在这里。' : `还有 ${count} 段没读到`)); count = 0; };
    for (const event of events) if (seen(event)) { close(); last = boxes.get(event.id).box; } else count++;
    close();
  }
  function arrange() {
    for (const line of page.querySelectorAll('.lt-era-gap')) line.remove();
    // The span and the lead sum up a whole age, so they wait for its last event.
    for (const [era, ...lines] of leads) for (const line of lines) line.hidden = !told(of(era.id).at(-1));
    for (const [era, box] of sections) box.hidden = !(era === one ? [...of('first'), ...of('second')] : of(era.id)).some(seen);
    for (const row of pair.querySelectorAll('.lt-era-row:not(.lt-era-heads)')) row.hidden = !row.querySelector('.lt-era-item:not([hidden])');
    for (const b of index.children) b.hidden = !of(b.dataset.era).some(seen);
    if (pair.hidden) return gather(EVENTS, intro);
    const fork = EVENTS.findIndex(event => event.era === 'first'), rest = EVENTS.findIndex(event => event.era === 'beyond');
    gather(EVENTS.slice(0, fork), intro); gather(EVENTS.slice(rest), pair);
    pair.querySelectorAll('.lt-era-head').forEach((box, i) => gather(of(i ? 'second' : 'first'), box));
  }
  function refresh() {
    boxes.forEach(draw); arrange();
  }
  function setBranch(id) {
    branch = state.branch = id; view.dataset.branch = id;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(Number(b.dataset.branch) === id));
    measure();
  }
  const top = box => box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const scrollTo = (y, smooth) => scroller.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'instant' });
  function jump(id) { const box = sections.find(([era]) => era.id === id || (id === 'second' && era === one))[1]; scrollTo(top(box) - bar.offsetHeight - index_(), Math.abs(top(box) - scroller.scrollTop) < 4000); }
  // Where the reader is: the event that starts nearest to the bar and how far down it stands. Cards grow and appear as chapters are
  // read, so a scroll position alone would lead somewhere else. Until the page is scrolled it is the event it was opened at.
  const start = () => bar.offsetHeight + index_() + 40;
  function place() {
    const edge = start(), from = scroller.getBoundingClientRect().top, far = entry => Math.abs(entry.at - edge), offset = id => boxes.get(id).box.getBoundingClientRect();
    if (settled && Math.abs(scroller.scrollTop - settled.y) < 2 && offset(settled.id).height) return { id: settled.id, at: offset(settled.id).top - from };
    return [...boxes.keys()].map(id => ({ id, box: offset(id) })).filter(entry => entry.box.height).map(({ id, box }) => ({ id, at: box.top - from })).reduce((near, entry) => near && far(near) <= far(entry) ? near : entry, null);
  }
  function settle(id, at) { scrollTo(top(boxes.get(id).box) - at); settled = { id, y: scroller.scrollTop }; }
  function restore(kept) {
    const visible = id => boxes.get(id).box.getClientRects().length, { branch: side } = kept && facts.seen(byId.get(kept.id)) ? eraOf(byId.get(kept.id)) : {};
    // A phone shows one side of the fork at a time.
    if (side && !visible(kept.id)) setBranch(side);
    const found = EVENTS.slice(0, EVENTS.findIndex(event => event.id === kept?.id) + 1).findLast(event => visible(event.id));
    if (found) settle(found.id, found.id !== kept.id ? start() : kept.at ?? opening(found)); else scrollTo(0);
  }
  // Without a place to return to, the page opens at the last chapter of the reading order that has been read.
  function latest() {
    const event = facts.latest(); if (!event) return null;
    if (eraOf(event).branch) setBranch(eraOf(event).branch);
    return { id: event.id };
  }
  // The name of its age stays whole when an event is the first thing told there.
  function opening(event) {
    const { box } = boxes.get(event.id);
    return start() + (!eraOf(event).branch && of(event.era).find(seen) === event ? top(box) - top(box.closest('.lt-era-section')) - 40 : 0);
  }
  const index_ = () => (getComputedStyle(index).flexDirection === 'row' ? index.offsetHeight : 0) + 8;
  function show(id) {
    const entry = boxes.get(id); if (!entry) return;
    const era = ERAS.find(item_ => item_.id === entry.event.era); if (era.branch) setBranch(era.branch);
    const before = boxes.get(facts.pointed); facts.point(id);
    if (before) draw(before);
    draw(entry); arrange();
    settle(id, start());
    entry.box.focus({ preventScroll: true });
    entry.box.classList.remove('lt-era-found'); void entry.box.offsetWidth; entry.box.classList.add('lt-era-found');
  }
  // The stage behind follows the page: down the page is up the tree, and every age has its own light.
  function measure() {
    frame = 0;
    const line = scroller.clientHeight * .45, present = sections.filter(([, box]) => !box.hidden), now = (present.filter(([, box]) => box.getBoundingClientRect().top - scroller.getBoundingClientRect().top < line).pop() || present[0])?.[0] || ERAS[0];
    const era = now === one && branch === 2 ? two : now;
    if (ready) keep(place());
    onMove(scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight), era);
    for (const b of index.children) {
      const on = b.dataset.era === era.id;
      if (on === b.hasAttribute('aria-current')) continue;
      if (on) { b.setAttribute('aria-current', 'true'); if (index.scrollWidth > index.clientWidth) index.scrollTo({ left: b.offsetLeft - index.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' }); } else b.removeAttribute('aria-current');
    }
  }
  scroller.addEventListener('scroll', () => { frame ||= requestAnimationFrame(measure); }, { passive: true });
  refresh(); setBranch(branch); restore(at || latest()); ready = true; measure();
  return { show, at: place, refresh(kept) { refresh(); restore(kept); }, focus: () => scroller.focus({ preventScroll: true }), dispose() { cancelAnimationFrame(frame); } };
}
