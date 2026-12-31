import { nameOf, readingMinutes, type Tongue } from "./tongue";
// 舞台已将 101/205/509/510
// 解析为背景、图层和插入面板，直接消费当前路线的 Step，不再加载第二套剧情表。
import { mediaUrl, planeIndex, type Step, type StoryFrame } from "./storyReader";
import { paragraphRows } from "./storyText";

export type Illustration = { src:string; label:string; node:number };
export type Figures = Map<number,Illustration[]>;

export function chapterArt(frames:readonly StoryFrame[], folded:Map<number,number>) {
  const pictures:Figures = new Map();
  const layers = new Map<string,string>();
  let pending:Illustration[] = [];
  function collect(steps?:Step[]) {
    let fading = "";
    for (const {event:e,to} of steps ?? []) {
      let file, slot, visible, label = "剧情 CG";
      switch(e.kind) {
        case "background":
        case "layer": {
          const idx = e.kind==="layer" ? planeIndex(e.at) : e.cue?.bgIndex ?? 1;
          const plane = to.planes?.[idx];
          slot = "bg"+idx;
          file = mediaUrl(plane?.asset);
          visible = plane && (plane.alpha ?? 1)>0;
          break;
        }
        case "inset":
          slot = "insert";
          file = mediaUrl(e.asset);
          visible = !!file;
          label = "剧情插图";
          break;
        case "line":
          // 全屏对白也可复用普通底板。只有源数据明确标注的插画才入正文。
          if (!e.art) continue;
          file = mediaUrl(e.art);
          visible = true;
          break;
        default: continue;
      }
      if (!visible || !file?.endsWith(".webp")) {
        if (slot) layers.delete(slot);
        if (e.kind==="background") fading = "";
        continue;
      }
      const active = Array.from(layers.values()).includes(file);
      if (slot) layers.set(slot,file);
      const handoff = e.kind==="background" && file===fading;
      fading = e.kind==="layer" ? file : "";
      if (active || handoff || (e.kind!=="inset" && !e.cue?.art)) continue;
      pending.push({src:file,node:e.id,label});
    }
  }
  // 镜头停顿和合并题字本身不占正文行，将图片带到下一行，保留同句多图的先后次序。
  for (const [i,frame] of frames.entries()) {
    collect(frame.steps);
    if (frame.kind==="beat" || frame.kind==="end" || folded.has(i) || !pending.length) continue;
    pictures.set(i,pending);
    pending = [];
  }
  collect(frames.at(-1)?.tail);
  if (pending.length) pictures.set(frames.length,pending);
  return pictures;
}

// 44-10 战后节点 62 白闪，63 换图，67 才撤下白幕。小说小窗只在这次
// 白闪覆盖本句新 CG 时取原画，保留真实回放及单独的白场、半透明遮罩。
export function bookStage(frame:StoryFrame) {
  const {stage,steps} = frame;
  const planes = stage.planes;
  const flash = planes?.[3];
  if (flash?.asset!=="c0d44ad53c5c99ce2d9e6fce.webp" || flash.alpha!==1 ||
      planes?.[1]?.art!=="cg" || !steps?.some(({event:e})=>
        e.kind==="background" && e.asset===planes[1].asset && e.cue?.art==="cg")) return stage;
  const visible = {...planes};
  delete visible[3];
  return {...stage,planes:visible};
}

/** 回顾只接收已读前缀。按访问次序定位，重复对白、选项答句与折叠题字都不另造节点。 */
export function reviewRows(frames:readonly StoryFrame[]) {
  const folded = paragraphRows(frames);
  return frames.flatMap((line,index)=>{
    if (line.reply || folded.has(index)) return [];
    const response = !!line.continuation || line.kind==="choice";
    const name = response ? "指挥官" : line.kind==="line" || line.kind==="note" || line.kind==="title" ? nameOf(line) : "";
    const text = line.text || (line.options ? "等待选择" : "查看场景");
    const heard = frames[index+1]?.reply ? index+1 : index;
    return [{index,heard,name,text,response,lang:line.lang,also:line.also}];
  });
}

/** 回应是指挥官说的。 */
export const response = (row:{response:boolean; name:string}) => row.response ? siteText("指挥官") : row.name;

export function findRows(rows:ReturnType<typeof reviewRows>, query:string, replies:boolean) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(row=>{
    if (replies && !row.response) return false;
    const content = [response(row),row.text,row.also?.text,row.also?.name].join(" ").toLowerCase();
    return terms.every(term=>content.includes(term));
  });
}

/** 还要读多久，只给个大概。 */
export function timeLeft(frames:StoryFrame[],progress:number,lang:Tongue="zh"){
  const minutes=Math.round(readingMinutes(frames.map(frame=>frame.text).join(" "),lang)*(1-progress/100));
  return progress>=99?"读完了":minutes<1?"快读完了":"约 "+minutes+" 分钟";
}
