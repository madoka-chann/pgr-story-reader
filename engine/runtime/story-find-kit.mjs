// 全库搜索几个文件共用的小零件：做节点、放图、记最近搜过的字。
import { largePictureOf, pictureOf } from './story-finder.mjs';

export const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content.filter(item => item != null && item !== false)); return node; };
// Titles follow the language of the interface. What people say follows the language of the story.
export const titleOf = entry => entry.regionalNames?.[PGRText.lang] || entry.title;
export const isField = node => Boolean(node?.closest?.('input,textarea,select,[contenteditable=true]'));

const RECENT = 'pgr-find-recent';
export const recent = {
  get() { try { const list = JSON.parse(localStorage.getItem(RECENT)); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; } catch { return []; } },
  set(list) { try { localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 8))); } catch { /* kept nowhere, which is fine */ } },
  add(words) { if (words) this.set([words, ...this.get().filter(item => item !== words)]); },
};

// A picture that tries its sources in turn. Without any it stays an empty ground with a letter.
export function picture(cls, sources, letter = '') {
  const box = el('i', cls), left = sources.filter(Boolean), bare = () => { box.classList.add('sfd-bare'); box.textContent = letter; };
  if (!left.length) { bare(); return box; }
  const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
  img.onerror = () => { left.shift(); if (left.length) img.src = left[0]; else bare(); };
  img.src = left[0]; box.append(img); if (sources.portrait) box.classList.add('sfd-upright');
  return box;
}
// 没有立绘的人，用演出里的人物图，裁成和立绘一样的 3:4。每张图里人的高低、左右都不同，资源里的脸部位置也有不少是默认值，
// 所以从图上找头顶，按同一个比例裁，头就都差不多大。取不到图时留着原来的小头像。
const TALL = .66, ABOVE = .035; // 裁下的一块占原图多高；头顶上面留多少
// 最高处不是头的几个，和要看全才认得出的几样东西：头顶、左右正中、裁多高。编号是演出里的人物编号。
const SET = {
  500208: [.16, .64], 500211: [.16, .64], // 熊人、马丁：头低在胸前
  500209: [.04, .3], 500436: [.07, .545], 500075: [.04, .5], // 安博莉亚的披风、哈姆雷特的手杖、海森旁边的光球
  501560: [.04, .42, .95], 500471: [0, .5, 1], 500798: [.08, .5, .8], 500443: [0, .5, 1], 500096: [0, .5, 1], // 饼干、医疗机、无人机、鲸鱼、突击堡垒
};
function headOf(img) {
  const tall = 108, wide = Math.max(1, Math.round(tall * img.naturalWidth / img.naturalHeight)), canvas = document.createElement('canvas');
  canvas.width = wide; canvas.height = tall;
  const pen = canvas.getContext('2d', { willReadFrequently: true }); pen.drawImage(img, 0, 0, wide, tall);
  const data = pen.getImageData(0, 0, wide, tall).data, solid = (x, y) => data[(y * wide + x) * 4 + 3] > 128;
  // 头是连着的一片。伸得更高的枪、天线和发丝很细，不算。
  const run = y => { let best = [0, 0], from = -1; for (let x = 0; x <= wide; x++) if (x < wide && solid(x, y)) { if (from < 0) from = x; } else if (from >= 0) { if (x - from > best[1] - best[0]) best = [from, x]; from = -1; } return best; };
  for (let y = 0; y < tall; y++) {
    if (run(y)[1] - run(y)[0] < 7) continue;
    let sum = 0, rows = 0; for (let at = y + 3; at < Math.min(tall, y + 13); at++) { const [a, b] = run(at); if (b > a) { sum += (a + b) / 2; rows++; } }
    return { top: y / tall, middle: rows ? sum / rows / wide : .5 };
  }
  return { top: 0, middle: .5 };
}
export function figure(cls, role, face, letter = '') {
  const box = picture(cls, [face], letter), img = el('img', 'sfd-figure'); img.alt = ''; img.decoding = 'async'; img.loading = 'lazy';
  box.classList.add('sfd-small');
  img.onload = () => {
    const [atTop = 0, atMiddle = .5, tall = TALL] = SET[role] || [];
    let head = { top: atTop, middle: atMiddle }; if (!SET[role]) try { head = headOf(img); } catch { /* 读不到像素时取正中间 */ }
    const ratio = img.naturalWidth / img.naturalHeight, wide = tall * .75 / ratio; // 裁下的一块占原图多宽
    const left = wide < 1 ? Math.min(1 - wide, Math.max(0, head.middle - wide / 2)) : (1 - wide) / 2, top = Math.min(1 - tall, Math.max(0, head.top - ABOVE));
    Object.assign(img.style, { width: `${100 / wide}%`, height: `${100 / tall}%`, left: `${-left / wide * 100}%`, top: `${-top / tall * 100}%`, transformOrigin: `${(left + wide / 2) * 100}% ${(top + tall / 2) * 100}%` });
    box.classList.remove('sfd-small', 'sfd-bare'); box.replaceChildren(img);
  };
  img.onerror = () => img.remove();
  PGRLocal.movieAssets().then(() => { const body = PGRActors.media(PGRArt.roles?.[role]?.body, PGRArt, 'art/manifest.js'); if (body) { img.src = body.src; box.append(img); } }).catch(() => {});
  return box;
}
// The picture of a place. It is drawn once it has come, because the first source may be missing.
export function placePicture(image, large = false) {
  const img = large ? largePictureOf(image) : pictureOf(image), box = el('i', 'sfd-pic sfd-late', img);
  img.addEventListener('load', () => box.classList.remove('sfd-late'));
  return box;
}
