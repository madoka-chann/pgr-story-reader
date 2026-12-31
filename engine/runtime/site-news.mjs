// 公告：每次进入网站弹出最新一条，旧的在目录右上角菜单的“公告”里翻看。
// 发新公告：在 engine/i18n/site-news.json 最前面加一条，编号 id 不和旧的重复；text（正文）和 links 可以不写。
// links 里写 url 的点开是链接，写 copy 的点一下复制那个号码，自己占一行。链接两个一行，所以成对放，占一行的放最后。
// 五种语言写在同一条里，各语言都一样的只写 zh。样子在 site-news.css，检查用 npm run test:news。
import NEWS from '../i18n/site-news.json';
import UPDATES from '../i18n/site-updates.json';
import { icon } from './life-tree-view.mjs';

// 看过哪几条，长期记着，管小红点。
const SEEN = 'pgr-news-seen';
// 这次进来弹过哪一条，跟着标签页走：刷新、换页不再弹，关掉再来又弹。还没轮到弹时记成 WAITING。
const VISIT = 'pgr-news-visit', WAITING = 'waiting';
const latest = NEWS[0], body = document.body;
const said = words => words[window.PGRText?.lang] ?? words.zh;

let seen = [];
try { seen = JSON.parse(localStorage.getItem(SEEN)) || []; } catch { /* 当作没看过 */ }
function read(list) {
  if (list.every(({ id }) => seen.includes(id))) return;
  seen = [...new Set([...seen, ...list.map(({ id }) => id)])];
  try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch { /* 只在这一页有效 */ }
  dispatchEvent(new Event('pgr-news'));
}

function visit(value) { try { sessionStorage.setItem(VISIT, value); return true; } catch { return false; } }
/** 这次进来还要不要弹。 */
function due() {
  // 工作台里的预览是框里的页面，好几个一起开，不弹。
  if (!latest || window !== parent) return false;
  let mark = null;
  try { mark = sessionStorage.getItem(VISIT); } catch { /* 下面按存不了算 */ }
  if (mark) return mark !== latest.id;
  // 从本站的链接开的新标签页，算同一次。
  const [entry] = performance.getEntriesByType('navigation');
  // 旧网页自己换成新版时（地址带 fresh=）来路也是本站，那不算。
  const inside = document.referrer.startsWith(location.origin + '/') && !entry?.name.includes('fresh=');
  if (visit(inside ? latest.id : WAITING)) return !inside;
  // 存不了的浏览器：刷新、后退和站内换页都不算重新进来。
  return !inside && entry?.type === 'navigate';
}

// 别的窗口、面板、第一次来的提示和指南都让它们先走完。
const BUSY = 'dialog[open],pgr-dialog[open],.lt-root[data-stride],.lt-gate,.lt-first,.lt-menu,.sfd,.sr-drawer,.tt,.sr-page[data-mode=immersive],.sr-page[data-listening]';
const playing = media => !media.paused && !media.ended && !media.muted && media.volume > 0;
function free() {
  if (document.hidden || !['home', 'reader'].includes(body.dataset.pgrView) || document.querySelector(BUSY)) return false;
  if (!document.querySelector(body.dataset.pgrView === 'home' ? '.gd-shell' : '.sr-page')) return false;
  return !document.activeElement?.matches('input:not([type=range]),textarea') && ![...document.querySelectorAll('video')].some(playing);
}

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content.filter(Boolean)); return node; };
function key(cls, name, run, ...content) {
  const node = el('button', cls, ...content);
  // data-slot：不要全站按钮指到时的强调色。
  node.type = 'button'; node.dataset.slot = 'news'; node.onclick = run;
  if (name) node.setAttribute('aria-label', name);
  return node;
}
function dateOf(date, year = true) {
  const [y, month, day] = date.split('-').map(Number);
  return window.PGRText.date(new Date(y, month - 1, day), year);
}
const copy = number => navigator.clipboard.writeText(number)
  .then(() => window.PGRNotice?.show(`${'群号'} ${number} 已复制。`), () => window.PGRNotice?.show(`没能复制，请手动输入${'群号'} ${number}。`));
