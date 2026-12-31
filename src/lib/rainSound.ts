import { useLayoutEffect, useState } from "react";
import { mediaUrl } from "@/lib/storyReader";
import type { Line } from "@/components/reader/library/model";
import { openAudio } from "./voicePan";

// 游戏自己的一段路面雨声，30 秒，是几条里最平稳的。文件名从客户端音效表里取。
const rainCue = "6366";
const rainEffects = new Set(["fxuirain", "fxuirainnew"]);
// 用了下雨特效，但下的不是雨。室内也会真的下雨（ZX05711BA），所以不能按背景判断。
const notRain = new Set([
  "ZX05309BA", // 仓库的消防喷淋
  "RG01206BA", // 金币化成的光雨
]);
// 场景自带的雨声里，和这一层一样响或更响的几条（-23 到 -36 LUFS）。它们响着时这一层压低 12 dB，
// 免得同一段录音叠成双份。214、4251、4291、6367 更轻，叠上去最多响 1.6 dB，压低反而会让雨忽大忽小。
const loudCues = new Set(["2597", "5959", "6359", rainCue, "6958"]);
const under = .25;
// 渐变的时间常数，单位秒。约三倍时间后基本到位。
const pace = { weather: .6, level: .1, hold: .06 };

export function isRaining(movie: string | undefined, line: Line) {
  return !notRain.has(movie ?? "") && !!line.fxState?.some(effect => rainEffects.has(effect.fxBinding?.preset ?? ""));
}

/** 文件开头有约 20 毫秒的渐起，直接循环每 30 秒会断一下。把结尾一秒叠进开头，接点两边就是录音里相邻的采样。 */
function seamless(context: AudioContext, take: AudioBuffer) {
  const rate = take.sampleRate, lead = Math.round(rate * .05), size = take.length - lead - rate;
  const from = take.getChannelData(0), loop = context.createBuffer(1, size, rate), to = loop.getChannelData(0);
  to.set(from.subarray(lead, lead + size));
  for (let i = 0; i < rate; i++) {
    const turn = i / rate * Math.PI / 2;
    to[i] = from[lead + i] * Math.sin(turn) + from[lead + size + i] * Math.cos(turn);
  }
  return loop;
}

/** 只在读者打开开关后存在，第一次遇到下雨才下载。任何一步失败都只是没有雨声。 */
export class RainSound {
  private context?: AudioContext;
  private loop?: AudioBuffer;
  private playing?: { source: AudioBufferSourceNode; gain: GainNode };
  private loading = false;
  private closed = false;
  private level = 0;
  private covered = false;
  private watch = 0;

  constructor() {
    // 浏览器要等读者点过页面才放声音。
    window.addEventListener("click", this.wake, true);
    window.addEventListener("keydown", this.wake, true);
  }

  private wake = () => {
    if (this.level) void this.context?.resume().catch(() => {});
  };

  /** level 为 0 表示读者现在不该听到声音，马上收掉；还能听但雨停了，就慢慢淡出。 */
  mix(line: Line, raining: boolean, level: number) {
    window.clearInterval(this.watch);
    this.level = raining ? level : 0;
    if (!this.level) {
      this.covered = false;
      this.fade(level ? pace.weather : pace.hold);
      return;
    }
    if (line.audioEvents?.some(cue => cue.file && loudCues.has(cue.id ?? ""))) {
      this.watch = window.setInterval(() => this.cover(!!window.PGRIntegration?.cuePlaying(loudCues)), 200);
    } else this.covered = false;
    if (this.playing) this.aim(pace.level);
    else if (!this.loading) void this.start();
  }

  private cover(covered: boolean) {
    if (covered === this.covered) return;
    this.covered = covered;
    this.aim(pace.weather);
  }

  private aim(seconds: number) {
    if (this.playing && this.context) this.playing.gain.gain.setTargetAtTime(
      this.level * (this.covered ? under : 1), this.context.currentTime, seconds);
  }

  private async start() {
    this.loading = true;
    try {
      const context = this.context ??= openAudio();
      this.wake();
      if (!this.loop) {
        const url = mediaUrl(window.PGRAudio?.cues?.[rainCue]?.file);
        if (!url) return;
        const response = await fetch(url);
        if (!response.ok) return;
        this.loop = seamless(context, await context.decodeAudioData(await response.arrayBuffer()));
      }
      // 下载期间雨可能停了，读者也可能已经离开。
      if (this.closed || !this.level || this.playing) return;
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = this.loop;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain).connect(context.destination);
      source.onended = () => {
        gain.disconnect();
        if (!this.playing && !this.closed) void context.suspend().catch(() => {});
      };
      source.start();
      this.playing = { source, gain };
      this.aim(pace.weather);
    } catch { /* 没有雨声，照常阅读 */ }
    finally { this.loading = false; }
  }

  private fade(seconds: number) {
    const { playing, context } = this;
    if (!playing || !context) return;
    this.playing = undefined;
    playing.gain.gain.setTargetAtTime(0, context.currentTime, seconds);
    playing.source.stop(context.currentTime + seconds * 6);
  }

  close() {
    this.closed = true;
    this.level = 0;
    window.clearInterval(this.watch);
    window.removeEventListener("click", this.wake, true);
    window.removeEventListener("keydown", this.wake, true);
    void this.context?.close().catch(() => {});
  }
}

export function useRainSound(on: boolean) {
  const [rain, setRain] = useState<RainSound>();
  useLayoutEffect(() => {
    if (!on) return;
    const next = new RainSound();
    setRain(next);
    return () => { setRain(undefined); next.close(); };
  }, [on]);
  return rain;
}
