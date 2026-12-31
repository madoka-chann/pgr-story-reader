// 样片：小窗口里的对比台。从哪一页、哪一套拖来的都行，拖来时定住当时的样子；自由摆放，列出哪里不一样，写一句，连图和摆法一起交给 Claude。只由样片服务给出，不进网站。
import { screenName } from './ui-lab-view.mjs';
import { insertInto, wordBox } from './ui-lab-words.mjs';
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run, cls = '') => { const node = el('button', cls, name); node.type = 'button'; node.onclick = run; return node; };
export const ring = n => n <= 20 ? String.fromCodePoint(0x2460 + n - 1) : `(${n})`;
const SAYINGS = ['②做成①那样', '①的形状，②的颜色', '都统一成一个', '合成一个新组件', '挑出不一致的改掉', '各取好的，混三版给我挑'];
const SAME = { 'font-size': '字的大小', 'font-weight': '字的粗细', 'line-height': '行高', color: '字的颜色', 'background-color': '底色', 'border-radius': '圆角', border: '边线', padding: '留空', gap: '里面隔多远', 'box-shadow': '阴影', opacity: '透明' };
const clean = value => /^rgba\(.*, 0\)$/.test(value) || value === 'none' || value === 'normal' || /^0px [a-z]/.test(value) ? '没有' : value.replaceAll(/(\d+\.\d{2})\d+/g, '$1');
/** 几样东西量得到的差别：[名字, 每一样的值]，全都一样的不列。 */
export function differ(items) {
  const rows = [['宽', items.map(one => one.size[0] + 'px')], ['高', items.map(one => one.size[1] + 'px')], ...Object.entries(SAME).map(([id, name]) => [name, items.map(one => clean(one.styles[id] ?? ''))])];
  return rows.filter(([, values]) => new Set(values).size > 1);
}

