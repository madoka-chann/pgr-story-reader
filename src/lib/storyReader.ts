import type { Said, Tongue } from "./tongue";
/** 两种阅读方式共用同一条可回退路径。只按原节点与选项跳转，不按台词内容猜分支。 */
export type ReadingMode = "immersive" | "novel";
export type StoryPart = {
  edition?: "route";
  recordings?: { key: string; total: number };
  id: string; revision: string; route?: string; lines: number; choices: number; voices: number; originals: number;
  label: string; title: string; marker?: string; side: "before" | "after" | "battle" | "extra" | "interlude"; hidden: boolean; section: string;
};
type StoryRedirect = { id: string; title: string; label: string; hidden: boolean; target: string; adapted?: boolean };
export type ChapterIndex = { format: 1; chapter: string; entries: StoryPart[]; redirects?: StoryRedirect[] };
export type PartActor = {
  name: string; base: string; box: [number, number, number, number, number, number];
  faces: (string | null)[];
};
export type Point = { x: number; y: number; z: number };
export type Cue = {
  op: string; projected?:string; isBgHide?:boolean; art?: "comic" | "cg"; windowX?: [number,number,0|1]; beginDelay?: number; endDelay?: number; duration?: number; beginAnim?: string; endAnim?: string;
  animation?: string; skipRoleAnim?: boolean; skipAnimation?: boolean; skipRoleAnimation?: boolean; isBlock?: boolean;
  bgIndex?: number; position?: Point; anchorType?: number; scale?: number; alpha?: number; begin?: number; end?: number;
  isPanelSpine?: boolean; isHide?: boolean; direction?: number; images?: (string | null)[]; stayTime?: number; layer?: number;
  switchAnimTime?: number; isClose?: boolean; isFadeOut?: boolean; needSupportAnimation?: boolean;
  effectLayer?: number; effectActorIndex?: number; bodyActorIndex?: number; fx?: string; animName?: string;
  volume?: number; soundType?: number; block?: number; rich?: string; choices?: (string | null)[];
  textId?: string; texts?: {textId: string; isAnim?: boolean}[]; fontColor?: string; fontSize?: number; color?: string;
  typeWriterTime?: number; typeWriteTime?: number; isPlayTypeWriter?: boolean; alignment?: string; isCenter?: boolean;
  isReset?: boolean; isLastText?: boolean; emptyLineCount?: number; changeLinePlus?: number;
  isLeft?: boolean; posX?: number; posY?: number; isAnim?: boolean; titleEn?: string;
  at?: number; who?: string; slots?: number[]; animationId?: number; transitionAnimationId?: number;
  animationName?: string; spine?: string; loop?: boolean;
} & Partial<Point>;
export type Actor = Point & { at: number; who: string; mirror: boolean; face?: number | null; alpha?: number };
type Option = { label: string; to: number | null; voice?: string; lang?: Tongue; also?: Said };
export type Act = { id: number; sourceId?: number | null; next?: number | null; hold?: number; cue?: Cue } & (
  | { kind?: undefined }
  | { kind: "actor" } & Actor
  | { kind: "move"; at: number } & Point
  | { kind: "face"; at: number; face: number | null }
  | { kind: "alpha"; at: number; alpha: number }
  | { kind: "layer"; at: number; asset: string | null; alpha: number }
  | { kind: "exit"; slots: number[] }
  | { kind: "inset" | "background" | "music" | "effect"; asset: string | null }
  | { kind: "camera" }
  | { kind: "animation" | "visual" | "release" | "gallery" | "cinematic" | "clearText"
      | "rig" | "rigExit" | "rigPose" | "rigMove" | "rigAction" | "rigScene" }
  | { kind: "resolve" }
  | { kind: "choice"; options: Option[]; gate?: number; linear?: boolean; promptOnly?: boolean }
  | { kind: "line" | "title" | "note"; text: string; continued?: number; talk?: number[]; speaker?: string; voice?: string; original?: string; art?: string }
);
export type StoryScene = { format: 1; id: string; actors: Record<string, PartActor>; events: Act[]; native?: boolean; cueFormat?: 1 };
export type Plane = Point & { art?:Cue["art"]; windowX?:Cue["windowX"]; asset?: string | null; scale?: number; alpha?: number; anchor?: number; closeUp?: boolean };
export type Inscription = { id: number; cue: Cue; text: string };
export type Stage = {
  /** 屏幕题字由 textId 单独撤下，左上地名走独立通道。 */
  writing?: Inscription[]; location?: Inscription;
  bg?: string | null; inset?: string | null; insetSide?: number; insertPanel?:string|null; music?: string | null; volume?: number;
  actors: Record<number, Actor>; talk: number[]; sounds: string[];
  planes?: Record<number, Plane>; loops?: string[]; filters?: Cue[];
  rigs?: Record<number, Cue>; rigScene?: Cue;
  galleries?: Record<number,Cue>;
};
export type Step = { event: Act; from: Stage; to: Stage; keepCamera?: boolean };
export type StoryFrame = {
  id: number; stage: Stage; kind: "line" | "title" | "note" | "choice" | "beat" | "end";
  text: string; speaker?: string; voice?: string; original?: string; hold?: number;
  /** 选中的回应的录音，只有听书会念。 */
  said?: string;
  options?: Option[]; answer?: number; decisions: number; reply?: boolean; continuation?: boolean;
  rich?: string; cue?: Cue; steps?: Step[]; tail?: Step[];
  // speaker 一直是简中的人名，拿来认人；显示用 name。text 是所选语言的，lang 说明实际是哪种：没有译文时是 zh。
  name?: string; lang?: Tongue; also?: Said;
  /** 简中原文，听书挑句子和彩字用。 */
  source?: string;
};
export type Decision = [node: number, answer: number];
export type ReadingPosition = { index: number; decisions: Decision[] };
export type ReadingPath = { frames: StoryFrame[]; error?: string };
export const startPosition = (): ReadingPosition => ({ index: 0, decisions: [] });
const simpleId = /^[a-zA-Z0-9_-]{1,96}$/;
const mediaId = /^(?:[0-9a-f]{24}\.(webp|mp3|wav|m4a|ogg)|[0-9a-f]{64}\.wav)$/;
export function mediaUrl(name?: string | null) {
  if (name && /^(?:audio|voice-languages)\/[A-Za-z0-9_-]+\.(?:mp3|m4a|wav)$/.test(name)) return "/" + name;
  return name && mediaId.test(name) ? `/story-data/media/${name}` : undefined;
}
export const storyRoot = "/story-data";
// 仅用于第 44 章独立静态构建。常规本机预览继续使用完整目录和无损音轨。
export const story44Only = true;
export const modeName = { immersive: "沉浸式阅读", novel: "小说式阅读" } as const;

