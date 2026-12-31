import { useLayoutEffect } from "react";

/** 在 <body> 上写明阅读页现在的样子（`data-reader-…`），给不在阅读页里的东西用，比如提示条。
 *  样式里不写 `body:has(…) 别的东西`：Chromium 遇到这种写法，页面上每改动一处都要重算一大片样式。 */
export function useBodyMark(name:"readerDrawer"|"readerPaused"|"readerListener"|"readerListening"|"readerAsks"|"readerDock",on=true) {
  useLayoutEffect(()=>{
    if(!on)return;
    document.body.dataset[name]="";
    return ()=>{delete document.body.dataset[name];};
  },[name,on]);
}
