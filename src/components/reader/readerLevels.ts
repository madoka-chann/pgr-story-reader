import type { PanStrength } from "@/lib/voicePan";

// 三个滑块默认都在中间（用户 2026-12-26 决定）。master 没有滑块。
export const defaults = { master: 100, voice: 50, original: 50, music: 50, effects: 50, duck: true, narration: true, stereo: 0 as PanStrength, rain: false };
// 1044 的选项均为指挥官的回应。普通对白还会使用未替换的玩家姓名占位符。
// 只检查发言人，避免误伤其他角色对指挥官说的话。
export function commander44(line:{speaker?:string; reply?:boolean; continuation?:boolean}) {
  return !!line.reply || !!line.continuation ||
    line.speaker==="指挥官" || line.speaker==="[player name]" || line.speaker==="【kuroname】";
}

export const mixKey = "pgr:story:v1:mix";
export function readLevels() {
  const levels = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(mixKey) ?? "{}");
    for (const k of ["master","voice","original","music","effects"] as const) {
      if (Number.isInteger(saved[k]) && saved[k] >= 0 && saved[k] <= 100) levels[k] = saved[k];
    }
    if (typeof saved.duck === "boolean") levels.duck = saved.duck;
    if (typeof saved.narration === "boolean") levels.narration = saved.narration;
    // 以前只有开和关，开着的算标准。
    if ([0,1,2].includes(Number(saved.stereo))) levels.stereo = Number(saved.stereo) as PanStrength;
    if (typeof saved.rain === "boolean") levels.rain = saved.rain;
  } catch { /* 私密浏览也能使用本次音量。 */ }
  return levels;
}

// 读者关掉的声音和 AI 配音，刷新、换标签页都记得。目录和地图的音乐另有开关。
const silentKey = "pgr:story:v1:1044:quiet";
export function chapterQuiet() {
  // 以前只记在当前标签页里。
  try { return (localStorage.getItem(silentKey) ?? sessionStorage.getItem(silentKey)) === "1"; } catch { return false; }
}
export function setChapterQuiet(value:boolean) {
  try { localStorage.setItem(silentKey, value ? "1" : "0"); } catch { /* 私密浏览 */ }
}
const aiKey = "pgr:story:v1:ai-voice";
export function aiVoice() {
  try { return localStorage.getItem(aiKey) !== "0"; } catch { return true; }
}
export function setAiVoice(on:boolean) {
  try { localStorage.setItem(aiKey, on ? "1" : "0"); } catch { /* 私密浏览 */ }
}
