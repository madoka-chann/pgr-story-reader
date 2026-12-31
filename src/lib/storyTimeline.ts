import type { Act, Cue, Plane, Stage, Step, StoryFrame } from "./storyReader";

/** 时间轨与对白图分开。time 是从翻页起算的毫秒，duration 只控制自身的动画。 */
export type TimedStep = Step & { duration: number };
export type Hit = { asset: string; gain: number; id: number };
export type Tick = {
  time: number; stage: Stage; steps: TimedStep[]; signals: string[]; hits: Hit[];
  show: boolean; settled: boolean; leaving?: TimedStep[];
  /** 同一张图由叠层移交到底图时，两层使用相同的取景范围。 */
  handedOff?: Record<number,string>;
  /** 单幅 CG 在本轮横移中透出的左右边界，坐标与原舞台一致。 */
  pans?: Map<string,[number,number]>;
};
/** 多层只调整整块舞台。以实际透光范围或所有可见图块的并集为准，空隙和边框仍在。 */
export function portraitWindow(planes:Record<number, Plane>, tick:Tick, comic:boolean) {
  let left=1920, right=0;
  for (const [slot,p] of Object.entries(planes)) {
    if (!p.asset) continue;
    if (comic && p.art==="comic") {
      if (p.z || p.scale && p.scale!==1 || p.closeUp) return;
      const [lo,hi,mask]=p.windowX ?? [0,1920,0];
      // 上方的黑色遮幅挡住下方图层。再往上的收尾合成图仍可把可视区扩大。
      left=mask ? lo+p.x : Math.min(left,lo+p.x);
      right=mask ? hi+p.x : Math.max(right,hi+p.x);
    } else if (!comic && +slot>1 && p.art==="cg") {
      const edges=tick.pans?.get(p.asset);
      if (edges && tick.handedOff?.[+slot]!==p.asset) [left,right]=edges;
    }
  }
  left=Math.max(0,left);
  right=Math.min(1920,right);
  if (left>=right || right-left>1770) return;
  // 整数格和少量留边消化相邻图块仅几像素的压缩误差，避免合成图接替遮幅时抖动。
  const span=Math.min(1920,Math.ceil((right-left+56)/96)*96);
  const mid=Math.round((right+left)/64)*32;
  return { span, mid };
}

export type Timeline = { initial: Stage; ticks: Tick[]; textAt: number; end: number; hold: number };
export type Arrival = "play" | "restore" | "skip" | "tail";

const delay = (ms?: number) => ms && Number.isFinite(ms) && ms > 0 ? Math.min(30000, Math.round(ms)) : 0;
// 0 是音量缺省值（绝大多数有效 BGM 和音效均为 0）。静音占位由转换端核过内容摘要。
export function gain(n?: number) {
  return n && n > 0 ? Math.min(n, 1) : 1;
}
function motionTime(e: Act) {
  const c = e.cue;
  if (!c || c.skipAnimation || c.skipRoleAnim) return 0;
  if (c.duration !== undefined) {
    // 实际镜头有跨多句的慢移。个别导出异常如 501297 不拿来阻塞阅读，也不猜成毫秒。
    if (c.duration > (e.kind === "camera" ? 300 : 60)) return 0;
    return Math.max(0, Math.round(c.duration * 1000));
  }
  if (e.kind === "exit") return 200;
  if (e.kind === "actor" || e.kind === "inset") return 240;
  if (e.kind === "background") return c.needSupportAnimation || c.beginAnim ? 420 : 220;
  if (e.kind === "visual") return 360;
  if (e.kind === "animation") return 280;
  return 0;
}
function exitCue(last?: StoryFrame) {
  if (!last || last.hold || last.reply || last.kind === "choice" && last.answer !== undefined) return;
  return last.cue;
}

