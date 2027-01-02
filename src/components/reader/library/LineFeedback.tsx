import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LocalVoice } from "@/lib/localVoice";
import type { PrintSettings } from "@/lib/storyProgress";
import type { StoryFrame } from "@/lib/storyReader";
import { withoutMarks } from "@/lib/storyText";
import { nameOf, tag, titleOf } from "@/lib/tongue";
import { ControlIcon } from "../ControlIcon";
import { useBodyMark } from "../useBodyMark";
import { speechKey, type ReaderSound } from "../useSceneAudio";
import { action, chapterCode, type Dialogues, type Line, type Reading } from "./model";

export type FeedbackCategoryId = "wrong_line" | "no_audio" | "pronunciation" | "text_or_scene" | "other";

type CategoryDef = {
  id: FeedbackCategoryId;
  num: string;
  label: () => string;
  raw: string;
  hint: () => string;
};

const MAX_NOTE = 2000;
const ISSUE_BASE = "https://github.com/madoka-chann/pgr-story-reader/issues/new";
// 诊断报告是发给开发者的纯文本，标签固定写简中。单独提取常量，避免构建时被 site-text.cjs 合并到外层的字符串拼接里。
const RPT_TITLE = /* 不译 */ "战双剧情 · 台词反馈";
const RPT_EMPTY_TEXT = /* 不译 */ "(无台词文字)";
const RPT_NONE = /* 不译 */ "无";
const RPT_UNFILLED = /* 不译 */ "未填写";
const RPT_NARRATOR = /* 不译 */ "旁白";
const RPT_NOT_SELECTED = /* 不译 */ "当前未选用";
const RPT_MERGED = /* 不译 */ "合并: ";
const RPT_LANG_UI = /* 不译 */ "界面=";
const RPT_LANG_STORY = /* 不译 */ "剧情=";
const RPT_LANG_VOICE = /* 不译 */ "配音=";
const RPT_ISSUE_TAG = /* 不译 */ "台词反馈";
const RPT_TRUNCATED = /* 不译 */ "内容过长已截断，请粘贴完整反馈文本";
const RPT_MODE_LISTEN = /* 不译 */ "听书";
const RPT_MODE_IMMERSIVE = /* 不译 */ "沉浸式";
const RPT_MODE_NOVEL_PIC = /* 不译 */ "小说（沉浸）";
const RPT_MODE_NOVEL_CHAT = /* 不译 */ "小说（对话）";
const RPT_MODE_NOVEL_TEXT = /* 不译 */ "小说（文字）";
const RPT_VOICE_ORIG = /* 不译 */ "游戏原声";
const RPT_VOICE_LOCAL = /* 不译 */ "本机配音包";
const RPT_VOICE_ONLINE_AI = /* 不译 */ "在线 AI 配音";
const RPT_VOICE_AI = /* 不译 */ "AI 配音";
const RPT_MUTED = /* 不译 */ "静音";
const RPT_ON_AUDIO = /* 不译 */ "开启";
const RPT_TRACK = /* 不译 */ "轨=";
const RPT_OFF = /* 不译 */ "关";
const RPT_ON = /* 不译 */ "开";
const RPT_VOL_VOICE = /* 不译 */ "人声=";
const RPT_VOL_MUSIC = /* 不译 */ "音乐=";
const RPT_VOL_FX = /* 不译 */ "音效=";
const RPT_AI_NAR = /* 不译 */ "AI旁白=";
const RPT_STATUS = /* 不译 */ "状态=";
const RPT_ERR = /* 不译 */ "错误: ";
const RPT_LOADING = /* 不译 */ "载入中";
const RPT_READY = /* 不译 */ "已就绪";
const RPT_KEY_ISSUE = /* 不译 */ "问题";
const RPT_KEY_NOTE = /* 不译 */ "补充说明";
const RPT_KEY_PAGE = /* 不译 */ "页面";
const RPT_KEY_MODE = /* 不译 */ "模式";
const RPT_KEY_LANG = /* 不译 */ "语言";
const RPT_KEY_TIME = /* 不译 */ "记录时间 (UTC)";
const RPT_KEY_CHAPTER = /* 不译 */ "章节";
const RPT_KEY_SECTION = /* 不译 */ "小节";
const RPT_KEY_INDEX = /* 不译 */ "序号";
const RPT_KEY_SPEAKER = /* 不译 */ "角色";
const RPT_KEY_TEXT = /* 不译 */ "原文";
const RPT_KEY_SOURCE = /* 不译 */ "简中原文";
const RPT_KEY_LINE_ID = /* 不译 */ "台词编号";
const RPT_KEY_CHOICES = /* 不译 */ "路线选择";
const RPT_KEY_TRACK = /* 不译 */ "音频轨选择";
const RPT_KEY_VOICE_SRC = /* 不译 */ "配音来源";
const RPT_KEY_PACK = /* 不译 */ "配音包";
const RPT_KEY_ORIG = /* 不译 */ "游戏原声";
const RPT_KEY_AI = /* 不译 */ "AI 配音";
const RPT_KEY_CHOICE_AUDIO = /* 不译 */ "选项录音";
const RPT_KEY_SOUND = /* 不译 */ "声音设置";
const RPT_KEY_DIR = /* 不译 */ "配音目录";
const RPT_KEY_ENV = /* 不译 */ "环境";

