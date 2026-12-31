import { mediaUrl, type Stage } from "@/lib/storyReader";
import { gain, type Hit } from "@/lib/storyTimeline";
import { release } from "./useSpeech";

type Channel = { el: HTMLAudioElement; scale: number; src: string };
const title = { score: "音乐暂时无法播放", fx: "音效暂时无法播放" };
const getVol = (el: HTMLAudioElement) => window.PGRSoundPrompt?.getVolume(el) ?? el.volume;
const setVol = (el: HTMLAudioElement, value: number) => window.PGRSoundPrompt?.setVolume(el, value);

/** 一节一个混音器。换镜头只改目标音量，临时冻结不换源也不跳回片头。 */
export class SceneMixer {
  private music?: Channel;
  private failedSong?: string;
  private fading?: Channel;
  private voices = new Set<Channel>();
  private pending: Hit[] = [];
  private paused = false;
  private timer = 0;
  private frame = 0;
  private bg = 0;
  private fx = 0;
  private soft = 1;

  // 浏览器拦截首次有声播放时保留当前轨道。换句或离场废弃的音效不可补播。
  private waiting = new Set<Channel>();
  constructor(private report: (warning: string) => void, private onBlock?: (blocked:boolean) => void) {}

  private forget(item: Channel) {
    if (this.waiting.delete(item) && !this.waiting.size) this.onBlock?.(false);
  }
  unlock() {
    if (this.paused) return;
    for (const item of [...this.waiting]) this.run(item);
  }

  private drop(item?: Channel) {
    if (!item) return;
    this.forget(item);
    this.voices.delete(item);
    item.el.onended=null;
    release(item.el);
  }
  private run(item: Channel) {
    this.forget(item);
    const { el } = item;
    const fail = () => {
      if (this.paused || !el.getAttribute("src")) return;
      if (this.voices.has(item)) {
        this.drop(item);
        this.report(title.fx);
      } else if (this.music === item) {
        this.failedSong = item.src;
        this.drop(item);
        this.music = undefined;
        this.report(title.score);
      }
    };
    el.onerror = () => { if (el.error) fail(); };
    window.PGRSoundPrompt?.ready(el);
    void el.play().catch(e => {
      if (e?.name === "AbortError" || this.paused || !el.getAttribute("src")) return;
      if (e?.name === "NotAllowedError" && this.onBlock && (this.music===item || this.voices.has(item))) {
        this.waiting.add(item);
        this.onBlock(true);
        return;
      }
      fail();
    });
  }

  private fade() {
    if (this.frame || this.paused || (!this.music && !this.fading)) return;
    let at = performance.now();
    const step = (now: number) => {
      this.frame = 0;
      if (this.paused) return;
      const delta = Math.max(1, now - at) / 410;
      at = now;
      let moving = false;
      if (this.music) {
        const { el, scale } = this.music;
        const current = getVol(el);
        const diff = this.bg * scale * this.soft - current;
        if (Math.abs(diff) > .001) {
          const next = Math.max(0, Math.min(1, current + Math.sign(diff) * Math.min(Math.abs(diff), delta * Math.max(.2, this.bg))));
          setVol(el, next);
          // 部分移动端不允许脚本修改音量。检测无效写入后结束本次插值。
          moving = Math.abs(getVol(el) - next) < .001 && Math.abs(diff) > .001;
        }
      }
      if (this.fading) {
        const { el } = this.fading;
        const before = getVol(el);
        const next = Math.max(0, before - delta * Math.max(this.bg,.2));
        setVol(el, next);
        const after = getVol(el);
        if (after < .001 || after === before) {
          this.drop(this.fading);
          this.fading = undefined;
        } else moving = true;
      }
      if (moving) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  mix(stage: Stage, bg: number, duck: boolean) {
    this.bg = bg;
    this.soft = duck ? .32 : 1;
    const src = bg > 0 ? mediaUrl(stage.music) : undefined;
    // 缺失或被拒绝的曲目只报一次。切换曲目或手动关开音乐可再试。
    if (src !== this.failedSong) this.failedSong = undefined;
    if (!bg) {
      this.drop(this.music);
      this.drop(this.fading);
      this.music = this.fading = undefined;
      return;
    }
    if (src !== this.music?.src) {
      this.drop(this.fading);
      this.fading = this.music;
      if (this.fading && this.waiting.has(this.fading)) {
        this.drop(this.fading);
        this.fading = undefined;
      }
      this.music = undefined;
      if (src && !this.paused && this.failedSong !== src) {
        const el = new Audio();
        // 仅 44-6 补入的战斗曲。原 ACB 的 Block 0 指向 48 kHz 的 Waveform 0，
        // 回环从采样点 1123902 开始，不能在每次回环时重播前奏。
        if(stage.music==="3528559230af03a8f288bb68.mp3"){
          el.onended=()=>{
            const item=this.music;
            if(!item || item.el!==el || this.paused)return;
            el.currentTime=1123902/48000;
            this.run(item);
          };
        }else el.loop = true;
        setVol(el, this.onBlock ? Math.min(bg,.001) : 0);
        el.src = src;
        this.music = { el, scale: gain(stage.volume), src };
        this.run(this.music);
      }
    }
    if (this.music) this.music.scale = gain(stage.volume);
    this.fade();
  }

  private pump() {
    if (this.paused || this.timer || !this.pending.length || !this.fx) return;
    // 保留同刻异声。集中爆发时分批起声，并按并发数衰减，避免削波。
    const batch = this.pending.splice(0,3);
    for (const hit of batch) {
      const src = mediaUrl(hit.asset);
      if (!src) continue;
      if (this.voices.size >= 8) this.drop(this.voices.values().next().value);
      const el = new Audio();
      const item = { el, scale: hit.gain, src };
      this.voices.add(item);
      el.onended = () => { this.drop(item); this.levels(); };
      el.src = src;
      this.levels();
      this.run(item);
    }
    this.timer = window.setTimeout(() => { this.timer = 0; this.pump(); }, 42);
  }
  private levels() {
    for (const item of this.voices) setVol(item.el, item.scale * this.fx / Math.sqrt(this.voices.size));
  }
  hit(hits: Hit[]) {
    if (!this.fx || this.paused) return;
    this.pending.push(...hits);
    this.pump();
  }
  clear() {
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.pending = [];
    this.voices.forEach(v => this.drop(v));
  }
  configure(pause: boolean, effects: number) {
    this.fx = effects;
    if (!effects) this.clear();
    else this.levels();
    if (pause === this.paused) return;
    this.paused = pause;
    for (const item of [this.music, this.fading, ...this.voices]) {
      if (!item || item.el.ended) continue;
      if (pause) item.el.pause();
      else this.run(item);
    }
    if (pause) {
      window.clearTimeout(this.timer);
      cancelAnimationFrame(this.frame);
      this.timer = this.frame = 0;
    } else {
      this.pump();
      this.fade();
    }
  }
  stop() {
    this.failedSong = undefined;
    this.clear();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.drop(this.music);
    this.drop(this.fading);
    this.music = this.fading = undefined;
  }
}
