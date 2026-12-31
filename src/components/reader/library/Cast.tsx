import { useEffect, useRef } from "react";
import { ControlIcon } from "../ControlIcon";
import cast from "@/data/voice-cast.json";

/* 配音老师名单，从“关于”里打开。数据在 src/data/voice-cast.json；从哪里来、怎么补，见 docs/资源与接入.md。
   只写录了游戏原声的人，AI 配音不写进来。 */
const LIST="https://www.bilibili.com/read/readlist/rl765595";
type Story=[number,string,[string,string[]][]];
const story=cast.story as Story[];
/** 剧情名单查到第几版，和中间没查到的。 */
const last=story[0][0],gaps=Array.from({length:last},(_,i)=>i+1).filter(n=>!story.some(([at])=>at===n));

/** 游戏里的名字：有官方译名就用，没有就照中文写。 */
function Called({name}:{name:string}){
  const {lang,called}=window.PGRText,there=called(name,lang);
  return there===name?<span lang="zh-CN">{name}</span>:<>{there}</>;
}
const People=({names}:{names:string[]})=><span lang="zh-CN">{window.PGRText.list(names)}</span>;
/** 日本声优：简体中文写游戏里的译名，别的语言写原名。 */
const Japanese=({zh,ja}:{zh:string;ja:string})=>window.PGRText.lang==="zh"?<>{zh}</>:<span lang="ja">{ja}</span>;

export function Cast({back}:{back:()=>void}){
  const key=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    for(let box=key.current?.parentElement;box;box=box.parentElement)box.scrollTop=0;
    key.current?.focus({preventScroll:true});
  },[]);
  return <div className="so-cast">
    <button type="button" className="so-cast-key" ref={key} onClick={back}><ControlIcon name="previous" size={16}/><span>返回</span></button>
    <h3>配音老师</h3>
    <p>这里写的是录制游戏原声的老师。本站的 AI 配音是合成的，不是他们录的。</p>
    <section aria-labelledby="so-cast-main"><h4 id="so-cast-main">可操控角色</h4>
      <table><thead><tr><th scope="col">角色</th><th scope="col">普通话</th><th scope="col">粤语</th><th scope="col">日语</th><th scope="col">英语</th></tr></thead>
        <tbody>{cast.main.map(([name,zh,yue,jaZh,ja,en])=><tr key={name}><th scope="row"><Called name={name}/></th>
          <td><small>普通话</small><span lang="zh-CN">{zh}</span></td>
          <td><small>粤语</small><span lang="zh-CN">{yue}</span></td>
          <td><small>日语</small><Japanese zh={jaZh} ja={ja}/></td>
          <td><small>英语</small><span lang="en">{en}</span></td></tr>)}</tbody></table></section>
    <section aria-labelledby="so-cast-guest"><h4 id="so-cast-guest">联动角色</h4><p>四种语言都用同一位老师的原声。</p>
      <dl>{cast.guest.map(([name,zh,ja])=><div key={name}><dt><Called name={name}/></dt><dd>{zh===ja?<span lang="en">{zh}</span>:<Japanese zh={zh} ja={ja}/>}</dd></div>)}</dl></section>
    <section aria-labelledby="so-cast-story"><h4 id="so-cast-story">剧情人物（普通话）</h4>
      {story.map(([at,title,roles])=><details key={at}><summary><span>{at?<Called name={title}/>:"没写明是哪一版"}</span><small>{at?"第 "+at+" 版":""}</small></summary>
        <dl>{roles.map(([name,names])=><div key={name}><dt>{name==="龙套"?"群众角色":<Called name={name}/>}</dt><dd><People names={names}/></dd></div>)}</dl></details>)}</section>
    <section aria-labelledby="so-cast-crew"><h4 id="so-cast-crew">普通话配音制作</h4>
      <dl><div><dt>配音导演</dt><dd><People names={cast.crew.directors}/></dd></div><div><dt>配音统筹</dt><dd><People names={cast.crew.coordinators}/></dd></div></dl></section>
    <section aria-labelledby="so-cast-from"><h4 id="so-cast-from">名单从哪里来</h4>
      <p>可操控角色和联动角色照游戏客户端里的角色档案。剧情人物照配音统筹柳知萧老师整理的名单，第 54 到 61 版照官方 PV 的简介，只有 PV 里提到的人，可能不全。</p>
      <p>{"剧情人物只查到普通话的，第 "+window.PGRText.list(gaps.map(String))+" 版没有查到。发现漏了或写错了，请告诉我们。"}</p>
      <a href={LIST} target="_blank" rel="noopener noreferrer">柳知萧老师整理的名单</a></section>
  </div>;
}
