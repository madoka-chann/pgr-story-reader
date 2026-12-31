import { useId, useState } from "react";
import { Button } from "@base-ui/react/button";
import type { Echo } from "./library/model";
import { ControlIcon } from "./ControlIcon";

// 载入另一节要等一下，等的时候不重复跳。
function useJump(go:()=>Promise<void>){
  const [leaving,leave]=useState(false);
  return {leaving,jump:async()=>{
    if(leaving)return;
    leave(true);
    try{await go();}finally{leave(false);}
  }};
}

/** 这一句呼应了前面哪里。 */
export function EchoNote({echo,id}:{echo:Echo; id?:string}){
  const {leaving,jump}=useJump(echo.go);
  return <span className="sr-echo-note" id={id}>
    <span>第 {echo.code} 章：{echo.hint}</span>
    <Button aria-busy={leaving||undefined} onClick={()=>void jump()}>去看那一句</Button>
  </span>;
}

/** 小说里跟在句子后面的记号，点开说明是哪里，记号变成 ×，再点收起。 */
export function EchoMark({echo}:{echo:Echo}){
  const [open,set]=useState(false);
  const note=useId();
  return <>
    <Button className="sr-echo" aria-label={open?"收起":"呼应前文"} aria-expanded={open} aria-controls={note} onClick={()=>set(!open)}><ControlIcon name={open?"close":"echo"}/></Button>
    {open&&<EchoNote echo={echo} id={note}/>}
  </>;
}

/** 看完前面那一句，回到来的地方。 */
export function BackToEcho({go}:{go:()=>Promise<void>}){
  const {leaving,jump}=useJump(go);
  return <Button className="sr-echo-back" aria-busy={leaving||undefined} onClick={()=>void jump()}>
    回到刚才那里<ControlIcon name="next"/></Button>;
}
