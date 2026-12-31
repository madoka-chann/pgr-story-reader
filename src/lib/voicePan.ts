import { useLayoutEffect } from "react";

// 立绘多数站在 ±400，按 1920 宽的舞台计算；到 ±600 就用满偏移。
// 站在 ±400 时，远侧耳朵比近侧轻的分贝：标准约 4，增强约 7。
const reach = 600, limits = { 1: .425, 2: .7 }, glide = .09;
/** 0 关，1 标准，2 增强。 */
export type PanStrength = 0 | keyof typeof limits;
export const canPanVoice = typeof AudioContext === "function" && "createStereoPanner" in AudioContext.prototype;

/** 说话人的横坐标对应的声像，以及让近侧耳朵保持原音量、不会削波的增益。 */
function placed(x: number, limit: number) {
  const pan = limit * Math.min(1, Math.max(-1, x / reach));
  return { pan, gain: 1 / (1 + Math.cos((1 - Math.abs(pan)) * Math.PI / 2)) };
}

export type VoiceSeat = { move: (x: number, smooth: boolean) => void; leave: () => void; shared?: boolean };

export function openAudio() {
  const context = new AudioContext();
  // iPhone 的静音键会关掉网页音频，但不影响原来的播放方式。声明为播放类，两者保持一致。
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  return context;
}

/** 只在读者打开开关后存在。任何一步不可用，配音都照常直接播放。 */
export class VoicePan {
  onchange?: () => void;
  private context?: AudioContext;

  constructor(private strength: keyof typeof limits) {
    try {
      this.context = openAudio();
      this.context.onstatechange = () => this.onchange?.();
    } catch { /* 设备不可用 */ }
  }

  /** 没在运行的音频环境会让接进来的配音没有声音，所以只在运行时接入。 */
  ready() {
    if (!this.context) return false;
    if (this.context.state === "running") return true;
    void this.context.resume().catch(() => {});
    return false;
  }

  attach(audio: HTMLAudioElement, x: number): VoiceSeat | undefined {
    const shared = window.PGRSoundPrompt?.audioNode?.(audio);
    const context = shared?.context ?? this.context, limit = limits[this.strength];
    // 跨域音频接入后会被浏览器静音。
    if (!context || !audio.src.startsWith("blob:") && new URL(audio.src).origin !== location.origin) return;
    try {
      const panner = context.createStereoPanner(), trim = context.createGain();
      // 单声道先铺成双声道，居中时与直接播放一样响。
      panner.channelCount = 2;
      panner.channelCountMode = "explicit";
      panner.connect(trim).connect(context.destination);
      let at = placed(x, limit);
      panner.pan.value = at.pan;
      trim.gain.value = at.gain;
      let source: MediaElementAudioSourceNode | undefined;
      if (shared) {
        // iPhone 上已经接进 PGRSoundPrompt 的音量节点，把声像串在它后面，避免重复 createMediaElementSource 报错。
        shared.gain.disconnect();
        shared.gain.connect(panner);
      } else {
        source = context.createMediaElementSource(audio);
        source.connect(panner);
      }
      return {
        shared: !!shared,
        move(next, smooth) {
          const to = placed(next, limit);
          if (to.pan === at.pan) return;
          at = to;
          for (const [param, value] of [[panner.pan, to.pan], [trim.gain, to.gain]] as const) {
            if (smooth) param.setTargetAtTime(value, context.currentTime, glide);
            else param.value = value;
          }
        },
        leave() {
          if (shared) {
            shared.gain.disconnect();
            shared.gain.connect(shared.context.destination);
          } else {
            source?.disconnect();
          }
          panner.disconnect();
          trim.disconnect();
        },
      };
    } catch { return; }
  }

  close() {
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }
}

export function useVoicePan(dialogue: { stereo: (pan?: VoicePan) => void }, strength: PanStrength) {
  useLayoutEffect(() => {
    if (!strength || !canPanVoice) return;
    const pan = new VoicePan(strength);
    dialogue.stereo(pan);
    return () => { dialogue.stereo(); pan.close(); };
  }, [dialogue, strength]);
}