export function partLabel(entry: StoryPart) {
  const tag = entry.hidden ? siteText("隐藏##剧情") : "";
  const label = [tag, entry.label, entry.title].filter(Boolean).join(" ");
  const marker = entry.marker || (entry.side === "after" ? "战后" : entry.side === "battle" ? "战中" :
    entry.side === "interlude" ? "补充剧情" : "");
  return marker && !entry.title.startsWith(marker) ? label + " · " + marker : label;
}

export function validIndex(v: ChapterIndex, id: string) {
  return v?.format === 1 && v.chapter === id && Array.isArray(v.entries) && !!v.entries.length
    && v.entries.every(p => p && simpleId.test(p.id) && /^[0-9a-f]{16}$/.test(p.revision)
      && typeof p.title === "string" && typeof p.label === "string" && typeof p.section === "string"
      && (!p.recordings || (/^[0-9a-f]{24}$/.test(p.recordings.key)
         && Number.isSafeInteger(p.recordings.total) && p.recordings.total > 0 && p.recordings.total <= 12000)))
    && new Set(v.entries.map(p => p.id)).size === v.entries.length
    && (!v.redirects || (Array.isArray(v.redirects) && v.redirects.every(r => simpleId.test(r.id)
      && typeof r.title === "string" && v.entries.some(p => p.id === r.target && r.hidden === p.hidden))));
}

export function validScene(v: StoryScene, id: string) {
  return v?.format === 1 && v.id === id && v.actors && typeof v.actors === "object"
    && Array.isArray(v.events) && !!v.events.length && v.events.length < 100000
    && v.events.every(e => Number.isSafeInteger(e?.id) &&
      (e.kind !== "choice" || (Array.isArray(e.options) && e.options.length && e.options.every(o => typeof o?.label === "string"))))
    && new Set(v.events.map(e => e.id)).size === v.events.length;
}

export const origin = { x: 0, y: 0, z: 0 };
export const planeIndex = (slot: number) => slot === 999 ? 3 : slot >= 1000 ? slot - 1000 : slot;
const opacity = (n?: number) => n === undefined || n > 1 ? 1 : Math.max(0, n);

