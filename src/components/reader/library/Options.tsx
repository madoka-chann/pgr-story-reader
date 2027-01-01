import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ControlIcon } from "../ControlIcon";
import { autoRates, defaultPrint, type PrintSettings } from "@/lib/storyProgress";
import { papers } from "@/lib/storyPaper";
import { canPanVoice } from "@/lib/voicePan";
import type { ReaderSound } from "../useSceneAudio";
import { soundSwitches, type Mix } from "../ReaderSettings";
import { About } from "./About";
import { Language } from "./Language";
import { mine } from "../TurnTour";
import type { Reading, VoiceTongue } from "./model";

/* 阅读选项：贴着边的一条，改了马上在正文里看到。每个设置是一块牌，控件贴着右边，选中的整块变白，和全站按键同一种（site-look.css）。
   摆在哪一边、怎么换行都在 options.css。 */
type Icon=Parameters<typeof ControlIcon>[0]["name"];
export type Action={name:string;icon:Icon;run:()=>void;key?:string;off?:boolean;pressed?:boolean;act?:string};
type Part="now"|"language"|"text"|"picture"|"sound"|"about";
type Update=(next:Partial<PrintSettings>)=>void;

export function Row({label,help,wide,children}:{label:string;help?:string;wide?:boolean;children:ReactNode}){
  return <div className="so-row" data-wide={wide||undefined}><span className="so-label">{label}{help&&<small>{help}</small>}</span>{children}</div>;
}
export function Pick<T extends string|number|boolean>({label,help,wide,value,options,change,children}:{label:string;help?:string;wide?:boolean;value:T;options:readonly (readonly [T,string])[];change:(v:T)=>void;children?:ReactNode}){
  return <Row label={label} help={help} wide={wide}><Choice label={label} value={value} options={options} change={change}>{children}</Choice></Row>;
}
/** 几选一，不带左边的名字。children：排在最后、不参加选的键。 */
export function Choice<T extends string|number|boolean>({label,value,options,change,children}:{label:string;value:T;options:readonly (readonly [T,string])[];change:(v:T)=>void;children?:ReactNode}){
  return <div className="so-pick" role="group" aria-label={label}>{options.map(([id,name])=>
    <button type="button" key={String(id)} aria-pressed={id===value} onClick={()=>change(id)}>{name}</button>)}{children}</div>;
}
/** 一排动作键，“常用”里的那一种。 */
export function Keys({keys,children}:{keys:Action[];children?:ReactNode}){
  return <div className="so-actions">{keys.map(a=><button type="button" key={a.name} data-act={a.act} disabled={a.off} aria-pressed={a.pressed} onClick={a.run}>
    <ControlIcon name={a.icon} size={21}/><span>{a.name}</span>{a.key&&<kbd aria-hidden="true">{a.key}</kbd>}</button>)}{children}</div>;
}
export function Toggle({label,help,on,locked,change}:{label:string;help?:string;on:boolean;locked?:boolean;change:()=>void}){
  return <button type="button" className="so-row so-toggle" role="switch" aria-checked={on} aria-label={label} title={help} disabled={locked} onClick={change}>
    <span className="so-label">{label}{help&&<small>{help}</small>}</span><i aria-hidden="true">{on?"开":"关"}</i></button>;
}
function Slide({label,value,min=0,max=100,step=1,unit="",change}:{label:string;value:number;min?:number;max?:number;step?:number;unit?:string;change:(v:number)=>void}){
  return <label className="so-row so-slide"><span className="so-label">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
      style={{"--at":(value-min)/(max-min)} as React.CSSProperties} onChange={e=>change(e.target.valueAsNumber)}/><output>{value}{unit}</output></label>;
}

