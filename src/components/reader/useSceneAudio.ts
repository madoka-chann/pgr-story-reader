import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { mediaUrl, type StoryFrame } from "@/lib/storyReader";
import type { Arrival } from "@/lib/storyTimeline";
import type { LocalVoice } from "@/lib/localVoice";
import { useSpeech } from "./useSpeech";
import { useTimeline } from "./useTimeline";
import { SceneMixer } from "./sceneMixer";

import { aiVoice, chapterQuiet, commander44, defaults, mixKey, readLevels, setChapterQuiet } from "./readerLevels";

export { defaults };
export type Track = "voice" | "original" | "mixed";
export function speechKey(frame: StoryFrame, track: Track | undefined, sound: ReaderSound) {
  if (!sound.canSpeak(frame)) return undefined;
  return track === "mixed" ? (frame.original ? "original" : "voice") : track;
}

/** 1044 默认完整视听。小说不启动混音，切换回沉浸式时保留设置。 */
export function useReaderSound(preserve = false) {
  const [audible] = useState(() => preserve && !chapterQuiet());
  const [track, setTrack] = useState<Track | undefined>(audible ? aiVoice() ? "mixed" : "original" : undefined);
  const [music, setMusic] = useState(audible);
  const [effects, setEffects] = useState(audible);
  const [muted, setMuted] = useState(false);
  const [local, setLocal] = useState<LocalVoice>();
  const [levels, setLevels] = useState(readLevels);
  const speech = useRef<HTMLAudioElement | null>(null);
  const reset = useCallback(() => {
    setTrack(undefined);
    setMusic(false);
    setEffects(false);
    setMuted(false);
  }, []);
  useEffect(() => {
    if (preserve) return;
    function hide() { if (document.hidden) reset(); }
    window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [reset, preserve]);
  function adjust(patch: Partial<typeof defaults>) {
    const next = { ...levels, ...patch };
    setLevels(next);
    try { localStorage.setItem(mixKey, JSON.stringify(next)); } catch { /* 只在本次使用。 */ }
  }
  // 先按身份排除指挥官，再判断旁白偏好。正文、回顾、补充对白和本地音源共用。
  function canSpeak(line: Pick<StoryFrame, "speaker" | "reply" | "continuation">) {
    if (!preserve) return true;
    if (commander44(line)) return false;
    return levels.narration || (!!line.speaker && line.speaker !== "旁白");
  }
  return { preserve, speech, local, setLocal, reset, track, music, effects, muted, setTrack, setMusic, setEffects, setMuted,
    canSpeak,
    levels, adjust };
}

export type ReaderSound = ReturnType<typeof useReaderSound> & { online?:import("@/lib/story44Audio").VoiceIndex };

export function useSceneAudio(frame: StoryFrame, last: StoryFrame | undefined, entry: Arrival, serial: number,
  sound: ReaderSound, enabled: boolean, paused: boolean, fast: boolean, choosing = false) {
  const { speech, track, music, effects, muted, levels, setTrack, setMusic, setEffects, setMuted } = sound;
  const [warning, setWarning] = useState("");
  const [blockedMix, setBlockedMix] = useState(false);
  const [mixer] = useState(() => new SceneMixer(setWarning, sound.preserve ? setBlockedMix : undefined));
  const selected = speechKey(frame, track, sound);
  const master = levels.master / 100;
  const loudness = selected ? master * levels[selected] / 100 : 0;
  const player = useSpeech(speech, sound.local, loudness, sound.preserve);
  const { status, play, stop: stopVoice, reset: resetVoice, suspend } = player;
  const hold = useRef(false);
  const quiet = muted || !master || fast;
  const fxLevel = enabled && effects && !quiet ? master * levels.effects / 100 : 0;
  const fxLevelRef = useRef(fxLevel);
  useLayoutEffect(() => { fxLevelRef.current = fxLevel; }, [fxLevel]);
  const blocked = paused || muted || !enabled || (sound.preserve && fast);

  useLayoutEffect(() => { mixer.clear(); setWarning(""); }, [serial, mixer]);
  useLayoutEffect(() => { mixer.configure(blocked, fxLevel); }, [mixer, blocked, fxLevel]);
  const { view, skip } = useTimeline(frame, last, serial, enabled ? entry : "restore",
    paused && enabled, hits => mixer.hit(hits), sound.preserve);
  const stage = view.tick.stage;
  const src = enabled && !choosing && entry !== "tail" && !fast && view.shown && selected && mediaUrl(frame[selected]);
  const source = src && !quiet && loudness > 0 ? src : undefined;
  const identity = useRef<{ serial: number; src: string } | undefined>(undefined);
  const stopAll = useCallback(() => {
    identity.current = undefined;
    stopVoice();
    mixer.stop();
    hold.current = false;
    setWarning("");
  }, [mixer, stopVoice]);

  useLayoutEffect(() => {
    // 暂停层不能变成新的播放请求。只有变更当前行或实际音源才销毁上一行。
    if (identity.current && (identity.current.serial !== serial || identity.current.src !== src)) {
      stopVoice();
      identity.current = undefined;
    }
    const off = blocked || !source;
    suspend(off);
    if (source && !off && !identity.current) {
      identity.current = { serial, src: source };
      play(source, hold.current);
      hold.current = false;
    }
  }, [src, source, blocked, serial, play, stopVoice, suspend]);

  const songLevel = enabled && music ? master * levels.music / 100 : 0;
  const duck = levels.duck && status === "playing";
  useLayoutEffect(() => {
    mixer.mix(stage, songLevel, duck);
  }, [stage, songLevel, duck, mixer, blocked]);
  useLayoutEffect(() => {
    function hide() {
      if (!sound.preserve) stopAll();
      else { mixer.configure(true, fxLevelRef.current); suspend(true); }
    }
    function visibility() { if (document.hidden) hide(); }
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", visibility);
      mixer.stop();
      resetVoice();
    };
  }, [stopAll, resetVoice, mixer, sound.preserve, suspend]);
  useEffect(() => {
    if (!warning) return;
    const timer = window.setTimeout(() => setWarning(""), 3400);
    return () => window.clearTimeout(timer);
  }, [warning]);

  function preset(value?: Track, quiet?: boolean) {
    if (sound.preserve && (quiet !== undefined || value)) setChapterQuiet(!!quiet);
    const next = speechKey(frame, value, sound);
    hold.current = !!(next && frame[next] && status === "paused" && !blocked);
    setTrack(value);
    setMuted(false);
  }
  return { status, track, selected, music, effects, muted, source, stopAll, stopVoice, view, preset,
    pause: () => { if (source) player.pause(source); },
    silence: () => { stopAll(); if (!sound.preserve) sound.reset(); },
    skip: () => { mixer.clear(); skip(); },
    toggle: (name: Track) => preset(track === name && !muted ? undefined : name),
    toggleMute: () => {
      if (sound.preserve) setChapterQuiet(!muted);
      setMuted(v => !v);
    },
    toggleScore: () => {
      if (sound.preserve && !muted && !music) setChapterQuiet(false);
      setMusic(v => !v);
    },
    toggleEffects: () => {
      if (sound.preserve && !muted && !effects) setChapterQuiet(false);
      setEffects(v => !v);
    },
    replay: () => { if (source) play(source); },
    needsGesture: sound.preserve && !blocked && (blockedMix || (!!source && status==="blocked")),
    unlock: () => {
      if (blocked) return;
      mixer.unlock();
      if (source && status==="blocked") play(source);
    },
    warning: status === "blocked" && !sound.preserve ? "浏览器暂停了声音，点「播放」继续。" :
      status === "error" ? "本句声音加载失败，可重试或继续阅读。" : warning,
  };
}
