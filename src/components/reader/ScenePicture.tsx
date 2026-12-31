import { useEffect, useLayoutEffect, useRef } from "react";
import type { Line } from "./library/model";

/** 跟着台词走的画面。换句时在原处改，不先清空，所以不闪；只在离开时收掉。 */
export function ScenePicture({line,portraits=true,fade}:{line:Line; portraits?:boolean; fade?:boolean}){
  const box=useRef<HTMLDivElement>(null);
  const scene=sceneOf(line),before=useRef(scene);
  useLayoutEffect(()=>{
    // 换场景时旧画面留一份在上面淡出，新的在下面已经画好。
    if(fade&&before.current!==scene){
      const old=box.current!.querySelector(".pgr-scene-layers")?.cloneNode(true) as HTMLElement|undefined;
      if(old){old.classList.add("scene-fade");box.current!.append(old);old.animate([{opacity:1},{opacity:0}],{duration:700,easing:"ease-in-out"}).finished.finally(()=>old.remove());}
    }
    before.current=scene;
    if(window.PGRArt)window.PGRActors?.paint(box.current!,line,window.PGRArt,
      {base:"art/manifest.js",replay:false,portraits,backgrounds:true,art:true,externalClock:true});
  },[line,portraits,fade,scene]);
  useEffect(()=>{const target=box.current!;return ()=>window.PGRActors?.stop(target);},[]);
  return <div ref={box} className="scene-picture" aria-hidden="true"/>;
}

/** 这一节第一张场景图的地址，纯黑的底图不算。没有就是空的。 */
export function firstScene(lines:Line[]){
  for(const line of lines)for(const {path} of line.backgrounds??[]){
    if(!path||/\bBgStory0\.png$/i.test(path))continue;
    const src=window.PGRActors?.media(path,window.PGRArt,"art/manifest.js")?.src;
    if(src)return src;
  }
}

/** 同一处场景的记号：背景或盖在上面的整幅插图变了才算换场景。 */
export function sceneOf(line:Line){
  const layers=[...line.backgrounds??[],...line.overlays??[]] as {path?:string}[];
  return layers.length?layers.map(layer=>layer.path?.split("/").pop()).join("|"):line.sceneImage??"";
}
