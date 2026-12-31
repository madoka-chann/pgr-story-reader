// The storyboard of the directory: which sky, which weather and which great scene belongs to which chapters. Places are
// chapter codes, so the list may grow. Every number here is a place on the line or a strength, never a time.
//
// A segment: [name, from, to, keys, options]. `from` and `to`: a code, or [code, chapters after it], or 'end'.
// options.notches makes it a great scene of that many wheel notches between two chapters. A key: [place 0 to 1, picture].
const DUST = { top: 0x6f5a3c, mid: 0xb08d57, low: 0xe8c98c }, NIGHT = { top: 0x050a1c, mid: 0x122048, low: 0x2c3e6c }, LEAD = { top: 0x2c333b, mid: 0x59626b, low: 0x929a9d };
const STORM = { top: 0x0c1420, mid: 0x24303f, low: 0x465667 }, SCAR = { top: 0x1b060b, mid: 0x6b1019, low: 0xc83a30 }, CLEAR = { top: 0x1d6fb8, mid: 0x5fb0e2, low: 0xd3eef8 };
const WINTER = { top: 0x0c121d, mid: 0x232f40, low: 0x55657a }, DEEP = { top: 0x05080e, mid: 0x0d1420, low: 0x1d2939 }, SUMMER = { top: 0x8fc7e8, mid: 0xcfe6ea, low: 0xfff0cf };
// Every channel and the value it has where a key does not name it.
//   ghost, red, blue, dead   how much of the tower is a shape in the mist, red, blue, a black skeleton
//   front, flip              how far the other colour has climbed the red tower. Flipped, the red is what climbs
//   stand                    0: the reader climbs the tower. 1: it stands whole on the horizon
//   rise, crack, shake       how far it is out of the ground, broken, trembling
//   look, back               the height the eye follows and how far the camera steps back in a great scene
//   tree, gold, fruit        the Tree of Life: there at all, golden from the root up, bearing covers
//   own                      1: the lamps on the ground are the chapters that have been read. 0: `lamps` of the story
//   up, hold                 snow falls upwards, and the air stands still while the reader does
export const CHANNELS = {
  ghost: 0, red: 0, blue: 0, dead: 0, front: 0, flip: 0, stand: 1, rise: 1, crack: 0, shake: 0, look: .3, back: 0, tree: 0, gold: 0, fruit: 0,
  own: 1, lamps: 0, bluelamps: 0, line: 0, hand: 0, up: 0, hold: 0, tilt: 0, years: -1,
  dust: 0, meteor: 0, rain: 0, mist: 0, snow: 0, motes: 0, fog: 0, aurora: 0, neon: 0, sea: 0, fire: 0, seam: 0, sun: 0, sx: .3, sy: .4, beam: 0, white: 0, ship: 0, house: 0, wings: 0,
  moon: 0, star: 0, moonroad: 0, car: 0, dark: 0, door: 0, beat: 0, shards: 0, ripple: 0, bridge: 0, burst: 0, wall: 0, stone: 0, river: 0, redsnow: 0,
};
const SUN = 0xfff0cc;
const BOARD = {
  1: [
    ['塔还没来', [0], '04', [[0, { ...DUST, ghost: .3, dust: .6, sun: 1, sx: .3, sy: .26 }], [1, { ...DUST, ghost: .25, dust: 1, sun: .6, sx: .32, sy: .28 }]]],
    ['黄沙里的蓝灯', '04', '08', [[0, { top: 0x54401f, mid: 0x94692f, low: 0xc79a54, ghost: .28, dust: 1.4, sun: .3, sx: .32, sy: .30 }], [.5, { top: 0x3a3222, mid: 0x6f5a34, low: 0xa07d47, ghost: .25, dust: 1, bluelamps: 26 }], [1, { ...NIGHT, ghost: .3, dust: .1, bluelamps: 14 }]]],
    ['流星火雨', '08', '11', [[0, { ...NIGHT, ghost: .33 }], [.52, { ...NIGHT, ghost: .35, meteor: 1 }], [1, { ...NIGHT, ghost: .33, meteor: .1 }]]],
    ['海上的灯', '11', ['13', -1], [[0, { ...NIGHT, ghost: .3, sea: 1, ship: 1 }], [.14, { ...NIGHT, ghost: .26, sea: 1, ship: .3, house: .7 }], [.4, { ...DEEP, ghost: .24, sea: .3, house: 1 }], [1, { ...DEEP, ghost: .3, house: .15 }]]],
    ['第一道红缝', ['13', -1], '13', [[0, { ...DEEP, ghost: .3, rain: .2 }], [.3, { top: 0x070713, mid: 0x191a35, low: 0x33253a, ghost: .35, tilt: 1, rain: .6 }], [.68, { top: 0x0c0711, mid: 0x2b1528, low: 0x7a2a30, ghost: .35, tilt: .6, seam: 1.6, rain: .5, mist: .3 }], [1, { top: 0x0e0d16, mid: 0x23212f, low: 0x5a3a42, ghost: .35, seam: 1 }]], { notches: 10 }],
    ['铅灰的天', '13', '16', [[0, { ...LEAD, top: 0x1f242b, ghost: .36, seam: .8 }], [.55, { ...LEAD, ghost: .4, seam: .6, beam: 1 }], [1, { top: 0x191a22, mid: 0x393740, low: 0x725c5c, ghost: .4, seam: .8, beam: .1 }]]],
    ['越来越少的灯', '16', '18', [[0, { top: 0x191a22, mid: 0x393740, low: 0x725c5c, ghost: .4, seam: .8, own: 0, lamps: 50 }], [.1, { top: 0xb9b4a8, mid: 0xe0d8c8, low: 0xfff4e0, ghost: .6, white: .7, own: 0, lamps: 50 }], [.24, { ...STORM, ghost: .36, seam: .8, own: 0, lamps: 44 }], [.62, { ...STORM, ghost: .36, seam: .8, own: 0, lamps: 9, wings: .25 }], [.8, { ...STORM, ghost: .36, seam: .7, own: 0, lamps: 3, wings: 1 }], [1, { ...STORM, ghost: .36, seam: .6, snow: .4 }]]],
    ['冻住的太阳', '18', '20', [[0, { top: 0x26304a, mid: 0x5d5877, low: 0xa77b8a, ghost: .4, snow: 1, sun: .8, sx: .28, sy: .50, suncol: 0xc2456f }], [.5, { ...NIGHT, ghost: .38, snow: .5, moon: 1 }], [.82, { ...NIGHT, ghost: .38, snow: .2, moon: 1, star: 1 }], [1, { ...STORM, ghost: .45, rain: .5, moon: .2 }]]],
    ['暴雨海岸', '20', 'ER03', [[0, { ...STORM, ghost: .55, rain: 1, sea: 1 }], [.6, { ...STORM, ghost: .8, rain: 1, sea: .6 }], [1, { ...STORM, ghost: .55, rain: .9, sea: .2 }]]],
    ['红塔升起', 'ER03', '21', [[0, { ...STORM, ghost: .55, rain: .9 }], [.19, { top: 0x12060c, mid: 0x4a0d18, low: 0xa02a2c, rain: .5, seam: 2, mist: .5, look: -.05 }], [.2, { top: 0x12060c, mid: 0x4a0d18, low: 0xa02a2c, red: 1, stand: 0, rise: .01, rain: .5, seam: 2, mist: .5, look: -.05 }],
      [.5, { ...SCAR, red: 1, stand: 0, rise: .52, seam: 1.8, mist: .7, shake: 1, look: .3 }], [.74, { ...SCAR, red: 1, stand: 0, seam: 1.2, mist: .6, look: .56 }], [1, { ...SCAR, red: 1, stand: 0, seam: 1, mist: .5, look: .56 }]], { notches: 10 }],
    ['由红转蓝', '21', ['21', 1], [[0, { ...SCAR, red: 1, stand: 0, seam: 1, mist: .5, look: .16 }], [.2, { ...SCAR, red: 1, stand: 0, seam: .9, mist: .5, look: .18 }], [.5, { top: 0x241a38, mid: 0x5f3a63, low: 0xb06a80, red: 1, stand: 0, front: .5, seam: .5, mist: .3, look: .42 }], [.8, { top: 0x14447e, mid: 0x4484bb, low: 0xa9cfe6, red: 1, blue: 1, stand: 0, front: 1, motes: .6, look: .66 }], [.81, { top: 0x14447e, mid: 0x4484bb, low: 0xa9cfe6, blue: 1, stand: 0, motes: .6, look: .66 }], [1, { ...CLEAR, blue: 1, stand: 0, motes: 1, look: .66 }]], { notches: 10 }],
    ['第一次晴空', ['21', 1], '25', [[0, { ...CLEAR, blue: 1, stand: 0, motes: .8, sun: .5, sx: .16, sy: .22 }], [.35, { ...CLEAR, blue: 1, stand: 0, motes: 1.6, sun: .5, sx: .16, sy: .22 }], [1, { top: 0x34406f, mid: 0xb07a6a, low: 0xffcf8d, blue: 1, stand: 0, motes: .6, sun: .9, sx: .18, sy: .44 }]]],
    ['深海与万家灯火', '25', '29', [[0, { ...STORM, blue: .8, stand: 0, rain: 1 }], [.2, { ...NIGHT, blue: .75, stand: 0, sea: 1 }], [.62, { ...NIGHT, blue: .75, stand: 0, sea: .4 }], [.86, { top: 0x1a0d18, mid: 0x4a1f2c, low: 0x8a4a3c, blue: .8, stand: 0, wall: 1, own: 0, lamps: 60 }], [1, { top: 0x1a1a2c, mid: 0x4a3a44, low: 0x9a7a5c, blue: .8, stand: 0, wall: .4, own: 0, lamps: 40 }]]],
    ['时间停住的城', '29', 'ER09', [[0, { top: 0x2e1a20, mid: 0x6a3a40, low: 0xa8706a, blue: .8, stand: 0, mist: .6, hold: 1, dust: .4 }], [.7, { top: 0x2e1f28, mid: 0x7a4a44, low: 0xc48a68, blue: .8, stand: 0, mist: .4, hold: 1, dust: .5 }], [1, { top: 0x71401f, mid: 0xc9813a, low: 0xffd08a, blue: .8, stand: 0, sun: .6, sx: .18, sy: .44, dust: .2 }]]],
    ['红光吞掉蓝光', 'ER09', '31', [[0, { top: 0x71401f, mid: 0xd98a3a, low: 0xffd98a, blue: .8, stand: 0, flip: 1, sun: .9, sx: .2, sy: .44, look: .16 }], [.02, { top: 0x71401f, mid: 0xd98a3a, low: 0xffd98a, red: 1, blue: .8, stand: 0, flip: 1, sun: .9, sx: .2, sy: .44, look: .16 }], [.3, { top: 0x5a2f22, mid: 0xb9623a, low: 0xffb86a, red: 1, blue: 1, stand: 0, flip: 1, crack: .5, front: .04, sun: .6, sx: .2, sy: .5, seam: .6, look: .18 }], [.76, { top: 0x2b1521, mid: 0x6d2a33, low: 0xb4533f, red: 1, stand: 0, flip: 1, crack: 1, front: 1, shake: 1, seam: 1.2, look: .56 }], [1, { top: 0x1f0f18, mid: 0x54202a, low: 0x93443c, red: 1, stand: 0, flip: 1, front: 1, crack: 1, seam: .9, snow: .2, look: .56 }]], { notches: 10 }],
    ['三十年，一格一格', '31', ['31', 1], [[0, { top: 0x1f0f18, mid: 0x54202a, low: 0x93443c, red: 1, flip: 1, front: 1, stand: 0, crack: 1, seam: .8, snow: .3, own: 0, lamps: 70 }], [.16, { ...WINTER, red: .3, flip: 1, front: 1, dead: 1, stand: .5, crack: .6, snow: .6, own: 0, lamps: 64, years: 0 }], [.88, { ...WINTER, flip: 1, front: 1, dead: 1, snow: 1.5, own: 0, lamps: 6, years: 30 }], [1, { ...WINTER, flip: 1, front: 1, dead: 1, snow: 1.3, own: 0, lamps: 5, years: 30 }]], { notches: 10 }],
    ['雪夜的车灯', ['31', 1], '33', [[0, { ...DEEP, dead: .9, snow: 1.2, car: .2, own: 0, lamps: 5 }], [.5, { ...DEEP, dead: .8, snow: 1, car: 1, own: 0, lamps: 5 }], [1, { ...DEEP, dead: .8, snow: 1.1, line: 1, own: 0, lamps: 9 }]]],
    ['最后一盏灯', '33', ['33', 1], [[0, { ...DEEP, dead: .7, snow: 1, own: 0, lamps: 9, line: .6 }], [.2, { ...DEEP, dead: .6, snow: .9, own: 0, lamps: 9 }], [.72, { ...DEEP, dead: .45, snow: .8, own: 0, lamps: 1 }], [.8, { ...DEEP, dead: .4, snow: .8, own: 0 }], [1, { ...DEEP, dead: .35, snow: .8, own: 0 }]], { notches: 10 }],
    ['没有灯的雪夜', ['33', 1], 'end', [[0, { ...DEEP, dead: .35, snow: .8, hand: 1, own: 0 }], [1, { ...DEEP, dead: .3, snow: 1, hand: 1, own: 0 }]]],
  ],
  2: [
    ['夏天早晨', [0], ['35', -1], [[0, { ...SUMMER, tree: .8, sun: 1, sx: .18, sy: .30, motes: .3 }], [.5, { top: 0x7fbfe6, mid: 0xbfe0ea, low: 0xffeecb, tree: .9, ghost: .16, sun: 1, sx: .18, sy: .28, motes: .5 }], [1, { top: 0x4a93b4, mid: 0x8fc4cf, low: 0xe2ecd6, tree: .9, sun: .4, sx: .18, sy: .26, sea: .3 }]]],
    ['水纹与金光', ['35', -1], '37', [[0, { top: 0x0c3a5c, mid: 0x1f6684, low: 0x6fb0b8, tree: .8, sea: 1, ripple: 1 }], [.2, { top: 0x2a4a5c, mid: 0x7a969a, low: 0xe8d8a8, tree: .9, gold: .4, fire: .8, ripple: .3 }], [1, { top: 0x4c5a6c, mid: 0x8a929a, low: 0xc9b8a4, tree: .7, gold: .2, shards: .3 }]]],
    ['碎裂的天空与霓虹雨', '37', '39', [[0, { top: 0x3a1a2c, mid: 0x7a2c3a, low: 0xc46a5c, tree: .6, shards: 1, mist: .5 }], [.45, { top: 0x0d0b26, mid: 0x33205a, low: 0xa63d86, tree: .4, rain: 1, neon: 1 }], [1, { top: 0x0c0711, mid: 0x2a1430, low: 0x5a3458, tree: .45, rain: .2, neon: .2, aurora: .4, snow: .3 }]]],
    ['红色极光', '39', '40', [[0, { top: 0x0c0711, mid: 0x2e0d1c, low: 0x5a3a4c, tree: .5, aurora: 1, snow: .6 }], [1, { top: 0x1c0a10, mid: 0x4a1a24, low: 0x7a3a3a, tree: .5, aurora: .4, mist: .8 }]]],
    ['逆行的金色暴雪', '40', ['40', 1], [[0, { top: 0x2a0a12, mid: 0x64202a, low: 0x8a3a34, tree: .2, mist: 1.3 }], [.4, { top: 0x2a0a12, mid: 0x64202a, low: 0xc98b45, tree: .8, gold: 1, mist: .8, fire: .5 }], [.72, { top: 0x2c1a1c, mid: 0x7a4a30, low: 0xf0b45c, tree: 1, gold: 1, fire: 3, mist: .2 }], [1, { top: 0x4a4a50, mid: 0x86807c, low: 0xc9bca4, tree: .5, gold: .4, fire: .4, fog: .4 }]], { notches: 10 }],
    ['没有星星的雾', ['40', 1], '42', [[0, { top: 0x767c84, mid: 0xa3a7aa, low: 0xc9c9c4, tree: .35, fog: 1 }], [.4, { top: 0x101828, mid: 0x2c3a50, low: 0x6a7688, tree: .45, fog: .35, bridge: 1 }], [.7, { top: 0x4c5660, mid: 0x7a868e, low: 0xa8b0b0, tree: .4, fog: .8 }], [1, { top: 0x33475a, mid: 0x5c6a76, low: 0x8a949a, tree: .5, gold: .3, sea: .8, rain: .7, fog: .3 }]]],
    ['灯塔与月光', '42', ['44', -1], [[0, { ...STORM, tree: .5, gold: .3, sea: 1, rain: 1.2, house: .7, fog: .3 }], [.4, { ...NIGHT, tree: .55, gold: .4, sea: 1, moon: 1, moonroad: 1, house: .5 }], [.72, { ...NIGHT, tree: .6, gold: .5, sea: 1, moon: .7, moonroad: .5, burst: 1 }], [1, { top: 0x0c0c18, mid: 0x2a1c2c, low: 0x6a4038, tree: .6, gold: .6, sea: .5 }]]],
    ['结满果实的金树', ['44', -1], '44', [[0, { top: 0x0c0c18, mid: 0x241c2c, low: 0x4a3a44, tree: .4, snow: .9 }], [.35, { top: 0x14101c, mid: 0x3a2830, low: 0x8a5c3c, tree: .8, gold: .5, snow: .4, fire: .3 }], [.75, { top: 0x1c1418, mid: 0x5a3a28, low: 0xe0a050, tree: 1, gold: 1, fruit: 1, fire: .7 }], [1, { top: 0x20101a, mid: 0x5a2a2c, low: 0xc0703c, tree: 1, gold: 1, fruit: 1, fire: .3 }]], { notches: 10 }],
    ['血色天空', '44', '45', [[0, { top: 0x20101a, mid: 0x5a2026, low: 0xb0502c, tree: 1, gold: 1, fruit: .5, mist: .5 }], [1, { top: 0x1e0508, mid: 0x6d1016, low: 0xb9372b, tree: 1, gold: 1, mist: 1, seam: 1 }]]],
    // After the last chapter the line goes on for one more place, with no chapter at its end.
    ['天空变回蓝色', '45', ['45', 1], [[0, { top: 0x1e0508, mid: 0x6d1016, low: 0xb9372b, tree: 1, gold: 1, mist: 1, seam: 1 }], [.25, { top: 0x3a0a10, mid: 0x9a3a34, low: 0x9fd0ea, tree: 1, gold: 1, mist: .7, seam: .5, redsnow: .6 }], [.65, { top: 0x155fae, mid: 0x4fa8e6, low: 0xe2f4fb, tree: 1, gold: 1, sun: .8, sx: .18, sy: .26, redsnow: 1 }], [.85, { top: 0x1a3a6c, mid: 0x4a6fa0, low: 0xf0c49a, tree: .9, gold: .8, stone: .6, fire: .2 }], [1, { top: 0x0a1428, mid: 0x1c3052, low: 0x4a6484, tree: .8, gold: .7, stone: 1, river: 1 }]], { notches: 12, last: true }],
  ],
};
// The way from the first cycle to the second: the tower goes back into the ground, darkness, three heartbeats, a door.
export const DOOR = { notches: 14, keys: [[0, { ...DEEP, dead: .5, snow: 1, own: 0 }], [.1, { ...DEEP, dead: .5, snow: 1, up: .5, own: 0 }], [.4, { ...DEEP, dead: .5, rise: .06, snow: .8, up: 1, own: 0 }], [.49, { ...DEEP, dark: 1, rise: 0, own: 0 }], [.51, { ...DEEP, dark: 1, own: 0 }], [.64, { ...SUMMER, dark: 1, beat: 1, own: 0 }], [.67, { ...SUMMER, dark: 1, own: 0 }], [.89, { ...SUMMER, dark: 1, door: .85, own: 0 }], [.93, { ...SUMMER, dark: 1, door: 1, white: .25, own: 0 }], [1, { ...SUMMER, white: .75, tree: .6, sun: 1, sx: .18, sy: .30 }]] };

