import source from "@/data/story44Stage.json";
import type { Act, StoryPart, StoryScene, StoryFrame, Stage } from "./storyReader";
import { readable, formatted } from "./storyText";

const boxes: Record<string,number[]> = source.boxes;
const projections: Record<string,{revision:string; ink:Record<string,string>; audio?:Record<number,string>}> = source.scenes; // ink 是舞台上的题字，属于游戏文字，仓库里是空的。放了 private/text/story44Stage.json 时构建用那一份（scripts/own-text.cjs）。

export { nativeChapter } from "./nativeChapter";

// 舞台上的文字和历史记录分开。保留原有帧编号，避免小说、搜索和旧存档整体错位。
export function stageSource(part:StoryPart, scene:StoryScene) {
  const row = projections[part.id];
  const section = row?.revision === part.revision ? row : undefined;
  const events:Act[] = scene.events.map(e => {
    const sound = section?.audio?.[e.id];
    if ((e.kind === "effect" || e.kind === "music") && !e.asset && sound) {
      return { ...e, asset:sound };
    }
    const projected = section?.ink[e.id];
    if (projected && e.cue) return { ...e, cue:{...e.cue, projected} };
    return e;
  });
  // 44-25 战中为配音包补节，没有 Movie 表。实录 BV1vk4V6KE8B p25 15:45–15:50
  // 出现 CG6901_3。只在对应配音节点展示静帧，不虚构战斗动画或定时。
  if(part.id==="dub44_da02342e159ad1" && part.revision==="691cbb60c1dfb721") {
    const i=events.findIndex(e=>e.id===69128003729508);
    const bg=events[0];
    if(i>0 && events[i-1].next===events[i].id && events[i].next===events[i+1]?.id && bg?.kind==="background"){
      const next=events[i].next;
      events[i-1]={...events[i-1],next:-3};
      events[i]={...events[i],next:-4};
      events.splice(i+1,0,{...bg,id:-4,next,cue:{op:"ReplayStillEnd",skipAnimation:true}});
      events.splice(i,0,{kind:"background",id:-3,asset:"0b158caef65eb0c40bcb42ca.webp",
        cue:{op:"ReplayStill",art:"cg",skipAnimation:true}});
    }
  }
  return { ...scene, events, native:true };
}

export function stageCaption(f:StoryFrame, pronoun:"他"|"她"):StoryFrame {
  if (f.cue?.op !== "AddReview") return f;
  const stage = f.stage;
  const row = stage.writing?.at(-1) ?? stage.location;
  if (!row) return f;
  return { ...f, kind:"note", speaker:undefined, text:readable(row.text,pronoun),
    rich:formatted(row.cue.rich ?? row.text,pronoun), cue:row.cue };
}

// 仅对正在展示的同一题字/地名的纯回看副本免去额外点击。不删动作，不动音轨。
export function reviewOnly(f:StoryFrame, last?:StoryFrame) {
  if (!last || f.cue?.op !== "AddReview" || f.voice || f.original ||
      f.steps?.length !== 1 || f.cue.beginDelay || f.cue.beginAnim) return false;
  const op = last.cue?.op;
  return op === "TextAppear" || op === "LeftTitleAppear" || op === "CenterTips";
}

// 原图层不单独重排。竖屏按照人脸范围估计整组需要的视宽，大面积表情贴图不能当作脸宽。
export function portraitSpan(stage:Stage, scene:StoryScene) {
  let edge = 0;
  for (const actor of Object.values(stage.actors)) {
    const card = scene.actors[actor.who];
    if (!card || actor.alpha === 0) continue;
    const box = boxes[actor.who];
    const local = box && box[2] < 550 ? box[0]+box[2]/2-card.box[0]/2 : 0;
    const radius = box && box[2] < 550 ? box[2]/2 : 163;
    const k = Math.max(.32,Math.min(2.8,1-actor.z/1200));
    edge = Math.max(edge, Math.abs(actor.x + (actor.mirror ? -local : local)*k) + (radius+35)*k);
  }
  return Math.min(1920, Math.max(690, Math.ceil(edge/48)*96));
}