const CATEGORIES: CategoryDef[] = [
  { id: "wrong_line", num: "01", label: () => siteText("播错了"), raw: /* 不译 */ "播错了", hint: () => siteText("语音与台词不符或串台") },
  { id: "no_audio", num: "02", label: () => siteText("没声音"), raw: /* 不译 */ "没声音", hint: () => siteText("该有配音但没有播放") },
  { id: "pronunciation", num: "03", label: () => siteText("读音问题"), raw: /* 不译 */ "读音问题", hint: () => siteText("多音字、断句或发音异常") },
  { id: "text_or_scene", num: "04", label: () => siteText("文字或画面有误"), raw: /* 不译 */ "文字或画面有误", hint: () => siteText("错别字、译文、立绘或演出异常") },
  { id: "other", num: "05", label: () => siteText("其他"), raw: /* 不译 */ "其他", hint: () => siteText("其他阅读或体验问题") },
];

const stripTags = (text?: string) => withoutMarks(text ?? "").trim();

export type FeedbackReportInput = {
  ctx: Reading;
  line: Line;
  frame: StoryFrame;
  index: number;
  total: number;
  category: FeedbackCategoryId;
  note: string;
  capturedAt: string;
  immersive: boolean;
  listening: boolean;
  look: PrintSettings["look"];
  pack?: Dialogues;
  linked?: LocalVoice;
  directoryLoading: boolean;
  directoryError?: string;
  sound: ReaderSound;
  playbackStatus: string;
};

function modeTextRaw(immersive: boolean, listening: boolean, look: PrintSettings["look"]) {
  if (listening) return RPT_MODE_LISTEN;
  if (immersive) return RPT_MODE_IMMERSIVE;
  if (look === "picture") return RPT_MODE_NOVEL_PIC;
  if (look === "chat") return RPT_MODE_NOVEL_CHAT;
  return RPT_MODE_NOVEL_TEXT;
}

function pageUrlFor(line: Line, immersive: boolean) {
  const url = new URL(location.origin + location.pathname);
  url.searchParams.set("mode", immersive ? "immersive" : "novel");
  url.searchParams.set("line", action(line));
  return url.href;
}

function voiceSourceRaw(frame: StoryFrame, sound: ReaderSound, pack?: Dialogues, linked?: LocalVoice) {
  const selected = speechKey(frame, sound.track, sound);
  if (selected === "original" && frame.original) return RPT_VOICE_ORIG;
  if (selected === "voice" && frame.voice) {
    if (linked) return RPT_VOICE_LOCAL;
    if (pack?.online) return RPT_VOICE_ONLINE_AI;
    return RPT_VOICE_AI;
  }
  const parts: string[] = [];
  if (frame.original) parts.push(RPT_VOICE_ORIG);
  if (frame.voice) parts.push(linked ? RPT_VOICE_LOCAL : pack?.online ? RPT_VOICE_ONLINE_AI : RPT_VOICE_AI);
  if (!parts.length) return RPT_NONE;
  return `${parts.join(" / ")} (${RPT_NOT_SELECTED})`;
}

