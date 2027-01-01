import { mine } from "./TurnTour";

/* 苹果 Safari 会自己进阅读器，只剩文字，网页关不掉它，进去以后也看不到本站的话，所以打开剧情时先说（用户 2026-12-29 要的）。
   没按“知道了”的，下次进来再说一次，以后不说。 */
const TOLD="pgr-safari-reader-tip", TIMES=2, QUIET=2, MS=12000;
const BUSY="dialog[open],pgr-dialog[open],.pgr-notice,.sr-drawer,.sr-guide,[data-listening=true]";

let begun=false;
export function readerTip(){
  if(begun||window!==parent)return;
  begun=true;
  if(window.PGRScreen.app||mine()!=="safari")return;
  let told=0,free=0;
  try{told=Number(localStorage.getItem(TOLD))||0;if(told>=TIMES)return;localStorage.setItem(TOLD,String(told));}catch{return;}
  // 等引导卡、安装提示和安装步骤都收起再说，不然会盖住步骤。
  const timer=setInterval(()=>{
    free=document.hidden||document.querySelector(BUSY)||document.querySelector<HTMLElement&{isDialogHidden:boolean}>("pwa-install")?.isDialogHidden===false||!document.querySelector(".sr-page,[data-vn]")?0:free+1;
    if(free<QUIET)return;
    clearInterval(timer);
    localStorage.setItem(TOLD,String(told+1));
    window.PGRNotice?.show("页面自己变成只有文字时：点地址栏里的图标，进“网站设置”，关掉“自动使用阅读器”。",{more:["知道了",()=>localStorage.setItem(TOLD,String(TIMES))],ms:MS});
  },1000);
}
