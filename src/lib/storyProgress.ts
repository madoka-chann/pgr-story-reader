import { dayPaper, type Paper } from "./storyPaper";
import {
  type ReadingMode, type ReadingPosition, type StoryPart, type StoryScene,
  startPosition, traceScene,
} from "./storyReader";

const prefix = "pgr:story:v1:";
const bookmark = (chapter: string, scene: string) => prefix + chapter + ":" + scene;

// 第 44 章用每节最近保存的手动书签续读，不再读写随翻页变化的自动进度。
const autoProgress = (chapter: string) => chapter !== "1044";

function saved(key: string) {
  const raw = localStorage.getItem(key);
  if (!raw) return undefined;
  if (raw.length > 250000) throw new Error("进度过长");
  return JSON.parse(raw);
}

export function lastPart(chapter: string, hidden = false): string | undefined {
  // 第 44 章的书签仅在打开对应小节时续读。退出整章后地图从第一关开始。
  if (!autoProgress(chapter)) return undefined;
  try {
    const last = saved(prefix + chapter + (hidden ? ":hidden" : ":normal")) ?? saved(prefix + chapter);
    if (last && typeof last.scene === "string") return last.scene;
  } catch { /* 目录仍可正常打开。 */ }
}

export function lastReading(): { chapter: string; scene: string; read: ReadingMode; hidden?: boolean } | undefined {
  try {
    const last = saved(prefix + "recent");
    if (typeof last?.chapter === "string" && autoProgress(last.chapter) && /^[A-Za-z0-9_-]{1,96}$/.test(last?.scene)
      && (last?.read === "novel" || last?.read === "immersive")) return last;
  } catch { /* 没有本地存档时，从章目开始。 */ }
}

export function resumeScene(chapter: string, part: StoryPart, scene: StoryScene) {
  const start = startPosition();
  const manual = !autoProgress(chapter);
  let mark;
  try { mark = manual ? resumePins(shelf("pins")).get(part.id) : saved(bookmark(chapter, part.id)); }
  catch { return { position: start, message: "无法读取本机进度，本次从开头阅读。" }; }
  if (!mark) return { position: start };
  const invalid = { position: start, message: manual
    ? "书签与当前小节不符，已从头开始，原书签仍保留。" : "原进度与小节内容不符，已回到本节开头。" };
  if (mark.scene !== scene.id || mark.chapter !== chapter || mark.revision !== (part.route ?? part.revision) ||
    !Number.isInteger(mark.index) || mark.index < 0 || !validDecisions(mark.decisions)) return invalid;
  const position: ReadingPosition = { index: mark.index, decisions: mark.decisions };
  const path = traceScene(scene, position.decisions);
  const here = path.frames[position.index];
  if (path.error || !here || here.id !== mark.node || here.decisions > position.decisions.length) return invalid;
  if (manual) {
    if (here.decisions !== position.decisions.length) return invalid;
    return { position, furthest:position.index, restored:true,
      answered:!!here.continuation && mark.answered === true,
      message:"已从书签继续 · 第 "+(position.index+1)+" 段" };
  }
  const far: number = Number.isInteger(mark.furthest) && mark.furthest >= mark.index && path.frames[mark.furthest] ?
    mark.furthest : position.index;
  return { position, furthest: far, restored: true };
}