export function buildFeedbackReport(input: FeedbackReportInput): string {
  const { ctx, line, frame, index, total, category, note, capturedAt, immersive, listening, look, pack, linked, directoryLoading, directoryError, sound, playbackStatus } = input;
  const cat = CATEGORIES.find(item => item.id === category) ?? CATEGORIES[0];
  const pair = (label: string, value: string) => `${label}: ${value}`;
  const plainText = stripTags(frame.text) || RPT_EMPTY_TEXT;
  const plainSource = stripTags(frame.source);
  const movie = ctx.chapter.movie ? ctx.chapter.movie.toUpperCase() : "";
  const id = action(line);
  const merged = line.mergedIds?.length ? ` (${RPT_MERGED}${line.mergedIds.join(", ")})` : "";
  const choices = Object.entries(ctx.choices).map(([k, v]) => `${k}=${v}`).join(", ") || RPT_NONE;
  const uiLang = (window as unknown as { PGRText?: { lang?: string } }).PGRText?.lang ?? "zh";
  const storyLang = (ctx.settings.lang ?? "zh") + (ctx.settings.second ? "+" + ctx.settings.second : "");
  const wantedVoice = window.PGRIntegration?.wantedVoice() ?? "zh";
  const packInfo = pack
    ? pack.chapter + " / " + pack.scene
      + (pack.audio?.source ? " · " + pack.audio.source : "")
      + (linked?.index.pack ? " · local=" + linked.index.pack : "")
    : RPT_NONE;
  const originalInfo = frame.original ? frame.original + (line.voiceLang ? ` (${line.voiceLang})` : "") : RPT_NONE;
  const audioState = [
    sound.muted ? RPT_MUTED : RPT_ON_AUDIO,
    `${RPT_TRACK}${sound.track ?? RPT_OFF}`,
    `${RPT_VOL_VOICE}${sound.levels.voice}%`,
    `${RPT_VOL_MUSIC}${sound.levels.music}%`,
    `${RPT_VOL_FX}${sound.levels.effects}%`,
    `${RPT_AI_NAR}${sound.levels.narration ? RPT_ON : RPT_OFF}`,
    `${RPT_STATUS}${playbackStatus}`,
  ].join(" · ");
  const dirState = directoryError
    ? `${RPT_ERR}${directoryError}`
    : directoryLoading
      ? RPT_LOADING
      : pack
        ? RPT_READY
        : RPT_NONE;

  const lines: string[] = [
    RPT_TITLE,
    pair(RPT_KEY_ISSUE, cat.raw),
    pair(RPT_KEY_NOTE, note.trim() || RPT_UNFILLED),
    "",
    pair(RPT_KEY_PAGE, pageUrlFor(line, immersive)),
    pair(RPT_KEY_MODE, modeTextRaw(immersive, listening, look)),
    pair(RPT_KEY_LANG, `${RPT_LANG_UI}${uiLang} / ${RPT_LANG_STORY}${storyLang} / ${RPT_LANG_VOICE}${wantedVoice}`),
    pair(RPT_KEY_TIME, capturedAt),
    pair(RPT_KEY_CHAPTER, `${ctx.book.title} [${chapterCode(ctx.book)}]`),
    pair(RPT_KEY_SECTION, `${ctx.chapter.title}${movie ? ` [${movie}]` : ""}`),
    pair(RPT_KEY_INDEX, `${index + 1} / ${total}`),
    pair(RPT_KEY_SPEAKER, frame.speaker || RPT_NARRATOR),
    pair(RPT_KEY_TEXT, plainText),
  ];
  if (plainSource && plainSource !== plainText) {
    lines.push(pair(RPT_KEY_SOURCE, plainSource));
  }
  lines.push(
    "",
    pair(RPT_KEY_LINE_ID, id + merged),
    pair(RPT_KEY_CHOICES, choices),
    pair(RPT_KEY_TRACK, speechKey(frame, sound.track, sound) ?? RPT_NONE),
    pair(RPT_KEY_VOICE_SRC, voiceSourceRaw(frame, sound, pack, linked)),
    pair(RPT_KEY_PACK, packInfo),
    pair(RPT_KEY_ORIG, originalInfo),
    pair(RPT_KEY_AI, frame.voice || RPT_NONE),
  );
  if (frame.said) lines.push(pair(RPT_KEY_CHOICE_AUDIO, frame.said));
  lines.push(
    pair(RPT_KEY_SOUND, audioState),
    pair(RPT_KEY_DIR, dirState),
    pair(RPT_KEY_ENV, `${window.innerWidth}×${window.innerHeight} · ${navigator.userAgent}`),
  );
  return lines.join("\n");
}

