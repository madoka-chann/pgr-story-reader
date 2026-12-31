// Camera and chapter line for the 3D story directory. Plain maths with no renderer, so the chapter cards
// keep working when WebGL is missing or still loading. The stage draws with the same matrices.
export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The model is a colossus next to the chapter cards, and the reader climbs it from the first chapter to the last.
// CLIMB: the heights of each cycle's model, in its own units, that the first and the last chapter look at.
export const SCALE = 3.2, LOOK_Y = 4.1, CLIMB = { 1: [1.15, 8.25], 2: [1, 6.2], 3: [.9, 7.3] };
export const climbPerChapter = (cycle, count) => (CLIMB[cycle][1] - CLIMB[cycle][0]) * SCALE / Math.max(1, count - 1);

// An upright phone sees only the middle of the ring, where the line is almost flat. A coil brings one whole turn into
// the picture: the ring closes right after the current cover (`fold`) to `hold` of its radius, and of a cover's size,
// and winds up around the model. Every chapter hangs nearer to the model than the one before (`narrow`), and the last
// ones touch it. Drawn in, a cover leaves the model step by step until it stands in front of the reader. `lean` lifts the far side, as if seen a little from above.
// a: a wide, flat turn that reaches from edge to edge. b: a narrow, steep one, like a spiral staircase.
export const COILS = {
  a: { step: .66, climb: .16, tall: .74, hold: [.56, .54], fold: 1.7, narrow: .055, shrink: .055, lean: .15 },
  b: { step: 1.02, climb: .17, tall: .98, hold: [.51, .46], fold: 2.2, narrow: .05, shrink: .07, lean: .10 },
};
// Radius, height and size at `d` chapters from the current one. Behind it, and without a coil, the line is as it always was.
// The stage's shader repeats this for the track.
export function coilAt(d, { radius, rise, coil }) {
  if (!coil) return { reach: radius, climb: d * rise, size: 1 };
  if (d <= 0) return { reach: radius, climb: d * coil.high * coil.climb, size: 1 };
  // `soft` starts level, so the line runs through the current cover without a corner.
  const soft = d * d / (d + .5), held = (part, rate) => (1 - part) * Math.exp(-coil.fold * soft) + part * Math.exp(-rate * soft);
  return { reach: radius * held(coil.hold[0], coil.narrow), climb: coil.high * (1 - Math.exp(-coil.climb * d)), size: held(coil.hold[1], coil.shrink) };
}

// Position of slot `u` on the chapter line. `spread` 0 is the gallery that circles the central model, 1 is the
// overview, where `grid(u)` gives the place on a flat page. The stage's shader repeats the gallery part for the track.
export function linePoint(u, h) {
  const d = u - h.current, a = d * h.step, { reach, climb } = coilAt(d, h), near = [Math.sin(a) * reach, h.y + climb + (h.coil ? (h.radius - Math.cos(a) * reach) * h.coil.lean : 0), Math.cos(a) * reach];
  if (!h.spread) return near;
  const [x, y] = h.grid(u);
  return [x, y, h.radius].map((v, i) => mix(near[i], v, h.spread));
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

export function createCamera() {
  let vp = new Float32Array(16), projection, view, distance = 13, lens = {};
  return {
    get projection() { return projection; }, get view() { return view; },
    // What a second camera needs to look the same way: the stage gives the story's tree one of its own.
    get lens() { return { ...lens, projection }; },
    // `unit`: height of one world unit at the look-at point, as a fraction of the viewport. `axis` and `horizon`
    // place that point on screen, so the picture can sit beside the panel without moving the scene.
    update({ yaw, pitch, roll = 0, lookY, axis, horizon, unit, aspect, range }) {
      distance = range; lens = { pitch, roll, unit, aspect };
      const f = 2 * distance * unit, c = Math.cos(yaw), s = Math.sin(yaw), C = Math.cos(pitch), S = Math.sin(pitch);
      const near = Math.max(.4, distance - 30), far = distance + 60;
      const eye = [s * C * distance, lookY + S * distance, c * C * distance], level = [c, 0, -s], up = [-s * S, C, -c * S], R = Math.cos(roll), Q = Math.sin(roll), X = level.map((v, i) => v * R + up[i] * Q), Y = up.map((v, i) => v * R - level[i] * Q), Z = [s * C, S, c * C];
      const at = r => -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
      view = new Float32Array([X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, at(X), at(Y), at(Z), 1]);
      projection = new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 1 - axis * 2, horizon * 2 - 1, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
      vp = multiply(projection, view);
    },
    // CSS matrix that lays a flat element on the world plane at `point`, turned by `turn` around the vertical.
    // `size` is world units per CSS pixel. Returns the screen position and magnification as well.
    place([x, y, z], turn, size, w, h) {
      const row = (r, a, b, c, d) => vp[r] * a + vp[4 + r] * b + vp[8 + r] * c + vp[12 + r] * d;
      const depth = row(3, x, y, z, 1);
      if (depth < 1) return null;
      const column = (a, b, c, d) => {
        const W = row(3, a, b, c, d) / depth;
        return [(row(0, a, b, c, d) / depth + W) * w / 2, (W - row(1, a, b, c, d) / depth) * h / 2, W];
      };
      const right = column(Math.cos(turn) * size, 0, -Math.sin(turn) * size, 0), down = column(0, -size, 0, 0), centre = column(x, y, z, 1);
      // Browsers draw a layer with any perspective in it at a fixed resolution. Facing cards have none worth keeping.
      const n = v => +v.toFixed(5), lean = v => Math.abs(v) < 2e-5 ? 0 : v.toFixed(8);
      return { x: centre[0], y: centre[1], scale: distance / depth,
        matrix: `matrix3d(${n(right[0])},${n(right[1])},0,${lean(right[2])},${n(down[0])},${n(down[1])},0,${lean(down[2])},0,0,1,0,${centre[0].toFixed(2)},${centre[1].toFixed(2)},0,1)` };
    },
  };
}
