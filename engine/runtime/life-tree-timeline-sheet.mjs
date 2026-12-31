// The world timeline as one sheet: the whole history is a page of cells, and every chapter read lights a few of them.
import { ERAS, EVENTS } from './life-tree-timeline.mjs';
import { branchOf, byId, eraOf } from './life-tree-timeline-facts.mjs';
import { faceOf } from './life-tree-people.mjs';

// Names of a squad and the reader's own part are in nearly every chapter and tell nobody apart.
const PLAIN = /小队|指挥官|众人|成员|施工中|^$/, FEW = 12;
const tint = era => era.light.map(value => Math.round(value * 255)).join(' ');

export function mountSheet({ facts, box: view, el, icon, button, state, at: opened, onMove, go, replay, keep, say, imageUrl }) {
  const { told, whole, seen } = facts, phone = matchMedia('(max-width:760px)');
  let person = null, chosen = null, cells = new Map(), shape = 0, cast = [], crowd = null;
  const paper = el('div', 'lts-paper'), scroll = el('div', 'lts-scroll', paper), names = el('div', 'lts-names'), count = el('p', 'lts-count'), everyone = button('lts-everyone', '', () => openCrowd()), people = el('div', 'lts-people', names, everyone, count), side = el('aside', 'lts-side');
  scroll.setAttribute('role', 'group'); scroll.setAttribute('aria-label', '一页年历，左右方向键在亮着的格子之间走'); names.setAttribute('role', 'group'); names.setAttribute('aria-label', '按人看：亮起有这个人出场的章节'); side.setAttribute('aria-label', '这件事的经过');
  view.append(people, scroll, side);
  const empty = facts.beginning('读完一章，这张纸上就会亮起第一格。');

  // Who is in the chapters that take place at that moment, as far as they have been read.
  const castOf = facts.castOf;
  const lit = event => !person || castOf(event).has(person), walk = () => EVENTS.filter(event => cells.has(event.id) && lit(event));
  const great = event => event.mark && told(event), unfolded = () => side.classList.contains('lts-open');

  // --- The sheet ---
  // The whole history in order, with the name of an age before its first event. Whatever is unread in between is one
  // cell of fog, however much it is.
  function run() {
    const list = []; let fog = 0, era = null;
    const shut = () => { if (fog) list.push({ fog }); fog = 0; };
    for (const event of EVENTS) {
      if (!seen(event)) { fog++; continue; }
      shut(); if (told(event) && event.era !== era) { era = event.era; list.push({ era: eraOf(event) }); }
      list.push({ event });
    }
    shut();
    return list;
  }
  function cell(event) {
    const node = facts.chapterOf(event), box = button(`lts-cell${great(event) ? ' lts-big' : ''}${node ? '' : ' lts-plain'}`, facts.aloud(event), () => { if (person && !lit(event)) { person = null; row(); } choose(event, true, true); },
      node && facts.picture(node), el('span', '', told(event) ? event.title : '还没读到'));
    box.dataset.event = event.id; box.dataset.lane = branchOf(event); box.tabIndex = -1; box.style.setProperty('--tint', tint(eraOf(event))); if (told(event)) { box.title = event.title; box.append(el('small', '', event.when)); }
    cells.set(event.id, box); return box;
  }
  // Posters in a grid, an age across the whole width before its first one. The stylesheet sizes them.
  function lay() {
    cells = new Map(); paper.replaceChildren(...run().map(spot => {
      if (spot.event) return cell(spot.event);
      if (spot.fog) { const box = el('i', 'lts-fog'); box.title = `这里还有 ${spot.fog} 段没读到`; return box; }
      const box = el('h3', 'lts-era', spot.era.name); box.style.setProperty('--tint', tint(spot.era)); if (spot.era.branch) box.dataset.lane = spot.era.branch; return box;
    }));
    dim(); if (chosen) mark();
  }
  function build(id) {
    const held = view.contains(document.activeElement), lights = EVENTS.filter(seen), open = unfolded(); view.classList.toggle('lts-fresh', !lights.length); empty.remove(); chosen = null;
    if (!lights.length) { view.append(empty); onMove(0, ERAS[0]); return; }
    // Counted by what lights up on the page, so the number beside a name is what a press shows.
    const parts = new Map(); for (const event of lights) for (const name of castOf(event)) if (!PLAIN.test(name)) parts.set(name, (parts.get(name) || 0) + 1);
    cast = [...parts].sort((a, b) => b[1] - a[1]); if (!parts.has(person)) person = null; openCrowd(false);
    people.hidden = !cast.length; everyone.replaceChildren('全部人物 ', el('b', '', String(cast.length))); row();
    count.replaceChildren('已经拼起 ', el('b', '', String(lights.filter(told).length)), ` 件${lights.length < EVENTS.length ? '，还有没读到的' : ''}`);
    lay(); choose(EVENTS.slice(0, EVENTS.indexOf(byId.get(id)) + 1).findLast(seen) || facts.latest() || lights[0], !phone.matches || open, held);
  }

  // --- People ---
  // The row holds those seen most, and whoever is picked. Everybody is one press further.
  function row() {
    const top = cast.slice(0, FEW).map(([name]) => name); if (person && !top.includes(person)) top.unshift(person);
    const now = [...names.querySelectorAll('button')].map(b => b.dataset.person); if (now.join() === top.join()) { dim(); return; }
    const held = names.contains(document.activeElement);
    names.replaceChildren(el('b', '', '按人看'), ...top.map(name => { const b = button('', '', () => filter(person === name ? null : name), siteText(name)); b.dataset.person = name; b.title = `亮起有${siteText(name)}出场的章节`; return b; })); names.scrollLeft = 0; dim();
    if (held) (names.querySelector('[aria-pressed=true]') || names.querySelector('button'))?.focus({ preventScroll: true });
  }
  function openCrowd(on = !crowd) {
    everyone.setAttribute('aria-expanded', String(on)); const held = crowd?.contains(document.activeElement); crowd?.remove(); crowd = null; view.classList.toggle('lts-picking', on);
    if (!on) { if (held) everyone.focus({ preventScroll: true }); return; }
    const one = ([name, many]) => {
      const { face } = faceOf(name, imageUrl), word = siteText(name), img = face && el('img'); if (img) { img.alt = ''; img.loading = 'lazy'; img.src = face; }
      const b = button('lts-one', `${word}，${many} 件`, () => { openCrowd(false); filter(person === name ? null : name); }, el('span', 'lts-face', img || word[0]), el('b', '', word), el('small', '', `${many} 件`)); b.dataset.person = name; b.setAttribute('aria-pressed', String(person === name)); return b;
    };
    const faced = ([name]) => Boolean(faceOf(name, imageUrl).face);
    crowd = el('section', 'lts-crowd', el('header', '', el('h3', '', '按人看'), person && button('lts-nobody', '', () => { openCrowd(false); filter(null); }, '看所有人'), button('lts-step', '收起全部人物', () => openCrowd(false), icon('close', 20))),
      el('div', 'lts-ones', ...[...cast.filter(faced), ...cast.filter(entry => !faced(entry))].map(one)));
    crowd.setAttribute('aria-label', '全部人物，点一个，亮起有这个人出场的章节'); view.append(crowd); (crowd.querySelector('[aria-pressed=true]') || crowd.querySelector('.lts-one')).focus({ preventScroll: phone.matches });
  }

  // --- One event ---
  function dim() { for (const [id, box] of cells) box.classList.toggle('lts-off', !lit(byId.get(id))); for (const b of names.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.person === person)); }
  function filter(name) {
    person = name; row(); if (lit(chosen)) { fill(chosen); return; }
    const at = EVENTS.indexOf(chosen), far = event => Math.abs(EVENTS.indexOf(event) - at), near = walk().sort((a, b) => far(a) - far(b))[0]; if (near) choose(near, unfolded());
  }
  function step(by, focus) { const list = walk(), next = list[Math.max(0, Math.min(list.length - 1, list.indexOf(chosen) + by))]; if (next) choose(next, unfolded(), focus); }
  function mark() {
    for (const [id, box] of cells) { const on = id === chosen.id; box.classList.toggle('lts-on', on); box.classList.toggle('lts-twin', told(chosen) && chosen.twin === id); box.tabIndex = on ? 0 : -1; if (on) box.setAttribute('aria-current', 'true'); else box.removeAttribute('aria-current'); }
  }
  // The cell in view: above the words when they are open, else in the middle.
  function reveal(smooth) { if (paper.offsetHeight <= scroll.clientHeight) return; const box = cells.get(chosen.id); scroll.scrollTo({ top: box.offsetTop - scroll.clientHeight * (unfolded() ? .16 : .45), behavior: smooth ? 'smooth' : 'instant' }); }
  function choose(event, open, focus) {
    const same = chosen !== null; chosen = event; if (branchOf(event)) state.branch = branchOf(event);
    mark(); fill(event); view.dataset.lane = branchOf(event); side.classList.toggle('lts-open', open); view.classList.toggle('lts-reading', open);
    if (focus) cells.get(event.id).focus({ preventScroll: true });
    reveal(same);
    keep({ id: event.id }); onMove(EVENTS.indexOf(event) / EVENTS.length, eraOf(event)); say(facts.aloud(event));
  }
  function fill(event) {
    const heard = told(event), full = whole(event), node = facts.chapterOf(event), read = facts.readIn(event), list = walk(), i = list.indexOf(event);
    const art = node && button('lt-era-art', `${facts.nameOf(node)}，在目录里查看`, () => go(node), el('span', '', facts.picture(node)));
    // A step keeps the finger and the key on its button.
    const stepper = (by, label, name) => { const b = button('lts-step', label, () => { step(by); side.querySelector(`[data-by="${by}"]:not(:disabled)`)?.focus({ preventScroll: true }); }, icon(name, 20)); b.dataset.by = by; b.disabled = by < 0 ? i <= 0 : i >= list.length - 1; return b; };
    const body = el('div', 'lts-body', art, el('p', 'lts-when', ...heard ? facts.dated(event) : ['还没读到的一刻']),
      heard && el('p', 'lt-era-meta', el('span', '', eraOf(event).name), read && el('span', '', `你在${facts.placeOf(read)}读到`), event.basis !== 'text' && el('span', 'lt-era-unsure', '时间是推测的')),
      heard && el('h3', '', event.title), el('p', 'lts-text', full ? event.text : facts.waiting(event)),
      !full && button('lt-era-ask', '', () => { facts.ask(event); build(event.id); }, icon('eye', 16), heard ? '显示经过' : '显示这一刻'), full && event.note && el('p', 'lt-era-remark', event.note), facts.chapterList(event, 4), facts.mapLink(event),
      full && event.twin && told(byId.get(event.twin)) && button('lt-era-twin', '', () => show(event.twin), icon('swap', 16), `${branchOf(event) === 1 ? '二周目' : '一周目'}的同一件事`),
      full && event.back && button('lt-era-twin', '', () => show('fork'), icon('back', 16), '时间回到岔路口'),
      full && event.back && replay && button('lt-era-twin', '', replay, icon('play', 16), '看时间倒流'));
    side.replaceChildren(el('div', 'lts-top', stepper(-1, '前一件', 'prev'), el('span', '', person ? `有${siteText(person)}的第 ${i + 1} 件，共 ${list.length} 件` : `第 ${i + 1} 件，共 ${list.length} 件`), stepper(1, '后一件', 'next'),
      button('lts-step lts-close', '收起经过', () => choose(chosen, false, true), icon('close', 20))), body);
    body.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 180 });
  }
  function show(id) {
    const event = byId.get(id); if (!event) return;
    const was = facts.pointed; facts.point(id); if (facts.pointed !== was) build(id);
    openCrowd(false); if (!lit(event)) { person = null; row(); }
    choose(event, true, true);
  }
  function keys(event) {
    if (crowd) { if (event.key !== 'Escape') return false; openCrowd(false); return true; }
    if (!chosen) return false;
    if (event.key === 'Escape' && phone.matches && unfolded()) { choose(chosen, false, true); return true; }
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: -EVENTS.length, End: EVENTS.length }[event.key];
    if (!by || event.target.closest('.lts-body')) return false;
    step(by, true); return true;
  }
  // The columns change with the width, so the chosen one is brought back into view.
  const sized = new ResizeObserver(() => { const now = scroll.clientWidth; if (now === shape || !chosen) return; shape = now; reveal(); });

  build(opened?.id); shape = scroll.clientWidth; sized.observe(scroll);
  return { show, keys, at: () => chosen && { id: chosen.id }, refresh: kept => build(kept?.id), focus: () => (chosen ? cells.get(chosen.id) : empty.querySelector('button') || scroll).focus({ preventScroll: true }), dispose() { sized.disconnect(); } };
}