/** 生成稀疏时间点。并发不相加，前后等待按原顺序消耗，真实选择不会预执行。 */
export function timeline(frame: StoryFrame, last?: StoryFrame, arrival: Arrival = "play", native = false): Timeline {
  // 仅有明确计时的倒数提示按脚本自动切换，不再由用户点一次后重等 endDelay。
  const countdown = (cue?: Cue) => native && cue?.op === "CenterTips" && cue.endDelay && cue.rich?.includes("<color=")
    && /[0-9]<\/color>\s*$/.test(cue.rich) ? delay(cue.endDelay) : 0;
  const tail = arrival === "tail";
  const steps = (tail ? frame.tail : frame.steps) ?? [];
  const skip = arrival === "restore" || arrival === "skip";
  const initial = skip ? frame.stage : steps[0]?.from ?? frame.stage;
  const final = tail ? steps.at(-1)?.to ?? frame.stage : frame.stage;
  let handedOff: Tick["handedOff"];
  let pans: Tick["pans"];
  for (const { event:e, from, to } of steps) {
    if (e.kind === "camera" && e.cue?.duration && !e.cue.isPanelSpine) {
      const i=e.cue.bgIndex ?? 1, a=from.planes?.[i], b=to.planes?.[i];
      // 仅适用于本段内显隐、从同一侧横移的独立 CG。连续镜头和拼合素材不能单独变焦。
      if (i>1 && a?.art==="cg" && a.asset && b && a.x*b.x>0 && a.x!==b.x &&
          !a.y && !b.y && !a.z && !b.z && !a.anchor && !a.scale &&
          a.asset!==initial.planes?.[i]?.asset && a.asset!==final.planes?.[i]?.asset) {
        let left=Math.max(0,Math.min(a.x,b.x)), right=Math.min(1920,1920+Math.max(a.x,b.x));
        // 同一底图也可能平移到这幅画上方形成遮幅，不能越过遮幅的边缘。
        for (const [key,p] of Object.entries(from.planes ?? {})) {
          if (+key<=i || !p.asset || p.asset!==from.bg || !p.x || p.y || p.z || p.scale || p.alpha!==1) continue;
          if (p.x>0) right=Math.min(right,p.x);
          else left=Math.max(left,1920+p.x);
        }
        if (right>left) (pans ??= new Map()).set(a.asset,[left,right]);
      }
    }
    if (e.kind !== "background" || !e.asset || (e.cue?.bgIndex ?? 1) !== 1 || e.cue?.isHide) continue;
    for (const [key,plane] of Object.entries(from.planes ?? {})) {
      if (key !== "1" && plane.asset === e.asset && plane.alpha !== 0) (handedOff ??= {})[Number(key)] = e.asset;
    }
  }
  const points = new Map<number, Tick>();
  const at = (time: number) => {
    let tick = points.get(time);
    if (!tick) {
      tick = { time, stage: initial, steps: [], signals: [], hits: [], show: false, settled: false, handedOff, pans };
      points.set(time, tick);
    }
    return tick;
  };
  let now = 0, end = 0, textAt: number | undefined;
  const signal = (name?: string) => {
    if (name) at(now).signals.push(name);
  };
  function depart(c?: Cue) {
    signal(c?.endAnim);
    // 收幕在交接时完成，接下来的动作才换背景。已有的留黑与结束等待不重复叠加。
    const fade = c?.endAnim === "AniZhuanchangBegin" ? (native ? 1833.333 : 320) : 0;
    now += Math.max(fade, countdown(c) ? 0 : delay(c?.endDelay));
  }
  if (!skip) depart(exitCue(tail ? frame : last));
  for (const step of skip ? [] : steps) {
    const { event: e } = step, c = e.cue;
    // 44-1 与 44-10 战后的开场均先出底图再出人。只为没有给定时长的首个开幕模板
    // 使用 AniZhuanchangEndTimeline 的原时长，不改动带延迟的事件或场内切换。
    if (native && !last && !tail && steps.length===4 && step===steps[2] && e.kind==="actor" &&
        steps[1].event.kind==="music" && steps[3].event.cue?.beginAnim==="DialogEnable" &&
        !steps.some(({event:{cue}}) => cue?.beginDelay || cue?.endDelay || cue?.duration) &&
        now===0 && steps[0].event.kind === "background" &&
        steps[0].event.cue?.beginAnim === "AniZhuanchangEnd") now += 2000;
    now += delay(c?.beginDelay);
    const tick = at(now);
    const duration = motionTime(e);
    tick.steps.push({ ...step, duration });
    signal(c?.beginAnim);
    if (e.kind === "animation") signal(c?.animation);
    if (e.kind === "effect" && e.asset && (native || !tick.hits.some(h => h.asset === e.asset))) {
      tick.hits.push({ asset: e.asset, gain: gain(c?.volume), id: e.id });
    }
    const line = !tail && frame.id === e.id;
    if (line) textAt = now;
    // 慢镜头可在阅读期间继续，不作为自动翻页的长等待。标题和整屏停留只按 hold 一次。
    end = Math.max(end, now + Math.min(duration, tail ? 1800 : 700));
    if (line || (!tail && frame.kind === "title" && c?.animation === "ThemeEnable")) continue;
    signal(c?.endAnim);
    now += Math.max(delay(c?.endDelay), c?.isBlock && c.duration ? Math.min(duration, 10000) : 0);
  }
  textAt ??= now;
  end = Math.max(end, now);
  at(textAt).show = true;
  at(end).settled = true;
  // 退场素材仅保留到原动画结束。中间若插入别的动作，不能让它提前消失。
  const exits: { from:number; until:number; step:TimedStep }[] = [];
  for (const tick of [...points.values()]) for (const step of tick.steps) {
    const e = step.event;
    if ((e.kind === "exit" || e.kind === "layer" && !e.alpha) && step.duration) {
      const until = Math.min(end, tick.time + step.duration);
      exits.push({from:tick.time,until,step});
      at(until);
    }
  }
  const ticks = [...points.values()].sort((a, b) => a.time - b.time);
  let stage = initial;
  for (const tick of ticks) {
    stage = tick.steps.at(-1)?.to ?? stage;
    for (const exit of exits) if (tick.time >= exit.from && tick.time < exit.until) {
      (tick.leaving ??= []).push(exit.step);
    }
    tick.stage = tick.time >= textAt && !tail ? { ...stage, talk: final.talk, inset: final.inset } : stage;
    if (tick.settled) tick.stage = final;
  }
  return { initial, ticks, textAt, end, hold: skip || tail ? 0 : countdown(frame.cue) || delay(frame.hold) };
}