const COLOURS = ['top', 'mid', 'low', 'suncol'], split = n => [n >> 16 & 255, n >> 8 & 255, n & 255];
const full = key => ({ ...CHANNELS, suncol: SUN, ...key, ...Object.fromEntries(COLOURS.map(name => [name, split(key[name] ?? (name === 'suncol' ? SUN : 0))])) });
const between = (a, b, t) => { const out = {}; for (const name in a) out[name] = COLOURS.includes(name) ? a[name].map((v, i) => v + (b[name][i] - v) * t) : a[name] + (b[name] - a[name]) * t; return out; };
// Two pictures of a counter are not mixed with no counter at all.
function draw(keys, x) {
  let i = 0; while (i < keys.length - 2 && keys[i + 1].x <= x) i++;
  const a = keys[i], b = keys[i + 1] || a, t = b.x > a.x ? Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x))) : 1, out = between(a.look, b.look, a.even ? t : t * t * (3 - 2 * t));
  if (a.look.years < 0 || b.look.years < 0) out.years = b.look.years < 0 && t < .5 ? a.look.years : a.look.years < 0 && t > .9 ? b.look.years : -1;
  return out;
}
const DOOR_KEYS = DOOR.keys.map(([x, look]) => ({ x, look: full(look), even: true }));
export const doorAt = place => draw(DOOR_KEYS, place);

