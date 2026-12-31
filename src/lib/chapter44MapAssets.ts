import { preload } from "react-dom";
import sources from "@/data/story44Spine.json";
import type { plateAt } from "./chapter44Track";

// 本机只缓存选关背景，剧情里的推星演出仍用原来的资源。目录版本来自文件清单摘要。
export const mapRoot = "/story-data/native44/map-d2ab55fb50a7/";
export const spineScript = "/story-data/native44/spine-webgl.min.js";
export type MapPeriod = ReturnType<typeof plateAt>;
export const mapClip = { day:"idle2", blossom:"idle", sunset:"idle3", evening:"idle4", night:"idle5" } as const;
export const mapFrame = (period:MapPeriod) => mapRoot + period + ".webp";

let prepared = false;

// 只在准备进入本章时发起请求。预取不会创建 WebGL 上下文或启动声音。
export function prepareMap() {
  if (prepared || typeof window === "undefined") return;
  prepared = true;
  // 目录与书签解析前尚不知道选中的时段。浏览器先缓存五张同构图的首帧。
  for (const period of Object.keys(mapClip) as MapPeriod[]) {
    const frame = new Image();
    frame.src = mapFrame(period);
  }
  preload(spineScript, { as:"script" });
  for (const part of sources.map.spines) {
    const path = mapRoot + part.name;
    // 参数与运行库的 XHR 和跨域图片加载方式一致，图集解析前就能请求贴图。
    preload(path + ".json", { as:"fetch", crossOrigin:"anonymous" });
    preload(path + ".atlas", { as:"fetch", crossOrigin:"anonymous" });
    preload(path + ".png", { as:"image", crossOrigin:"anonymous" });
  }
}