export function rememberScene(chapter: string, part: StoryPart, position: ReadingPosition, node: number, read: ReadingMode, furthest = position.index) {
  if (!autoProgress(chapter)) return true;
  try {
    const summary = { chapter, scene: part.id, read, hidden: part.hidden };
    localStorage.setItem(bookmark(chapter, part.id),
      JSON.stringify({ ...summary, revision: part.route ?? part.revision, ...position, node, furthest }));
    localStorage.setItem(prefix + chapter, JSON.stringify(summary));
    localStorage.setItem(prefix + chapter + (part.hidden ? ":hidden" : ":normal"), JSON.stringify(summary));
    localStorage.setItem(prefix + "recent", JSON.stringify(summary));
    return true;
  } catch { return false; }
}
export type { Paper };
export type PrintSettings = {
  size: number; high: boolean; indent: boolean; paper: Paper; day: Exclude<Paper,"night">; color: string;
  font: "song" | "hei" | "kai"; spacing: number; leading: number; gap: number; margin: number;
  pronoun: "他" | "她"; art: boolean; continuous: boolean; speed: number;
  /** 沉浸式的画幅，横屏（framing）和竖屏（upright）各记各的：横屏默认铺满，竖屏默认原比例。 */
  framing: "auto" | "wide"; upright: "fill" | "wide";
  /** 小说正文的样子：只有文字，一边画一边字，像聊天。 */
  look: "text" | "picture" | "chat";
  /** 点立绘看人物资料，默认关。 */
  actorInfo: boolean;
  /** 沉浸式自动播放的倍速。 */
  autoRate: number;
  /** 沉浸式自动播放遇到选项时自动选第一项继续，默认关。 */
  autoChoose: boolean;
};
export const autoRates = [1, 1.25, 1.5, 2, 3];
export const defaultPrint: PrintSettings = {
  size: 18, high: false, indent:true, paper: "rice", day: "rice", color: "#ede5d3", font: "song",
  spacing: 0, leading: 1.9, gap: 1, margin: 6, pronoun: "他", look: "text", art: false, continuous: false, framing: "auto", upright: "wide", speed: 35, actorInfo: false, autoRate: 1, autoChoose: false,
};
// 试读章沿用初次打开时的原有偏好。之后独立保存，其他章节不读取试读纸色。
export function readPrint(chapter44 = false): PrintSettings {
  const initial = chapter44 ? { ...defaultPrint, indent:false } : defaultPrint;
  try {
    const s = (chapter44 ? saved(prefix+"type:1044") : undefined) ?? saved(prefix+"type");
    if (!s) return initial;
    const clamp = (n: unknown, min: number, max: number, backup: number) =>
      typeof n === "number" && n >= min && n <= max ? n : backup;
    const day = (v: unknown) => dayPaper(v,chapter44);
    return {
      size: clamp(s.size,16,28,18), high: s.high === true, pronoun: s.pronoun === "她" ? "她" : "他",
      indent: !chapter44 || s.indent === true,
      paper: s.paper === "night" ? "night" : day(s.paper), day: day(s.day ?? s.paper),
      font: s.font === "hei" || s.font === "kai" ? s.font : "song",
      color: typeof s.color === "string" && /^#[\da-f]{6}$/i.test(s.color) ? s.color : defaultPrint.color,
      spacing: clamp(s.spacing,0,4,0), leading: clamp(s.leading,1.5,2.6,s.spacious ? 2.28 : 1.9),
      gap: clamp(s.gap,0,2.5,1), margin: clamp(s.margin,3,16,6),
      look: s.look === "picture" || s.look === "chat" ? s.look : "text",
      art: s.art === true, continuous: s.continuous === true, speed: clamp(s.speed,0,95,35),
      framing: s.framing === "wide" ? "wide" : "auto",
      // 以前只有一个设置，自己选过“铺满”的照旧。
      upright: (s.upright ?? s.framing) === "fill" ? "fill" : "wide",
      actorInfo: s.actorInfo === true, autoRate: autoRates.includes(s.autoRate) ? s.autoRate : 1,
      autoChoose: s.autoChoose === true,
    };
  } catch { return initial; }
}

export function savePrint(value: PrintSettings, chapter44 = false) {
  try {
    const { indent, ...legacy } = value;
    localStorage.setItem(prefix + (chapter44 ? "type:1044" : "type"), JSON.stringify(chapter44 ? { ...legacy,indent } : legacy));
  } catch { /* 仅本次生效。 */ }
}

export type LocationMark = {
  chapter: string; scene: string; label: string; node?: number; index?: number;
  quote?: string; revision?: string; decisions?: ReadingPosition["decisions"];
  read?: ReadingMode; answered?: boolean;
  /** 读到这里的时间，只有最近阅读记录。 */
  at?: number;
};
export type ShelfKey = "pins" | "history";
export function shelf(key: ShelfKey): LocationMark[] {
  try {
    const data = saved(prefix + key);
    if (Array.isArray(data)) return data.filter(row => row && typeof row.label === "string" &&
      /^[a-zA-Z0-9_-]{1,96}$/.test(row.scene) && /^[a-zA-Z0-9_-]{1,96}$/.test(row.chapter) &&
      (!row.quote || typeof row.quote === "string") && (row.index == null || Number.isSafeInteger(row.index)) &&
      (row.node == null || Number.isSafeInteger(row.node)) && (!row.decisions || validDecisions(row.decisions)));
  } catch { /* 本地数据不可用。 */ }
  return [];
}
// saveLocation 始终把新存或重新设为续读的记录放在最前面。删除后自然回退到上一条。
export function resumePins(pins: LocationMark[]) {
  const byScene = new Map<string, LocationMark>();
  for (const pin of pins) {
    if (pin.chapter !== "1044" || pin.node == null || pin.index == null || pin.index < 0 ||
        !pin.revision || !pin.decisions || byScene.has(pin.scene)) continue;
    byScene.set(pin.scene,pin);
  }
  return byScene;
}

export function samePin(a: LocationMark, b: LocationMark) {
  if (a.chapter !== b.chapter || a.scene !== b.scene || a.index !== b.index || a.node !== b.node) return false;
  // 同一段可切换人称。单选题和答句则可能共用同一个动作编号和段号。
  return a.chapter === "1044"
    ? !!a.answered === !!b.answered && JSON.stringify(a.decisions ?? []) === JSON.stringify(b.decisions ?? [])
    : a.quote === b.quote;
}