// 同一张背景常在推近后连续出现多句，直到 Unload 或反向指令才恢复取景。
function focusBackground(stage: Stage, e: Act): Stage {
  const name = e.kind === "release" ? e.cue?.animName : e.cue?.animation || e.cue?.beginAnim;
  if (!name) return stage;
  const match = /^RImgBg(\d+)(BlowUp|Narrow)$/.exec(name);
  if (!match) return stage;
  const index = Number(match[1]);
  const plane = stage.planes?.[index];
  const closeUp = e.kind !== "release" && match[2] === "BlowUp";
  if (!plane || !!plane.closeUp === closeUp) return stage;
  return { ...stage, planes: { ...stage.planes, [index]: { ...plane, closeUp } } };
}

/** 单条指令的确定性终态。只拷贝正在改变的那一层，回看不依赖正在运行的动画或网络。 */
function applyAction(stage: Stage, evt: Act, keepCamera: boolean, native = false): Stage {
  const c = evt.cue;
  const actors = stage.actors;
  if (c?.op === "LeftTitleAppear") {
    const text = evt.kind === "note" ? evt.text : c.projected;
    const location = text ? { id:evt.id, text, cue:c } : undefined;
    return { ...stage, location };
  }
  if (c?.op === "TextAppear" && c.textId) {
    const writing = (stage.writing ?? []).filter(x => x.cue.textId !== c.textId);
    // 转换时已合并进台词的题字不能凭空补写第二份。
    const text = evt.kind === "note" ? evt.text : c.projected;
    if (text) writing.push({ id:evt.id, text, cue:c });
    return { ...stage, writing };
  }
  switch (evt.kind) {
    case "clearText": {
      if (c?.op === "LeftTitleDisappear") return { ...stage, location: undefined };
      if (c?.op !== "TextDisappear" || !stage.writing?.length) return stage;
      const ids = c.texts;
      const writing = ids?.length ? stage.writing.filter(x => !ids.some(t => t.textId === x.cue.textId)) : [];
      return { ...stage, writing };
    }
    case "background":
    case "layer":
    case "camera": {
      const index = evt.kind === "layer" ? planeIndex(evt.at) : c?.bgIndex ?? 1;
      const planes = { ...stage.planes };
      const prior = planes[index];
      if (evt.kind === "camera") {
        if (!c || c.isPanelSpine) return stage;
        planes[index] = { ...prior, x: c.x ?? 0, y: c.y ?? 0, z: c.z ?? 0, scale: c.scale ?? prior?.scale };
      } else if (evt.kind === "layer") {
        // 空图也可能把 alpha 复位到 1，必须撤下旧图，否则上一格的黑幕会遮住后面的画面。
        if (!evt.alpha || !evt.asset) delete planes[index];
        else planes[index] = { ...origin, ...prior, ...c?.position,
          asset: evt.asset, art:c?.art, windowX:c?.windowX, alpha:evt.alpha, anchor:c?.anchorType ?? prior?.anchor,
          closeUp: evt.asset !== prior?.asset ? undefined : prior?.closeUp };
      } else if (c?.isHide || !evt.asset) {
        delete planes[index];
      } else {
        // 有些过场先定位镜头，再把已淡入的上层画面交给底层。换纹理时保留本次定位。
        const pose = keepCamera && prior ? { x:prior.x, y:prior.y, z:prior.z, scale:prior.scale } : origin;
        planes[index] = { ...pose, ...c?.position, asset: evt.asset, art:c?.art, windowX:c?.windowX, anchor: c?.anchorType, alpha: opacity(c?.alpha) };
      }
      // 顶图、镜头移动和同一底图的重绘不影响题字。未发消隐的残留文字不带入新场景。
      const replacement = evt.kind === "background" && index === 1 && prior?.asset !== planes[1]?.asset;
      return { ...stage, planes, bg: planes[1]?.asset, writing: replacement ? undefined : stage.writing };
    }
    case "inset": return { ...stage, inset: evt.asset, insetSide: c?.direction, insertPanel:evt.asset };
    case "music": return { ...stage, music: evt.asset, volume: c?.volume };
    case "effect": return evt.asset ? { ...stage, sounds: [...stage.sounds, evt.asset] } : stage;
    case "actor": return { ...stage, actors: { ...actors, [evt.at]: evt } };
    case "alpha":
    case "move":
    case "face": {
      const actor = actors[evt.at];
      if (!actor) return stage;
      const patch = evt.kind === "alpha" ? { alpha: evt.alpha } : evt.kind === "face" ? { face: evt.face }
        : { x: evt.x, y: evt.y, z: evt.z };
      return { ...stage, actors: { ...actors, [evt.at]: { ...actor, ...patch } } };
    }
    case "exit": {
      const remaining = { ...actors };
      for (const key of evt.slots) delete remaining[key];
      return { ...stage, actors: remaining };
    }
    case "gallery": {
      const layer = c?.layer ?? 1;
      const galleries = { ...stage.galleries };
      if (c?.isClose || !c?.images?.some(Boolean)) delete galleries[layer];
      else galleries[layer] = c;
      return { ...stage, galleries };
    }
    case "rig":
    case "rigMove":
    case "rigPose":
    case "rigExit": {
      const rigs = { ...stage.rigs };
      if (evt.kind === "rigExit") for (const k of c?.slots ?? []) delete rigs[k];
      else if (c?.at != null) rigs[c.at] = evt.kind === "rig" ? c : { ...rigs[c.at], ...c };
      return { ...stage, rigs };
    }
    case "rigScene":
      if(native)return { ...stage, rigScene:c?.spine?c:undefined };
      return { ...stage, rigScene: { ...stage.rigScene, ...c! } };
    case "rigAction": return { ...stage, rigScene: { ...stage.rigScene, ...c! } };
    case "animation": {
      const action = c?.animation ?? "";
      const shake = /^((?:RImgBg|PanelActor)\d+Shake2)(Loop|Disable)$/.exec(action);
      if (!shake) return stage;
      const loops = (stage.loops ?? []).filter(key => key !== shake[1]);
      if (shake[2] === "Loop") loops.push(shake[1]);
      return { ...stage, loops };
    }
    case "visual":
    case "release": {
      if (evt.kind === "release" && c?.animName && stage.loops?.includes(c.animName.replace(/Loop$/, ""))) {
        return { ...stage, loops:stage.loops.filter(key=>key+"Loop"!==c.animName) };
      }
      if (!c?.fx || !(native && /StoryRedSmokeNew|StoryBlackSmokeNew|Moviejiguangred|StoryLine(?:Focus|Spread)New/.test(c.fx)) && !/Tongxun|Noise|Fog|MovieFilm|Snow|Sand|FireLizi|GanRan|RainNew|DuihualiziLoop|HuijinNew|MovieLuochen|StoryQujingkuang|StoryHongBg|(?:Movie|Story)Glow$/i.test(c.fx)) return stage;
      const filters = (stage.filters ?? []).filter(item => item.fx !== c.fx ||
        (!!c.effectActorIndex && c.effectActorIndex !== item.effectActorIndex));
      if (evt.kind === "visual") filters.push(c);
      return { ...stage, filters };
    }
    default: return stage;
  }
}

