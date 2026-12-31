import { useState } from "react";
import type { Tongue } from "@/lib/tongue";
import type { Reading, Speaking } from "./model";
import { mine } from "../TurnTour";
import { Pick } from "./Options";

/** 剧情文字马上换，停在正在读的那一句。没换成时返回 false。 */
export function useStoryLanguage(ctx:Speaking){
  const [busy,wait]=useState(false);
  const {lang="zh",second=""}=ctx.settings;
  async function change(next:{lang?:Tongue; second?:Tongue|""}){
    if(busy)return false;
    wait(true);
    try{await window.PGRText.story(next,ctx.chapter._scene,ctx.onSettingsChange);return true;}
    catch{ctx.notify("这种语言没有载入，请检查网络后再试一次。");return false;}
    finally{wait(false);}
  }
  return {lang,second,busy,change};
}

const named=(codes:readonly Tongue[])=>codes.map(code=>[code,window.PGRText.names[code]] as const);

/** 本站没有的语言，靠浏览器自带的翻译。网页打不开它，只能写步骤。 */
function Others(){
  const place=mine(),app=window.PGRScreen.app||place==="chat",safari=!app&&(place==="safari"||place==="mac");
  const steps=[
    ...app?["用浏览器打开这个网站。"]:[],
    place==="edge"||place==="chrome"?"在页面上点右键。":place==="safari"&&!app?"点地址栏里的页面图标。":place==="mac"&&!app?"点地址栏里的翻译图标。":"打开浏览器的菜单。",
    "选“翻译”，再选你的语言。",
  ];
  return <div className="so-abroad" id="so-abroad">
    <ol className="so-steps">{steps.map(step=><li key={step}>{step}</li>)}</ol>
    <p className="so-note">由浏览器翻译，不是官方译文。</p>
    {safari&&<p className="so-note">如果页面只剩文字，是进了 Safari 的阅读器。点地址栏里的图标，选“隐藏阅读器”就回来。</p>}
  </div>;
}

/** 第一语言一次管正文和界面，第二语言写在每句下面。换界面要重开一次页面，也回到正在读的那一句。 */
export function Language({ctx}:{ctx:Speaking}){
  const {lang,second,busy,change}=useStoryLanguage(ctx),[abroad,open]=useState(false);
  const story:Tongue[]=["zh",...window.PGRText.available],more=story.length>1;
  // 以前分开选过的读者，正文和界面可能不一样：这里显示正文的，界面等他自己点了才跟着换。
  const chosen=more?lang:window.PGRText.lang;
  async function first(next:Tongue){
    // 换界面要重开页面，先把画面淡出，正文也在盖住以后才换。
    if(next!==window.PGRText.lang&&!await window.PGRText.cover())return;
    if(next!==lang&&story.includes(next)&&!await change({lang:next,second:next===second?lang:second}))return void window.PGRText.uncover();
    window.PGRText.choose(next);
  }
  return <div className="so-language" aria-busy={busy||undefined}>
    <Pick wide label="第一语言" value={chosen} options={named(window.PGRText.choices)} change={next=>void first(next)}>
      <button type="button" aria-expanded={abroad} aria-controls={abroad?"so-abroad":undefined} onClick={()=>open(!abroad)}>{"更多##语言"}</button>
    </Pick>
    {abroad&&<Others/>}
    {more?<>
      <Pick<Tongue|""> wide label="第二语言" value={second} options={[["","不显示"],...named(story.filter(code=>code!==lang))]} change={next=>void change({second:next})}/>
      <p className="so-note">第二语言写在每句下面。剧情译文都来自游戏官方版本。没有译文的句子显示简体中文。</p>
    </>:<p className="so-note">这里没有剧情的其他语言，只能读简体中文。</p>}
  </div>;
}

/** 这一节没有所选语言时，在开头说一次。 */
export function untold(ctx:Reading){
  const {lang="zh",second}=ctx.settings,movie=ctx.chapter.movie;
  if(!movie)return "";
  const missing=[lang,second].filter((code):code is Tongue=>!!code&&!window.PGRText.translated(movie,code)).map(code=>window.PGRText.names[code]);
  if(!missing.length)return "";
  return "这一节没有官方的"+window.PGRText.list(missing)+"译文，显示简体中文原文。";
}
