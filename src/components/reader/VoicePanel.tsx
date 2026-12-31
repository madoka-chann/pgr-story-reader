import { useEffect, useRef, useState } from "react";
import { storyCredit } from "@/data/storyFilms";
import { canReadLocal, connectVoice, type LocalVoice } from "@/lib/localVoice";
import { mediaUrl, storyRoot, type StoryPart } from "@/lib/storyReader";
import { useSpeech } from "./useSpeech";
import type { ReaderSound } from "./useSceneAudio";
import { useStoryFile } from "./useStoryFile";

type Line = { speaker: string; text: string; voice: string; context: string };
type Recordings = { format: 1; id: string; rows: Line[] };

function validLines(data: Recordings, id: string) {
  return data?.format === 1 && data.id === id && Array.isArray(data.rows) &&
    data.rows.length <= 12000 && data.rows.every(row => row && typeof row.text === "string" &&
      typeof row.speaker === "string" && typeof row.context === "string" && /^[0-9a-f]{64}\.wav$/.test(row.voice));
}

/** 记录和补充对白只在明确点按后试听。播放器独立，不改变阅读的节点、选择及音轨。 */
export function useAudition(local: LocalVoice | undefined, levels: ReaderSound["levels"], online?:ReaderSound["online"]) {
  const element = useRef<HTMLAudioElement | null>(null);
  const [selected, setSelected] = useState<number>();
  const { play, pause, status } = useSpeech(element, local, 1, false, online);
  return function renderListen(key: number, voice?: string) {
    const src = mediaUrl(voice);
    if (!src) return null;
    const level = levels.master * (src.endsWith(".wav") ? levels.voice : levels.original) / 10000;
    if (!level) return null;
    const active = selected === key;
    const hint = active && (status === "error" || status === "blocked");
    return <button className="sr-listen" disabled={active && status === "loading"}
      aria-label={`第${key+1}句试听${hint ? "，请重试" : ""}`}
      onClick={() => {
        if (active) pause(src,level);
        else { setSelected(key); play(src,false,level); }
      }}>
      {active ? ({ playing: "暂停", paused: "继续", ended: "再听", loading: "载入中",
        blocked: "点按播放", error: "重试", silent: "试听" })[status] : "试听"}
    </button>;
  };
}

export function MoreLines({ part, sound }: { part: StoryPart; sound: ReaderSound }) {
  const { local, muted, levels } = sound;
  const listen = useAudition(local,levels,sound.online);
  const { data, failure, retry } = useStoryFile<Recordings>(
    `${storyRoot}/lines/${part.recordings!.key}.json`, part.section, validLines);
  if (failure || (data && data.rows.length !== part.recordings!.total)) {
    return <div className="sr-pack"><p role="alert">补充对白载入失败。</p><button onClick={retry}>重试</button></div>;
  }
  if (!data) return <div role="status" className="sr-pack">正在载入对白…</div>;
  return <div className="sr-lines">
    <small>本关另有以下录音，可能涉及后续剧情。试听不改变进度。</small>
    {!muted && (!levels.master || !levels.voice) && <small>请先调高总音量和 AI 配音音量。</small>}
    {muted && <small>已静音，在阅读选项中取消静音后可试听。</small>}
    {data.rows.map((item, i) => <div key={i} className="sr-log-row">
      <div>
        <small>{item.speaker || "旁白"}{item.context && ` · ${item.context}`}</small>
        <span>{item.text}</span>
      </div>
      {!muted && sound.canSpeak(item) && listen(i, item.voice)}
    </div>)}
  </div>;
}

type PackProps = {
  chapter: string; name: string; local?: LocalVoice; availability?: { online:boolean; local:boolean };
  change: (value?: LocalVoice) => void;
};

export function VoicePack({ chapter, name, local, change, availability }: PackProps) {
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState("");
  const supported = canReadLocal();

  useEffect(() => () => pending.current?.abort(), []);
  async function open(file?: File) {
    if (!file) return;
    pending.current?.abort();
    const task = pending.current = new AbortController();
    setState("正在核对本章配音目录…");
    const timer = setTimeout(() => task.abort(), 18000);
    try {
      const value = await connectVoice(chapter, file, task.signal);
      if (task.signal.aborted) return;
      change(value);
      setState(availability ? "已关联。本章将优先读取本机配音包，可在声音设置中切换音轨。" : "已关联。返回正文后点「配音」开启。");
    } catch (err) {
      if (pending.current !== task) return;
      setState(task.signal.aborted ? "读取超时，请重新选择。" :
        err instanceof Error && /[\u4e00-\u9fff]/.test(err.message) ? err.message : "无法读取，请检查文件后重试。");
    } finally {
      clearTimeout(timer);
    }
  }

  return <div className="sr-pack">
    <small>{name}</small>
    <h4>{local ? "已关联本机配音包" : "默认配音"}</h4>
    {(!availability || availability.online || local) && <p>AI 配音制作　{storyCredit}</p>}
    {local && <p>本机目录含 {Object.keys(local.index.clips).length} 段录音 · 版本 {local.index.pack.slice(0,8)}</p>}
    {availability && !availability.online ? <p>本站暂未提供本章 AI 录音。{availability.local ? "可选取匹配本章的重配 ZIP。" : "收到本章配音目录后即可关联原始 ZIP。"}</p> :
      <p>可以直接回正文开启配音。{(!availability || availability.local) && "如果声音加载失败，也可以选取本章原始重配包 ZIP，在本机逐句播放。"}</p>}
    <small>只在本次阅读中使用，不上传文件。移除关联不会删除原件。</small>
    {availability && !availability.local ? null : supported ? <>
      <input type="file" ref={input} hidden accept=".zip,application/zip" aria-label="本章重配包"
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void open(file); }} />
      <button onClick={() => input.current?.click()}>{local ? "重新选择配音包" : "选取本章配音包"}</button>
    </> : <small>当前浏览器不支持直接读取 ZIP，仍可正常阅读。</small>}
    {local && <button onClick={() => {
      pending.current?.abort();
      pending.current = null;
      change(undefined);
      setState("已恢复默认配音，原文件保留在你的设备上。");
    }}>移除关联</button>}
    <p role="status">{state}</p>
  </div>;
}