export type Clock = {
  now(): number;
  after(delayMs: number, run: () => void): () => void;
};
const browserClock: Clock = {
  now: () => performance.now(),
  after(ms, run) {
    const id = window.setTimeout(run, ms);
    return () => window.clearTimeout(id);
  },
};

/** 单一可暂停时钟。每次操作使先前排入任务队列的回调失效，即使正处在回调里。 */
export function playTimeline(track: Timeline, receive: (tick: Tick, fromTimer: boolean) => void, clock: Clock = browserClock) {
  let cursor = 0, elapsed = 0, since = 0, generation = 0;
  let playing = false, dead = false, cancel: (() => void) | undefined;
  function pause() {
    if (playing) elapsed += clock.now() - since;
    generation++;
    playing = false;
    cancel?.();
    cancel = undefined;
  }
  function resume() {
    if (playing || dead || cursor === track.ticks.length) return;
    playing = true;
    since = clock.now();
    const own = ++generation;
    function dispatch(fromTimer: boolean) {
      while (!dead && generation === own && cursor < track.ticks.length) {
        const tick = track.ticks[cursor];
        const remaining = tick.time - (elapsed + clock.now() - since);
        if (remaining > .5) {
          cancel = clock.after(Math.ceil(remaining), () => dispatch(true));
          return;
        }
        cursor++;
        receive(tick, fromTimer);
      }
      if (generation === own) pause();
    }
    dispatch(false);
  }
  function stop() { dead = true; pause(); }
  return { pause, resume, stop };
}
