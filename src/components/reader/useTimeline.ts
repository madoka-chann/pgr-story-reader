import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { StoryFrame } from "@/lib/storyReader";
import { timeline, playTimeline, type Arrival, type Hit, type Tick } from "@/lib/storyTimeline";

export type SceneView = {
  tick: Tick; shown: boolean; settled: boolean; skipped: boolean; token: number; hold: number; forward: boolean;
};

export function useTimeline(frame: StoryFrame, last: StoryFrame | undefined, serial: number, arrival: Arrival,
  paused: boolean, receive: (hits: Hit[]) => void, native = false) {
  // 界面开关和字号变化不应重新排时间轨，也不能重复触发已经播放的声音。
  const job = useMemo(() => {
    const track = timeline(frame, last, arrival, native);
    const initial: SceneView = {
      tick: { time: 0, stage: track.initial, steps: [], signals: [], hits: [], show: false, settled: false },
      shown: false, settled: false, skipped: arrival === "restore" || arrival === "skip", token: serial, hold: track.hold, forward: arrival==="play" && !!last,
    };
    return { track, initial };
  }, [frame, last, serial, arrival, native]);
  const [state, setState] = useState<{ job: typeof job; view: SceneView }>();
  const player = useRef<ReturnType<typeof playTimeline> | null>(null);
  const fire = useRef(receive);
  useLayoutEffect(() => { fire.current = receive; });
  useLayoutEffect(() => {
    const playback = playTimeline(job.track, (tick, fromTimer) => {
      if (tick.hits.length) fire.current(tick.hits);
      const commit = () => setState({ job, view: {
        ...job.initial, tick, shown: tick.time >= job.track.textAt, settled: tick.settled,
      } });
      // 卡顿后多个关键帧可能被 React 合并，导致中间的位移和震动从未启动。
      // 仅定时器发出的动作帧需即时提交。进入和恢复在布局阶段，交给 React 正常提交。
      if (fromTimer && tick.steps.length) flushSync(commit);
      else commit();
    });
    player.current = playback;
    return () => { playback.stop(); player.current = null; };
  }, [job]);
  useLayoutEffect(() => {
    if (paused) player.current?.pause();
    else player.current?.resume();
  }, [job, paused]);
  const skip = useCallback(() => {
    player.current?.stop();
    const tick = job.track.ticks.at(-1)!;
    setState({ job, view: {
      ...job.initial, shown: true, settled: true, skipped: true, hold: 0,
      tick: { ...tick, steps: [], signals: [], hits: [], leaving: undefined },
    } });
  }, [job]);
  return { view: state?.job === job ? state.view : job.initial, skip };
}
