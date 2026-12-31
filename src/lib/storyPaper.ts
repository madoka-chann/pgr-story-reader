// 书页和色板共用纸色、正文、章题和强调色。
function tone(name:string, page:string, ink:string, aside:string, accent:string, dark=false) {
  return { name, page, ink, aside, accent, dark };
}
export const papers = {
  rice:  tone("米黄", "#f1eadd", "#383329", "#776754", "#90502d"),
  snow:  tone("白纸", "#fafbfb", "#292c32", "#525960", "#276870"),
  stone: tone("浅灰", "#e4e6e8", "#2c3035", "#515e6a", "#3a5774"),
  tea:   tone("茶褐", "#e9d8bd", "#3f3022", "#695438", "#793d21"),
  sage:  tone("豆绿", "#dce9de", "#263b30", "#416552", "#265842"),
  mist:  tone("雾蓝", "#dce9f4", "#253748", "#415e74", "#18577d"),
  lilac: tone("淡紫", "#e8e4f4", "#362e4c", "#5c5279", "#61428b"),
  rose:  tone("樱粉", "#f5e2e4", "#472d36", "#76505e", "#873955"),
  dusk:  tone("深棕", "#302723", "#e6d7c4", "#c6ac93", "#f9c98f", true),
  pine:  tone("墨绿", "#172d2a", "#d0e0d6", "#a6c5b4", "#91d4bb", true),
  night: tone("夜间", "#191d22", "#ced3da", "#abb6be", "#e88b98", true),
  black: tone("纯黑", "#000000", "#d1d1d1", "#b0b0b0", "#f293a0", true),
};
export type Paper = keyof typeof papers | "custom";
export function dayPaper(value:unknown, extended:boolean):Exclude<Paper,"night"> {
  if (value==="custom" || value==="snow" || value==="sage") return value;
  return extended && typeof value==="string" && value!=="night" && Object.hasOwn(papers,value)
    ? value as Exclude<Paper,"night"> : "rice";
}
