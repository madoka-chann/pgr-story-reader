// The world timeline as a dial: one moment fills the screen, and turning the dial leads to the ones around it.
import { ERAS, EVENTS } from './life-tree-timeline.mjs';
import { branchOf, byId, eraOf, yearOf } from './life-tree-timeline-facts.mjs';

// FOG is the width of whatever is unread in one place. The style sheet has the same number.
const FOG = 40, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const slot = event => EVENTS.indexOf(event);

export function mountDial({ facts, box: view, el, icon, button, state, at, onMove, enter, go, replay, keep, say: speak }) {
  const { told, whole, seen } = facts, phone = matchMedia('(max-width:760px)'), spacing = () => phone.matches ? 34 : 26;
  let branch = state.branch || 1;
  let stops = [], path = [], fogs = [], width = 0, x = 0, to = 0, frame = 0, last = 0, speed = 0, current = null, rested = null, drag = null, wheel = 0, wheelAt = 0;
  const panes = new Map();

  // --- The dial ---
  const strip = el('div', 'ltd-strip-in'), say = el('p', 'ltd-say'), dial = el('div', 'ltd-dial', strip, el('i', 'ltd-needle'));
  dial.tabIndex = 0; dial.setAttribute('role', 'slider'); dial.setAttribute('aria-label', '故事里的时间，左右方向键拨到上一件或下一件事');
  const mid = 36, up = 24, down = 50;
  function lay() {
    const gap = spacing(), split = EVENTS.some(event => event.era === 'second' && seen(event)), lines = [], labels = [];
    stops = []; fogs = []; let clear = 0;
    // One stop per event, one strip of fog for whatever is unread in between, no matter how much it is.
    const run = (events, lane, at) => {
      let count = 0, era = stops.findLast(stop => stop.lane === lane)?.event.era;
      const shut = () => { if (count) { fogs.push({ x: at, count, lane }); at += FOG; count = 0; } };
      for (const event of events) {
        if (!seen(event)) { count++; continue; }
        shut();
        if (!lane && told(event) && event.era !== era) { era = event.era; at = Math.max(at + (stops.length ? 10 : 0), clear); labels.push([eraOf(event), at]); clear = at + eraOf(event).name.length * 15 + 26; }
        stops.push({ event, lane, x: at + gap / 2 }); at += gap;
      }
      shut();
      return at;
    };
    const of = (...eras) => EVENTS.filter(event => eras.includes(event.era)), trunk = ERAS.filter(era => !era.branch).slice(0, 7).map(era => era.id);
    if (!split) width = run([...of(...trunk), ...of('first'), ...of('second'), ...of('beyond', 'days')], 0, 0);
    else {
      let at = run(of(...trunk), 0, 0); const fork = at, one = of('first'), two = of('second');
      at += 34; labels.push([ERAS.find(era => era.id === 'first'), at], [ERAS.find(era => era.id === 'second'), at + 76]); clear = at + 152;
      for (let i = 0, j = 0; i < one.length || j < two.length;) {
        // The same moment of both cycles stands at the same place, once both are told.
        const a = [], b = [], both = event => event.twin && told(event) && told(byId.get(event.twin));
        while (i < one.length && !both(one[i])) a.push(one[i++]);
        while (j < two.length && !both(two[j])) b.push(two[j++]);
        at = Math.max(run(a, 1, at), run(b, 2, at));
        if (i < one.length && j < two.length) { lines.push(`<path class="ltd-tie" d="M${at + gap / 2} ${up}V${down}"/>`); run([one[i++]], 1, at); at = run([two[j++]], 2, at); }
      }
      lines.push(`<path class="ltd-one" d="M${fork} ${mid}C${fork + 20} ${mid} ${fork + 12} ${up} ${fork + 34} ${up}H${at}"/><path class="ltd-two" d="M${fork} ${mid}C${fork + 20} ${mid} ${fork + 12} ${down} ${fork + 34} ${down}H${at}"/>`, `<path d="M0 ${mid}H${fork}"/>`);
      const rest = Math.max(at + 24, clear); width = run(of('beyond', 'days'), 0, rest); lines.push(`<path class="ltd-off" d="M${rest} ${mid}H${width}"/>`);
    }
    if (!split) lines.push(`<path d="M0 ${mid}H${width}"/>`);
    const y = lane => [mid, up, down][lane]; let year = 0, yearX = -99;
    strip.replaceChildren(...fogs.map(fog => { const box = el('i', 'ltd-fog'); box.style.left = fog.x + 'px'; box.style.top = y(fog.lane) + 'px'; return box; }),
      ...stops.map(stop => {
        const { event, lane } = stop, tick = stop.tick = el('i', `ltd-tick${event.basis === 'text' ? ' ltd-sure' : ''}${event.mark && told(event) ? ' ltd-big' : ''}${told(event) ? '' : ' ltd-shut'}`);
        tick.style.left = stop.x + 'px'; tick.style.top = y(lane) + 'px'; tick.dataset.lane = lane || branchOf(event);
        const now = told(event) && yearOf(event);
        if (now && now > year && stop.x - yearX > 40) { year = now; yearX = stop.x; const b = el('b', 'ltd-year', String(now)); b.style.left = stop.x + 'px'; b.style.top = (lane === 1 ? 0 : lane === 2 ? 60 : 50) + 'px'; stop.year = b; }
        return tick;
      }), ...stops.map(stop => stop.year).filter(Boolean),
      ...labels.map(([era, at]) => { const b = button('ltd-era', `跳到${era.name}`, () => { if (moved) return; const stop = stops.find(entry => entry.event.era === era.id); if (stop) show(stop.event.id); }, era.name); b.style.left = at + 'px'; b.dataset.era = era.id; b.tabIndex = -1; return b; }));
    strip.insertAdjacentHTML('afterbegin', `<svg width="${Math.ceil(width)}" height="72" aria-hidden="true">${lines.join('')}</svg>`);
    follow();
  }
  const follow = () => { path = stops.filter(stop => !stop.lane || stop.lane === branch); dial.setAttribute('aria-valuemin', 1); dial.setAttribute('aria-valuemax', Math.max(1, path.length)); };

  // --- One moment, over the whole screen ---
  function pane(event) {
    const known = told(event), full = whole(event), node = facts.chapterOf(event), read = facts.readIn(event);
    const box = el('article', `ltd-pane${node ? '' : ' ltd-bare'}`); box.dataset.event = event.id; box.dataset.lane = branchOf(event);
    const when = el('p', 'ltd-when', ...known ? facts.dated(event) : ['还没读到的一刻']);
    // Its size follows from its length, and in two lines from the longer piece.
    const length = text => [...text].reduce((sum, c) => sum + (/[\d:]/.test(c) ? .58 : /\s/.test(c) ? .28 : 1), 0), all = length(when.textContent), two = all > 9.5;
    when.style.setProperty('--long', Math.max(1, two ? Math.max(all, ...[...when.children].map(part => length(part.textContent) * 1.8)) : all).toFixed(2)); when.classList.toggle('ltd-two-lines', two);
    const words = el('div', 'ltd-words', when,
      known && el('p', 'lt-era-meta', el('span', '', eraOf(event).name), read && el('span', '', `你在${facts.placeOf(read)}读到`), event.basis !== 'text' && el('span', 'lt-era-unsure', '时间是推测的')),
      known && el('h3', '', event.title),
      full ? el('p', 'ltd-text', event.text) : el('p', 'ltd-text ltd-wait', facts.waiting(event)),
      !full && button('lt-era-ask', '', () => { facts.ask(event); redo(event.id); }, icon('eye', 16), known ? '显示经过' : '显示这一刻'),
      full && event.note && el('p', 'lt-era-remark', event.note),
      facts.chapterList(event, 4),
      facts.mapLink(event),
      full && event.back && button('lt-era-twin', '', () => show('fork'), icon('back', 16), '时间回到岔路口'),
      full && event.back && replay && button('lt-era-twin', '', replay, icon('play', 16), '看时间倒流'));
    const face = el('div', 'ltd-face', words); box.append(face);
    let ready = false;
    return { box, face, event, node, load() {
      if (ready || !node) return; ready = true;
      const img = facts.picture(node), dim = facts.picture(node); dim.className = 'ltd-dim';
      box.prepend(el('div', 'ltd-back', dim));
      face.append(button('lt-era-art', `${facts.nameOf(node)}，在目录里查看`, () => { if (!moved) go(node); }, el('span', '', img)));
    } };
  }
  const paneOf = event => { let item = panes.get(event.id); if (!item) { item = pane(event); panes.set(event.id, item); stage.append(item.box); } return item; };

  const stage = el('div', 'ltd-stage'), prev = button('ltd-step ltd-prev', '', () => step(-1), icon('prev', 22), el('span', '', el('small', '', '在这之前'), el('b')));
  const next = button('ltd-step ltd-next', '', () => step(1), el('span', '', el('small', '', '在这之后'), el('b')), icon('next', 22));
  const twin = button('ltd-twin', '', () => swap(), icon('swap', 18), el('span')), play = button('lt-era-go', '', () => { const node = panes.get(current?.event.id)?.node || facts.sources(current.event)[0]; if (node) enter(node); }, icon('play', 20), el('span'));
  const deck = el('div', 'ltd-deck', prev, el('div', 'ltd-acts', twin, play), next), foot = el('div', 'ltd-foot', deck, say, dial);
  view.append(stage, foot);
  const empty = facts.beginning('读完一章，它发生的时刻就会出现在这里。');

  // --- Movement ---
  const nearest = (at, list = path) => list.reduce((best, stop) => !best || Math.abs(stop.x - at) < Math.abs(best.x - at) ? stop : best, null);
  function draw() {
    if (!path.length) return;
    x = clamp(x, path[0].x - 30, path.at(-1).x + 30);
    strip.style.transform = `translate3d(${(dial.clientWidth / 2 - x).toFixed(2)}px,0,0)`;
    let i = path.findLastIndex(stop => stop.x <= x); i = Math.max(0, i);
    const a = path[i], b = path[i + 1], f = b ? clamp((x - a.x) / (b.x - a.x), 0, 1) : 0, near = f > .5 ? b : a;
    const fast = Math.abs(speed) > 900; view.toggleAttribute('data-fast', fast);
    const keep = new Set([a, f > .001 && b].filter(Boolean).map(stop => stop.event.id));
    for (const [id, item] of panes) if (!keep.has(id)) { item.box.remove(); panes.delete(id); }
    for (const [stop, away, alpha] of [[a, -f, 1 - ramp(.12, .56, f)], [b, 1 - f, ramp(.44, .88, f)]]) {
      if (!stop || !keep.has(stop.event.id)) continue;
      const item = paneOf(stop.event); if (!fast) item.load();
      item.box.style.opacity = alpha.toFixed(3); item.face.style.transform = !away ? '' : `translate3d(${(away * 12).toFixed(2)}%,0,0)`;
      item.box.inert = stop !== near;
    }
    if (near !== current) arrive(near);
    const fog = fogs.find(entry => (!entry.lane || entry.lane === branch) && x > entry.x && x < entry.x + FOG);
    if (fog) tell(`这里还有 ${fog.count} 段没读到`);
    onMove(clamp(x / Math.max(1, width), 0, 1), eraOf(current.event));
  }
  let hush = 0;
  function tell(text) { if (say.textContent !== text) say.textContent = text; say.classList.add('ltd-on'); clearTimeout(hush); hush = setTimeout(() => say.classList.remove('ltd-on'), 1400); }
  function arrive(stop) {
    current?.tick.classList.remove('ltd-here'); current = stop; stop.tick.classList.add('ltd-here');
    const { event } = stop, i = path.indexOf(stop), lane = branchOf(event); view.dataset.lane = lane;
    if (rested && rested.event !== event && told(event) && told(rested.event) && ![rested, stop].some(entry => ['beyond', 'days'].includes(entry.event.era))) {
      const from = yearOf(rested.event), now = yearOf(event), past = slot(event) < slot(rested.event), years = from && now ? Math.abs(now - from) : 0;
      tell((past ? '在这之前' : '在这之后') + (years && past === now < from ? `，隔了${[event, rested.event].some(entry => entry.about) ? '约' : ''} ${years} 年` : ''));
    }
    for (const [b, to_] of [[prev, path[i - 1]], [next, path[i + 1]]]) {
      b.classList.toggle('ltd-none', !to_); b.disabled = !to_;
      b.querySelector('b').textContent = !to_ ? '' : told(to_.event) ? to_.event.title : '还没读到的一刻'; b.setAttribute('aria-label', to_ ? `${b === prev ? '在这之前' : '在这之后'}：${b.querySelector('b').textContent}` : '没有更多');
    }
    const other = lane && stops.some(entry => entry.lane && entry.lane !== lane); twin.hidden = !other;
    if (other) twin.querySelector('span').textContent = mate(stop) ? `${lane === 1 ? '二周目' : '一周目'}的同一刻` : `换到${lane === 1 ? '二周目' : '一周目'}`;
    const node = facts.chapterOf(event) || facts.sources(event)[0]; play.hidden = !node?.available; if (node) play.querySelector('span').textContent = `读${facts.placeOf(node)}`;
    dial.setAttribute('aria-valuenow', i + 1); dial.setAttribute('aria-valuetext', facts.aloud(event));
    const held = document.activeElement; if (held === twin && twin.hidden || held?.disabled) dial.focus({ preventScroll: true });
    if (drag?.pointerType === 'touch' && stop.year) navigator.vibrate?.(6);
  }
  function rest() {
    speed = 0; draw(); keep({ id: current.event.id }); if (document.activeElement === document.body) dial.focus({ preventScroll: true });
    if (rested?.event !== current.event) {
      rested = current; speak(facts.aloud(current.event));
      panes.get(current.event.id)?.box.querySelector('.ltd-when').animate([{ transform: 'translateY(-.18em)', opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
  }
  function tick(now) {
    frame = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    if (drag) { speed *= Math.exp(-dt * 8); draw(); frame = requestAnimationFrame(tick); return; }
    const was = x; x = x + (to - x) * (1 - Math.exp(-dt * 11)); speed = (x - was) / dt;
    if (Math.abs(to - x) < .25) { x = to; rest(); return; }
    draw(); frame = requestAnimationFrame(tick);
  }
  const run_ = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  const goTo = stop => { if (!stop) return; to = stop.x; run_(); };
  function step(by) { const at = path.indexOf(nearest(to)); goTo(path[clamp(at + by, 0, path.length - 1)]); }
  const mate = stop => stop.event.twin && told(stop.event) && stops.find(entry => entry.event.id === stop.event.twin);
  // The other cycle comes in behind a slanted cut, from the upper right to the lower left.
  function swap(target = mate(current) || nearest(current.x, stops.filter(stop => stop.lane && stop.lane !== current.lane))) {
    if (!target) return;
    const old = panes.get(current.event.id); panes.delete(current.event.id);
    branch = state.branch = target.lane || branch; follow(); x = to = target.x; speed = 0; rested = null; draw(); rest();
    const fresh = panes.get(target.event.id).box;
    if (!old) return;
    old.box.inert = true;
    const edge = (a, b) => [`${a}% 0%`, `${b}% 100%`], cut = (a, b) => [a, b], ease = { duration: 450, easing: 'cubic-bezier(.65,0,.2,1)' };
    const [t1, b1] = edge(100, 145), [t2, b2] = edge(-45, 0);
    fresh.animate([{ clipPath: `polygon(${cut(t1, b1)[0]},245% 0%,245% 100%,${b1})` }, { clipPath: `polygon(${t2},245% 0%,245% 100%,${b2})` }], ease);
    old.box.animate([{ clipPath: `polygon(-145% 0%,${t1},${b1},-145% 100%)` }, { clipPath: `polygon(-145% 0%,${t2},${b2},-145% 100%)` }], ease).onfinish = () => old.box.remove();
  }
  // The stops are laid out anew, and the dial goes on from the same moment.
  function relay() {
    const { event } = current; lay(); current = null;
    const stop = stops.find(entry => entry.event === event) || stops[0]; x = to = stop.x; draw();
  }
  function turn(id) {
    const was = facts.pointed; facts.point(id); if (facts.pointed !== was) if (current && seen(current.event)) relay(); else { lay(); current = null; }
    const stop = stops.find(entry => entry.event.id === id);
    if (stop.lane && stop.lane !== branch) { if (current?.lane) return swap(stop); branch = state.branch = stop.lane; follow(); }
    if (!current) { x = to = stop.x; draw(); rest(); } else goTo(stop);
  }
  function show(id) { if (!byId.has(id)) return; turn(id); dial.focus({ preventScroll: true }); }
  function redo(id) {
    for (const item of panes.values()) item.box.remove(); panes.clear(); current = rested = null; cancelAnimationFrame(frame); frame = 0;
    lay(); view.classList.toggle('ltd-fresh', !stops.length); empty.remove();
    if (!stops.length) { stage.append(empty); onMove(0, ERAS[0]); return; }
    const before = EVENTS.slice(0, slot(byId.get(id)) + 1).findLast(seen);
    turn((before || facts.latest() || stops[0].event).id);
  }

  // --- Fingers, wheel and keys ---
  let moved = false;
  function grab(box, scale) {
    box.addEventListener('pointerdown', event => { if (event.button || !path.length) return; moved = false; drag = null; box.held = { from: event.clientX, x: event.clientX, y: event.clientY, id: event.pointerId, at: event.timeStamp }; });
    box.addEventListener('pointermove', event => {
      const held = box.held; if (!held || held.id !== event.pointerId) return;
      if (event.pointerType === 'mouse' && !event.buttons) { box.held = null; return; }
      const dx = event.clientX - held.x;
      if (!drag) { if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - held.y)) return; drag = event; moved = true; box.setPointerCapture(event.pointerId); view.classList.add('lt-era-dragging'); }
      const dt = Math.max(1, event.timeStamp - held.at) / 1000, by = -dx * scale(); held.x = event.clientX; held.at = event.timeStamp;
      x += by; speed = speed * .6 + by / dt * .4; run_();
    });
    const drop = event => {
      const held = box.held; box.held = null; if (!held) return;
      view.classList.remove('lt-era-dragging');
      if (!drag) return;
      drag = null; let stop = nearest(x + clamp(speed * .16, -420, 420));
      // On the picture a short swipe is meant for the next moment.
      const far = event.clientX - held.from, home = path.find(entry => entry.event === rested?.event);
      if (box === stage && stop === home && Math.abs(far) > 36) stop = path[clamp(path.indexOf(stop) - Math.sign(far), 0, path.length - 1)];
      to = stop.x; run_(); setTimeout(() => { moved = false; }, 0);
      if (event.type === 'pointercancel') moved = false;
    };
    box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  }
  grab(dial, () => 1);
  grab(stage, () => { const i = path.indexOf(current), side = speed < 0 ? path[i - 1] : path[i + 1]; return (side ? Math.abs(side.x - current.x) : spacing()) / (stage.clientWidth * .5); });
  dial.addEventListener('click', event => {
    if (moved || event.target.closest('button') || !stops.length) return;
    const box = strip.getBoundingClientRect(), at = event.clientX - box.left, y = event.clientY - box.top, lane = y < (up + down) / 2 ? 1 : 2;
    const stop = nearest(at, stops.filter(entry => !entry.lane || entry.lane === lane)); if (stop) show(stop.event.id);
  });
  view.addEventListener('wheel', event => {
    if (!path.length || event.ctrlKey) return;
    const box = event.target.closest('.ltd-words'), d = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (box && box.scrollHeight > box.clientHeight + 2 && d === event.deltaY) return;
    event.preventDefault(); wheel = event.timeStamp - wheelAt > 250 || Math.sign(d) !== Math.sign(wheel) ? d : wheel + d; wheelAt = event.timeStamp;
    if (Math.abs(wheel) >= 60) { step(Math.sign(wheel)); wheel = 0; }
  }, { passive: false });
  function keys(event) {
    if (!path.length) return false;
    const i = path.indexOf(nearest(to)), era = by => { for (let k = i + by; path[k]; k += by) if (path[k].event.era !== path[i].event.era) return by > 0 ? path[k] : path.find(stop => stop.event.era === path[k].event.era); return path[by > 0 ? path.length - 1 : 0]; };
    const act = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => goTo(path[0]), End: () => goTo(path.at(-1)), PageUp: () => goTo(era(-1)), PageDown: () => goTo(era(1)),
      ArrowUp: () => current.lane === 2 && swap(), ArrowDown: () => current.lane === 1 && swap() }[event.key];
    act?.(); return Boolean(act);
  }
  const sized = new ResizeObserver(() => { if (current) relay(); });

  redo(at?.id); sized.observe(dial);
  return { show, keys, at: () => current && { id: (drag ? current : nearest(to)).event.id }, refresh: kept => redo(kept?.id), focus: () => (stops.length ? dial : empty.querySelector('button') || stage).focus({ preventScroll: true }), dispose() { cancelAnimationFrame(frame); clearTimeout(hush); sized.disconnect(); } };
}
