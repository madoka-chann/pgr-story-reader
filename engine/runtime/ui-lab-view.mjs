// 样片：一个预览单独占一个窗口（/__lab?view=tall），以及小窗口搬走以后留下的那一页（/__lab?moved）。只由样片服务给出。
// 几个窗口用同一个频道说话：小窗口说看哪里，预览窗口说自己开着、关了。谁先开、谁重开都接得上。
export const SCREENS = { tall: ['手机竖着', 390, 844], flat: ['手机横着', 844, 390], pc: ['电脑', 1280, 720] };
/** 手机多大。横竖两个预览一起换；小窗口和单独的窗口记在同一处，换了都跟着变。 */
export const PHONES = { small: ['小手机', 360, 740], usual: ['普通手机', 390, 844], large: ['大手机', 430, 932] };
const PHONE = 'pgr-ui-lab-phone'; export let phone = 'usual';
function hold(id) { if (!Object.hasOwn(PHONES, id ?? '')) id = 'usual'; const [, w, h] = PHONES[phone = id]; SCREENS.tall.splice(1, 2, w, h); SCREENS.flat.splice(1, 2, h, w); }
try { hold(localStorage.getItem(PHONE)); } catch { /* 存不了就用普通的 */ }
export function usePhone(id) { hold(id); try { localStorage.setItem(PHONE, phone); } catch { /* 只管这一次 */ } }
export const onPhone = run => addEventListener('storage', ({ key: name, newValue }) => { if (name === PHONE) { hold(newValue); run(); } });
/** 标记和对比台上的图是在哪种屏幕上拍的。 */
export const screenName = ([w, h] = []) => Object.values(PHONES).some(([, a, b]) => a === w && b === h) ? SCREENS.tall[0] : Object.values(PHONES).some(([, a, b]) => b === w && a === h) ? SCREENS.flat[0] : w === SCREENS.pc[1] && h === SCREENS.pc[2] ? SCREENS.pc[0] : '网页';
/** 每个预览一个自己的地址：同一个地址的几个会挤在一个进程里，画一个，别的也跟着各画一遍，三个全开就是九遍（2026-12-24 量的）。 */
export const homeOf = id => `http://preview-${id}.localhost:${location.port}`;
export const air = new BroadcastChannel('pgr-lab');
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run) => { const node = el('button', '', name); node.type = 'button'; node.onclick = run; return node; };
/** 预览上面那一条：名字，截一张，拿出去或收回来。 */
export const grip = (id, snap, name, run) => { const node = el('div', 'ub-grip', el('span', '', SCREENS[id][0]), key('截图', snap), key(name, run)); node.children[1].title = '整个画面拍一张，写一句，交给 Claude'; return node; };
/** 预览里在框截图：鼠标出了预览也接着报位置，框就能贴到边。send 把话说给那个预览。 */
export function keepFraming(frame, send) {
  const catcher = el('div', 'ub-catch'), say = up => event => { const r = frame.getBoundingClientRect(), k = r.width / frame.offsetWidth; send({ frame: { x: (event.clientX - r.x) / k, y: (event.clientY - r.y) / k, up: up || !event.buttons } }); if (up || !event.buttons) end(); }, move = say(false), done = say(true);
  let over = false; const end = () => { if (over) return; over = true; catcher.remove(); removeEventListener('pointermove', move, true); removeEventListener('pointerup', done, true); frame.focus(); /* 松手后键盘还归预览，Esc 和 Ctrl+C 才管用 */ }; document.body.append(catcher); addEventListener('pointermove', move, true); addEventListener('pointerup', done, true); return end;
}
/** 按说好的位置放好自己。只有网页自己开出来的窗口才挪得动。 */
export function settle() { const at = new URLSearchParams(location.search).get('at')?.split(',').map(Number); if (at?.length !== 4 || !at.every(Number.isFinite)) return; moveTo(at[0], at[1]); resizeTo(at[2], at[3]); }

