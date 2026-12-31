import type { StoryFrame } from "./storyReader";

/* 界面和剧情的语言。
   界面的字照常写中文，合成网页时自动换成查表；这里只放剧情那一半，和要看语言才知道怎么写的标点。 */
export type Tongue = "zh"|"tw"|"ja"|"ko"|"en";
/** 一句台词的另一种语言。 */
export type Said = { lang:Tongue; text:string; name?:string };
type Titled = { title:string; regionalNames?:Record<string,string> };

declare global {
  /** 界面文字查表。合成网页时自动加上，只有查变量或会拿来比较的词才要手写。 */
  function siteText(text:string,...values:unknown[]):string;
  interface Window {
    PGRText:{
      readonly lang:Tongue; readonly locale:string; readonly date:(day:Date,year?:boolean)=>string; readonly choices:Tongue[]; readonly available:Tongue[]; readonly failed?:unknown;
      readonly names:Record<Tongue,string>; readonly tags:Record<Tongue,string>;
      choose:(lang:Tongue)=>void; cover:()=>Promise<boolean>; uncover:()=>Promise<void>; list:(items:string[])=>string; called:(text:string,lang:Tongue)=>string;
      translated:(movie:string,lang:Tongue)=>boolean;
      story:(next:{lang?:Tongue;second?:Tongue|""},scene:unknown,apply:(changes:Record<string,unknown>)=>void)=>Promise<void>;
    };
  }
}

/** 章节名，跟界面走。 */
export const titleOf = (entry?:Titled) => entry ? entry.regionalNames?.[window.PGRText.lang] ?? entry.title : "";
/** 读屏和字体要用的标记。 */
export const tag = (lang?:Tongue) => lang && window.PGRText.tags[lang];

/** 这句话显示出来的人名。旁白和标题不是人名。 */
export const nameOf = (frame:StoryFrame) => frame.speaker && frame.speaker!=="旁白" ? frame.name ?? frame.speaker : "";
/** 人名和话之间。 */
export const colon = (lang:Tongue="zh") => lang==="en" ? ": " : lang==="ko" ? ": " : "：";
const QUOTES:Record<Tongue,[string,string]> = { zh:["“","”"], tw:["「","」"], ja:["「","」"], ko:["“","”"], en:["“","”"] };
export const quotes = (lang:Tongue="zh") => QUOTES[lang];
const QUOTED = /^[“「『"][\s\S]*[”」』"]$/;
export const isQuoted = (text:string) => QUOTED.test(text.trim());

/** 大约要读几分钟。中日文按字数，英文按词数，韩文按字数但读得快些。 */
export function readingMinutes(text:string, lang:Tongue="zh") {
  return lang==="en" ? text.split(/\s+/).filter(Boolean).length/230 : text.length/(lang==="ko" ? 520 : lang==="ja" ? 550 : 450);
}