function Text({print:s,update,immersive,sample}:{print:PrintSettings;update:Update;immersive:boolean;sample?:string}){
  const ids=Object.keys(papers) as (keyof typeof papers)[];
  const paper=s.paper==="custom"?{page:s.color,ink:undefined}:papers[s.paper];
  return <>
    {sample&&<div className="so-try" aria-hidden="true" data-font={s.font} style={{fontSize:s.size,...immersive?{background:"#0b0d10",color:"#f4f6f7"}:{lineHeight:s.leading,letterSpacing:s.spacing,background:paper.page,color:paper.ink}}}>{sample}</div>}
    <Row label="字号"><div className="so-step">
      <button type="button" aria-label="减小字号" disabled={s.size<=16} onClick={()=>update({size:s.size-2})}>−</button>
      <output aria-label="当前字号">{s.size}</output>
      <button type="button" aria-label="增大字号" disabled={s.size>=28} onClick={()=>update({size:s.size+2})}>+</button></div></Row>
    {immersive?<>
      <Pick label="对白出现" value={s.speed} options={[[0,"立即"],[60,"舒缓"],[35,"标准"],[20,"快速"]]} change={speed=>update({speed})}/>
      <Pick label="自动播放速度" value={s.autoRate} options={autoRates.map(rate=>[rate,rate+"×"] as const)} change={autoRate=>update({autoRate})}/>
      <Toggle label="自动选择选项" help="自动播放遇到选项时，默认选第一项继续" on={s.autoChoose} change={()=>update({autoChoose:!s.autoChoose})}/>
    </>:<>
      <Pick label="字体" value={s.font} options={[["song","宋体"],["hei","黑体"],["kai","楷体"]]} change={font=>update({font})}/>
      <Row label="纸色" wide><div className="so-papers" role="group" aria-label="纸色">{ids.map(id=>
        <button type="button" key={id} aria-pressed={s.paper===id} aria-label={papers[id].name} title={papers[id].name}
          style={{background:papers[id].page,color:papers[id].ink}} onClick={()=>update({paper:id})}>文</button>)}
        <label title="自己选颜色" style={{background:s.color}} data-on={s.paper==="custom"||undefined}><span>自选</span>
          <input type="color" aria-label="自定义纸色" value={s.color} onChange={e=>update({color:e.target.value,paper:"custom"})}/></label></div></Row></>}
    <Pick label="对比度" value={s.high} options={[[false,"标准"],[true,"增强"]]} change={high=>update({high})}/>
    <Pick label="指挥官写作" value={s.pronoun} options={[["他",siteText("他")],["她",siteText("她")]]} change={pronoun=>update({pronoun})}/>
    {!immersive&&<details className="so-more"><summary>字距、行距和页边距</summary>
      <Pick label="每段开头" value={s.indent} options={[[false,"顶格"],[true,"空两格"]]} change={indent=>update({indent})}/>
      <Slide label="字距" max={4} step={.5} value={s.spacing} change={spacing=>update({spacing})}/>
      <Slide label="行距" min={1.5} max={2.6} step={.1} value={s.leading} change={leading=>update({leading})}/>
      <Slide label="段距" max={2.5} step={.1} value={s.gap} change={gap=>update({gap})}/>
      <Slide label="页边距" min={3} max={16} unit="%" value={s.margin} change={margin=>update({margin})}/>
      <button type="button" className="so-reset" onClick={()=>{const {size,font,spacing,leading,gap,margin}=defaultPrint;update({size,font,spacing,leading,gap,margin,indent:false,high:false});}}>恢复默认排版</button>
    </details>}
    {/* 苹果 Safari 会自己进阅读器，只剩文字，网页关不掉它，进去以后也看不到本站的话，所以写在这里。 */}
    {!window.PGRScreen.app&&mine()==="safari"&&<p className="so-note">页面自己变成只有文字时：点地址栏里的图标，进“网站设置”，关掉“自动使用阅读器”。</p>}
  </>;
}

const portrait=matchMedia("(orientation:portrait)");
const onTurn=(changed:()=>void)=>{portrait.addEventListener("change",changed);return ()=>portrait.removeEventListener("change",changed);};