// The board of one cycle on its list of chapters, or null for a list that the board does not know.
export function boardOf(nodes, cycle) {
  if (!BOARD[cycle] || nodes.length < 2) return null;
  const last = nodes.length - 1, find = place => { if (place === 'end') return last; if (typeof place?.[0] === 'number') return place[0]; const [code, by = 0] = [place].flat(), i = nodes.findIndex(node => node.code === code); return i < 0 ? NaN : i + by; };
  const list = BOARD[cycle].map(([name, from, to, keys, { notches = 0, last: after = false } = {}]) => ({ name, from: find(from), to: find(to), keys, notches, after })).filter(s => s.from >= 0 && s.to > s.from && s.to <= last + (s.after ? 1 : 0));
  if (list.length < 3) return null;
  const keys = [];
  list.forEach((s, n) => {
    const next = list[n + 1], before = list[n - 1], long = s.to - s.from, soft = before && before.to === s.from && !s.notches ? Math.min(.6, long * .3) : 0;
    s.keys.forEach(([at, look], i) => {
      if (i === s.keys.length - 1 && next?.notches && next.from === s.to) return;
      keys.push({ x: s.from + (i ? Math.max(at * long, soft + .05) : soft), look: full(look), even: Boolean(s.notches) });
    });
  });
  return { list, keys, scenes: list.filter(s => s.notches), first: keys[0].x, more: list.some(s => s.after) };
}
// The picture at a place on the line.
export const lookAt = (board, slot) => draw(board.keys, slot);