function article(item) {
  const time = el('time', '', dateOf(item.date));
  time.dateTime = item.date;
  const links = (item.links || []).map(({ name, url, copy: number }) => {
    if (number) return key('pn-copy', '', () => copy(number), el('span', '', said(name)), el('small', '', number), icon('copy', 18));
    const link = el('a', '', el('span', '', said(name)), icon('external', 18));
    link.href = url; link.target = '_blank'; link.rel = 'noopener';
    return link;
  });
  return el('article', '', time, el('h3', '', said(item.title)), item.text && el('p', '', said(item.text)), links.length && el('div', 'pn-links', ...links));
}

// 更新记录：engine/i18n/site-updates.json，一天一条。只有维护者当次说要发才写，不提醒、不备草稿（docs/product-rules.md）。空着时哪里都不出现。
const KINDS = [['new', '新增'], ['better', '改进'], ['fixed', '修复']], linesOf = day => KINDS.flatMap(([kind]) => day[kind] || []);
// 同一天又上线时会多几行，也算没看过。
const fresh = UPDATES.length ? [{ id: `update-${UPDATES[0].date}-${linesOf(UPDATES[0]).length}` }] : [];
const updates = day => el('article', 'pn-day', el('h3', '', dateOf(day.date)), ...KINDS.filter(([kind]) => day[kind]?.length).map(([kind, name]) =>
  el('section', '', el('h4', '', name), el('ul', '', ...day[kind].map(line => el('li', '', said(line)))))));

/** `all`：公告板，全部公告；否则只有最新一条。有更新记录时，两处下面都多一行“最近更新”。 */
function open(all = true) {
  if (document.querySelector('dialog.pgr-news[open]')) return;
  const dialog = el('dialog', 'pgr-news'), title = el('h2'), list = el('div', 'pn-list'), keys = el('div', 'pn-keys'), before = document.activeElement;
  // 关掉和拿走一起做，不等浏览器的 close 事件。Esc 走 close 事件。只做一次：拿走后 ui-lab.mjs 会放回来收起，不能再碰。
  let off = false;
  const gone = () => { if (off) return; off = true; dialog.remove(); before?.focus({ preventScroll: true }); };
  const close = () => { try { dialog.close(); } finally { gone(); } }, done = () => key('pn-main', '', close, '知道了');
  title.id = 'pgr-news-title'; title.tabIndex = -1; dialog.setAttribute('aria-labelledby', title.id);
  // 字多时靠它上下滚，键盘也要走得到。
  list.tabIndex = 0; list.setAttribute('role', 'region'); list.setAttribute('aria-labelledby', title.id);
  // 下面还有没露出来的，边上就淡一截。
  const more = () => list.toggleAttribute('data-more', list.scrollHeight - list.scrollTop - list.clientHeight > 4);
  list.addEventListener('scroll', more, { passive: true }); new ResizeObserver(more).observe(list);
  function show(name, content, ...buttons) {
    title.textContent = name; list.replaceChildren(...content); keys.replaceChildren(...buttons.filter(Boolean)); list.scrollTop = 0; more();
    if (dialog.open) title.focus();
  }
  function news(items) {
    const row = fresh.length && key('pn-more', '', () => log(items), el('span', '', '最近更新'), el('small', '', dateOf(UPDATES[0].date, false)), icon('next', 16));
    show('公告', items.map(article), row, items.length < NEWS.length && key('', '', () => news(NEWS), '以前的公告'), done());
    read(items);
  }
  function log(from) { show('更新记录', UPDATES.map(updates), key('', '', () => news(from), '返回公告'), done()); read(fresh); }
  news(all ? NEWS : NEWS.slice(0, 1));
  // 从菜单打开的已经看到“最近更新”那一行，红点就灭。
  if (all) read(fresh);
  dialog.append(el('header', '', title, key('pn-close', '关闭公告', close, icon('close', 20))), list, keys);
  // 后面的页面也听按键；点框外面就关。
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', gone);
  body.append(dialog); dialog.showModal(); title.focus();
}

let waiting = due();
if (waiting) {
  // 页面开好以后再等一小会儿，不和首屏抢。不能弹的时候一直等着，隔一秒看一次。
  const look = () => {
    if (!free()) { setTimeout(look, 1000); return; }
    visit(latest.id); waiting = false; open(false);
  };
  const start = () => setTimeout(look, 800);
  if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
}

/** 有没看过的时 `unread` 为真，变了就在 window 上发 `pgr-news`。`waiting`：这次进来还有一条没弹。 */
window.PGRSiteNews = { open, get waiting() { return waiting; }, get unread() { return [...NEWS, ...fresh].some(({ id }) => !seen.includes(id)); }, get title() { return latest && said(latest.title); } };