function Picture({print:s,update,immersive}:{print:PrintSettings;update:Update;immersive:boolean}){
  const upright=useSyncExternalStore(onTurn,()=>portrait.matches);
  return immersive?<>
    <Pick label="画幅" help="铺满会裁掉一些边。横屏、竖屏分开记" value={(upright?s.upright:s.framing)==="wide"} options={[[false,"铺满"],[true,"原比例"]]}
      change={wide=>update(upright?{upright:wide?"wide":"fill"}:{framing:wide?"wide":"auto"})}/>
    <Pick label="点人物时" value={s.actorInfo} options={[[false,"下一句"],[true,"看资料"]]} change={actorInfo=>update({actorInfo})}/>
  </>:<>
    <Pick label="模式" value={s.look} options={[["text","文字"],["picture","沉浸"],["chat","对话"]]} change={look=>update({look})}/>
    <Toggle label="显示插图" on={s.art} change={()=>update({art:!s.art})}/>
    <Toggle label="连续阅读" help="读到节末自动进入下一节" on={s.continuous} change={()=>update({continuous:!s.continuous})}/>
  </>;
}

const tongues=():Record<VoiceTongue,string>=>({zh:siteText("中文"),ja:siteText("日文"),en:siteText("英文")});
/** 换的是游戏原声的语言。没有另选时跟着第一语言，选回那一种又重新跟着走。这一节有几句能换也写出来，很多章节游戏只录了中文，或者没有录。 */
function VoiceTongues({ctx}:{ctx:Reading}){
  const all=window.PGRVoiceLanguages;
  if(!all)return null;
  const value=window.PGRIntegration?.wantedVoice()??"zh",count=ctx.lines.filter(line=>line.voiceLang===value).length;
  const help=value==="zh"?"只换游戏原声，AI 配音只有中文":count?"这一节有 "+count+" 句，其余仍是中文":"这一节没有这种配音，仍是中文";
  return <Pick wide label="配音语言" help={help} value={value} options={all.map(code=>[code,tongues()[code]] as const)} change={lang=>ctx.onSettingsChange({voiceLang:lang===window.PGRIntegration?.readVoice()?undefined:lang})}/>;
}

function Sound({ctx,sound,audio,source,voices,listening,feedback}:{ctx:Reading;listening:boolean;sound:ReaderSound;audio:Mix;source?:string;voices:()=>void;feedback?:()=>void}){
  const {levels,adjust}=sound,{soundOn,aiVoiceOn,toggleSound,toggleAiVoice}=soundSwitches(sound,audio);
  return <>
    <Toggle label="开启声音" on={soundOn} change={toggleSound}/>
    {soundOn&&<>
      <Slide label="人声" unit="%" value={levels.voice} change={v=>adjust({voice:v,original:v})}/>
      <Slide label="音乐" unit="%" value={levels.music} change={v=>adjust({music:v})}/>
      <Slide label="背景声音" unit="%" value={levels.effects} change={v=>adjust({effects:v})}/>
      <VoiceTongues ctx={ctx}/>
      <Toggle label="AI 配音" on={aiVoiceOn} change={toggleAiVoice}/>
      {aiVoiceOn&&<Toggle label="AI 旁白" help={listening?"听书时旁白一直会念":"关掉后旁白只显示文字"} on={listening||levels.narration} locked={listening} change={()=>adjust({narration:!levels.narration})}/>}
      {canPanVoice&&<Pick label="人声跟着站位" help="戴耳机能听出左右" value={levels.stereo} options={[[0,"关"],[1,"标准"],[2,"增强"]]} change={stereo=>adjust({stereo})}/>}
      <Toggle label="下雨时有雨声" on={levels.rain} change={()=>adjust({rain:!levels.rain})}/>
    </>}
    <button type="button" className="so-row so-link" onClick={voices}><span className="so-label">配音来源{source&&<small>{source}</small>}</span><ControlIcon name="next" size={16}/></button>
    {feedback&&<button type="button" className="so-row so-link" onClick={feedback}><span className="so-label">BUG反馈<small>带出当前台词与配音信息</small></span><ControlIcon name="next" size={16}/></button>}
  </>;
}

