// 面板收起。站里多半是关掉就从页面上拿走，来不及动；这里把拿走的那块原样放回去，收完再去掉。放回去的点不到，也读不到。
const root = document.documentElement;
const PANELS = '.sfd,.sfd-index,.lt-search,.lt-first,dialog.lt-page,dialog.lt-tour,dialog.lt-figure,dialog.pgr-news,dialog.sr-feedback,.sr-drawer,.sr-dismiss,.sd-detail-layer,.sd-extras-layer,.c13-detail,.gs-map-detail,.gs-native-detail,.ar-dialog', scrolled = new Map();
// 旧浏览器不认嵌套样式或没有 popover，收起动不起来，也盖不住后面。放回去只会留下一块点不动的，所以直接关掉。
const REPLAY = 'showPopover' in HTMLElement.prototype && CSS.supports('selector(&)');
document.addEventListener('scroll', ({ target }) => { if (target.nodeType === 1) scrolled.set(target, target.scrollTop); }, { capture: true, passive: true });
if (REPLAY) new MutationObserver(records => {
  for (const { target, removedNodes, nextSibling } of records) for (const node of removedNodes) {
    if (!root.dataset.sys || node.nodeType !== 1 || node.isConnected || !target.isConnected || 'leaving' in node.dataset) continue;
    if (!node.matches(PANELS)) continue;
    // 同一下里换成了另一块（点了别的关卡），旧的直接走，不在新的下面再滑一次。
    if (records.some(record => [...record.addedNodes].some(put => put.nodeType === 1 && put.classList[0] === node.classList[0]))) continue;
    target.insertBefore(node, nextSibling?.parentNode === target ? nextSibling : null);
    // 先定好最晚什么时候拿走，后面哪一步出错都不会留在页面上。
    node.dataset.leaving = ''; node.inert = true; setTimeout(() => node.remove(), 1000);
    // 动画多久就留多久。这时去读，浏览器得把整页的样式当场多算一遍，手机上会顿；等到画下一帧时再读。
    requestAnimationFrame(() => setTimeout(() => node.remove(), Math.max(0, ...[node, ...node.children].map(part => parseFloat(getComputedStyle(part).animationDuration) * 1000 || 0).filter(ms => ms < 1000))));
    if (node.localName === 'dialog') { node.popover = 'manual'; node.showPopover(); }
    for (const [box, top] of scrolled) if (node.contains(box)) box.scrollTop = top;
  }
  for (const box of scrolled.keys()) if (!box.isConnected) scrolled.delete(box);
}).observe(root, { childList: true, subtree: true });
