// 目录里提醒一次“安装为应用”：什么时候该提醒，按叉以后隔多久。样子和第一次来的提示共用（life-tree-view.mjs 的 remind）。
// 第一次来先不催，看过剧情回到目录再说；第二次来还没看也说。改下面两个数就能改提醒得多勤，两个数都是猜的。
const DAYS = 30, TIMES = 2;
const ASK = 'pgr-install-ask', HERE = 'pgr-first-visit';
const DAY = 864e5;

const load = () => { try { return JSON.parse(localStorage.getItem(ASK)) || {}; } catch { return {}; } };
const save = value => { try { localStorage.setItem(ASK, JSON.stringify({ ...load(), ...value })); } catch { /* 只在这一页有效 */ } };
const mark = (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* 同上 */ } };

/** 第一次来的提示出现时记下：这一次算头一次来。 */
export const firstVisit = () => mark(HERE, '1');
/** `read`：看过剧情没有。存不了记录的浏览器不提醒，不然每次都会出来。 */
export function mayAsk(read) {
  try {
    if (sessionStorage.getItem(ASK) || !read && sessionStorage.getItem(HERE)) return false;
    const { done, closed = 0, until = 0 } = JSON.parse(localStorage.getItem(ASK)) || {};
    return !done && closed < TIMES && Date.now() >= until && Boolean(window.PGRReader?.canAsk());
  } catch { return false; }
}
/** 出来过了，这次进来不再出。 */
export const asked = () => mark(ASK, '1');
/** `closed`：按了叉。点进去看过的也先安静一阵，但不算拒绝。 */
export const quiet = closed => save({ until: Date.now() + DAYS * DAY, ...closed ? { closed: (load().closed || 0) + 1 } : {} });
addEventListener('appinstalled', () => save({ done: true }));