function buildIssueUrl(category: CategoryDef, ctx: Reading, line: Line, report: string): string {
  const movie = (ctx.chapter.movie || ctx.chapter.id).toUpperCase();
  const title = `[${RPT_ISSUE_TAG}] ${category.raw} · ${movie} #${action(line)}`;
  const wrap = (body: string) => "```text\n" + body + "\n```";
  const make = (body: string) => {
    const params = new URLSearchParams({ title, body });
    return ISSUE_BASE + "?" + params.toString();
  };
  let url = make(wrap(report));
  if (url.length <= 6000) return url;
  const suffix = `\n... (${RPT_TRUNCATED})`;
  let cut = Math.min(report.length, 3200);
  while (cut > 200) {
    url = make(wrap(report.slice(0, cut) + suffix));
    if (url.length <= 6000) return url;
    cut -= 250;
  }
  return make(wrap(report.slice(0, 200) + suffix));
}

function copyFallback(text: string) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

type Props = {
  ctx: Reading;
  frames: StoryFrame[];
  initialIndex: number;
  immersive: boolean;
  listening: boolean;
  look: PrintSettings["look"];
  pack?: Dialogues;
  linked?: LocalVoice;
  directoryLoading: boolean;
  directoryError?: string;
  sound: ReaderSound;
  playbackStatus: string;
  close: () => void;
};

