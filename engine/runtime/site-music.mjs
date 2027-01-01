// 目录和关卡地图的背景音乐。目录放游戏登录界面那首，地图放它在游戏里的那首，哪张放哪首在 PGRSiteMusicData（scripts/site-music.cjs 做）。
// 阅读时的声音归阅读器管，进了剧情这里就停。
import { opusCaf, playsOggOpus } from '../../src/lib/opusCaf.ts';

// 登录界面那首录得很响（约 -10 LUFS），所以这个数看着小，听着是垫在下面的音量。
const KEY = 'pgr-site-music', TOLD = 'pgr-music-told', VOLUME = .18, FADE = 500;
const data = () => window.PGRSiteMusicData, body = document.body;
let on = true;
let told = false;
try { on = localStorage.getItem(KEY) !== 'off'; told = !!localStorage.getItem(TOLD); } catch {}
// cue 是播放器里装着的那首，coming 是正在准备的那首。
let place = null, cue = null, coming = null, audio = null, blob = '', turn = 0, fading = 0, blocked = false, loaded = document.readyState === 'complete', login = 0;
const films = new Set();

const loud = film => film.isConnected && !film.paused && !film.ended && !film.muted && film.volume > 0;
// 嵌在别的网页里时不出声。
const wanted = () => on && loaded && window === parent && !document.hidden && body.dataset.pgrView === 'home' && data() && ![...films].some(loud) ?
  place === null ? data().login : data().maps[place] || data().main : null;

// iPhone 和 iPad 不理会 audio.volume，一直按最响放，所以改从 Web Audio 过一道来调。别的浏览器不用绕这一道。
const FIXED = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
let context = null, gain = null;
function route() {
  try {
    context = new AudioContext(); gain = context.createGain(); gain.gain.value = 0;
    context.createMediaElementSource(audio).connect(gain).connect(context.destination);
    // 静音键会关掉 Web Audio，但不影响直接播放。声明为播放类，和原来一样。
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    // 来电话、切走时系统会停掉它，读者回来点一下再接上。
    context.onstatechange = () => { if (context.state !== 'running' && !audio.paused) blocked = true; };
  } catch { gain = null; }
}
const level = () => gain ? gain.gain.value : audio.volume;
const setLevel = value => { if (gain) gain.gain.value = value; else audio.volume = value; };

