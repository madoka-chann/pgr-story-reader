// The world timeline as two rulers: the order of reading on the left, the story's own time on the right, and a line
// from each chapter to its moment.
import { ERAS, EVENTS } from './life-tree-timeline.mjs';
import { branchOf, byId, eraOf } from './life-tree-timeline-facts.mjs';

const NS = 'http://www.w3.org/2000/svg', clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rank = new Map(EVENTS.map((event, i) => [event, i]));

// These ages stand beside the story's own time, so nothing in them is earlier or later than a chapter.
const OFF = new Set(['beyond', 'days']);

export function mountRulers({ facts, box: view, el, icon, button, state, at: opened, onMove, go, enter, keep, say }) {
  const { told, whole, seen } = facts, phone = matchMedia('(max-width:760px)');
  // `left` holds the chapters read, `stops` the events, `right` those and the fog between them. `l` and `r` are where the
  // two rulers stand, `lTo` and `rTo` where they are going, `lane` the side of the fork that the right one shows.
  let left = [], right = [], stops = [], lane = 1, l = 0, r = 0, lTo = 0, rTo = 0, drive = 'left', near = null, at = null, frame = 0, last = 0, drag = null, moved = false, size = {}, room = 0;

  const lines = document.createElementNS(NS, 'svg'); lines.setAttribute('class', 'ltr-lines'); lines.setAttribute('aria-hidden', 'true');
  const word = el('p', 'ltr-word');
  const [lbox, rbox] = ['left', 'right'].map(side => {
    const box = el('div', `ltr-col ltr-${side}`); box.tabIndex = 0; box.setAttribute('role', 'group'); box.dataset.side = side;
    box.setAttribute('aria-label', side === 'left' ? '你读的顺序，上下方向键换章' : '故事里的先后，上下方向键换到前后的事');
    return box;
  });
  const swap = button('ltr-swap', '', () => { const event = across(); if (event) show(event.id); }, icon('swap', 16), el('span'));
  const heads = el('div', 'ltr-heads', el('p', '', '你读的顺序'), el('p', '', '故事里的先后'), swap);
  const pick = ['left', 'right'].map(side => { const b = button('', '', () => choose(side), side === 'left' ? '按读的顺序' : '按故事时间'); b.dataset.side = side; return b; });
  const play = button('lt-era-go', '', () => at && enter(at.node), icon('play', 20), el('span', '', '读这一章'));
  const mode = el('div', 'ltr-mode', ...pick); mode.setAttribute('role', 'group'); mode.setAttribute('aria-label', '拨哪一把尺');
  const deck = el('div', 'ltr-deck', mode, play), board = el('div', 'ltr-board', lbox, lines, word, rbox);
  view.append(heads, board, deck);
  const empty = facts.beginning('读完一章，这里会连起它在故事里的时刻。');
  const choose = side => { drive = side; for (const b of pick) b.setAttribute('aria-pressed', String(b.dataset.side === side)); };

  // The events of a chapter on the side of the fork it belongs to. The one it takes place in comes first.
  function eventsOf(node) {
    const fits = event => seen(event) && !(branchOf(event) && branchOf(event) !== node.cycle), has = list => facts.chapters(list).includes(node);
    return [...EVENTS.filter(event => has(event.now) && fits(event)), ...EVENTS.filter(event => has(event.from) && fits(event))];
  }
  const stopOf = item => item && stops.find(stop => stop.event === item.events[0]);
  // The chapter that tells an event: one that takes place in it, else one that looks back on it.
  const tellers = event => { const now = left.filter(item => item.events[0] === event); return now.length ? now : left.filter(item => item.events.includes(event)); };
  const nearest = y => stops.reduce((best, stop) => !best || Math.abs(stop.y - y) < Math.abs(best.y - y) ? stop : best, null);

  function build(id) {
    const node = at?.node, wanted = EVENTS.slice(0, (rank.get(byId.get(id)) ?? -1) + 1).findLast(seen);
    lbox.replaceChildren(); near = at = null; empty.remove();
    left = facts.order.filter(entry => facts.open || facts.done(entry)).map((entry, i) => ({ node: entry, i, events: eventsOf(entry) }));
    // A chapter set earlier in the story than the one read just before it.
    let before = null;
    for (const item of left) {
      const now = item.events.length && !OFF.has(item.events[0].era) ? rank.get(item.events[0]) : null;
      item.off = item.events.length > 0 && now == null; item.back = now != null && before != null && now < before; item.same = now != null && now === before;
      if (now != null) before = now;
    }
    const fresh = !left.length && !EVENTS.some(seen); view.classList.toggle('ltr-fresh', fresh);
    if (fresh) { stops = []; view.append(empty); onMove(0, ERAS[0]); return; }
    for (const item of left) lbox.append(item.box = chapter(item));
    lbox.append(el('p', 'ltr-end', !left.length ? '还没读完一章' : left.length < facts.order.length ? '后面还没读' : '读到最后了'));
    measure();
    const home = left.find(item => item.node === node && (!wanted || item.events.includes(wanted))) || (wanted && tellers(wanted).at(-1)) || left.findLast(item => item.events.length) || left.at(-1);
    // An event that no chapter on the left tells is held by its own ruler.
    choose(wanted && !home?.events.includes(wanted) ? 'right' : drive);
    turn(wanted && branchOf(wanted) || home?.node.cycle || state.branch || 1); l = lTo = home?.i || 0;
    r = rTo = (stops.find(stop => stop.event === wanted) || stopOf(home) || stops[0])?.y || 0; draw(); size.rowPush = room; draw();
  }
  // The right ruler shows one side of the fork.
  function turn(side) {
    lane = state.branch = side; view.dataset.lane = lane;
    rbox.replaceChildren(); right = []; stops = []; near = null; let y = 0, count = 0;
    const fog = () => { if (!count) return; const box = el('p', 'ltr-fog', `还有 ${count} 段没读到`); right.push({ box, y: y + size.fog / 2 - size.row / 2 }); y += size.fog; count = 0; rbox.append(box); };
    for (const event of EVENTS) {
      if (branchOf(event) && branchOf(event) !== lane) continue;
      if (!seen(event)) { count++; continue; }
      fog(); const stop = { event, y }; stop.box = moment(stop); right.push(stop); stops.push(stop); rbox.append(stop.box); y += size.row;
    }
    fog();
    swap.hidden = !EVENTS.some(event => branchOf(event) === 3 - lane && seen(event)); swap.querySelector('span').textContent = `换到${lane === 1 ? '二周目' : '一周目'}`;
  }
  // The same moment on the other side of the fork, or the one that stands nearest to it.
  function across() {
    const there = EVENTS.filter(event => branchOf(event) === 3 - lane && seen(event)), here = near?.event;
    if (!branchOf(here)) return there[0];
    const share = event => { const side = EVENTS.filter(entry => entry.era === event.era); return side.indexOf(event) / side.length; };
    return there.find(event => told(here) && event.id === here.twin) || there.reduce((best, event) => Math.abs(share(event) - share(here)) < Math.abs(share(best) - share(here)) ? event : best);
  }
  function chapter(item) {
    const { node } = item;
    return el('div', 'ltr-chapter', button('ltr-open', facts.nameOf(node), () => { if (moved) return; if (at === item) go(node); else { choose('left'); lTo = item.i; run(); } }, el('span', 'ltr-art'),
      el('span', 'ltr-name', node.code && el('b', '', node.code), el('span', '', node.shortTitle))), node.available && button('ltr-play', `读${facts.nameOf(node)}`, () => { if (!moved) enter(node); }, icon('play', 18), '读这一章'));
  }
  function moment(stop) {
    const { event } = stop, known = told(event), full = whole(event), beside = facts.sources(event).some(node => left.some(item => item.node === node));
    const box = el('article', `ltr-moment${event.mark && known ? ' ltr-big' : ''}`,
      button('ltr-pick', facts.aloud(event), () => { if (moved) return; choose('right'); rTo = stop.y; run(); }, el('span', 'ltr-when', ...known ? facts.dated(event) : ['还没读到的一刻']), known && el('strong', '', event.title)),
      el('div', 'ltr-more', el('p', 'ltr-turn'), known && event.basis !== 'text' && el('p', 'lt-era-unsure', '时间是推测的'), el('p', 'ltr-text', full ? event.text : facts.waiting(event)),
        !full && button('lt-era-ask', '', () => { facts.ask(event); build(event.id); rbox.focus({ preventScroll: true }); }, icon('eye', 16), known ? '显示经过' : '显示这一刻'),
        // A chapter that is not on the left ruler is reached from here.
        !beside && facts.chapterList(event, 2), facts.mapLink(event)));
    box.dataset.event = event.id; box.querySelector('button').tabIndex = -1; return box;
  }
  function measure() {
    const small = phone.matches, h = board.clientHeight;
    size = { h, w: lines.clientWidth, mid: h * (small ? .42 : .47), chapter: small ? 60 : 72, chapterPush: small ? 14 : 100, row: small ? 78 : 70, rowPush: small ? 96 : 76, fog: 52 };
  }

  // --- Drawing ---
  const push = (d, step, by) => size.mid + d * step + by * clamp(d * 1.4, -1, 1);
  const leftY = i => push(i - l, size.chapter, size.chapterPush), rightY = y => push((y - r) / size.row, size.row, size.rowPush);
  const light = (item, on) => { if (!item) return; item.box.classList.toggle('ltr-on', on); for (const b of item.box.querySelectorAll('.ltr-open,.ltr-pick')) b.tabIndex = on ? 0 : -1; };
  function draw() {
    if (!stops.length) return;
    const chosen = left[clamp(Math.round(l), 0, left.length - 1)];
    if (chosen !== at) {
      const first = !at; light(at, false); at = chosen; light(at, true);
      // A chapter of the other cycle turns the right ruler to its side of the fork. On arrival the event decides.
      if (!first && drive === 'left' && at.node.cycle !== lane) { turn(at.node.cycle); r = rTo = (stopOf(at) || stops[0])?.y || 0; }
      play.setAttribute('aria-label', `读${facts.nameOf(at.node)}`);
    }
    play.disabled = !at?.node.available;
    const stop = nearest(r);
    if (stop !== near) { light(near, false); near = stop; light(near, true); }
    for (const item of left) {
      const y = leftY(item.i), out = y < -120 || y > size.h + 120; if (item.box.hidden !== out) item.box.hidden = out; if (out) continue;
      if (!item.art && !phone.matches) { item.art = facts.picture(item.node); item.box.querySelector('.ltr-art').append(item.art); }
      item.box.style.transform = `translate3d(0,${y.toFixed(1)}px,0) translateY(-50%)`;
    }
    lbox.lastChild.style.transform = `translate3d(0,${leftY(left.length ? left.length - .2 : 0).toFixed(1)}px,0) translateY(-50%)`;
    for (const item of right) { const y = rightY(item.y), out = item !== near && (y < -140 || y > size.h + 140); if (item.box.hidden !== out) item.box.hidden = out; if (!out) item.box.style.transform = `translate3d(0,${y.toFixed(1)}px,0) translateY(-50%)`; }
    thread();
    // What stands around the open moment makes room for its words.
    room = Math.max(phone.matches ? 60 : 50, near.box.offsetHeight / 2 - size.row / 2 + (phone.matches ? 34 : 40));
    onMove(clamp(r / Math.max(1, stops.at(-1).y), 0, 1), eraOf(near.event));
  }
  // The lines of the chapters around the focus. A jump back in the story is dashed.
  function thread() {
    const paths = [], w = size.w;
    for (let i = Math.max(0, (at?.i || 0) - 4); i <= Math.min(left.length - 1, (at?.i || 0) + 4); i++) {
      const item = left[i];
      item.events.forEach((event, k) => {
        const to = stops.find(stop => stop.event === event); if (!to || (k && item !== at)) return;
        const y1 = leftY(i), y2 = clamp(rightY(to.y), -400, size.h + 400), main = item === at && !k;
        paths.push([main, `<path class="${main ? 'ltr-main' : item === at ? 'ltr-aside' : ''}${item.back ? ' ltr-back' : ''}" style="opacity:${main ? 1 : item === at ? .6 : (.55 - Math.abs(i - l) * .1).toFixed(2)}" d="M0 ${y1.toFixed(1)}C${w * .5} ${y1.toFixed(1)} ${w * .5} ${y2.toFixed(1)} ${w} ${y2.toFixed(1)}"/>`, y1, y2]);
      });
    }
    paths.sort((a, b) => a[0] - b[0]); lines.innerHTML = paths.map(entry => entry[1]).join('');
    const main = paths.find(entry => entry[0]), turned = !at ? '' : !at.events.length ? (EVENTS.some(event => told(event) && facts.sources(event).includes(at.node)) ? '讲的是另一个周目' : '还没排进故事时间') : at.off ? '不在主轴的时间里' : at.back ? '回到更早' : at.same ? '同一段时间' : '';
    word.textContent = turned; word.hidden = !turned; word.style.transform = `translate(-50%,-50%) translateY(${(main ? clamp((main[2] + main[3]) / 2, 40, size.h - 40) : size.mid).toFixed(1)}px)`;
    const line = near.box.querySelector('.ltr-turn'), here = at?.events[0] === near.event && (at.back ? '比上一章的事更早' : at.same ? '和上一章是同一段时间' : '');
    line.textContent = here || ''; line.hidden = !here;
  }
  function tick(now) {
    frame = 0; const dt = Math.min(.05, (now - last) / 1000 || .016), k = 1 - Math.exp(-dt * 11), chase = 1 - Math.exp(-dt * 8); last = now;
    if (drag?.side !== 'left') l += (lTo - l) * (drive === 'left' ? k : chase);
    if (drag?.side !== 'right') r += (rTo - r) * (drive === 'right' ? k : chase);
    size.rowPush += (room - size.rowPush) * k;
    draw(); aim();
    if (!drag && Math.abs(lTo - l) < .004 && Math.abs(rTo - r) < .3 && Math.abs(room - size.rowPush) < .5) {
      l = lTo; r = rTo; size.rowPush = room; draw(); keep({ id: near.event.id }); say([at && facts.nameOf(at.node), facts.aloud(near.event)].filter(Boolean).join('，')); return;
    }
    frame = requestAnimationFrame(tick);
  }
  // The ruler that is not being moved goes where the other one points.
  function aim() {
    if (drive === 'left') { const stop = stopOf(left[clamp(Math.round(drag ? l : lTo), 0, left.length - 1)]); if (stop) rTo = stop.y; return; }
    const any = tellers(nearest(drag ? r : rTo).event), same = any.filter(item => item.node.cycle === lane), from = same.length ? same : any;
    if (from.length) lTo = from.reduce((best, item) => Math.abs(item.i - l) < Math.abs(best.i - l) ? item : best).i;
  }
  const run = () => { if (!frame && stops.length) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  function step(by, side = drive) {
    choose(side);
    if (side === 'left') lTo = clamp(Math.round(lTo) + by, 0, left.length - 1);
    else rTo = stops[clamp(stops.indexOf(nearest(rTo)) + by, 0, stops.length - 1)].y;
    run();
  }
  function show(id) {
    const event = byId.get(id); if (!event) return;
    const was = facts.pointed; facts.point(id);
    if (facts.pointed !== was) build(id);
    choose('right');
    if (branchOf(event) && branchOf(event) !== lane) { turn(branchOf(event)); r = stops.find(stop => stop.event === event).y; }
    rTo = stops.find(stop => stop.event === event).y; run(); rbox.focus({ preventScroll: true });
  }

  // --- Fingers, wheel and keys ---
  board.addEventListener('pointerdown', event => {
    if (event.button || !stops.length) return; moved = false;
    const over = phone.matches ? drive : event.target.closest('.ltr-col')?.dataset.side || drive; board.held = { id: event.pointerId, y: event.clientY, from: event.clientY, side: over, at: event.timeStamp, v: 0 };
  });
  board.addEventListener('pointermove', event => {
    const held = board.held; if (!held || held.id !== event.pointerId) return; if (event.pointerType === 'mouse' && !event.buttons) { board.held = null; return; }
    if (!drag) { if (Math.abs(event.clientY - held.from) < 6) return; choose(held.side); drag = held; moved = true; board.setPointerCapture(event.pointerId); view.classList.add('lt-era-dragging'); }
    const dy = event.clientY - held.y, dt = Math.max(1, event.timeStamp - held.at) / 1000, by = -dy / (held.side === 'left' ? size.chapter * 1.3 : 1.5); held.y = event.clientY; held.at = event.timeStamp; held.v = held.v * .6 + by / dt * .4;
    if (held.side === 'left') lTo = l = clamp(l + by, -.4, left.length - .6); else rTo = r = clamp(r + by, -30, stops.at(-1).y + 30);
    run();
  });
  const drop = () => {
    const held = board.held; board.held = null; if (!drag) return;
    view.classList.remove('lt-era-dragging'); drag = null;
    if (held?.side === 'left') lTo = clamp(Math.round(l + held.v * .16), 0, left.length - 1); else rTo = nearest(r + (held?.v || 0) * .16).y;
    run(); setTimeout(() => { moved = false; }, 0);
  };
  board.addEventListener('pointerup', drop); board.addEventListener('pointercancel', drop);
  let wheel = 0, wheelAt = 0;
  board.addEventListener('wheel', event => {
    if (event.ctrlKey || !stops.length) return; event.preventDefault();
    wheel = event.timeStamp - wheelAt > 250 || Math.sign(event.deltaY) !== Math.sign(wheel) ? event.deltaY : wheel + event.deltaY; wheelAt = event.timeStamp;
    if (Math.abs(wheel) >= 60) { step(Math.sign(wheel), event.target.closest('.ltr-col')?.dataset.side || drive); wheel = 0; }
  }, { passive: false });
  function keys(event) {
    if (!stops.length) return false;
    const side = event.target.closest('.ltr-col')?.dataset.side || drive, move = by => () => { step(by, side); (side === 'left' ? lbox : rbox).focus({ preventScroll: true }); };
    const act = { ArrowUp: move(-1), ArrowDown: move(1), Home: move(-999), End: move(999), ArrowLeft: () => { choose('left'); lbox.focus({ preventScroll: true }); }, ArrowRight: () => { choose('right'); rbox.focus({ preventScroll: true }); } }[event.key];
    act?.(); return Boolean(act);
  }
  const sized = new ResizeObserver(() => { if (!near) return; const { event } = near; measure(); turn(lane); r = rTo = (stops.find(stop => stop.event === event) || stops[0]).y; draw(); size.rowPush = room; draw(); });

  build(opened?.id || facts.latest()?.id); sized.observe(board);
  return { show, keys, at: () => stops.length ? { id: nearest(rTo).event.id } : null, refresh: kept => build(kept?.id), focus: () => (!stops.length ? empty.querySelector('button') || lbox : drive === 'left' ? lbox : rbox).focus({ preventScroll: true }), dispose() { cancelAnimationFrame(frame); sized.disconnect(); } };
}
