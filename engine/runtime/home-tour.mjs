// 阅读指南：在真的首页上带着走一遍，整页压暗，只亮着正在说的那一处。样子在 game-directory.css。
// 是模态对话框：焦点出不去，按键也不传到后面的目录。
import { GUIDE } from './reading-guide.mjs';
import { modesOf } from './guide-modes.mjs';
import { STATION } from './story-station-meta.mjs';

function stepsOf() {
  const steps = [];
  for (const part of GUIDE) for (const [name, text, where] of part.items) {
    const last = steps.at(-1);
    if (where.join && last?.join === where.join) last.items.push([name, text]);
    else steps.push({ at: [], ...where, part: part.title, items: [[name, text]] });
  }
  return steps;
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

// `find(key)` 交回首页上的那个元素，`around()` 是最好别压住的，`picture(kind)` 交回一张章节画面。
export function openTour({ root, el, button, icon, opener, find, around, picture, closed }) {
  const steps = stepsOf(), dialog = el('dialog', 'lt-tour');
  dialog.setAttribute('aria-label', '阅读指南');
  const ns = 'http://www.w3.org/2000/svg', draw = (tag, cls) => { const node = document.createElementNS(ns, tag); if (cls) node.setAttribute('class', cls); return node; };
  const back = el('div', 'lt-tour-picture'), sheet = draw('svg', 'lt-tour-shade'), shade = draw('path', 'lt-tour-dim'), marks = draw('g');
  sheet.setAttribute('aria-hidden', 'true'); shade.setAttribute('fill-rule', 'evenodd'); sheet.append(shade, marks);
  const words = el('div', 'lt-tour-words');
  dialog.append(back, sheet, words);
  let at = 0, modes = null;
  const go = to => { if (to >= steps.length) close(); else if (to >= 0 && to !== at) { at = to; show(); } };
  const seen = node => node && node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' ? node : null;
  // 要照亮的地方。收在菜单里的入口换成菜单按钮。
  const targets = step => step.at.map(key => seen(find(key)) || seen(find('menu'))).filter((node, i, all) => node && all.indexOf(node) === i);
  function show() {
    const step = steps[at], next = button('lt-tour-next', '', () => go(at + 1), el('span', '', at === steps.length - 1 ? '知道了' : '下一步'), icon('next', 18));
    const prior = at > 0 && button('lt-tour-back', '', () => go(at - 1), el('span', '', '上一步'));
    const skip = at < steps.length - 1 && button('lt-tour-skip', '', () => close(), el('span', '', '跳过'));
    modes?.stop(); modes = step.modes ? modesOf({ el, button, icon, modes: step.modes }) : null;
    const said = el('div', 'lt-tour-said', el('p', 'lt-tour-part', step.part),
      ...step.items.map(([name, text]) => el('section', '', el('h2', '', name), el('p', '', text))),
      modes?.node,
      step.promise && el('p', 'lt-tour-promise', el('strong', '', step.promise[0]), el('small', '', step.promise[1])),
      at === steps.length - 1 && el('p', 'lt-tour-credit', `阅读顺序参考自${STATION.name}（${STATION.author}），感谢整理。`));
    // 读法会自己往下换，换一次念一遍太吵。
    said.setAttribute('aria-live', modes ? 'off' : 'polite');
    dialog.toggleAttribute('data-modes', Boolean(modes));
    words.replaceChildren(said, el('div', 'lt-tour-keys', ...[prior, next, skip].filter(Boolean)));
    const src = step.picture && picture(step.picture);
    if (src) back.style.backgroundImage = `url("${src}")`;
    back.toggleAttribute('data-on', Boolean(src));
    dialog.style.setProperty('--at', (at + 1) / steps.length);
    place();
    words.getAnimations().forEach(run => { run.cancel(); run.play(); });
    next.focus({ preventScroll: true });
  }
  // 说明放在照亮处旁边空得下的地方，用一根细线连过去。
  function place() {
    const step = steps[at], wide = dialog.clientWidth, high = dialog.clientHeight, edge = 16, gap = high < 500 ? 24 : wide < 600 ? 28 : 52;
    const boxOf = node => { const r = node.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
    const soft = around().filter(seen).map(boxOf);
    const holes = targets(step).map(node => { const r = node.getBoundingClientRect(), pad = 6; return { x: Math.max(2, r.left - pad), y: Math.max(2, r.top - pad), r: Math.min(wide - 2, r.right + pad), b: Math.min(high - 2, r.bottom + pad) }; });
    shade.setAttribute('d', `M0 0H${wide}V${high}H0Z` + holes.map(h => `M${h.x} ${h.y}H${h.r}V${h.b}H${h.x}Z`).join(''));
    marks.replaceChildren(); words.removeAttribute('data-plate');
    dialog.toggleAttribute('data-center', !holes.length);
    words.style.cssText = '';
    if (!holes.length) return;
    const most = Math.min(400, wide - edge * 2), first = holes[0], mid = (first.x + first.r) / 2;
    const shared = (a, h, pad) => Math.max(0, Math.min(a.r, h.r + pad) - Math.max(a.x, h.x - pad)) * Math.max(0, Math.min(a.b, h.b + pad) - Math.max(a.y, h.y - pad));
    // 压着照亮处最要紧，其次少压首页上别的字。
    const overlap = box => holes.reduce((sum, h) => sum + shared(box, h, 8), 0);
    const price = box => overlap(box) * 100 + soft.reduce((sum, h) => sum + shared(box, h, 0), 0) / 100;
    const fit = (side, width) => {
      words.style.width = `${width}px`;
      const tall = words.offsetHeight, middle = (first.y + first.b) / 2;
      let x = side === 'left' ? first.x - gap - width : side === 'right' ? first.r + gap : mid - width / 2;
      let y = side === 'below' ? first.b + gap : side === 'above' ? first.y - gap - tall : side === 'middle' ? (high - tall) / 2 : middle - tall / 2;
      x = clamp(x, edge, wide - edge - width); y = clamp(y, edge, high - edge - tall);
      const box = { x, y, r: x + width, b: y + tall, width };
      return { ...box, cost: price(box) + (tall > high - edge * 2 ? 1e7 : 0) };
    };
    const tries = [];
    for (const side of ['below', 'above', 'middle']) tries.push(fit(side, most));
    for (const [side, room] of [['right', wide - first.r - gap - edge], ['left', first.x - gap - edge]]) if (room >= 170) tries.push(fit(side, Math.min(most, room)));
    // 手机横着时上下都窄，说明靠一边、细一些。
    for (const x of [edge, wide - edge - 250]) if (wide > high) { words.style.width = '250px'; const tall = words.offsetHeight, y = clamp((high - tall) / 2, edge, high - edge - tall), box = { x, y, r: x + 250, b: y + tall, width: 250 }; tries.push({ ...box, cost: price(box) + 1 }); }
    const best = tries.reduce((a, b) => b.cost < a.cost ? b : a);
    words.style.cssText = `left:${best.x}px;top:${best.y}px;width:${best.width}px`;
    // 实在让不开时，说明自己垫一块黑底。
    words.toggleAttribute('data-plate', overlap(best) > 0);
    const heading = words.querySelector('h2').getBoundingClientRect(), own = { x: best.x, y: heading.top, r: best.r, b: best.b };
    for (const hole of holes) {
      const frame = draw('rect', 'lt-tour-frame');
      for (const [key, value] of Object.entries({ x: hole.x, y: hole.y, width: hole.r - hole.x, height: hole.b - hole.y })) frame.setAttribute(key, value);
      // 两边上下（或左右）有重叠就走直线，否则从最近的角连过去。
      const near = (a0, a1, b0, b1) => Math.max(a0, b0) <= Math.min(a1, b1) ? Array(2).fill((Math.max(a0, b0) + Math.min(a1, b1)) / 2) : a1 < b0 ? [a1, b0] : [a0, b1];
      const [x1, x2] = near(own.x, own.r, hole.x, hole.r), [y1, y2] = near(best.y, best.b, hole.y, hole.b);
      const wire = draw('line', 'lt-tour-wire'), dot = draw('circle', 'lt-tour-dot');
      for (const [key, value] of Object.entries({ x1, y1, x2, y2 })) wire.setAttribute(key, value);
      for (const [key, value] of Object.entries({ cx: x2, cy: y2, r: 3 })) dot.setAttribute(key, value);
      // 线要穿过另一处照亮的地方时不画，框住就够了。
      const crosses = holes.some(h => h !== hole && Array.from({ length: 19 }, (_, i) => (i + 1) / 20).some(t => { const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; return x > h.x && x < h.r && y > h.y && y < h.b; }));
      marks.append(frame, ...crosses ? [] : [wire, dot]);
    }
  }
  dialog.addEventListener('click', event => { if (!event.target.closest('button')) go(at + 1); });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'ArrowRight') go(at + 1);
    else if (event.key === 'ArrowLeft') go(at - 1);
    // 停在按钮上时回车就是按那个按钮。
    else if (event.key === 'Enter' && !event.target.closest('button')) go(at + 1);
    else return;
    event.preventDefault();
  });
  // 首页的画面会自己动（刚进来、总览收起、窗口变大小），照亮处跟着走。
  let frame = 0, stood = '';
  const follow = () => {
    const now = [dialog.clientWidth, dialog.clientHeight, ...targets(steps[at]).flatMap(node => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })].join();
    if (now !== stood) { stood = now; place(); }
    frame = requestAnimationFrame(follow);
  };
  // 收起的动作由 panel-leave.mjs 的 PANELS 做。
  function close() { dialog.close(); }
  dialog.addEventListener('cancel', event => event.stopPropagation());
  dialog.addEventListener('close', event => {
    event.stopPropagation(); modes?.stop(); cancelAnimationFrame(frame); dialog.remove(); closed?.();
    // 手机上“指南”收在菜单里，焦点交给菜单按钮。
    (opener?.offsetParent ? opener : find('menu')).focus({ preventScroll: true });
  });
  root.append(dialog); dialog.showModal();
  show(); follow();
}
