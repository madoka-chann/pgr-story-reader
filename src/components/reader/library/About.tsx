import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ControlIcon } from "../ControlIcon";
import { Cast } from "./Cast";

/* “关于”：谁做的、怎么联系、用了谁的东西。名字和说法由用户 2026-12-24、12-26 定，改动前先问。 */
const GROUP="731668751",OWNER="1691914478",REPO="https://github.com/madoka-chann/pgr-story-reader",STATION="https://pgr-story-931206.bolt.host/";
/** Discord 群组的邀请链接，永不过期。要换的话，先确认新的也不会过期。 */
const SERVER="https://discord.gg/24hawEmBMs";
/** Discord 的个人页只认数字 ID，不认用户名。 */
const DISCORD={name:"atri828",id:"591918337727004693"};
/** 名字、做了什么、链接。链接写了 name 的跟在后面，没写的就是点名字；名字不是中文的写上 lang。 */
const PEOPLE:[string,string,{name?:string;href:string;lang?:string}?][]=[
  [/* 不译 */ "小圆","本站开发",{href:"https://space.bilibili.com/156575782"}],
  ["lovesky","项目组织、主站"],
  [/* 不译 */ "笼中鸟.何时飞","后端协力"],
  [/* 不译 */ "阿漂导演","剧情协力"],
  [/* 不译 */ "鷺沢文香ABCみざわ","AI 配音、算力",{href:"https://space.bilibili.com/602403",lang:"ja"}],
  [/* 不译 */ "冬凌寒冰雪","感谢提供阅读顺序和各种帮助",{name:"阅读小站",href:STATION}],
];

function Go({href,name,note}:{href:string;name:string;note:string}){
  return <a className="so-go" href={href} target="_blank" rel="noopener noreferrer"><ControlIcon name="external" size={20}/>
    <span><b>{name}</b><small>{note}</small></span></a>;
}

function Copy({number,kind,note}:{number:string;kind:string;note:string}){
  const copy=()=>navigator.clipboard.writeText(number)
    .then(()=>window.PGRNotice?.show(kind+" "+number+" 已复制。"),()=>window.PGRNotice?.show("没能复制，请手动输入"+kind+" "+number+"。"));
  return <button type="button" className="so-go" onClick={()=>void copy()}><ControlIcon name="copy" size={20}/><span><b>{number}</b><small>{note}</small></span></button>;
}

export function About(){
  const [cast,show]=useState(false),names=useRef<HTMLButtonElement>(null);
  if(cast)return <Cast back={()=>{flushSync(()=>show(false));names.current?.focus();}}/>;
  return <div className="so-about">
    <div className="so-links">
      <Copy number={GROUP} kind="群号" note="加 QQ 群讨论"/>
      <Go href={SERVER} name="Discord 群组" note="点开就能加入"/>
      <Copy number={OWNER} kind="QQ" note="开发者 QQ"/>
      <Go href={"https://discord.com/users/"+DISCORD.id} name="Discord" note={"开发者 "+DISCORD.name}/>
      <Go href={REPO} name="灰鸦同好会" note="GitHub 仓库，看源码、报问题、提建议"/>
    </div>
    <div className="so-who">
      <ul>{PEOPLE.map(([name,work,link])=><li key={name}><b>{link&&!link.name?<a href={link.href} target="_blank" rel="noopener noreferrer" lang={link.lang??"zh-CN"}>{name}</a>:<span lang="zh-CN">{name}</span>}</b><small>{work}{link?.name&&<>{" "}<a href={link.href} target="_blank" rel="noopener noreferrer">{link.name}</a></>}</small></li>)}</ul>
      <button type="button" className="so-cast-key" ref={names} onClick={()=>show(true)}><span>配音老师名单</span><ControlIcon name="next" size={16}/></button>
      <p>本站为爱发电，游戏原始内容版权归广州库洛科技有限公司。</p>
    </div>
  </div>;
}