export function openTray(lab) {
  const table = el('div', 'ub-table'), hint = el('p', 'ub-empty', '选中的东西往这里拖。换一页、换一套，再拖第二个来比。'), text = el('textarea'), says = el('div', 'ul-row ub-quick ub-says'), diff = el('table', 'ub-diff'), told = el('small', 'ub-told'), nodes = new Map();
  let items = [], big = false, shownDiff = '', lifted = false;
  const send = key('一起交给 Claude', async () => { const { id } = await lab.ask({ op: 'group', note: text.value.trim() }) ?? {}; if (!id) return; text.value = ''; told.textContent = `交出去了，是 ${id} 号。台上的还留着，能接着比。`; const picture = await photo(); if (picture) lab.ask({ op: 'picture', id, picture }); }, 'ub-give');
  const wide = key('放大', () => { big = !big; box.toggleAttribute('data-big', big); wide.textContent = big ? '缩回去' : '放大'; });
  const clear = key('清空', () => { lifted = true; lab.ask({ op: 'off' }); });
  const box = el('section', 'ub-tray', el('header', '', el('h3', '', '对比台'), told, wide, clear, send), table, diff, says, text);
  box.ariaLabel = '对比台'; told.role = 'status'; table.append(hint); text.rows = 2; text.placeholder = '说说谁和谁怎么样。点编号就写进来'; text.ariaLabel = '对这几样的意见';
  /** 在光标那里插一段字。 */
  const insert = words => { const { selectionStart: from, selectionEnd: to } = text; text.setRangeText(words, from, to, 'end'); text.focus(); };
  says.append(...SAYINGS.map(one => key(one, () => insert((text.value.trim() && !/[，。；\s]$/.test(text.value) ? '，' : '') + one))));
  // 找个词：说的是句子里最后提到的那一样，还没提就是 ①；句尾刚写了编号的，不重复写
  const words = wordBox({ on: 'part', it: () => [...text.value.matchAll(/[①-⑳]/g)].at(-1)?.[0] ?? ring(items[0]?.n ?? 1), insert: said => { if (/[①-⑳]\s*$/.test(text.value)) text.value = text.value.replace(/[①-⑳]\s*$/, ''); text.setSelectionRange(text.value.length, text.value.length); insertInto(text, said); } });
  const place = (id, spot) => lab.ask({ op: 'spot', id, spot });

  text.after(words);
  function make(item) {
    const picture = el('img'), badge = key(ring(item.n), () => insert(ring(item.n)), 'ub-badge'), name = el('span', 'ub-from'), fade = key('透', () => { const next = item.fade ? 0 : 1; place(item.id, { fade: next }); }), off = key('×', () => { lifted = true; lab.ask({ op: 'off', id: item.id }); }), grip = el('i', 'ub-size'), node = el('div', 'ub-thing', el('div', 'ub-cap', badge, name, fade, off), picture, grip);
    node.tabIndex = 0; node.role = 'group'; picture.draggable = false; badge.title = '把编号写进句子'; fade.title = '透着看，叠在别的上面比'; fade.ariaLabel = `${ring(item.n)} 透着看`; off.ariaLabel = `拿走 ${ring(item.n)}`; let from = null;
    const show = () => { node.style.left = item.x + 'px'; node.style.top = item.y + 'px'; node.style.zIndex = item.z; picture.style.width = item.w + 'px'; };
    node.onpointerdown = event => { if (event.button || event.target.closest('button')) return; from = { at: [event.clientX, event.clientY], x: item.x, y: item.y, w: item.w, size: event.target === grip }; node.setPointerCapture(event.pointerId); item.z = Math.max(0, ...items.map(one => one.z)) + 1; show(); node.focus({ preventScroll: true }); event.preventDefault(); };
    node.onpointermove = event => { if (!from) return; const dx = event.clientX - from.at[0], dy = event.clientY - from.at[1]; if (from.size) item.w = Math.max(24, Math.round(from.w + dx)); else { item.x = Math.max(0, Math.round(from.x + dx)); item.y = Math.max(0, Math.round(from.y + dy)); } show(); };
    node.onpointerup = node.onpointercancel = () => { if (!from) return; from = null; place(item.id, { x: item.x, y: item.y, w: item.w, z: item.z }); };
    node.onkeydown = event => { if (event.target !== node) return; const step = event.shiftKey ? 10 : 1, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]; if (move) { item.x = Math.max(0, item.x + move[0]); item.y = Math.max(0, item.y + move[1]); show(); place(item.id, { x: item.x, y: item.y }); } else if (event.key === 'Delete') off.click(); else return; event.preventDefault(); };
    return { node, picture, draw(now) {
      if (!from) item = now; else item.picture = now.picture; const set = document.querySelector(`.ul-panel [data-sys="${CSS.escape(item.sys || 'now')}"]`)?.textContent ?? '', screen = screenName(item.screen);
      name.textContent = [item.name, set, screen].filter(Boolean).join('，'); name.title = name.textContent; node.ariaLabel = `${ring(item.n)} ${name.textContent}`; node.toggleAttribute('data-fade', Boolean(item.fade)); fade.setAttribute('aria-pressed', String(Boolean(item.fade)));
      const src = item.picture ? `/__lab/pic/${item.id}.webp` : ''; if (src && picture.getAttribute('src') !== src) picture.src = src; picture.alt = item.picture ? '' : '正在拍…'; picture.style.aspectRatio = `${item.size[0]} / ${item.size[1]}`; show();
    } };
  }
  /** 照台上的摆法拼成一张图。 */
  async function photo() {
    try {
      const w = Math.max(...items.map(one => one.x + one.w)) + 12, h = Math.max(...items.map(one => one.y + 30 + one.w * one.size[1] / one.size[0])) + 12, canvas = el('canvas'), scale = Math.min(2, 1800 / Math.max(w, h)); canvas.width = w * scale; canvas.height = h * scale;
      const g = canvas.getContext('2d'); g.scale(scale, scale); g.fillStyle = '#050b11'; g.fillRect(0, 0, w, h); g.font = '600 15px "Microsoft YaHei UI",sans-serif';
      for (const one of [...items].sort((a, b) => a.z - b.z)) { const { picture } = nodes.get(one.id); g.fillStyle = '#ff7d9f'; g.fillText(`${ring(one.n)} ${one.name}`, one.x + 2, one.y + 18); if (!picture.naturalWidth) continue; g.globalAlpha = one.fade ? .5 : 1; g.drawImage(picture, one.x, one.y + 28, one.w, one.w * one.size[1] / one.size[0]); g.globalAlpha = 1; }
      return canvas.toDataURL('image/webp', .9);
    } catch { return ''; }
  }
  const swatch = value => /^rgb/.test(value) ? [Object.assign(el('i'), { style: `background:${value}` }), value.replace(/^rgba?\(|\)$/g, '')] : [value];
  return {
    box, insert,
    /** 屏幕上这个位置在不在台上；在的话是台面里的哪一点。 */
    spot(x, y) { const r = table.getBoundingClientRect(); return !box.hidden && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? [Math.round(x - r.left + table.scrollLeft), Math.round(y - r.top + table.scrollTop)] : null; },
    aim(on) { box.toggleAttribute('data-aim', on); },
    draw({ tray = [], marking, lifted: many }) {
      items = tray; box.hidden = !tray.length && !marking && !box.hasAttribute('data-aim') && !lifted; hint.hidden = tray.length > 0; send.disabled = !tray.length; clear.hidden = !tray.length; text.hidden = says.hidden = words.hidden = tray.length < 1;
      for (const [id, one] of nodes) if (!tray.some(item => item.id === id)) { one.node.remove(); nodes.delete(id); }
      for (const item of tray) { let one = nodes.get(item.id); if (!one) { nodes.set(item.id, one = make(item)); table.append(one.node); } one.draw(item); }
      if (many && lifted) told.replaceChildren(`拿走了 ${many} 样。`, key('撤销', () => { lifted = false; lab.ask({ op: 'unlift' }); })); else if (told.querySelector('button')) { lifted = false; told.textContent = ''; }
      send.textContent = tray.length > 1 ? `${tray.length} 样一起交给 Claude` : '交给 Claude';
      const rows = tray.length > 1 ? differ(tray) : [], sum = JSON.stringify([tray.map(one => one.n), rows]); if (sum === shownDiff) return; shownDiff = sum; diff.hidden = tray.length < 2;
      diff.replaceChildren(...(rows.length ? [el('tr', '', el('th', '', '哪里不一样'), ...tray.map(one => el('th', '', ring(one.n)))), ...rows.map(([name, values]) => el('tr', '', el('td', '', name), ...values.map(value => el('td', '', ...swatch(value)))))] : [el('tr', '', el('td', '', '量得到的地方都一样。'))]));
    },
  };
}
