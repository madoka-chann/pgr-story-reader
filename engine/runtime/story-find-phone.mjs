// 搜索的“筛选”，手机和电脑是同一份（用户 2027-01-01 选定）：外面只留输入框和分类，条件、读过的和“设置阅读进度”收进去。电脑上还留“列表/画面”，面板是键下面的小窗口（data-wide）。
// 手机的摆法写在 <html> 上，竖着看 data-sea，横着看 data-sew：a 顶上两排（横过来并成一排），b 靠近拇指（竖着在最下面，横着在左边），c 只留一行，分类也收起来。都没有时和原来一样。
// data-hid=b 时往下滑收起分类，往上滑再出来。其余几样（分类、筛选键、人物、面板、提示条）只是样子，在 site-design.css。
// 只搬动 story-find.mjs 已有的那几组键，不另做一份。选定后去掉 data-sea 的判断。
import { el } from './story-find-kit.mjs';

/** `parts`: the frame and the groups of keys of the search. Returns what the search has to call. */
export function mountPhone({ root, top, bar, box, body, tabs, conds, side, button, icon, changed }) {
  const small = matchMedia('(max-width:860px),(max-height:500px)'), flat = matchMedia('(orientation:landscape) and (max-height:500px)'), html = document.documentElement, outer = window.PGRScreen?.page || window;
  const word = el('span', 'sfd-word-now', '筛选'), dot = el('i', 'sfd-used');
  const more = button('sfd-filter', '', () => sheet.hidden ? open() : close(), icon('settings', 18), word, dot);
  // 面板外面的空白就是收起键，面板里不另放一颗。
  const blank = button('sfd-blank', '收起筛选', () => close());
  const panel = el('div', 'sfd-sheet-in', el('header', '', el('b', '', '筛选'))), sheet = el('div', 'sfd-sheet', blank, panel);
  panel.tabIndex = -1; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', '筛选'); sheet.hidden = true; more.setAttribute('aria-haspopup', 'true');
  const looks = side.querySelector('.sfd-looks'); let mode = '', at = '';
  function open() { root.style.setProperty('--sfd-bar-end', `${bar.offsetTop + bar.offsetHeight}px`); sheet.hidden = false; more.setAttribute('aria-expanded', 'true'); panel.focus({ preventScroll: true }); }
  function close() { if (sheet.hidden) return false; const inside = sheet.contains(document.activeElement); sheet.hidden = true; more.setAttribute('aria-expanded', 'false'); if (inside) more.focus({ preventScroll: true }); return true; }
  // 选了一类就回到结果；“设置阅读进度”换了一页，也不用再盖着。
  // 在按下的那颗键自己动手之前就收起：它一动手，这排键会重新画一遍。
  panel.addEventListener('click', event => { if (event.target.closest('.sfd-tabs button,.sfd-marks-key')) close(); }, true);
  function place() {
    const next = small.matches ? (flat.matches ? html.dataset.sew : html.dataset.sea) || '' : 'wide';
    const spot = next === 'c' || html.dataset.fat === 'c' ? 'top' : 'bar';
    if (next === mode && (!mode || spot === at)) return;
    mode = next; at = spot; close();
    if (mode && mode !== 'wide') root.dataset.phone = mode; else delete root.dataset.phone;
    root.toggleAttribute('data-wide', mode === 'wide');
    if (!mode) { more.remove(); sheet.remove(); side.append(looks); bar.append(tabs, conds, side); return; }
    panel.append(...mode === 'c' ? [tabs] : [], conds, side);
    if (mode === 'c') top.prepend(more); else { bar.append(tabs); if (at === 'top') top.lastElementChild.before(more); else bar.append(more); }
    if (mode === 'wide') bar.append(more, looks);
    else side.append(looks);
    if (sheet.parentNode !== box) box.append(sheet);
  }
  // The keyboard covers the foot of the page without making it smaller.
  const view = outer.visualViewport;
  function fit() {
    const still = Math.abs(view.scale - 1) < .02, above = still ? view.offsetTop : 0, under = still ? Math.max(0, outer.innerHeight - view.height - above) : 0;
    root.style.setProperty('--sfd-above', `${Math.round(above)}px`); root.style.setProperty('--sfd-under', `${under > 60 ? Math.round(under) : 0}px`); root.toggleAttribute('data-typing', under > 60);
  }
  // 往下滑收起分类，往上滑再出来。收起时结果区会变高，刚变完的那一下不算在滑；快到底时也不动，免得来回跳。
  let last = 0, turned = 0, far = 0;
  function tuck(on) { if (root.hasAttribute('data-tucked') === on) return; root.toggleAttribute('data-tucked', on); turned = performance.now(); }
  body.addEventListener('scroll', event => {
    const node = event.target, end = node.scrollHeight - node.clientHeight, now = Math.min(node.scrollTop, end), by = now - last; last = now; // 滑过头弹回来的那一下不算往上滑
    if (!root.dataset.phone || html.dataset.hid !== 'b' || !node.matches?.('.sfd-scroll,.sfd-flow') || performance.now() - turned < 300) return;
    if (now < 60) { far = 0; tuck(false); return; }
    if (by > 0 && now > end - 80) return;
    far = Math.sign(by) === Math.sign(far) ? far + by : by;
    if (Math.abs(far) > 24) { tuck(far > 0); far = 0; }
  }, { passive: true, capture: true });
  const again = () => { const before = mode; place(); if (mode !== before) changed(); };
  const watch = new MutationObserver(again);
  watch.observe(html, { attributeFilter: ['data-sea', 'data-sew', 'data-fat'] }); small.addEventListener('change', again); flat.addEventListener('change', again);
  if (view) { view.addEventListener('resize', fit); view.addEventListener('scroll', fit); fit(); }
  place();
  return {
    close,
    /** The box stands in a narrow column, too narrow for a sentence. */
    narrow: () => mode === 'b' && flat.matches,
    /** `count`: how many conditions hold. */
    sync(count) {
      tuck(false);
      if (!mode) return;
      const some = !conds.hidden || [...side.children].some(node => !node.hidden), now = mode === 'c' && !tabs.hidden && tabs.querySelector('[aria-pressed=true]')?.textContent;
      more.hidden = !some && !(mode === 'c' && !tabs.hidden); if (more.hidden) close();
      word.textContent = now || '筛选'; dot.textContent = count || ''; dot.hidden = !count;
      more.setAttribute('aria-label', `${now ? `正在找：${now}，` : ''}筛选${count ? `，${count} 个条件` : ''}`);
    },
    stop() { watch.disconnect(); small.removeEventListener('change', again); flat.removeEventListener('change', again); view?.removeEventListener('resize', fit); view?.removeEventListener('scroll', fit); },
  };
}
