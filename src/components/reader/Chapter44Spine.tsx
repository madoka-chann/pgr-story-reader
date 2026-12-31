"use client";

import { useEffect, useRef } from "react";
import sources from "@/data/story44Spine.json";
import { mapClip, mapRoot, spineScript, type MapPeriod } from "@/lib/chapter44MapAssets";

// 仅第 44 章本机预览使用。运行库旁保留 Spine Runtimes License。
// 关卡地图使用已校验的本地缓存。推星演出仍按原索引加载。
type Skeleton={x:number; y:number; update:(seconds:number)=>void; updateWorldTransform:(physics:number)=>void};
type Anim={setAnimation:(slot:number,name:string,loop:boolean)=>unknown; update:(seconds:number)=>void; apply:(s:Skeleton)=>void};
type Device=WebGLRenderingContext|WebGL2RenderingContext;
type Spine={
  AssetManager:new(gl:Device,prefix:string)=>{loadJson:(key:string)=>void; loadTextureAtlas:(key:string)=>void;
    loadAll:()=>Promise<unknown>; require:(key:string)=>unknown; dispose:()=>void};
  SceneRenderer:new(canvas:HTMLCanvasElement,gl:Device)=>{camera:{setViewport:(width:number,height:number)=>void};
    drawSkeleton:(s:Skeleton)=>void; begin:()=>void; end:()=>void; dispose:()=>void};
  AtlasAttachmentLoader:new(atlas:unknown)=>unknown;
  SkeletonJson:new(loader:unknown)=>{scale:number; readSkeletonData:(obj:unknown)=>unknown};
  AnimationStateData:new(data:unknown)=>unknown;
  AnimationState:new(data:unknown)=>Anim;
  Skeleton:new(data:unknown)=>Skeleton;
  Physics:{update:number};
};

let runtime:Promise<Spine>|undefined;
function engine() {
  const scope=window as Window & {spine?:Spine};
  if(scope.spine)return Promise.resolve(scope.spine);
  if(!runtime)runtime=new Promise<Spine>((ok,reject)=>{
    const script=document.createElement("script");
    script.src=spineScript;
    script.onload=()=>scope.spine?ok(scope.spine):reject(new Error("Spine 运行库未就绪"));
    script.onerror=()=>{script.remove();runtime=undefined;reject(new Error("Spine 运行库读取失败"));};
    document.head.appendChild(script);
  });
  return runtime;
}

type Props={kind:keyof typeof sources; period?:MapPeriod; active?:boolean; paused?:boolean;
  onMapState?:(value:"ready"|"failed")=>void};

export function Chapter44Spine({kind,period,active=true,paused=false,onMapState}:Props){
  const item=useRef<HTMLCanvasElement>(null);
  const draw=useRef<()=>void>(()=>{});
  const anim=period?mapClip[period]:sources[kind].defaultAnimation;
  const options=useRef({active,paused,anim});
  useEffect(()=>{
    options.current={active,paused,anim};
    draw.current();
  },[active,paused,anim]);
  useEffect(()=>{
    const canvas=item.current!;
    const source=sources[kind];
    let closed=false,raf=0,time=0,playing="",pending=true;
    let renderer:InstanceType<Spine["SceneRenderer"]>|undefined;
    let assets:InstanceType<Spine["AssetManager"]>|undefined;
    let observer:ResizeObserver|undefined;
    const request=()=>{time=0;draw.current();};
    const dispose=()=>{renderer?.dispose();renderer=undefined;assets?.dispose();assets=undefined;};
    async function start(){
      const api=await engine();
      if(closed)return;
      const gl=canvas.getContext("webgl2",{alpha:true,antialias:false}) ?? canvas.getContext("webgl",{alpha:true,antialias:false});
      if(!gl)throw new Error("WebGL 不可用");
      // 4.3.14 卸载图集时会再给缓存键加一次 pathPrefix。
      // 统一以完整地址作为键，保证读入和释放访问的是同一份资源。
      const prefix=kind==="map" ? mapRoot : "https://assets.huaxu.app/spines/"+source.name+"/";
      const bank=new api.AssetManager(gl,"");
      assets=bank;
      for(const o of source.spines){
        bank.loadJson(prefix+o.name+".json");
        bank.loadTextureAtlas(prefix+o.name+".atlas");
      }
      await bank.loadAll();
      pending=false;
      if(closed){dispose();return;}
      const display=new api.SceneRenderer(canvas,gl);
      renderer=display;
      const layers=source.spines.map(o=>{
        const loader=new api.SkeletonJson(new api.AtlasAttachmentLoader(bank.require(prefix+o.name+".atlas")));
        loader.scale=o.scale;
        const data=loader.readSkeletonData(bank.require(prefix+o.name+".json"));
        const rig=new api.Skeleton(data);
        [rig.x,rig.y]=o.position;
        return {rig,state:new api.AnimationState(new api.AnimationStateData(data))};
      });
      let dirty=true;
      function paint(now:number){
        raf=0;
        if(closed || !gl)return;
        const opt=options.current;
        if(!opt.active||document.hidden){time=0;return;}
        const frozen=opt.paused;
        if(frozen && !dirty && playing===opt.anim){time=0;return;}
        const delta=!time||frozen?0:(now-time)/1000;
        time=frozen?0:now;
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return;
        const ratio=Math.min(devicePixelRatio||1,1920/w,1440/h);
        const width=Math.round(w*ratio),height=Math.round(h*ratio);
        if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height;}
        gl.viewport(0,0,width,height);
        gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
        const unit=Math.max(w/source.size[0],h/source.size[1]);
        display.camera.setViewport(w/unit,h/unit);
        display.begin();
        for(const {rig,state} of layers){
          if(playing!==opt.anim)state.setAnimation(0,opt.anim,true);
          state.update(delta);state.apply(rig);rig.update(delta);rig.updateWorldTransform(api.Physics.update);
          display.drawSkeleton(rig);
        }
        display.end();
        if(playing!==opt.anim)canvas.dataset.clip=opt.anim;
        if(!playing)onMapState?.("ready");
        playing=opt.anim;dirty=false;
        if(!frozen)raf=requestAnimationFrame(paint);
      }
      draw.current=()=>{
        cancelAnimationFrame(raf);dirty=true;time=0;
        if(!options.current.active)playing="";
        raf=requestAnimationFrame(paint);
      };
      observer=new ResizeObserver(request);
      observer.observe(canvas);
      document.addEventListener("visibilitychange",request);
      request();
    }
    start().catch(()=>{
      dispose();
      if(!closed){canvas.dataset.failed="true";onMapState?.("failed");}
    });
    return ()=>{
      closed=true;cancelAnimationFrame(raf);
      observer?.disconnect();draw.current=()=>{};
      document.removeEventListener("visibilitychange",request);
      if(!pending)dispose();
    };
  },[kind,onMapState]);
  return <canvas className={"cn44-spine cn44-"+kind} ref={item} aria-hidden="true"
    style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",
      display:active?"block":"none",zIndex:kind==="star"?2:undefined}}/>;
}
