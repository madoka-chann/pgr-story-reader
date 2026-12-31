import { useEffect, useRef, useState } from "react";
import { ControlIcon } from "./ControlIcon";

type Action = () => void;
type DockProps = {
  auto:boolean; fast:boolean; blocked:boolean; fastBlocked?:boolean; pinned:boolean; full:boolean; first:boolean;
  leave:Action; pin:Action; hide:Action; log:Action;
  previous:Action; automatic:Action; speed:Action; fullscreen:Action; menu:Action;
  rate:number; faster:Action;
};

const dress=(button:HTMLButtonElement|null)=>{if(button)window.PGRNativeStageDetail.backKey(button);};
/** 左上角的返回，和地图同一个按键：电脑是“Esc 返回”，手机是“‹ 返回”。大小见 stage-native-detail.css 的 .pgr-back。 */
export function BackButton({leave}:{leave:Action}) {
  return <button ref={dress} onClick={leave} aria-label="返回本章" title="返回本章"/>;
}

/** 停手多久后变淡（毫秒）。 */
const REST=2500;
/** 刚进入时清楚，一段时间没碰顶栏就变淡；碰到、按到或键盘选中时恢复，重新计时。 */
function useCalm() {
  const [calm,setCalm]=useState(false), timer=useRef(0);
  const wake=()=>{setCalm(false);clearTimeout(timer.current);timer.current=window.setTimeout(()=>setCalm(true),REST);};
  useEffect(()=>{wake();return ()=>clearTimeout(timer.current);},[]);
  return [calm,wake] as const;
}

/** 1044 的游戏快捷操作。鼠标、触控和键盘共用同一排按键。 */
export function ReadingDock(p:DockProps) {
  const [calm,wake]=useCalm();
  return <div className="vn-client-actions" role="group" aria-label="剧情快捷操作" data-calm={calm||undefined}
    onPointerMove={wake} onPointerDown={wake} onFocusCapture={wake}>
    <BackButton leave={p.leave}/>
    <div className="vn-dock-keys">
      <button onClick={p.pin} aria-pressed={p.pinned} aria-label={p.pinned?"移除书签":"加书签"} title={(p.pinned?"移除书签":"这一句加书签")+" (B)"}>
        书签<ControlIcon name="pin"/>
      </button>
      <button onClick={p.hide} title="隐藏界面">隐藏<ControlIcon name="hide"/></button>
      <button onClick={p.log} title="回顾">回顾<ControlIcon name="history"/></button>
      <button className="vn-previous" onClick={p.previous} disabled={p.first} title="上一句">上一句<ControlIcon name="previous"/></button>
      {/* 自动播放时才有。放在“自动”左边，出现和收起都不挪动“自动”。 */}
      {p.auto&&<button className="vn-rate" onClick={p.faster} title="自动播放速度" aria-label={`自动播放速度 ${p.rate}×`}>{p.rate}×</button>}
      <button onClick={p.automatic} disabled={p.blocked} aria-pressed={p.auto} title={p.auto?"停止自动播放":"自动播放"}>
        {p.auto?"手动":"自动"}<ControlIcon name="auto"/>
      </button>
      <button onClick={p.speed} disabled={p.fastBlocked??p.blocked} aria-pressed={p.fast} title={p.fast?"停止快进":"快进"}>
        {p.fast?"停止":"快进"}<ControlIcon name="fast"/>
      </button>
      <button onClick={p.fullscreen} aria-pressed={p.full} title={p.full?"退出全屏 (F)":"全屏 (F)"} aria-label={p.full?"退出全屏":"全屏"}>
        {p.full?"退出":"全屏"}<ControlIcon name={p.full?"exit":"full"}/>
      </button>
      <button onClick={p.menu} title="设置" aria-haspopup="true">设置<ControlIcon name="menu"/></button>
    </div>
  </div>;
}