export default function LineFeedback({
  ctx, frames, initialIndex, immersive, listening, look, pack, linked,
  directoryLoading, directoryError, sound, playbackStatus, close,
}: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const pressedOutside = useRef(false);
  const copyTimer = useRef<number>(undefined);
  const titleId = useId();
  const noteId = useId();
  const safeInitial = Math.max(0, Math.min(initialIndex, frames.length - 1));
  const [index, setIndex] = useState(safeInitial);
  const [category, setCategory] = useState<FeedbackCategoryId>("wrong_line");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [capturedAt] = useState(() => new Date().toISOString().replace("T", " ").slice(0, 19));

  useBodyMark("readerDrawer");
  useLayoutEffect(() => {
    previous.current = document.querySelector<HTMLElement>(":focus-visible");
    const dialog = box.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>(".sfb-close")?.focus({ preventScroll: true });
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      if (dialog.open) dialog.close();
      queueMicrotask(() => { if (previous.current?.isConnected) previous.current.focus({ preventScroll: true }); });
    };
  }, []);

  const currentIndex = Math.max(0, Math.min(index, frames.length - 1));
  const frame = frames[currentIndex];
  const line = ctx.lines[currentIndex];
  const activeCat = CATEGORIES.find(item => item.id === category) ?? CATEGORIES[0];
  const lineCode = (ctx.chapter.movie || ctx.chapter.id).toUpperCase() + "-" + action(line);
  const speakerText = nameOf(frame) || siteText("旁白");
  const quoteText = stripTags(frame.text) || siteText("（无台词文字）");
  const modeLabel = listening ? siteText("听书") : immersive ? siteText("沉浸式") : siteText("小说");

  const report = useMemo(() => buildFeedbackReport({
    ctx, line, frame, index: currentIndex, total: frames.length,
    category, note, capturedAt, immersive, listening, look, pack, linked,
    directoryLoading, directoryError, sound, playbackStatus,
  }), [ctx, line, frame, currentIndex, frames.length, category, note, capturedAt, immersive, listening, look, pack, linked, directoryLoading, directoryError, sound, playbackStatus]);

  const issueHref = useMemo(() => buildIssueUrl(activeCat, ctx, line, report), [activeCat, ctx, line, report]);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      try { copyFallback(report); }
      catch {
        window.PGRNotice?.show("没能自动复制，请从右侧预览框手动复制。");
        return;
      }
    }
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    window.PGRNotice?.show("反馈内容已复制，可发给开发者。");
  }

  function onSave() {
    const fileBase = (ctx.chapter.movie || ctx.chapter.id).toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const linePart = action(line).replace(/[^a-zA-Z0-9_-]/g, "");
    const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pgr-feedback-${fileBase}-${linePart}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    window.PGRNotice?.show("已保存反馈文本。");
  }

  return <dialog ref={box} className="sr-feedback" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onPointerDown={event => { pressedOutside.current = event.target === box.current; }}
    // 在输入框里拖选文字，到窗口外面才松手，也会算点在窗口上。按下也在外面才关。
    onClick={event => { event.stopPropagation(); if (event.target === box.current && pressedOutside.current) close(); }}>
    <header className="sfb-head">
      <div className="sfb-title">
        <ControlIcon name="warn" size={18}/>
        <h2 id={titleId}>BUG反馈</h2>
      </div>
      <button type="button" className="sfb-close" aria-label="关闭" title="关闭" onClick={close}>
        <ControlIcon name="close" size={20}/>
      </button>
    </header>

    <div className="sfb-main-grid">
      <div className="sfb-form">
        <p className="sfb-intro">
          {immersive ? "已固定当前台词并暂停演出。选择问题类型后，复制、保存或前往 GitHub 提交；关闭后可继续阅读。" : "已固定当前台词。可用上一句 / 下一句微调位置，复制、保存或前往 GitHub 提交。"}
        </p>

        <section className="sfb-card" aria-label="已固定台词">
          <div className="sfb-card-top">
            <span className="sfb-speaker" lang={tag(frame.lang)}>{speakerText}</span>
            <span className="sfb-mode">{modeLabel}</span>
            <div className="sfb-step-keys">
              <button type="button" disabled={currentIndex <= 0} aria-label="上一句" title="上一句" onClick={() => setIndex(v => Math.max(0, v - 1))}>
                <ControlIcon name="previous" size={16}/>
              </button>
              <button type="button" disabled={currentIndex >= frames.length - 1} aria-label="下一句" title="下一句" onClick={() => setIndex(v => Math.min(frames.length - 1, v + 1))}>
                <ControlIcon name="next" size={16}/>
              </button>
            </div>
          </div>
          <p className="sfb-quote" lang={tag(frame.lang)}>{quoteText}</p>
          <small className="sfb-meta">{titleOf(ctx.book)} · {titleOf(ctx.chapter)} · #{lineCode}</small>
        </section>

        <div className="sfb-section">
          <h3>问题类型</h3>
          <div className="sfb-cats" role="group" aria-label="问题类型">
            {CATEGORIES.map(item => <button type="button" key={item.id} className="sfb-cat"
              aria-pressed={item.id === category} onClick={() => setCategory(item.id)}>
              <span className="sfb-cat-num" aria-hidden="true">{item.num}</span>
              <span className="sfb-cat-body">
                <strong>{item.label()}</strong>
                <small>{item.hint()}</small>
              </span>
            </button>)}
          </div>
        </div>

        <div className="sfb-section sfb-note-wrap">
          <label htmlFor={noteId}>补充说明（可选）</label>
          <textarea id={noteId} className="sfb-note" maxLength={MAX_NOTE} rows={3}
            placeholder="例如：这一句读音不对、少了一句语音、立绘挡住文字等"
            value={note} onChange={event => setNote(event.target.value)}/>
          <span className="sfb-count" aria-live="polite">{note.length} / {MAX_NOTE}</span>
        </div>
      </div>

      <section className="sfb-preview" aria-label="将导出的内容">
        <div className="sfb-preview-head">
          <strong>将导出的内容</strong>
          <code>{lineCode}</code>
        </div>
        <pre className="sfb-export" lang="zh-CN">{report}</pre>
      </section>
    </div>

    <footer className="sfb-foot">
      <small className="sfb-contact">复制或保存后，可发到 QQ 群 731668751、Discord 或 GitHub。</small>
      <div className="sfb-actions">
        <a className="sfb-btn sfb-issue" href={issueHref} target="_blank" rel="noopener noreferrer">
          <ControlIcon name="external" size={16}/>
          <span>去 GitHub 提 Issue</span>
        </a>
        <button type="button" className="sfb-btn sfb-save" onClick={onSave}>
          <ControlIcon name="share" size={16}/>
          <span>保存文本</span>
        </button>
        <button type="button" className="sfb-btn sfb-copy" onClick={() => void onCopy()}>
          <ControlIcon name={copied ? "check" : "copy"} size={16}/>
          <span>{copied ? "已复制" : "复制内容"}</span>
        </button>
      </div>
    </footer>
  </dialog>;
}
