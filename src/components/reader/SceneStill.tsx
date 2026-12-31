import { memo, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { StoryFrame, StoryScene } from "@/lib/storyReader";
import { bookStage, type Illustration } from "@/lib/story44Reading";
import StoryStage from "./StoryStage";
import { ControlIcon } from "./ControlIcon";

// 随文场景与放大查看共用原舞台。只提供终态，
// 不再启动时间轨、预取、语音或第二套环境混音。
export const SceneStill = memo(function SceneStill({scene,frame,book}:{scene:StoryScene;frame:StoryFrame;book?:boolean}) {
  return <div className="sr-still" data-vn="true" data-node={frame.id}>
    <StoryStage native scene={scene} framing="wide" paused upcoming={[]} view={{
      token:frame.id, hold:0, shown:true, settled:true, skipped:true, forward:false,
      tick:{stage:book ? bookStage(frame) : frame.stage, steps:[], hits:[], signals:[], time:0, show:true, settled:true},
    }}/>
  </div>;
});

export function Magnify({label,children,close}:{label:string; children:ReactNode; close:()=>void}) {
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog = box.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className="sr-magnify" aria-label={label} ref={box}
    onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}
    onClick={e=>{e.stopPropagation(); if(e.target===box.current)close();}}>
    {children}
    <button onClick={close} aria-label="关闭预览"><ControlIcon name="exit"/>关闭</button>
  </dialog>;
}

export function BookPicture({picture,open}:{picture:Illustration;open:()=>void}) {
  const [failed,setFailed] = useState(false);
  if (failed) return null;
  return <button className="sr-inline-art" onClick={open} aria-haspopup="dialog" aria-label={"放大"+picture.label}>
    <img loading="lazy" decoding="async" alt={picture.label} src={picture.src} width="800" height="450"
      onError={()=>setFailed(true)} />
    <ControlIcon name="full"/>
  </button>;
}
