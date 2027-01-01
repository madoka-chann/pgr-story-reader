// 全站统一的提示条：做了什么，能撤销的带“撤销”，过一会儿自己消失。以后凡是要说“做好了”或要能反悔的，都用它。
//   PGRNotice.show('《序章》记为读过。', { undo(){…}, more: ['还有一步', () => {…}] })
// 带“撤销”的留 8 秒，只是说一声的留 3.8 秒。鼠标停在上面、键盘走到上面时不计时。Ctrl+Z 也能撤销。
// 同时最多两条：一条能撤销的，一条只说一声的；新的换掉同一种旧的，换掉以后就不能再撤销。
// 资源包里的 PGRUI.toast 也改由这里显示，所以原来的提示不用逐个改。样子在 notice.css。
(() => {
  'use strict';
  const PLAIN = 3800, UNDO = 8000, DONE = 2400;
  const el = (tag, cls, ...content) => { const node = document.createElement(tag); node.className = cls; node.append(...content); return node; };
  const box = el('div', 'pgr-notices'), standing = {};
  // 对话框打开时会把外面的东西都标成“不可用”，写明 aria-live 的除外。
  box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
  const place = () => document.body.append(box);
  if (document.body) place(); else document.addEventListener('DOMContentLoaded', place);

  function button(cls, name, run) {
    const node = el('button', cls, name);
    node.type = 'button'; node.dataset.slot = 'notice'; node.onclick = run;
    return node;
  }
  // 目录和关卡地图的键摆在哪，每张图都不一样，所以出来时现量：压住了键，就在下半屏里挑压得最少、离原处最近的地方。
  function dodge() {
    box.style.marginBottom = '';
    if (document.body.dataset.pgrView !== 'home' || 'find' in document.body.dataset || document.querySelector('dialog[open]')) return;
    const own = box.getBoundingClientRect(), keys = [];
    for (const node of document.querySelectorAll('button,a[href],input,select')) {
      if (box.contains(node)) continue;
      const key = node.getBoundingClientRect();
      if (key.width > 1 && key.right > own.left && key.left < own.right && key.top < own.bottom && key.bottom > 0 && node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) keys.push(key);
    }
    const covers = lift => keys.filter(key => key.bottom > own.top - lift && key.top < own.bottom - lift).length;
    let best = 0, least = covers(0);
    for (const lift of keys.map(key => own.bottom - key.top + 8).sort((a, b) => a - b)) {
      if (!least || own.bottom - lift < innerHeight / 2) break;
      const count = lift > 0 ? covers(lift) : least;
      if (count < least) { best = lift; least = count; }
    }
    if (best) box.style.marginBottom = best + 'px';
  }
  /** 返回收起这一条的函数。 */
  function show(text, { undo, more, ms } = {}) {
    const kind = undo || more ? 'undo' : 'plain', bar = el('i', 'pgr-notice-time');
    standing[kind]?.(true);
    // `now`：马上有下一条顶上来，不用淡出。
    const close = now => {
      if (standing[kind] !== close) return;
      delete standing[kind]; clock.cancel(); node.dataset.leaving = ''; node.inert = true;
      if (now === true) node.remove(); else setTimeout(() => node.remove(), 200);
    };
    const back = () => { close(true); undo(); show('已撤销。', { ms: DONE }); };
    const node = el('div', 'pgr-notice', el('span', '', text),
      ...more ? [button('pgr-notice-more', more[0], () => { close(true); more[1](); })] : [],
      ...undo ? [button('pgr-notice-undo', '撤销', back)] : [], bar);
    node.dataset.kind = kind; node.undo = undo && back;
    box.append(node); standing[kind] = close;
    // 浏览器的模态对话框盖在一切上面，提示条要再抬到它前面才看得见。
    // 旧浏览器没有 popover，就放进那个对话框里。
    if (!box.showPopover) ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(box);
    else if (document.querySelector('dialog:modal')) { box.popover = 'manual'; if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
    dodge();
    // 细线走完就收起，所以看得出还能撤销多久。
    const clock = bar.animate([{ scale: '1 1' }, { scale: '0 1' }], { duration: ms || (kind === 'undo' ? UNDO : PLAIN), fill: 'forwards' });
    clock.onfinish = () => close();
    // 正好出在停着的鼠标底下不算停在上面，鼠标动了才算，不然它会一直不走。
    let spot, moved = false;
    node.addEventListener('pointermove', ({ clientX, clientY }) => { const now = clientX + ' ' + clientY; if (spot && spot !== now && !moved) { moved = true; held(); } spot = now; });
    node.addEventListener('pointerenter', ({ clientX, clientY }) => { spot = clientX + ' ' + clientY; });
    const held = () => { if (standing[kind] !== close) return; if (moved && node.matches(':hover') && matchMedia('(hover: hover)').matches || node.querySelector(':focus-visible')) clock.pause(); else clock.play(); };
    for (const type of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) node.addEventListener(type, () => queueMicrotask(held));
    return close;
  }
  // 下面的页面也听按键和点击；点提示条不该翻页，也不该关掉打开的面板。
  for (const type of ['click', 'wheel']) box.addEventListener(type, event => event.stopPropagation(), { passive: true });
  // 对话框在 document 的捕获阶段看有没有点到自己外面，所以按下的这几样要更早拦住。
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'touchend']) window.addEventListener(type, event => { if (box.contains(event.target)) event.stopImmediatePropagation(); }, { capture: true, passive: true });
  window.addEventListener('keydown', event => {
    const own = box.contains(event.target);
    if (own && (event.key === 'Enter' || event.key === ' ')) { event.stopImmediatePropagation(); return; }
    if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
    // 输入框里有字时，Ctrl+Z 撤销的是打的字。
    const field = event.target.closest?.('input,textarea,[contenteditable=true]');
    const last = [...box.children].findLast(node => node.undo && !('leaving' in node.dataset));
    if (!last || field && (field.value ?? field.textContent)) return;
    event.preventDefault(); event.stopImmediatePropagation(); last.undo();
  }, true);

  window.PGRNotice = Object.freeze({ show, clear() { for (const close of Object.values(standing)) close(); }, buttons: () => [...box.querySelectorAll('.pgr-notice:not([data-leaving]) button')] });
  if (window.PGRUI) window.PGRUI = Object.freeze({ ...window.PGRUI, toast: (text, { duration } = {}) => show(text, { ms: duration }) });
})();
