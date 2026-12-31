// The way from the directory into a chapter's own stage map and back. The camera goes into the central model, mist
// closes over the picture, the page changes behind it, and the mist opens again. Going back runs the same way in
// reverse. The map itself is not touched: it is the map the stage directory always draws.
import { clamp, mix, smooth } from './life-tree-camera.mjs';

// Chapters that are entered this way. A trial for now: chapter 21, whose map already stands before the red tower.
const CODES = new Set(['21']);
export const hasGate = node => CODES.has(node.code) && Boolean(window.PGRStageDirectory?.has(node.bookId));

// Seconds for the camera, and milliseconds for the mist to close and to open. PATIENCE: how long it waits for the picture behind it.
export const APPROACH = 1.9;
const CLOSE = 620, OPEN = 800, PATIENCE = 1600;
const FINE = 132, NOISE = 128;

// Soft noise that repeats. The mist is computed small and stretched, so it costs little and stays soft.
let noise = null;
function makeNoise() {
  let seed = 11;
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  noise = new Float32Array(NOISE * NOISE);
  for (const [n, k] of [[4, .5], [8, .27], [16, .15], [32, .08]]) {
    const grid = Float32Array.from({ length: n * n }, random), at = (x, y) => grid[y % n * n + x % n];
    for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) {
      const X = x / NOISE * n, Y = y / NOISE * n, i = Math.floor(X), j = Math.floor(Y), u = smooth(0, 1, X - i), v = smooth(0, 1, Y - j);
      noise[y * NOISE + x] += k * mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
    }
  }
}
function cloud(x, y) {
  x = (x % NOISE + NOISE) % NOISE; y = (y % NOISE + NOISE) % NOISE;
  const i = x | 0, j = y | 0, I = (i + 1) % NOISE, J = (j + 1) % NOISE;
  return mix(mix(noise[j * NOISE + i], noise[j * NOISE + I], x - i), mix(noise[J * NOISE + i], noise[J * NOISE + I], x - i), y - j);
}

let mist = null;
function finish() { if (!mist) return; cancelAnimationFrame(mist.frame); clearTimeout(mist.wait); mist.canvas.remove(); mist = null; }
function begin(colour, inward) {
  finish(); if (!noise) makeNoise();
  const canvas = document.createElement('canvas');
  const shape = Math.sqrt(innerWidth / Math.max(1, innerHeight));
  Object.assign(canvas, { width: Math.round(FINE * shape), height: Math.round(FINE / shape), className: 'gd-mist' }); canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  mist = { canvas, colour, inward, since: performance.now(), k: 0, opening: false, g: canvas.getContext('2d') };
  mist.image = mist.g.createImageData(canvas.width, canvas.height);
  mist.frame = requestAnimationFrame(draw);
}
// Going in, the mist wells up from the middle and later parts from the middle. Going back, both run in reverse.
function draw(now) {
  if (!mist) return;
  const { opening, inward, colour, image, g } = mist, t = clamp((now - mist.since) / (opening ? OPEN : CLOSE), 0, 1);
  if (opening && t >= 1) { finish(); return; }
  const fromMiddle = inward, k = opening ? 1 - smooth(0, 1, t) : Math.max(mist.k, smooth(0, 1, t)); mist.k = k;
  const age = now / 1000, pull = (inward ? 1.55 : 1) * Math.exp((inward ? -.55 : .55) * (age % 1000 - (mist.start ??= age % 1000))), wide = innerWidth / Math.max(1, innerHeight), d = image.data, WIDE = image.width, HIGH = image.height;
  for (let y = 0, i = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++, i += 4) {
    const X = (x / WIDE - .5) * wide, Y = y / HIGH - .46, far = Math.min(1, Math.hypot(X, Y) / Math.hypot(wide / 2, .54));
    // One cloud bends the other, or the grid they are made on would show.
    const x_ = X * pull, y_ = Y * pull, bend = cloud(x_ * 34 + 80, y_ * 34 + 11 + age * 2) - .5;
    const n = clamp((cloud(x_ * 46 + 40 + bend * 44, y_ * 58 + 23 - age * 3 - bend * 30) * .62 + cloud(x_ * 104 + 9 - bend * 50, y_ * 122 + 71 + age * 5 + bend * 36) * .38 - .26) * 2, 0, 1);
    // Closing and opening are not mirror images: what closes from the middle must also open from the middle.
    const early = (fromMiddle !== opening ? far : 1 - far) * .62 + (1 - n) * .38, a = smooth(0, .42, k * 1.42 - early);
    const light = .19 + n * n * .74 + (1 - far) ** 2 * (.12 + n * .26);
    d[i] = Math.min(255, colour[0] * light); d[i + 1] = Math.min(255, colour[1] * light); d[i + 2] = Math.min(255, colour[2] * light); d[i + 3] = a * 255;
  }
  g.putImageData(image, 0, 0);
  mist.frame = requestAnimationFrame(draw);
}

export const mistColour = mood => (mood || [.8, .2, .2]).map(v => 26 + 190 * clamp(v, 0, 1) ** .8);
// Closes the mist, then runs `change`. A timer decides, so that a page in the background still changes.
export function closeMist(colour, inward, change, after = 0) {
  setTimeout(() => { begin(colour, inward); setTimeout(change, CLOSE + 40); }, after);
}
// Covers the picture at once, for a change that has already happened.
export function dropMist(colour, inward) { if (!mist) { begin(colour, inward); mist.k = 1; } }
// Opens the mist as soon as `ready()` says so, and in any case after a while. Does nothing without mist.
export function openMist(ready = () => true) {
  if (!mist || mist.opening) return;
  const mine = mist, until = performance.now() + PATIENCE;
  clearTimeout(mine.wait);
  (function look() {
    if (mist !== mine) return;
    if (document.hidden) { finish(); return; }
    let done = true; try { done = ready(); } catch { /* The picture is shown as it is. */ }
    if (!done && performance.now() < until) { mine.wait = setTimeout(look, 40); return; }
    mine.opening = true; mine.since = performance.now(); mine.canvas.dataset.open = '';
  })();
}
// The map is ready once its background can be drawn. Maps that bring their own picture have none to wait for.
export const mapReady = shell => { const pictures = [...shell.querySelectorAll('.sd-bg.sd-active')]; return pictures.every(img => img.complete); };

// One lamp for every stage of the chapter, on a path that climbs the front of the model from side to side, a little
// uneven as the path on the map is. `[angle, height, read]`, height from 0 to 1.
export function lampsOf(stages) {
  const rows = Math.max(1, Math.round(stages.length / 7)), each = Math.ceil(stages.length / rows);
  const highs = stages.map(s => s.high), low = Math.min(...highs), range = Math.max(...highs) - low || 1;
  return stages.map((stage, i) => {
    const row = Math.floor(i / each), at = (i % each + .5) / each, side = row % 2 ? 1 - at : at;
    return [(side - .5) * 1.75, (row + .5 + (at - .5) * .55 + ((stage.high - low) / range - .5) * .34) / rows, stage.read ? 1 : 0];
  });
}