function fade(to, done) {
  clearInterval(fading);
  const from = level(), start = performance.now();
  fading = setInterval(() => {
    const k = Math.min(1, (performance.now() - start) / FADE);
    setLevel(from + (to - from) * k);
    if (k === 1) { clearInterval(fading); done?.(); }
  }, 25);
}
function start() {
  const mine = turn;
  // 两样都要在读者点的那一下里叫醒。
  if (gain && context.state !== 'running') context.resume().then(() => { if (mine === turn && !audio.paused) { blocked = false; fade(VOLUME); tell(); } }, () => {});
  audio.play().then(() => { if (mine === turn) { blocked = !!gain && context.state !== 'running'; if (!blocked) { fade(VOLUME); tell(); } } },
    // 浏览器要等读者点过页面才放声音。先记着，点了再放。
    error => { if (mine === turn) blocked = error.name === 'NotAllowedError'; });
}
// 头一次响起来时说一声已经开了，带“关掉”，只说一次。排在公告、第一次来的提示和别的窗口后面；安装提醒等它说完（life-tree-view.mjs 的 remind）。
const BUSY = 'dialog[open],pgr-dialog[open],.lt-root[data-stride],.lt-root[data-era=true],.lt-gate,.lt-first,.lt-menu,.lt-drawer:not(.lt-closed),.sfd,.pgr-notice:not([data-leaving])';
const heard = () => on && !!audio && !audio.paused && !blocked;
let telling = 0;
function known() { told = true; try { localStorage.setItem(TOLD, '1'); } catch { /* 只在这一页有效 */ } }
function tell() {
  clearTimeout(telling);
  if (told || !heard()) return;
  const shown = name => document.querySelector(name)?.checkVisibility();
  if (!shown('.gd-top .gd-music') && !shown('.lt-menu-open') || document.hidden || window.PGRSiteNews?.waiting || document.querySelector(BUSY)) { telling = setTimeout(tell, 500); return; }
  known();
  // 地图顶上的开关要跟着变，所以有它就点它。
  PGRNotice.show('背景音乐已开启', { more: ['关掉', () => { const key = document.querySelector('.gd-top .gd-music'); if (key) { if (on) key.click(); } else PGRSiteMusic.turn(false); }] });
}
// 音乐一下载就占满线路，图要晚一两秒才齐。所以让图先下，但等得有限。看过的图在浏览器里，不用等。
// 首页的立体塔有近 2 MB，也等它到。
let landed = 0, tower = false;
new PerformanceObserver(list => {
  for (const { name, responseEnd } of list.getEntries()) {
    if (!name.includes('/audio/')) landed = Math.max(landed, responseEnd);
    tower ||= name.includes('/hetero-tower');
  }
}).observe({ type: 'resource', buffered: true });
const drawing = () => [...document.images].some(image => !image.complete && image.loading !== 'lazy' && image.checkVisibility());
async function pictures(mine, home) {
  for (const from = performance.now(); mine === turn && (home && !tower || drawing() || performance.now() - landed < 500) && performance.now() - from < (home ? 4000 : 2000);) await new Promise(done => setTimeout(done, 100));
}
async function load(next) {
  const track = data().tracks[next], mine = turn, url = '/' + track.file;
  coming = next;
  await pictures(mine, next === data().login);
  if (mine !== turn) return;
  let source = url;
  if (!playsOggOpus()) {
    try {
      const answer = await fetch(url);
      if (!answer.ok) throw Error(answer.status);
      source = URL.createObjectURL(opusCaf(new Uint8Array(await answer.arrayBuffer())));
    } catch { if (mine === turn) coming = null; return; }
    if (mine !== turn) { URL.revokeObjectURL(source); return; }
  }
  if (blob) URL.revokeObjectURL(blob);
  blob = source === url ? '' : source;
  audio.loop = !track.loop;
  audio.src = source;
  cue = next; coming = null;
  // 从地图回来，登录界面那首接着放。
  if (next === data().login && login) audio.currentTime = login;
  start();
}
function update() {
  const next = wanted();
  if (!next && !audio) return;
  audio ||= Object.assign(new Audio(), { preload: 'metadata', volume: 0, onended() {
    audio.currentTime = data().tracks[cue].loop; start();
  } });
  if (FIXED && !context) route();
  if (next && next === coming) return;
  if (next && next === cue && !coming) { if (audio.paused || blocked) { turn++; start(); } else fade(VOLUME); return; }
  const mine = ++turn, playing = !audio.paused;
  blocked = false; coming = null;
  const quiet = () => {
    if (mine !== turn) return;
    if (cue === data()?.login) login = audio.currentTime;
    audio.pause();
    if (next && next === cue) start(); else if (next) load(next);
  };
  if (playing && !document.hidden) fade(0, quiet); else quiet();
}
// 换页面时会连着说几次去哪，只听最后一次。
let waiting = 0;
const soon = () => { clearTimeout(waiting); waiting = setTimeout(update); };

// 先让首页的图和字下完，再下音乐。读者先动手就不等了。
if (!loaded) addEventListener('load', () => setTimeout(() => { loaded = true; soon(); }, 300), { once: true });
for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => {
  if (blocked && wanted() === cue) { turn++; start(); }
}, true);
document.addEventListener('visibilitychange', soon);
new MutationObserver(soon).observe(body, { attributeFilter: ['data-pgr-view'] });
// 目录里放视频时让开，放完接着。
document.addEventListener('play', ({ target }) => {
  if (target.localName !== 'video' || films.has(target)) { soon(); return; }
  films.add(target);
  for (const type of ['pause', 'ended', 'volumechange', 'emptied']) target.addEventListener(type, soon);
  soon();
}, true);

window.PGRSiteMusic = {
  /** 读者到了哪：地图的名字，或者空，指目录。 */
  at(key) { place = key == null ? null : String(key).toLowerCase(); soon(); },
  get ready() { return !!data(); },
  get on() { return on; },
  /** 正在响，但还没说过在哪关。 */
  get telling() { return !told && heard(); },
  turn(value) {
    on = value; known();
    try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch {}
    update();
  },
};
