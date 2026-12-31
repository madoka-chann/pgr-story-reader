import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Button } from "@base-ui/react/button";
import { ControlIcon } from "../ControlIcon";
import { Bookmarks } from "./Bookmarks";
import type { MarkHost } from "./bookmarkStore";
import type { Book, Favorite, Reading } from "./model";

// 目录里的“书签”，和阅读时抽屉里的是同一页。原程序的收藏面板只留下转移、备份和同步三块，收在最下面一行后面。

export type ShelfTools={
  books:Book[]; favorites:Favorite[]; onJump:Reading["go"]; onUnfavorite:(id:string)=>void;
  onMergeFavorites?:(items:unknown[])=>number|Promise<number>;
  openDialog:(title:string)=>HTMLElement; closeDialog:()=>void; notify:(text:string)=>void;
};
type Original=(tools:ShelfTools)=>void;
let unfold=false;

/** 阅读时的书签页没有备份，从那里点过来直接展开。 */
export function openBackup(ctx:Reading){unfold=true;ctx.tools("favorites");}

const place=(item:Favorite)=>JSON.stringify([item.bookId,item.chapterId]);
const rename=(text:string)=>text.replaceAll("收藏","书签");
/** 原面板的字写的是“收藏”，全站都叫书签。同步的状态会变，所以一直看着。 */
function renamed(box:HTMLElement){
  const walk=()=>{
    const texts=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
    while(texts.nextNode()){const text=texts.currentNode as Text;if(text.data.includes("收藏"))text.data=rename(text.data);}
  };
  walk();
  const watch=new MutationObserver(walk);
  watch.observe(box,{childList:true,subtree:true,characterData:true});
  return ()=>watch.disconnect();
}

function Desk({tools,original}:{tools:ShelfTools;original:Original}){
  const [version,change]=useState(0);
  const [backup,open]=useState(unfold);
  const box=useRef<HTMLDivElement>(null);
  const home=window.PGRHome!;
  const changed=()=>change(n=>n+1);
  const ctx:MarkHost={
    books:tools.books,lines:[],notify:tools.notify,
    favorites:()=>home.favorites,
    resumePin:item=>home.positions[place(item)]?.resumePin===item.id,
    setResumePin(item){
      const at=home.positions[place(item)]??={line:"",choices:{}};
      if(at.resumePin===item.id)delete at.resumePin;else at.resumePin=item.id;
      // 空编号不移除任何书签，只借它保存。
      tools.onUnfavorite("");changed();
    },
    removePin(id){
      for(const at of Object.values(home.positions))if(id&&at?.resumePin===id)delete at.resumePin;
      tools.onUnfavorite(id);changed();
    },
    go(...to){tools.closeDialog();return tools.onJump(...to);},
  };
  useEffect(()=>{if(unfold)box.current!.previousElementSibling!.scrollIntoView({block:"start"});unfold=false;},[]);
  // 导出用的是打开那一刻的名单，书签变了就重新摆一次。
  useLayoutEffect(()=>{
    const host=box.current!;
    host.replaceChildren();
    if(!backup)return;
    original({...tools,favorites:home.favorites,openDialog:()=>host,notify:text=>tools.notify(rename(text)),
      onMergeFavorites:tools.onMergeFavorites&&(async items=>{const added=await tools.onMergeFavorites!(items);changed();return added;})});
    for(const part of [...host.firstElementChild!.children])if(part.tagName!=="DETAILS"&&!part.querySelector("details"))part.remove();
    return renamed(host);
  },[backup,version]);
  return <>
    <div className="bm-page"><Bookmarks ctx={ctx}/></div>
    <div className="bm-page bm-backup"><Button aria-expanded={backup} onClick={()=>open(!backup)}>备份和转移<ControlIcon name="down" size={16}/></Button></div>
    <div ref={box} hidden={!backup}/>
  </>;
}

let mounted:Root|undefined;
export function openDesk(tools:ShelfTools,original:Original){
  mounted?.unmount();
  const body=tools.openDialog("我的书签"),host=document.createElement("div");
  body.append(host);
  const root=mounted=createRoot(host);
  root.render(<Desk tools={tools} original={original}/>);
  document.getElementById("dialog")?.addEventListener("close",()=>{root.unmount();if(mounted===root)mounted=undefined;},{once:true});
}