/** 可连续显示的路径始终在尚未回答的第一个问题处结束，菜单回环用不同的访问次序区分。 */
export function traceScene(scene: StoryScene, decisions: Decision[]): ReadingPath {
  const frames: StoryFrame[] = [];
  const positions = new Map(scene.events.map((a, pos) => [a.id, pos]));
  const failed = () => ({ frames, error: "这段剧情的后续暂时无法读取，可返回上一步或重选小节。" });
  let stage: Stage = { actors: {}, talk: [], sounds: [] };
  let steps: Step[] = [];
  let pos = 0, count = 0;
  let pending: { gate: number; target: number | null } | undefined;
  const seen = new Set<number>();
  while (pos < scene.events.length) {
    const evt = scene.events[pos];
    if (!evt || seen.has(evt.id) || frames.length >= 12000) return failed();
    seen.add(evt.id);
    let next = evt.next === undefined ? scene.events[pos + 1]?.id ?? null : evt.next;
    const before = stage;
    const plane = evt.cue?.bgIndex ?? 1;
    const keepCamera = evt.kind === "background" && !evt.cue?.position && !evt.cue?.isHide &&
      !!before.planes?.[plane] && (!before.planes[plane].asset || steps.some(({event:e}) =>
        e.kind === "camera" && !e.cue?.isPanelSpine && (e.cue?.bgIndex ?? 1) === plane));
    stage = focusBackground(applyAction(stage, evt, keepCamera, scene.native), evt);
    const previous = frames.at(-1);
    // 标题动作及紧跟的 ThemeEnable 在同一屏计时，不能挤到下一句再等一次。
    if (evt.cue?.animation === "ThemeEnable" && previous?.kind === "title" && !steps.length) {
      previous.steps!.push({ event: evt, from: before, to: stage });
      previous.hold = Math.max(previous.hold ?? 0, evt.cue.endDelay ?? 0) || undefined;
    } else {
      steps.push({ event: evt, from: before, to: stage, keepCamera });
    }
    let visible: StoryFrame | undefined;
    const common = { id: evt.id, decisions: count, hold: evt.hold, cue: evt.cue, steps };
    switch (evt.kind) {
      case "background":
        if (evt.hold) visible = { ...common, stage: { ...stage, talk: [] }, text: "", kind: "beat" };
        break;
      case "choice": {
        if (evt.linear && evt.options.length === 1 && !evt.gate && evt.options[0].to === next) {
          const single = evt.options[0];
          visible = { ...common, stage: { ...stage, talk: [] }, kind: "line", continuation: true,
            text: single.label, rich:evt.cue?.choices?.[0] ?? undefined, voice: single.voice, speaker: single.voice ? "指挥官" : undefined };
          break;
        }
        visible = { ...common, stage: { ...stage, talk: [] }, kind: "choice", text: "", options: evt.options };
        const pair = decisions[count];
        if (!pair) return { frames: frames.concat(visible) };
        if (pair[0] !== evt.id || !Number.isInteger(pair[1]) || !evt.options[pair[1]]) return failed();
        const target = evt.options[pair[1]].to;
        visible.answer = pair[1];
        visible.text = evt.options[pair[1]].label;
        frames.push(visible);
        steps = [];
        stage = { ...stage, sounds: [], talk: [] };
        visible = evt.promptOnly ? undefined : { ...common, steps, cue: undefined, stage: { ...stage, sounds: [], talk: [] }, kind: "line", text: visible.text,
          rich:evt.cue?.choices?.[pair[1]] ?? undefined, voice: evt.options[pair[1]].voice, reply: true, decisions: count + 1,
          speaker: evt.options[pair[1]].voice ? "指挥官" : undefined };
        if (evt.gate !== undefined) pending = { gate: evt.gate, target };
        else next = target;
        count++;
        seen.clear();
        break;
      }
      case "resolve":
        if (pending?.gate === evt.id) {
          next = pending.target;
          pending = undefined;
        }
        break;
      case "line":
      case "note":
      case "title": {
        if (evt.continued !== undefined && previous?.id === evt.continued && previous.voice) {
          previous.steps!.push(...steps);
          steps = [];
          previous.cue = { ...evt.cue, op: previous.cue?.op ?? "Dialog", rich: (previous.cue?.rich ?? previous.text) + "\n" + (evt.cue?.rich ?? evt.text) };
          previous.text += "\n" + evt.text;
          previous.stage = { ...stage, talk: evt.talk ?? previous.stage.talk,
            sounds: previous.stage.sounds.concat(stage.sounds) };
          stage = { ...stage, sounds: [], talk: [] };
          break;
        }
        visible = { ...common, stage: { ...stage, talk: evt.talk ?? [], inset: evt.art ?? stage.inset },
          kind: evt.kind, speaker: evt.speaker, text: evt.text, voice: evt.voice, original: evt.original };
        break;
      }
    }
    if (visible) {
      frames.push(visible);
      steps = [];
      stage = { ...stage, sounds: [], talk: [] };
    }
    if (next === null) break;
    const to = positions.get(next);
    if (to === undefined) return failed();
    pos = to;
  }
  if (pending || count !== decisions.length || !frames.length) return failed();
  if (frames.at(-1)?.kind === "choice") {
    frames.push({ kind: "end", decisions: count, id: -1, text: "本节结束", stage, steps });
  } else if (steps.length) frames[frames.length-1].tail = steps;
  return { frames };
}

export function choose(position: ReadingPosition, frame: StoryFrame, answer: number): ReadingPosition {
  if (!frame.options?.[answer] || position.decisions.length < frame.decisions) return position;
  const saved = position.decisions[frame.decisions];
  if (saved && saved[0] === frame.id && saved[1] === answer) {
    return { ...position, index: position.index + 1 };
  }
  return { index: position.index + 1, decisions: [...position.decisions.slice(0, frame.decisions), [frame.id, answer]] };
}

export function moveTo(position: ReadingPosition, path: ReadingPath, index: number): ReadingPosition {
  // 改变视口不改答案。只有在对应的访问次序上明确改选，才由 choose 截断后续。
  return path.frames[index] && position.index !== index ? { ...position, index } : position;
}

export function isPrompt(frame?: StoryFrame) {
  return frame?.kind === "choice" && frame.answer === undefined;
}
export function lineTime(frame: StoryFrame) {
  return frame.hold ?? Math.max(2100, Math.min(30000, 850 + Array.from(frame.text).length * 175));
}
