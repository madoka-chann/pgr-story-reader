// 入口、选关和阅读器共用同一判断。这里只依赖章节编号，首屏无需下载演出配置。
export function nativeChapter(id?: string) {
  return id === "1044";
}

// 入口尽早准备地图，预取失败不影响正常导航。
export function prepareNativeMap() {
  void import("./chapter44MapAssets").then(m => m.prepareMap()).catch(() => undefined);
}
