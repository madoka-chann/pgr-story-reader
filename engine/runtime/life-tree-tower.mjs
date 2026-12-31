// The Hetero-Tower, modelled from the chapter 21 story art: BgStory664 (whole tower, lit core, side masts and
// curved legs) and BgStory665 (front proportions, glitch bars and the ruins around the foot). No client mesh of
// the tower was found, so the shape is built here; no client file is needed to draw it.
const TAU = Math.PI * 2, ROOF = 7.75, FLOORS = 54, FOOT = .42;
const KIND = { steel: 0, mast: 1, cube: 2, ruin: 3, red: 4 };

// Half width against height, read off BgStory664 with the tower scaled to 9.6 units.
const PROFILE = [[0, 1.10], [1.2, .94], [2.6, .80], [4.2, .71], [6, .62], [7.75, .50], [9.9, .10]];
export function radius(y) {
  const i = Math.max(1, PROFILE.findIndex(([h]) => h >= y)), [a, r] = PROFILE[i - 1], [b, s] = PROFILE[i];
  return r + (s - r) * Math.min(1, (y - a) / (b - a));
}
// The open seam that shows the core turns slowly around the tower.
const twist = y => -.42 + y * .13;
const polar = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];

// `solid`: position, normal, then depth (0 inner to 1 outer) / height / kind / seed. Seeds above 5 float.
// `light`: position, normal, then brightness and 1 for a line or 0 for the soft core.
export function towerModel() {
  const solid = [], light = [];
  let state = 4217;
  const rnd = () => { state = state * 16807 % 2147483647; return state / 2147483647; };
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

  // Four corners in order around the face. The normal is turned away from `inside`, so winding does not matter.
  function quad(points, inside, depth, kind, seed) {
    let n = unit(cross(sub(points[2], points[0]), sub(points[3], points[1])));
    if (dot(n, sub(points[0], inside)) < 0) n = n.map(v => -v);
    for (const i of [0, 1, 2, 0, 2, 3]) solid.push(...points[i], ...n, depth[i], points[i][1], kind, seed);
  }
  // Six faces from two matching four-point rings.
  function block(low, high, kind, seed, depth = [1, 1, 1, 1]) {
    const middle = [0, 1, 2].map(k => [...low, ...high].reduce((sum, p) => sum + p[k], 0) / 8);
    quad(low, middle, depth, kind, seed); quad(high, middle, depth, kind, seed);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad([low[i], low[j], high[j], high[i]], middle, [depth[i], depth[j], depth[j], depth[i]], kind, seed);
    }
  }
  function box(x, y, z, w, h, d, turn, kind, seed, slope = 0) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const ring = (at, tilt) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * c + b * s, at + tilt * a / w, z - a * s + b * c]);
    block(ring(y, 0), ring(y + h, slope), kind, seed);
  }
  // A rectangular beam along a path. `size` gives [half width around the tower, half depth] at each step.
  function beam(path, size, kind, seed) {
    const rings = path.map((p, i) => {
      const along = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
      const around = unit(cross(unit([p[0], 0, p[2]]), along)), out = unit(cross(along, around)), [w, d] = size(i / (path.length - 1));
      return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => p.map((v, k) => v + around[k] * a + out[k] * b));
    });
    for (let i = 1; i < rings.length; i++) block(rings[i - 1], rings[i], kind, seed, [0, 0, 1, 1]);
  }

  // Floors: two banks of louvres with the lit seam between them. One bank stops lower, as in the picture.
  for (let i = 0; i < FLOORS; i++) {
    const y = FOOT + (ROOF - FOOT) * i / (FLOORS - 1), R = radius(y), seed = 1 + rnd() * 3;
    for (const side of [0, 1]) {
      if (side && y > ROOF - .62) continue;
      const wide = 1.06 + .10 * Math.sin(y * 1.7 + side * 2), middle = twist(y) + TAU / 4 + side * TAU / 2;
      const loose = rnd() < .10 ? (rnd() - .35) * .16 : 0, from = middle - wide + (rnd() - .5) * .10, to = middle + wide + (rnd() - .5) * .10;
      const parts = 9, outer = R + loose, inner = R * .60, thick = .052;
      for (let k = 0; k < parts; k++) {
        const a = from + (to - from) * k / parts, b = from + (to - from) * (k + 1) / parts;
        const ring = h => [polar(a, inner, h), polar(b, inner, h), polar(b, outer, h - .02), polar(a, outer, h - .02)];
        block(ring(y), ring(y + thick), KIND.steel, seed, [0, 0, 1, 1]);
      }
    }
  }
  // Uprights that carry the louvres, two at every edge of the seam and one behind each bank.
  for (const at of [.52, TAU / 4, TAU / 2 - .52, TAU / 2 + .52, TAU * .75, TAU - .52]) {
    const top = at > TAU / 2 ? ROOF - .62 : ROOF, path = [];
    for (let i = 0; i <= 26; i++) { const y = .2 + (top - .2) * i / 26; path.push(polar(twist(y) + at, radius(y) * .82, y)); }
    beam(path, () => [.030, .045], KIND.steel, 2);
  }
  // Two masts of unequal height hug the silhouette; a shorter pair stands behind them.
  for (const [at, start, top, w] of [[-TAU / 4, 3.1, 9.05, .050], [TAU / 4, 2.6, 8.45, .046], [TAU * .42, 3.6, 8.05, .034], [-TAU * .08 - TAU / 2, 3.4, 7.6, .034]]) {
    const path = [];
    for (let i = 0; i <= 22; i++) { const y = start + (top - start) * i / 22; path.push(polar(at, Math.max(radius(Math.min(y, ROOF)) + .07, .5), y)); }
    beam(path, t => [w * (1 - t * .35), w * 1.5 * (1 - t * .45)], KIND.mast, 1.5);
  }
  // Legs: each pair leaves the body as one, bows outward and lands apart, so neighbours cross.
  const bow = [[.05, 1.62], [.5, 1.50], [1.05, 1.46], [1.7, 1.38], [2.35, 1.20], [3.0, .97], [3.65, .81], [4.4, .73]];
  for (let i = 0; i < 5; i++) for (const lean of [-1, 1]) {
    const a = -TAU / 4 + i / 5 * TAU, path = [];
    for (let k = 0; k <= 32; k++) {
      const t = k / 32 * (bow.length - 1), j = Math.min(bow.length - 2, Math.floor(t)), f = t - j, e = f * f * (3 - 2 * f);
      const y = bow[j][0] + (bow[j + 1][0] - bow[j][0]) * f, r = bow[j][1] + (bow[j + 1][1] - bow[j][1]) * (f * .7 + e * .3);
      const s = k / 32;
      path.push(polar(a + lean * (.20 - .44 * Math.pow(s, 1.5)) + s * .30, r, y));
    }
    beam(path, t => [.026 * (1.3 - t * .6), .070 * (1.3 - t * .85)], KIND.mast, 1.2 + i * .1);
  }

  // The foot: a dark stepped podium inside a ring of broken city blocks.
  for (const [r, low, high] of [[2.02, 0, .10], [1.62, .10, .22], [1.22, .22, FOOT]]) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU, b = (i + 1) / 12 * TAU;
      quad([polar(a, r, low), polar(b, r, low), polar(b, r * .97, high), polar(a, r * .97, high)], [0, low, 0], [1, 1, 1, 1], KIND.ruin, 1);
      quad([polar(a, r * .97, high), polar(b, r * .97, high), polar(b, .02, high), polar(a, .02, high)], [0, low - 1, 0], [1, 1, 0, 0], KIND.ruin, 1);
    }
  }
  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996 + rnd() * .3, r = 2.12 + rnd() * .92, tall = (.10 + rnd() * rnd() * .72) * (1.25 - (r - 2.12) * .7), w = .06 + rnd() * .11;
    box(Math.sin(a) * r, 0, Math.cos(a) * r, w, tall, .06 + rnd() * .10, a + (rnd() - .5) * .5, KIND.ruin, 1 + rnd() * 3.5, (rnd() - .5) * tall * .5);
  }

  // Data cubes peel away from the seam, and thin glitch bars slip sideways out of the floors.
  for (let i = 0; i < 96; i++) {
    const y = 1.2 + rnd() * 8, a = twist(y) + (i % 2 ? .75 : TAU / 2 + .75) + (rnd() - .5) * .9, size = .012 + rnd() * rnd() * .048;
    box(...polar(a, radius(Math.min(y, ROOF)) + .10 + rnd() * rnd() * .75, y), size, size * 2, size, rnd() * 3, KIND.cube, 5.1 + rnd() * 20);
  }
  for (let i = 0; i < 18; i++) {
    const y = .9 + rnd() * 6.6, a = rnd() * TAU, long = .07 + rnd() * .16, r = radius(y) + long * .6;
    box(...polar(a, r, y), .012 + rnd() * .02, .02 + rnd() * .025, long, a, i % 3 ? KIND.red : KIND.steel, 1 + rnd() * 3);
  }

  // Light: a soft core that leaves the open roof as a plume, wound with fine strands.
  const rows = 60, sides = 18, spine = t => {
    const y = .3 + t * 9.7, over = Math.max(0, (y - ROOF + .4) / 2.65);
    return { y, r: y < ROOF - .4 ? radius(y) * .50 : .29 * Math.pow(Math.max(0, 1 - over), .7) + .004, k: Math.max(0, 1 - over) * Math.min(1, t * 9) };
  };
  for (let i = 0; i < rows; i++) for (let k = 0; k < sides; k++) {
    const low = spine(i / rows), high = spine((i + 1) / rows), a = k / sides * TAU, b = (k + 1) / sides * TAU;
    const points = [[a, low], [b, low], [b, high], [a, low], [b, high], [a, high]];
    for (const [at, ring] of points) light.push(...polar(at, ring.r, ring.y), Math.sin(at), 0, Math.cos(at), ring.k, 0);
  }
  for (let n = 0; n < 7; n++) {
    const turns = (n % 2 ? -1 : 1) * (1.1 + n * .17), start = n * 2.1, path = [];
    for (let i = 0; i <= 110; i++) {
      const t = i / 110, y = .35 + t * (9.25 + n % 3 * .2), over = Math.max(0, (y - ROOF) / 2.3);
      path.push({ p: polar(start + turns * t * TAU, y < ROOF ? radius(y) * (.56 + .05 * (n % 3)) : .31 * Math.max(0, 1 - over) * (1 + .5 * Math.sin(over * 3)), y), k: Math.max(0, 1 - over) * (.35 + .5 * (n % 3 === 0)) });
    }
    for (let i = 1; i < path.length; i++) {
      const w = .009, [a, b] = [path[i - 1], path[i]];
      for (const [x, z] of [[w, 0], [0, w]]) for (const [from, s] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]]) light.push(from.p[0] + x * s, from.p[1], from.p[2] + z * s, 0, 1, 0, from.k, 1);
    }
  }
  return { solid: new Float32Array(solid), light: new Float32Array(light) };
}
