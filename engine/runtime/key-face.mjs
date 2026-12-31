// 返回和主页的样子：图标加字，和全站别的按键同一种（site-look.css）。普通脚本（stage-native-detail.js）也要用，所以放在 window 上。
import ICONS from './icons.json';

/** 一个图标，名字见 icons.json。普通脚本（battle-reader.js）要用。 */
window.PGRIconFace = name => {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 256 256'); svg.setAttribute('fill', 'currentColor'); svg.setAttribute('aria-hidden', 'true');
  for (const [i, d] of ICONS[name].entries()) { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); if (!i) path.setAttribute('opacity', '.2'); svg.append(path); }
  return svg;
};

window.PGRKeyFace = name => {
  const box = document.createElement('span'), label = document.createElement('b');
  box.className = 'key-face'; box.setAttribute('aria-hidden', 'true');
  label.textContent = name === 'back' ? '返回' : '主页';
  box.append(window.PGRIconFace(name === 'back' ? 'back' : 'home'), label);
  return box;
};
