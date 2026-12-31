export function random(seed, lane) {
  let n = Math.imul(seed | 0, 0x45d9f3b) + Math.imul(lane | 0, 0x119de1f3);
  n = Math.imul(n ^ n >>> 16, 0x45d9f3b);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function hermite(keys, t) {
  if (!keys?.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i-1], b = keys[i];
    if (t > b[0]) continue;
    if (a[3] === null || b[2] === null) return t < b[0] ? a[1] : b[1];
    const d = b[0]-a[0], x = d ? (t-a[0])/d : 0, xx = x*x, xxx = xx*x;
    return (2*xxx-3*xx+1)*a[1] + (xxx-2*xx+x)*d*a[3] + (3*xx-2*xxx)*b[1] + (xxx-xx)*d*b[2];
  }
  return keys.at(-1)[1];
}
export function curve(v, t, r) {
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) return v[0] + r*(v[1]-v[0]);
  const high = hermite(v.high, t);
  if (!v.low) return high;
  const low = hermite(v.low, t);
  return low + r*(high-low);
}

// Two-point Gaussian quadrature is exact for each cubic Hermite segment.
// Sample strictly inside the interval so held keys never leak across a jump.
function area(keys, end) {
  if (!keys?.length) return 0;
  let sum = 0, start = 0;
  for (let i = 0; i <= keys.length && start < end; i++) {
    const stop = Math.min(end, keys[i]?.[0] ?? end);
    if (stop <= start) continue;
    const half = (stop-start)/2, mid = start+half, offset = half/Math.sqrt(3);
    sum += half*(hermite(keys, mid-offset) + hermite(keys, mid+offset));
    start = stop;
  }
  return sum;
}

// Time is normalized. Multiply by lifetime in seconds to recover displacement.
export function integral(value, end, r) {
  if (typeof value === 'number' || Array.isArray(value)) return end*curve(value, end, r);
  const high = area(value.high, end);
  if (!value.low) return high;
  const low = area(value.low, end);
  return low + r*(high-low);
}

// Invert cumulative emissions. Constant-rate emitters can request millions of
// births per cycle, so never materialize a list of continuous events.
function emissionClock(rate, duration, r) {
  if (typeof rate === 'number' || Array.isArray(rate)) {
    const hz = Math.max(0, curve(rate, 0, r));
    return {
      count: t => t*hz,
      at: n => hz && n <= duration*hz+1e-9 ? Math.min(duration,n/hz) : Infinity
    };
  }
  // Split at all authored keys, including the independent low curve. Integrate
  // nonnegative rate samples into a monotone table, even for tangent overshoot.
  const cuts = new Set([0,1]);
  for (const key of rate.high.concat(rate.low || [])) {
    if (key[0] > 0 && key[0] < 1) cuts.add(key[0]);
  }
  const times = [0], totals = [0];
  let start = 0, total = 0;
  for (const stop of [...cuts].sort((a,b)=>a-b)) {
    if (stop <= start) continue;
    const step = (stop-start)/64, offset = step/(2*Math.sqrt(3));
    for (let i=1; i<=64; i++) {
      const mid = start+(i-.5)*step;
      const sample = x => Math.max(0, curve(rate,x,r));
      total += duration*step*(sample(mid-offset)+sample(mid+offset))/2;
      times.push(duration*(start+i*step));
      totals.push(total);
    }
    start = stop;
  }
  function interpolate(xs, ys, x) {
    let lo = 0, hi = xs.length-1;
    while (hi-lo > 1) {
      const mid = (lo+hi) >> 1;
      if (xs[mid] < x) lo = mid;
      else hi = mid;
    }
    return ys[lo]+(ys[hi]-ys[lo])*(x-xs[lo])/(xs[hi]-xs[lo] || 1);
  }
  return {
    count: t => interpolate(times, totals, t),
    at: n => n > total+1e-9 ? Infinity : interpolate(totals, times, Math.min(n,total))
  };
}

function burstEvents(layer, cycle, seed) {
  const events = [];
  layer.bursts.forEach(([start,count,reps,spacing,chance],idx)=>{
    if (!count || chance <= 0) return;
    const repeats = reps===0 && spacing>0 ? Math.ceil((layer.duration-start)/spacing) : Math.max(1,reps);
    for (let k=0; k<repeats; k++) {
      const t = start+k*spacing;
      if (t > layer.duration) break;
      if (random(seed+cycle*53,k+idx*97) > chance) continue;
      const number = Math.round(curve(count,t/layer.duration,random(seed+cycle*13,k+idx*72)));
      if (number>0) events.push({t,number,index:0x1000000+Math.imul(cycle,973333)+k*8981+idx*31});
    }
  });
  return events.sort((a,b)=>a.t-b.t);
}

// One cursor per layer. Changing seed or seeking backwards replays the same
// event stream from zero. The renderer never owns simulation time.
const cursors = new WeakMap();
export function births(layer, time, seed) {
  const {duration, loop} = layer, limit = Math.min(layer.maxParticles,4096);
  if (!(duration>0 && limit>0 && time>=0 && Number.isFinite(time))) return [];
  let state = cursors.get(layer);
  if (!state || state.seed !== seed || state.time > time) {
    state = {seed, cycle:0, carry:0, active:[]};
    cursors.set(layer,state);
  }
  state.time = time;
  const active = state.active;
  function expire(now) {
    let kept = 0;
    for (const particle of active) {
      if (particle[2] > now) active[kept++] = particle;
    }
    active.length = kept;
  }
  while ((loop || state.cycle===0) && state.cycle*duration <= time) {
    const cycle = state.cycle, offset = cycle*duration;
    if (!state.clock) {
      state.clock = emissionClock(layer.rate,duration,random(seed,cycle+123));
      state.events = burstEvents(layer,cycle,seed);
      state.burst = 0;
      state.n = 1;
    }
    const {clock,events} = state;
    const burst = events[state.burst];
    const continuous = clock.at(state.n-state.carry);
    const isBurst = burst && burst.t <= continuous;
    const t = isBurst ? burst.t : continuous;
    if (t === Infinity) {
      // Low rates can emit less than one particle per loop. Keep fractional
      // credit, even when the whole cycle was rejected due to capacity.
      const total = state.carry+clock.count(duration);
      state.carry = Math.max(0,total-Math.floor(total+1e-9));
      state.cycle++;
      state.clock = null;
      continue;
    }
    const born = offset+t;
    if (born > time) break;
    expire(born);
    if (active.length === limit) {
      let free = Infinity;
      for (const particle of active) free = Math.min(free,particle[2]);
      // Skip rejected emissions, keeping events exactly at the release time.
      const until = Math.min(duration,free-offset);
      if (isBurst) state.burst++;
      else state.n++;
      state.n = Math.max(state.n,Math.ceil(state.carry+clock.count(until)-1e-9));
      continue;
    }
    const first = isBurst ? burst.index : Math.imul(cycle,250013)+state.n;
    const count = isBurst ? burst.number : 1;
    for (let i=0; i<count && active.length<limit; i++) {
      const index = first+i;
      const life = curve(layer.life,(born%duration)/duration,random(seed+Math.imul(index,3407),1));
      if (life>0) active.push([born,index,born+life]);
    }
    if (isBurst) state.burst++;
    else state.n++;
  }
  expire(time);
  return active.map(([born,index])=>[born,index]);
}