const { labView: view, labMoved: moved } = document.documentElement.dataset;
if (Object.hasOwn(SCREENS, view ?? '')) {
  const [name] = SCREENS[view], from = homeOf(view), frame = el('iframe'), screen = el('div', 'ub-screen', frame), stage = el('div', 'ub-alone', screen); let last = {}, scale = 1, unframe = null, bright = null;
  const send = task => frame.contentWindow?.postMessage({ ...task, big: scale >= .7, scale }, from), hello = () => air.postMessage({ view });
  const fit = () => { const [, w, h] = SCREENS[view]; frame.style.width = w + 'px'; frame.style.height = h + 'px'; scale = Math.min(innerWidth / w, (innerHeight - 32) / h); screen.style.width = w * scale + 'px'; screen.style.height = h * scale + 'px'; frame.style.transform = `scale(${scale})`; send({}); };
  document.title = name; frame.title = name; frame.src = from + '/'; frame.allow = 'clipboard-write'; onPhone(() => fit());
  addEventListener('message', event => { if (event.origin !== from) return; if (event.data === 'ready') { send(last); if (bright) send({ shine: bright }); } else if ('framing' in Object(event.data)) { unframe?.(); unframe = event.data.framing ? keepFraming(frame, send) : null; } else if (event.data?.stale) air.postMessage({ stale: true }); else if (event.data?.lit) air.postMessage({ lit: event.data.lit, page: view }); else if (event.data?.reach) air.postMessage({ reach: event.data.reach, page: view }); else if (event.data?.walked) air.postMessage({ walked: event.data.walked, page: view }); else if (event.data?.component) air.postMessage({ component: event.data.component }); else if (event.data?.step) air.postMessage({ step: event.data.step }); else if (event.data?.hover !== undefined) air.postMessage({ hover: event.data.hover, page: view }); });
  air.onmessage = ({ data }) => { if (data.who) hello(); if (data.to !== view && data.to !== 'all') return; if (data.close) close(); if (data.reload) location.reload(); if ('pin' in data) send({ pin: data.pin }); if ('shine' in data) send({ shine: bright = data.shine }); if ('walk' in data) send({ walk: data.walk }); if (data.go) { const { part, ...rest } = data.go; last = rest; send(data.go); } };
  addEventListener('pagehide', () => air.postMessage({ gone: view })); addEventListener('pageshow', hello);
  addEventListener('pointerover', event => { if (event.target !== frame) frame.contentWindow?.postMessage({ away: true }, from); });
  document.body.append(el('div', 'ul-lab', grip(view, () => send({ snap: true }), '收回来', () => close()), stage)); settle(); fit(); addEventListener('resize', fit); hello();
} else if (view === 'parts') {
  // “组件”单独的窗口。手机那份窗口多宽就放多大；电脑那份网页真有那么宽，只露出放得下的一栏
  const from = homeOf('parts'), frame = el('iframe'), stage = el('div', 'ub-gallery', frame), say = what => air.postMessage({ gallery: what }), hello = () => air.postMessage({ view }), keys = [['tall', '手机'], ['pc', '电脑']].map(([id, name]) => { const node = key(name, () => say({ kind: id })); node.dataset.kind = id; return node; }); let kind = '';
  const post = what => frame.contentWindow?.postMessage({ gallery: what }, from), fit = () => { if (!kind) return; const [, w] = SCREENS[kind], high = innerHeight - 52, zoom = kind === 'pc' ? 1 : Math.max(.7, Math.min(2, (innerWidth - 24) / w)), room = Math.min(w, (innerWidth - 24) / zoom); frame.style.width = w + 'px'; frame.style.height = high / zoom + 'px'; frame.style.transform = `scale(${zoom})`; frame.style.transformOrigin = '0 0'; stage.style.height = high + 'px'; stage.style.width = room * zoom + 'px'; post({ room }); };
  document.title = frame.title = '组件'; frame.allow = 'clipboard-write'; onPhone(fit); addEventListener('resize', fit); addEventListener('message', event => { if (event.origin !== from || !event.data?.gallery) return; if (event.data.gallery.ready) fit(); say(event.data.gallery); });
  air.onmessage = ({ data }) => { if (data.who) hello(); if (data.to !== view && data.to !== 'all') return; if (data.close) close(); if (data.reload) location.reload(); if (data.kind) { kind = data.kind; for (const node of keys) node.setAttribute('aria-pressed', String(node.dataset.kind === kind)); fit(); frame.src = from + '/__lab/gallery'; } if (data.gallery) post(data.gallery); };
  addEventListener('pagehide', () => air.postMessage({ gone: view })); addEventListener('pageshow', hello);
  const bar = el('div', 'ul-row ub-bar', ...keys, key('放回来', () => close())); document.body.append(el('div', 'ul-lab ub-parts', bar, stage)); settle();
} else if (moved !== undefined) {
  let left = 0; const home = () => { location.replace('/__lab'); };
  document.body.append(el('div', 'ul-lab ub-moved', el('p', '', '小窗口搬到单独的窗口里了。'), key('搬回这里', () => { air.postMessage({ to: 'all', close: true, board: true }); home(); })));
  air.onmessage = ({ data }) => { if (data.gone === 'board') left = setTimeout(home, 1200); if (data.view === 'board') clearTimeout(left); };
}
