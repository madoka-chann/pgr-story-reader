// Line-art Tree of Life, drawn when the deployment has no client model.
const TAU = Math.PI * 2;
function random(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
export function treeLines() {
  const rnd = random(77), canopy = [], spires = [], roots = [];
  const seg = (list, a, b, k = 1, m = k) => list.push(...a, k, ...b, m);
  const rows = [], rings = 7, sides = 22;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings, row = [];
    for (let i = 0; i < sides; i++) {
      const a = (i + (r % 2) * .5) / sides * TAU, R = Math.sin(t * 1.42) * 4.75 * (1 + (rnd() - .5) * .10 * t);
      row.push([Math.sin(a) * R, 7.55 + Math.cos(t * 1.42) * 2.15 + (rnd() - .5) * .22, Math.cos(a) * R]);
    }
    rows.push(row);
  }
  for (let r = 0; r <= rings; r++) for (let i = 0; i < sides; i++) {
    const k = .16 + rnd() * .30, j = (i + 1) % sides;
    if (r) seg(canopy, rows[r][i], rows[r][j], k);
    if (r < rings) { seg(canopy, rows[r][i], rows[r + 1][i], k); seg(canopy, rows[r][i], rows[r + 1][r % 2 ? j : (i + sides - 1) % sides], k * .8); }
  }
  for (let i = 0; i < 40; i++) {
    const a = rnd() * TAU, r = .5 + rnd() * 3.3, h = 1 + rnd() * 2.6, y = 5.55;
    let x = Math.sin(a) * r, z = Math.cos(a) * r;
    const bend = y + h * (.25 + rnd() * .4), dx = (rnd() - .5) * .4;
    seg(spires, [x, y, z], [x, bend, z], .15, .5);
    seg(spires, [x, bend, z], [x + dx, bend + Math.abs(dx), z], .5);
    seg(spires, [x + dx, bend + Math.abs(dx), z], [x + dx, y + h, z], .5, 1);
    if (i % 3 === 0) {
      x += dx;
      const top = y + h, s = .10;
      for (const [p, q] of [[[-s, s * 1.6], [0, s * 3.2]], [[0, s * 3.2], [s, s * 1.6]], [[s, s * 1.6], [0, 0]], [[0, 0], [-s, s * 1.6]]]) seg(spires, [x + p[0], top + p[1], z], [x + q[0], top + q[1], z], 1);
    }
  }
  for (let i = 0; i < 34; i++) {
    let a = i / 34 * TAU, r = .15, y = 1.3;
    let from = [Math.sin(a) * r, y, Math.cos(a) * r];
    for (let k = 0; k < 6; k++) {
      r += .35 + rnd() * .75; a += (rnd() - .5) * (k % 2 ? .5 : .08); y = Math.max(.02, y * .28);
      const to = [Math.sin(a) * r, y, Math.cos(a) * r];
      seg(roots, from, to, 1 - k * .12, .88 - k * .12); from = to;
    }
  }
  const trunk = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TAU;
    let from = null;
    for (let k = 0; k <= 24; k++) {
      const t = k / 24, r = .05 + .26 * Math.pow(Math.abs(t - .55) * 1.8, 2.2), b = a + t * 2.2;
      const to = [Math.sin(b) * r, .9 + t * 7.4, Math.cos(b) * r];
      if (from) seg(trunk, from, to, .8);
      from = to;
    }
  }
  return { canopy, spires, roots, trunk };
}