const PARTS=():[Part,string,Icon][]=>[["now","常用","star"],["language","语言","languages"],["text","文字","text"],["picture","画面","image"],["sound","声音","sound"],["about","关于","info"]];
/** 换一类时，面板的高矮和几个分类键从原来的样子动到新的样子，不是一下跳过去。动不起来就直接是新的样子。 */
function useTurn(part:Part,show:(part:Part)=>void){
  const box=useRef<HTMLDivElement>(null),before=useRef<{height:number;lefts:number[]}>(undefined),playing=useRef<Animation[]>([]),[side,lean]=useState(0);
  const look=()=>({height:box.current!.closest<HTMLElement>(".sr-drawer")?.offsetHeight??0,lefts:[...box.current!.querySelectorAll(".so-tabs button")].map(b=>b.getBoundingClientRect().left)});
  function turn(next:Part){
    if(next===part)return;
    const ids=PARTS().map(([id])=>id);
    before.current=look();lean(Math.sign(ids.indexOf(next)-ids.indexOf(part)));show(next);
  }
  useLayoutEffect(()=>{
    const from=before.current,panel=box.current!.closest<HTMLElement>(".sr-drawer");before.current=undefined;
    if(!from||!panel?.animate)return;
    for(const old of playing.current)old.cancel();
    const to=look(),time={duration:parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u-show"))*1.3||0,easing:"cubic-bezier(.32,.72,0,1)"};
    playing.current=[...box.current!.querySelectorAll(".so-tabs button")].flatMap((button,i)=>
      from.lefts[i]===to.lefts[i]?[]:[button.animate({transform:[`translateX(${from.lefts[i]-to.lefts[i]}px)`,"none"]},time)]);
    if(from.height!==to.height)playing.current.push(panel.animate({height:[from.height+"px",to.height+"px"]},time));
  },[part]);
  return {box,side,turn};
}
export function Options({ctx,start,actions,immersive,print,update,sound,audio,source,voices,listening,sample,feedback}:{
  ctx:Reading;start:"menu"|"type"|"audio";actions:(Action|false|undefined)[];immersive:boolean;print:PrintSettings;update:Update;
  sound:ReaderSound;audio:Mix;source?:string;voices:()=>void;listening:boolean;sample?:string;feedback?:()=>void;
}){
  // 从“排版”和“声音”进来的，直接站在那一类。
  const [part,show]=useState<Part>(start==="type"?"text":start==="audio"?"sound":"now");
  const {box,side,turn}=useTurn(part,show);
  const keys=actions.filter(a=>!!a) as Action[];
  const body:Record<Part,ReactNode>={
    now:<Keys keys={keys}>
      <small className="so-keys">B 书签 · H 隐藏按键 · / 查找 · F 全屏 · {immersive?"P 暂停":"[ ] 上下一节 · − = 字号 · D 日夜"}</small></Keys>,
    language:<Language ctx={ctx}/>,
    text:<Text print={print} update={update} immersive={immersive} sample={sample}/>,
    picture:<Picture print={print} update={update} immersive={immersive}/>,
    sound:<Sound ctx={ctx} sound={sound} audio={audio} source={source} voices={voices} listening={listening} feedback={feedback}/>,
    about:<About/>,
  };
  return <div className="so" ref={box}><nav className="so-tabs" aria-label="选项分类">{PARTS().map(([id,name,icon])=>
    <button type="button" key={id} aria-pressed={part===id} onClick={()=>turn(id)}><ControlIcon name={icon} size={20}/><span>{name}</span></button>)}</nav>
    <section className="so-body" key={part} style={{"--turn":side} as CSSProperties} aria-label={PARTS().find(([id])=>id===part)![1]} data-part={part}>{body[part]}</section></div>;
}
