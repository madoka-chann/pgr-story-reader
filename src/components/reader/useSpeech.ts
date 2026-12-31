import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { story44Clip, type VoiceIndex } from "@/lib/story44Audio";
import { localClip, type LocalVoice } from "@/lib/localVoice";

type Playback = "silent" | "loading" | "playing" | "paused" | "ended" | "error" | "blocked";

export function release(audio?: HTMLAudioElement | null) {
  if (!audio) return;
  audio.onended = audio.onerror = audio.onplaying = audio.onpause = null;
  const url = audio.getAttribute("src");
  audio.pause();
  if (url) {
    audio.removeAttribute("src");
    audio.load();
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
}

/** 只有最后一次请求可以操作播放器。延迟解压、停用和离开都取消旧请求。 */
export function useSpeech(element: RefObject<HTMLAudioElement | null>, local?: LocalVoice, gain = 1, preserve = false, online?:VoiceIndex) {
  const [status, setStatus] = useState<Playback>("silent");
  const level = useRef(gain);
  const frozen = useRef(false);
  useLayoutEffect(() => {
    level.current = gain;
    if (element.current) window.PGRSoundPrompt?.setVolume(element.current, gain);
  }, [gain, element]);
  const pending = useRef<{ cancel: () => void; pause: () => void; resume: () => void; suspend: (pause: boolean) => void } | null>(null);

  const reset = useCallback(() => {
    pending.current?.cancel();
    pending.current = null;
    release(element.current);
  }, [element]);
  const stop = useCallback(() => {
    reset();
    setStatus("silent");
  }, [reset]);
  const play = useCallback((url: string, hold = false, volume?: number) => {
    reset();
    const controller = new AbortController();
    const { signal } = controller;
    const audio = element.current ??= window.PGRSoundPrompt?.speaker() ?? new Audio();
    let timer: number;
    window.PGRSoundPrompt?.setVolume(audio, volume ?? level.current);
    let playing = false, ready = false, manual = hold, finished = false, request = 0;
    function fail(e?: unknown) {
      if (signal.aborted) return;
      reset();
      setStatus(e instanceof DOMException && e.name === "NotAllowedError" ? "blocked" : "error");
    }
    // 首次解压、续播及播放中断都要能退出。长对白有进度就继续等待，暂停时不计时。
    function watch() {
      const previous = audio.currentTime;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (signal.aborted) return;
        if (playing && audio.currentTime > previous) watch();
        else fail();
      }, 14000);
    }
    function indicate(value: Playback) {
      if (signal.aborted) return;
      playing = value === "playing";
      finished = value === "ended";
      window.clearTimeout(timer);
      if (!frozen.current && (playing || value === "loading")) watch();
      setStatus(value);
    }
    function resume() {
      if (manual || frozen.current || finished || signal.aborted || !ready) return;
      const id = ++request;
      indicate("loading");
      window.PGRSoundPrompt?.ready(audio);
      void audio.play().then(() => {
        if (signal.aborted || id !== request) return;
        indicate(audio.ended ? "ended" : "playing");
      }).catch(err => { if (id === request) fail(err); });
    }
    function pause() {
      request++;
      audio.pause();
      indicate("paused");
    }
    pending.current = {
      cancel: () => { controller.abort(); window.clearTimeout(timer); },
      pause: () => { manual = true; pause(); },
      resume: () => { manual = false; resume(); },
      suspend: wait => {
        if (finished || manual || signal.aborted) return;
        if (wait) {
          if (audio.ended && ready) indicate("ended");
          else pause();
        } else if (ready) resume();
        else indicate("loading");
      },
    };
    function start(src: string) {
      ready = true;
      // WebKit 复用同一元素时，旧资源的结束事件可能在新一轮 play() 确认前到达。
      audio.onended = () => { if (playing && audio.ended) indicate("ended"); };
      audio.onerror = () => { if (audio.error) fail(); };
      audio.src = src;
      if (manual || frozen.current) indicate("paused");
      else resume();
    }
    const match = /^\/story-data\/media\/([0-9a-f]{64})\.wav$/.exec(url);
    if (match) {
      indicate("loading");
      const clip = local ? localClip(local, match[1], signal) : story44Clip(match[1], signal, online);
      void clip.then(blob => {
        if (!signal.aborted) start(URL.createObjectURL(blob));
      }).catch(fail);
    } else {
      start(url);
    }
  }, [element, local, online, reset]);
  const suspend = useCallback((pause: boolean) => {
    if (frozen.current === pause) return;
    frozen.current = pause;
    pending.current?.suspend(pause);
  }, []);
  function pause(source: string, volume?:number) {
    const request = pending.current;
    if (request && status === "playing") request.pause();
    else if (request && status === "paused") request.resume();
    else play(source,false,volume);
  }

  useLayoutEffect(() => {
    function check() { if (document.hidden) preserve ? suspend(true) : stop(); }
    window.addEventListener("pagehide", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("pagehide", check);
      document.removeEventListener("visibilitychange", check);
      reset();
      if (element.current) window.PGRSoundPrompt?.giveBack(element.current);
      element.current = null;
    };
  }, [stop, reset, preserve, suspend, element]);

  return { play, pause, stop, status, reset, suspend };
}