export function saveLocation(key: ShelfKey, mark: LocationMark, remove = false) {
  const remaining = shelf(key).filter(m => key === "pins" ? !samePin(m,mark)
    : m.scene !== mark.scene || m.chapter !== mark.chapter);
  const list = remove ? remaining : [mark, ...remaining];
  if (key === "history") list.length = Math.min(60, list.length);
  try {
    const json = JSON.stringify(list);
    if (json.length > 249900) return false;
    localStorage.setItem(prefix + key, json);
    return key !== "pins" || localStorage.getItem(prefix + key) === json;
  } catch { return false; }
}

function validDecisions(pairs: unknown): pairs is ReadingPosition["decisions"] {
  return Array.isArray(pairs) && pairs.length <= 12000 && pairs.every(p =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isSafeInteger));
}

/** 第 44 章手动书签可以恢复玩家当时的选择。搜索结果和旧版阅读器仍走原有定位逻辑。 */
export function restoreMark(chapter: string, part: StoryPart, scene: StoryScene,
  current: ReadingPosition, mark: LocationMark) {
  if (chapter === "1044" && mark.chapter === chapter && mark.scene === part.id &&
      mark.revision === (part.route ?? part.revision) && mark.index != null && Number.isSafeInteger(mark.index) &&
      validDecisions(mark.decisions)) {
    const matches = mark.decisions.length === current.decisions.length && mark.decisions.every(([id, option],i) =>
      current.decisions[i]?.[0] === id && current.decisions[i]?.[1] === option);
    // 跳回选项前的书签时，不带入之后才做的选择。相同路线保留本次阅读的最远位置。
    const decisions = matches ? current.decisions : mark.decisions;
    const path = traceScene(scene,decisions);
    const frame = path.frames[mark.index];
    if (!path.error && frame && frame.id === mark.node && frame.decisions === mark.decisions.length) {
      return { position:{ index:mark.index, decisions }, answered:!!frame.continuation && mark.answered === true };
    }
  }
  const found = locateMark(scene,current,mark);
  return { position:{ ...current, index:found.index }, answered:false, message:found.message };
}

/** 搜索结果或未能校验的书签在另一支时定位到分歧处，不替读者选择。 */
export function locateMark(scene: StoryScene, current: ReadingPosition, mark: LocationMark) {
  const path = traceScene(scene, current.decisions);
  const exact = mark.index === undefined ? undefined : path.frames[mark.index];
  if (mark.decisions) {
    const mismatch = mark.decisions.findIndex(([id,n],i) => {
      const prev = current.decisions[i];
      return !prev || prev[0] !== id || prev[1] !== n;
    });
    if (mismatch !== -1) {
      const first = path.frames.findIndex(f => f.kind === "choice" && f.decisions === mismatch);
      return { index: first >= 0 ? first : current.index, message: "书签在另一条分支，请在这里重新选择。" };
    }
  }
  if (exact && exact.id === mark.node) return { index: mark.index! };
  const index = path.frames.findIndex(f => f.id === mark.node || f.steps?.some(s => s.event.id === mark.node));
  if (index >= 0) return { index };
  if (mark.node !== undefined) {
    // 从目标向前找可达它的选项。汇合、回环只记一次节点，不为查找而递归展开全树。
    const links = new Map<number, number[]>();
    const edge = (to: number | null | undefined, from: number) => {
      if (to == null) return;
      const row = links.get(to) ?? [];
      row.push(from);
      links.set(to,row);
    };
    for (let n = 0; n < scene.events.length; n++) {
      const event = scene.events[n];
      if (event.kind==="choice") {
        for (const opt of event.options) edge(opt.to, event.id);
        if (event.gate === undefined) continue;
      }
      edge(event.next === undefined ? scene.events[n+1]?.id : event.next,event.id);
    }
    const reach = new Set<number>([mark.node]);
    for (const node of reach) for (const source of links.get(node) ?? []) reach.add(source);
    for (let i=path.frames.length-1; i>=0; i--) {
      const frame=path.frames[i];
      if (frame.kind!=="choice" || !frame.options) continue;
      const choice=frame.options.findIndex((opt,k)=>k!==frame.answer && opt.to!=null && reach.has(opt.to));
      if (choice>=0) return { index:i, message: frame.answer===undefined ?
        "请先完成这里的选择，再查找后续内容。" : "这句在另一条分支，可以从这里改选。" };
    }
  }
  const waiting = path.frames.at(-1)?.kind === "choice";
  return { index: waiting ? path.frames.length - 1 : current.index, message:
    waiting ? "先完成这里的选择，再定位后续内容。" : "当前路线没有这句对白，已保留原来的阅读位置。" };
}
