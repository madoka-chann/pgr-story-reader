import type { StoryFrame } from "./storyReader";

/** 只从同一整屏上取已读的句子。关屏、重置、换图或换路线均不能把前一屏的内容带进来。 */
export function priorScreenLines(frames: readonly StoryFrame[], index:number) {
  const frame=frames[index];
  const op=frame?.cue?.op;
  if (op!=="FullScreenDialog" && op!=="FullScreenDialogNew") return;
  let start=index;
  while (start>0) {
    const a=frames[start-1], b=frames[start];
    if (a.cue?.op!==op || a.cue.isClose || a.cue.isLastText || b.cue?.isReset ||
        a.stage.inset!==b.stage.inset || a.stage.bg!==b.stage.bg || a.decisions!==b.decisions ||
        a.cue.endAnim==="AniZhuanchangBegin" || b.cue?.beginAnim==="AniZhuanchangEnd") break;
    start--;
  }
  return frames.slice(start,index);
}

/** 数据里的游戏指令只当纯文字解析。正文中角色自己写的程序符号必须保留。 */
export function formatted(value: string, pronoun: "他" | "她" = "他") {
  return value.replace(/<M>([\s\S]*?)<\/M><W>([\s\S]*?)<\/W>/g, (_, a, b) => pronoun === "她" ? b : a)
    .replace(/\[player name\]/g, "指挥官")
    .replace(/<\/\/([^<>]+)>/g, "（$1）")
    .replace(/<\/?(?:M|W)(?:=[^<>]*)?>/g, "");
}

export function readable(value: string, pronoun: "他" | "她" = "他") {
  return formatted(value, pronoun)
    .replace(/<phonetic=([^<>]+)>([\s\S]*?)<\/phonetic>/g, "$2（$1）")
    .replace(/<\/?(?:ud|link|o|s)(?:=[^<>]*)?>/g, "");
}

// 同一屏幕题字可能紧跟一条只为回看保存的副本。仅合并紧邻且能严格对上的题字，
// 普通对白之间即使完全相同也保留。返回小说与记录面板用的行号映射，不改变剧情节点。
const prose = (s:string) => s.replace(/\s/g,"").replace(/^[“「『]([\s\S]*?)[”」』]$/,"$1");
export function paragraphRows(frames: readonly StoryFrame[]) {
  const same = new Map<number,number>();
  for (let i=1; i<frames.length; ++i) {
    const current=frames[i];
    if (frames[i-1].kind!=="note" || current.kind!=="line" ||
        (current.cue?.op!=="Dialog" && current.cue?.op!=="AddReview")) continue;
    const body=prose(current.text);
    const full=current.speaker ? current.speaker+"："+body : body;
    if (!body) continue;
    let part="",start=i;
    for (let j=i-1; j>=0; --j) {
      const note=frames[j];
      if (note.kind!=="note" || note.voice || note.original ||
          (note.cue?.op!=="LeftTitleAppear" && note.cue?.op!=="TextAppear") ||
          note.rich?.includes("<phonetic=")) break;
      part=prose(note.text)+part;
      if (part===body || part===full) start=j;
      if (part.length>=full.length) break;
    }
    for (let j=start;j<i;j++) same.set(j,i);
  }
  return same;
}
