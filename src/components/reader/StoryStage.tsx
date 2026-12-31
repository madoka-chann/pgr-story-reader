import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Chapter44Spine } from "./Chapter44Spine";
import screenFx from "@/data/story44Screen.json";
import { clip44, type Clip44 } from "@/lib/story44Motion";
import { hasEmitter, SceneParticles } from "./SceneParticles";
import { portraitSpan } from "@/lib/nativeStage";
import { mediaUrl, origin, planeIndex, type Actor, type Plane, type StoryFrame, type StoryScene } from "@/lib/storyReader";
import type { PrintSettings } from "@/lib/storyProgress";
import { portraitWindow, type TimedStep } from "@/lib/storyTimeline";
import type { SceneView } from "./useTimeline";

type Props = {
  native?:boolean; scene: StoryScene; framing:PrintSettings["framing"]; view: SceneView; paused:boolean; upcoming:StoryFrame[];
};
type Item = { key:string; value:Actor; exit?:TimedStep };

/** 背景解码前保留上一张。不改动原图，把新旧画面分别限制在同一个舞台层中。 */
function Plate({ asset, index, duration, paused, instant, retain }: {
  asset?:string|null; index:number; duration:number; paused:boolean; instant:boolean; retain:boolean;
}) {
  const next = mediaUrl(asset);
  const [ready, setReady] = useState<string>();
  const old = retain && ready && ready !== next;
  const current = useRef<HTMLImageElement>(null);
  const fade = useRef<Animation | null>(null);
  const freeze = useRef(paused);
  const skip = useRef(instant);
  // 将淡入时长固定在这张图被请求的时刻。后续节拍不会清掉慢网中仍在解码的淡入。
  const request = useRef({next,ready,retain,duration});
  useLayoutEffect(()=>{
    if(request.current.next!==next) request.current={next,ready,retain,duration};
  },[next,ready,retain,duration]);
  useLayoutEffect(()=>{
    skip.current = instant;
    if (instant && fade.current) fade.current.finish();
  },[instant]);
  useLayoutEffect(()=>{
    freeze.current = paused;
    if (paused) fade.current?.pause();
    else fade.current?.play();
  },[paused]);

  useLayoutEffect(()=>{
    const img = current.current;
    if (!img || !next) return;
    const {ready:prior,retain:keep,duration:ms} = request.current;
    if (!keep && prior !== next) setReady(undefined);
    let active = true;
    function show() {
      if (!active || !img?.naturalWidth) return;
      if (skip.current || !ms || !keep || !prior || prior===next || !img.animate) { setReady(next); return; }
      const anim = img.animate([{opacity:0},{opacity:1}], {duration:ms,easing:"ease-out"});
      fade.current = anim;
      anim.onfinish=()=>{ if (active) { setReady(next); fade.current = null; } };
      if (freeze.current) anim.pause();
    }
    if (img.complete) show();
    else img.addEventListener("load",show,{once:true});
    return ()=>{
      active=false;
      img.removeEventListener("load",show);
      fade.current?.cancel();
      fade.current=null;
    };
    // 载入期间的后续舞台事件不重新打开图片。
  },[next]);
  const name = index===1 ? "sr-backdrop" : "sr-layer";
  return <>
    {old && <img className={name} src={ready} alt="" draggable={false}/>}
    {next && <img ref={current} key={next} className={name} src={next} alt="" draggable={false}
      fetchPriority={index===1?"high":"auto"} onError={e=>{e.currentTarget.hidden=true;}} />}
  </>;
}

function Still({asset,name,style}:{asset?:string|null; name:string; style?:CSSProperties}) {
  const src = mediaUrl(asset);
  return src ? <img src={src} key={src} className={name} alt="" draggable={false} style={style}
    onError={e=>{e.currentTarget.hidden=true;}} /> : null;
}

function platePose(p:Plane,cover:boolean) {
  const dx = p.x/19.2, dy = -p.y/10.8;
  const k = Math.max(.2,Math.min(6,(p.scale || 1)*(1-p.z/1080)));
  const scale = cover ? Math.max(k,1+Math.max(Math.abs(dx),Math.abs(dy))/50) : k;
  return { transform:"translate3d("+dx+"%,"+dy+"%,0) scale("+scale+")", opacity:p.alpha ?? 1 };
}
function cameraPose(p:Plane,index:number,tick:SceneView["tick"]) {
  const match=tick.handedOff?.[index];
  return platePose(p,p.art!=="comic" && (index===1 || !!match && (!p.asset || p.asset===match)));
}
function pose(a:Actor) {
  const k = Math.max(.32,Math.min(2.8,1-a.z/1200));
  return {
    left: (50+a.x/19.2)+"%", bottom: a.y/10.8+"%",
    transform: "translateX(-50%) scale("+(a.mirror ? -k : k)+","+k+")",
  };
}
const who = (a:Actor) => a.at+":"+a.who;

function useWarmup(root:RefObject<HTMLElement|null>,scene:StoryScene,frames:StoryFrame[],limit:number) {
  const sources = new Set<string>();
  if (limit) for (const f of frames) {
    for (const change of f.steps ?? []) {
      const e = change.event;
      if ((e.kind === "background" || e.kind === "layer" || e.kind==="inset") && e.asset) sources.add(e.asset);
      if (e.kind==="line" && e.art) sources.add(e.art);
      if (e.kind==="gallery" && !e.cue?.isClose) {
        const art=e.cue?.images?.find(Boolean);
        if(art) sources.add(art);
      }
      if (e.kind === "actor" || e.kind === "face") {
        const actor = change.to.actors[e.at];
        const card = actor && scene.actors[actor.who];
        if (!card) continue;
        if (e.kind==="actor") sources.add(card.base);
        const face = actor.face && card.faces[actor.face];
        if (face) sources.add(face);
      }
    }
    if (f.options || sources.size >= limit) break;
  }
  const key = [...sources].slice(0,limit).join(",");
  useEffect(()=>{
    const link=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string;downlink?:number}}).connection;
    if (!key || link?.saveData || link?.effectiveType?.endsWith("2g")) return;
    const slow=link?.effectiveType==="3g" || (link?.downlink ?? Infinity)<=2;
    const images:HTMLImageElement[] = [];
    let retries=0;
    function prepare(){
      if (!root.current || document.hidden) return;
      const current=Array.from(root.current.querySelectorAll("img"));
      // 给这一拍留足带宽。遇到一直不回包的图片就放弃本次预读。
      if (current.some(img=>!img.complete)) {
        if (++retries<6) id=window.setTimeout(prepare,200);
        return;
      }
      const visible=new Set(current.map(img=>img.getAttribute("src")));
      for(const asset of key.split(",")){
        const src = mediaUrl(asset);
        if(!src || visible.has(src)) continue;
        const img = new Image();
        img.decoding="async";img.fetchPriority="low";img.src=src;
        images.push(img);
        if (slow) break;
      }
    }
    let id=window.setTimeout(prepare,slow ? 650 : 320);
    return ()=>{
      window.clearTimeout(id);
      // 已加载的预读图只需释放引用。Edge 对脱离文档的图片移除 src 后仍会保留元素。
      for(const img of images) if(!img.complete) img.src="data:,";
      images.length=0;
    };
  },[root,key]);
}

function actorsOnScreen(scene:StoryScene,view:SceneView) {
  const { tick } = view;
  const cast:Item[] = Object.values(tick.stage.actors).filter(a=>!!scene.actors[a.who]).map(a=>({key:who(a),value:a}));
  for (const s of tick.leaving ?? []) {
    if (s.event.kind!=="exit") continue;
    for (const slot of s.event.slots) {
      const a = s.from.actors[slot];
      if (a && scene.actors[a.who] && !cast.some(item=>item.key===who(a))) cast.push({key:who(a),value:a,exit:s});
    }
  }
  return cast;
}
function targetIndex(step:TimedStep) {
  const e=step.event;
  return e.kind==="layer" ? planeIndex(e.at) : e.cue?.bgIndex ?? 1;
}

type Motion = (key:string, element:Element|null, frames:Keyframe[], duration:number, keep?:boolean, recorded?:boolean, repeat?:boolean)=>void;

// 只处理语义与原始触发、卸载方式都明确的模板。原预制体不随网页分发。
function aperture(amount:number) {
  const a = 50-amount/2, b=100-a;
  const c=Math.max(0,a-Math.min(6,amount/4)), d=100-c;
  return "polygon(0 0,100% 0,100% "+a+"%,50% "+c+"%,0 "+a+"%,0 "+b+"%,50% "+d+"%,100% "+b+"%,100% 100%,0 100%)";
}
// 推近幅度采用网页的保守取值，实际坐标、镜头轨和震动各自独立。
const closeScale=1.09;
const traceNames:Record<string,string> = {
  FxUiStoryExplosionL:"left", FxUiStoryExplosionR:"right",
  FxUiMovieLianyi:"wave", FxUiStoryLianyi:"wave",
  FxUiStorySlash:"cut", FxUiStorySlash02:"cut", FxUiStoryBianHong:"red",
};
function tracksIn(scene:StoryScene) {
  const nodes = new Set<string>();
  for (const evt of scene.events) {
    if (evt.kind !== "visual") continue;
    const channel=traceNames[evt.cue?.fx ?? ""];
    if (channel) nodes.add(channel);
  }
  return Array.from(nodes);
}

function accent(root:HTMLElement, animate:Motion, track:string) {
  const el=root.querySelector('[data-accent="'+track+'"]');
  if(track==="cut") {
    animate(track,el,[{transform:"scaleX(.04)",opacity:0},{transform:"scaleX(.9)",opacity:.88,offset:.35},
      {transform:"scaleX(1.08)",opacity:0}],340);
  } else if(track==="wave"){
    animate(track,el,[{transform:"scale(.08)",opacity:0},{opacity:.6,offset:.28},
      {transform:"scale(1.25)",opacity:0}],1010);
  } else if(track==="red"){
    animate(track,el,[{opacity:0},{opacity:.76},{opacity:.56},{opacity:0}],620);
  } else {
    animate(track,el,[{opacity:0,transform:"scale(.76)"},{opacity:.8,offset:.22},
      {opacity:.26,offset:.55},{opacity:0,transform:"scale(1.17)"}],510);
  }
}

/** 对名称可辨认的模板保留作用范围，未知模板不按编号猜画面。 */
function signals(root:HTMLElement, tick:SceneView["tick"], animate:Motion, native=false) {
  const plane = (index:string) => root.querySelector('[data-plane="'+index+'"] .sr-plane-image');
  const portrait = (index:string) => root.querySelector('[data-slot="'+index+'"] .sr-portrait');
  const curtain = root.querySelector<HTMLElement>(".sr-curtain");
  const dialog = root.parentElement?.querySelector(".sr-overlay:not(.sr-retiring) .sr-dialogue") ?? null;
  const shake = [0,-.55,.46,-.26,.21,-.09,0].map((n,i)=>({transform:"translate("+n+"%,"+(i%2?n*.45:-n*.24)+"%)"}));
  const shade = (color:string,opacity:number[],duration:number,keep=false)=>{
    if (!curtain) return;
    animate("veil",curtain,opacity.map(n=>({opacity:n,backgroundColor:color})),duration,keep);
  };
  const play=(id:Clip44, key:string, layer:Element | null, keep=false)=>{
    if(!layer)return;
    const clip=clip44(id,root.clientHeight/1080);
    if(key==="veil")for(const f of clip.frames)f.backgroundColor="#000";
    animate(key,layer,clip.frames,clip.ms,keep,true);
  };
  if(native && tick.show && dialog?.getAttribute("data-kind")==="title") {
    play("titleBg","theme-bg",dialog.querySelector(".vn-title-bg"),true);
    play("titleDark1","theme-dark",dialog.querySelector(".vn-title-dark"),true);
    play("titleTxtTitle","theme-name",dialog.querySelector(".sr-now p"),true);
    play("titleTxtContent","theme-number",dialog.querySelector(".sr-speaker strong"),true);
    play("titleLine1","theme-left",dialog.querySelector(".vn-title-left"),true);
    play("titleLine2","theme-right",dialog.querySelector(".vn-title-right"),true);
  }
  if(native && tick.show){
    // 原位移作用于选项内容，不能把整个滚动视口推出屏幕。
    root.parentElement?.querySelectorAll(".sr-question button").forEach((option,i)=>{
      play("choicesTabBtnSelectGroup","select"+i,option);
    });
  }
  for(const sig of tick.signals) {
    if(native){
      if(sig==="AniZhuanchangBegin"){play("cover","veil",curtain,!tick.show);continue;}
      if(sig==="AniZhuanchangEnd"){play("reveal","veil",curtain);continue;}
      if(sig==="DialogEnable"){play("dialogIn","dialog",dialog);continue;}
      if(sig==="DialogDisable"){play("dialogOut","retire",root.parentElement?.querySelector(".sr-retiring")??null);continue;}
      if(sig==="DialogShake"){play("dialogShake","speak",dialog?.querySelector(".sr-now")??dialog);continue;}
      if(sig==="ThemeEnable"||sig==="SelectEnable")continue;
    }
    const m=/^(PanelActor|RImgBg)(\d+)(Shake|BlowUp|Narrow|Enable|Disable|DisableSlow)$/.exec(sig);
    if(m){
      const layer=m[1]==="PanelActor"?portrait(m[2]):plane(m[2]);
      if(native && m[3]==="Shake")play(m[1]==="PanelActor"?"actorShake":"bgShake",sig,layer);
      else if(native && m[3]==="BlowUp")play("zoom",sig,layer);
      else if(native && m[1]==="RImgBg" && (m[3]==="Enable" || m[3]==="DisableSlow")) {
        play(m[3]==="Enable"?"bgIn":"bgOut",m[1]+m[2]+"alpha",layer,m[3]==="DisableSlow");
      }
      else if(m[3]==="Shake") animate(sig,layer,shake,260);
      else if(m[3]==="BlowUp" || m[3]==="Narrow"){
        const close={scale:closeScale}, normal={scale:1};
        const key=m[1]+m[2]+"BlowUp";
        animate(key,layer,m[3]==="Narrow"?[close,normal]:[normal,close],450);
      } else {
        const on=m[3]==="Enable";
        animate(m[1]+m[2]+"alpha",layer,[{opacity:on?0:1},{opacity:on?1:0}],m[3]==="DisableSlow"?770:290,!on);
      }
    }
    if (sig==="DialogShake") animate("speak",dialog,shake,240);
    if (sig==="DialogEnable" || sig==="SelectEnable") {
      animate("dialog",sig==="DialogEnable"?dialog:root.parentElement?.querySelector(".sr-question")??null,
        [{opacity:.35,transform:"translateY(6px)"},{opacity:1,transform:"none"}],190);
    }
    if (sig==="DialogDisable" && !tick.show) {
      const retiring = root.parentElement?.querySelector(".sr-retiring") ?? null;
      animate("retire",retiring,[{opacity:1},{opacity:0}],140);
    }
    if (sig==="ThemeEnable") animate("title",dialog,[{opacity:0,transform:"translateY(12px)"},{opacity:1,transform:"none"}],820);
    if (sig==="AniZhuanchangBegin") shade("#030507",[0,1],320,!tick.show);
    if (sig==="AniZhuanchangEnd") shade("#030507",[1,0],500);
  }
  const fx = root.querySelector(".sr-impact");
  for(const s of tick.steps) {
    const e=s.event, name=e.cue?.fx ?? "";
    if(native && e.kind==="release" && name.startsWith("FxUiZhuanchangBaiBegin")) {
      // 同一拍先播放 End 再卸载 Begin 时，不能把新轨道也撤掉。
      animate("surface-"+name,null,[],0);
    }
    if(e.kind!=="visual" || !name) continue;
    if(native && Object.hasOwn(screenFx,name)){
      const {color,keys,ms}=screenFx[name as keyof typeof screenFx];
      const white=name.startsWith("FxUiZhuanchangBai");
      if(white && name.includes("End"))animate("surface-"+name.replace("End","Begin"),null,[],0);
      const node=root.querySelector(white?".vn-bleach":name==="FxUiStoryBlackPassScene"?".vn-black":".vn-pulse");
      animate("surface-"+name,node,keys.map(([t,opacity])=>({offset:t/ms,opacity,backgroundColor:color})),ms,white && name.includes("Begin"),true);
      continue;
    }
    // 44-10 战后两道爪痕，方向来自实况，播放时刻由各自的原指令决定。
    if (native && /^FxUiMovieDao(01)?$/.test(name)) {
      const stroke = root.querySelector('[data-stroke="'+name+'"]');
      animate(name,stroke,[{strokeDashoffset:1,opacity:0},{opacity:1,offset:.12},
        {strokeDashoffset:0,opacity:.95,offset:.58},{strokeDashoffset:0,opacity:0}],340);
    }
    else if (/ZhuanchangBaiBegin/.test(name)) shade("#fff",[0,.85],400,!tick.show);
    else if (/ZhuanchangBaiEnd/.test(name)) shade("#fff",[.85,0],430);
    else if (/StoryWhite|baiping|SHanshuo/i.test(name)) shade("#fffbf4",[0,.68,.22,0],390);
    else if (/BlackPassScene|ZhuanchangBeginHei|StoryBlackNew/.test(name)) shade("#020406",[0,.96,.96,0],680);
    else if (name==="FxUiStorySlowlyCloseEye" && !tick.show) {
      const ms=Math.max(240,Math.min(e.cue?.endDelay || 920,3200));
      animate("veil",curtain,[100,78,38,0].map(n=>({
        backgroundColor:"#020406",opacity:n===100?0:1,clipPath:aperture(n),
      })),ms,true);
    }
    else if (/StoryZhengyan/.test(name)) animate("veil",curtain,[0,12,75,100].map(n=>({
      backgroundColor:"#020406",opacity:n===100?0:1,clipPath:aperture(n),
    })),690);
    else if (traceNames[name]) accent(root,animate,traceNames[name]);
    else if (native && hasEmitter(name)) continue;
    else if (/LineSpread|LineFocus|Hit/.test(name)) {
      const focus = name.includes("Focus");
      animate("impact",fx,[{opacity:0,transform:"scale("+(focus?1.3:.9)+")"},{opacity:.45},
        {opacity:0,transform:"scale("+(focus ? .89 : 1.32)+")"}],320);
    } else if (/Huaping|LouDian/.test(name)) {
      animate("distortion",plane("1"),[{filter:"contrast(1)"},{filter:"contrast(1.65) saturate(.1)"},{filter:"none"}],270);
    }
  }
}

export default function StoryStage({ native=false, scene, framing, view, paused, upcoming }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const active = useRef(new Map<string, Animation>());
  const { tick, skipped, token } = view;
  const stage = tick.stage;
  const motion = !skipped;
  const accents = useMemo(()=>tracksIn(scene),[scene]);
  const planes = useMemo(()=>{
    const result = { ...tick.stage.planes };
    // 渐隐开始时终态已删层，过渡期仍须保留之前的纹理。
    if (motion) for (const s of tick.leaving ?? []) {
      if(s.event.kind !== "layer" || s.event.alpha || !s.duration) continue;
      const i=targetIndex(s), before=s.from.planes?.[i];
      if(before && !result[i]) result[i] = { ...before, alpha:0 };
    }
    return result;
  },[tick,motion]);
  const cast = useMemo(()=>actorsOnScreen(scene,view),[scene,view]);
  const group = useRef<HTMLDivElement>(null);
  const people = Math.min(4,cast.filter(x=>x.value.alpha!==0).length);
  const previousCast = useRef<{height:number; foot:number; count:number; width:number} | undefined>(undefined);
  const talking = cast.some(({value:a})=>a.alpha!==0 && stage.talk.includes(a.at));
  useWarmup(root,scene,upcoming, paused ? 0 : native ? 8 : 4);

  useLayoutEffect(()=>{
    const animations=active.current;
    return ()=>{ for(const a of animations.values()) a.cancel(); animations.clear(); };
  },[]);
  useLayoutEffect(()=>{
    for(const [key, a] of active.current) {
      // 慢移可横跨数句。回跳、快进或换底图时，直接使用目标快照。
      const target = (a.effect as KeyframeEffect | null)?.target;
      if(motion && view.forward && (key.startsWith("camera") || native && /^(alpha\d+|RImgBg\d+(BlowUp|alpha)|loop\d+|surface-.+)$/.test(key))
          && target?.isConnected) continue;
      a.cancel();
      active.current.delete(key);
    }
  },[motion,token,view.forward,native]);

  // 竖屏人数变化时把旧构图的脚点、等比缩放插值到新构图。立绘和表情始终在同一层。
  useLayoutEffect(()=>{
    const layer=group.current;
    if (!layer) return;
    const prior=previousCast.current;
    const next={height:layer.offsetHeight,foot:layer.offsetTop + layer.offsetHeight,count:people,width:window.innerWidth};
    previousCast.current=next;
    if (!prior || !motion || !prior.count || !people || !next.height || !layer.animate ||
        prior.width!==next.width || prior.count===people || prior.height===next.height) return;
    const k=prior.height/next.height;
    if(k<.65 || k>1.5) return;
    const anim=layer.animate([
      {transform:"translate(-50%,"+(prior.foot-next.foot)+"px) scale("+k+")"},
      {transform:"translate(-50%,0) scale(1)"},
    ],{duration:240,easing:"cubic-bezier(.24,.6,.23,1)"});
    const pool=active.current;
    pool.get("reframe")?.cancel();
    pool.set("reframe",anim);
    anim.onfinish=()=>{ if(pool.get("reframe")===anim) pool.delete("reframe"); };
  },[people, motion]);
  useLayoutEffect(()=>{
    if(!motion || !root.current) return;
    const el = root.current;
    const effects = active.current;
    function animate(key:string, node:Element|null, frames:Keyframe[], duration:number, keep=false, recorded=false, repeat=false) {
      effects.get(key)?.cancel();
      effects.delete(key);
      if(!node?.animate || !duration) return;
      const anim=node.animate(frames,{duration,easing:recorded?"linear":"cubic-bezier(.25,.56,.45,1)",fill:keep?"forwards":"none",iterations:repeat?Infinity:1});
      effects.set(key,anim);
      if(keep) return;
      anim.onfinish=()=>{ if(effects.get(key)===anim) effects.delete(key); };
    }
    // 退场渐变结束后可能在同一句内卸下一个镜头，不能让空节点继续跑长动画。
    for (const [key,animation] of effects) {
      if ((animation.effect as KeyframeEffect | null)?.target?.isConnected === false) {
        animation.cancel();
        effects.delete(key);
      }
    }
    for(const s of tick.steps){
      const e=s.event;
      if (e.kind==="background" || e.kind==="layer" || e.kind==="release") {
        const i=targetIndex(s);
        const previous=s.from.planes?.[i];
        // 已经起动的镜头与透明度是两条轨道。延迟显像和退场淡出不取消位移。
        const keep = s.keepCamera || e.kind==="layer" && previous && !e.cue?.position &&
          (e.alpha ? !!e.asset && (!previous.asset || s.to.planes?.[i]?.asset===previous.asset) : !!s.duration);
        const key=e.kind==="release" ? e.cue?.animName : "camera"+i;
        if(key && !keep){
          effects.get(key)?.cancel();
          effects.delete(key);
        }
        if(e.kind!=="release" && s.from.planes?.[targetIndex(s)]?.asset !== s.to.planes?.[targetIndex(s)]?.asset){
          const alpha="RImgBg"+targetIndex(s)+"alpha";
          effects.get(alpha)?.cancel();
          effects.delete(alpha);
          if(native){
            const zoom="RImgBg"+i+"BlowUp";
            effects.get(zoom)?.cancel();
            effects.delete(zoom);
          }
        }
      }
      if (e.kind==="move" || e.kind==="actor" || e.kind==="alpha") {
        const a=s.from.actors[e.at], b=s.to.actors[e.at];
        if(!b) continue;
        const node=el.querySelector('[data-id="'+who(b)+'"]');
        if(e.kind==="move" && a) animate("move"+e.at,node,[pose(a),pose(b)],s.duration);
        if(e.kind==="actor" || e.kind==="alpha") {
          const before = e.kind==="actor" ? 0 : e.cue?.begin ?? a?.alpha ?? 1;
          animate("opacity"+e.at,node,[{opacity:before},{opacity:b.alpha??1}],s.duration);
        }
      }
      if(e.kind==="camera" || e.kind==="layer"){
        const i=targetIndex(s);
        const a=s.from.planes?.[i], b=s.to.planes?.[i] ?? planes[i];
        if(!b)continue;
        const node=el.querySelector('[data-plane="'+i+'"]');
        if(e.kind==="camera" && !e.cue?.isPanelSpine){
          animate("camera"+i,node,[{transform:cameraPose(a??origin,i,tick).transform},{transform:cameraPose(b,i,tick).transform}],s.duration);
        }
        if(e.kind==="layer")animate("alpha"+i,node,[{opacity:e.cue?.begin??a?.alpha??0},{opacity:e.alpha}],s.duration);
      }
    }
    for(const item of cast){
      if(!item.exit || !tick.steps.includes(item.exit)) continue;
      const a=item.value;
      const node = el.querySelector('[data-id="'+item.key+'"]');
      animate("exit"+a.at,node,[{opacity:a.alpha??1},{opacity:0}],item.exit.duration);
      // 退场和紧接着的同槽移动可以同拍发生，终态不应复活已经退场的角色。
      const slide=tick.steps.find(s=>s.event.kind==="move" && s.event.at===a.at && !s.to.actors[a.at]);
      if(slide && slide.event.kind==="move") animate("leave"+a.at,node,[pose(a),pose({...a,...slide.event})],slide.duration);
    }
    if(tick.show && !tick.signals.includes("ThemeEnable") && !tick.signals.includes("AniZhuanchangEnd")){
      const veil = effects.get("veil");
      // 浏览器绘制的最后一帧可能晚于同一时刻的定时器。不能让保留的黑幕压住新台词。
      if(veil && veil.effect?.getTiming().fill==="forwards"){
        const shade = el.querySelector(".sr-curtain")!;
        const {backgroundColor,opacity} = getComputedStyle(shade);
        animate("veil",shade,[{opacity,backgroundColor},{opacity:0,backgroundColor}],310);
      }
    }
    if(native) {
      for(const [key,a] of effects){
        if(!key.startsWith("loop"))continue;
        if((a.effect as KeyframeEffect).target?.getAttribute("data-loop")!=="true"){
          a.cancel(); effects.delete(key);
        }
      }
      for(const node of el.querySelectorAll(".sr-plane-image[data-loop=true]")){
        const key="loop"+node.parentElement?.getAttribute("data-plane");
        if(effects.has(key))continue;
        const clip=clip44("bgLoop",el.clientHeight/1080);
        animate(key,node,clip.frames,clip.ms,false,true,true);
      }
    }
    signals(el,tick,animate,native);
  },[tick,motion,cast,planes,native]);
  useLayoutEffect(()=>{
    for (const a of active.current.values()) {
      if(paused && a.playState==="running") a.pause();
      if(!paused && a.playState==="paused") a.play();
    }
  },[paused,tick]);
  // 漫画前景、局部人物和背景共用同一张逻辑画布，逐层 cover 会裁掉左右格、改变拼缝。
  const comic = !people && Object.values(planes).some(p=>p.asset && p.art==="comic");
  const crop=framing==="auto" && !people ? portraitWindow(planes,tick,comic) : undefined;
  const cg = native && !people && Object.values(planes).some(p=>p.asset && p.art==="cg");
  const wide = framing==="wide" || (framing==="auto" && (comic || cg));
  const fit = native && framing==="auto" && people;
  // 只有 ShowInsertPanel 的底图参与斜分屏。题字和全屏图也使用 inset，不能一并裁切。
  const split = native && stage.insertPanel && stage.insertPanel === stage.inset ? stage.insetSide : undefined;
  const span = fit ? portraitSpan(stage,scene) : 1920;
  return <div ref={root} className="sr-scene" aria-hidden="true" data-motion={motion} data-time={tick.time}
    data-native={native || undefined} data-split={split} data-wide={wide} data-comic={comic} data-window={!!crop}>
    <div className="sr-planes" style={crop ? {
      "--sr-width":192000/crop.span+"cqw", "--sr-offset":-crop.mid/19.2+"%",
    } as CSSProperties : undefined}>
      {Object.entries(planes).map(([key,p])=>{
        const i=Number(key);
        const change=tick.steps.find(s=>targetIndex(s)===i && (s.event.kind==="background" || s.event.kind==="layer"));
        const handoff=i===1 && !!p.asset && tick.handedOff && Object.values(tick.handedOff).includes(p.asset);
        const fade=motion && !handoff && change?.event.kind==="background" ? change.duration : 0;
        // 先给镜头一个稳定的容器。纹理稍后加载时从当前时间继续，不从头播放。
        return <div key={key} data-plane={i} className="sr-plane"
          style={{...cameraPose(p,i,tick),zIndex:i<3?i:i+12, transformOrigin:anchor(p.anchor)}}>
          {p.asset && <div className="sr-plane-image" style={p.closeUp?{scale:native?1.1:closeScale}:undefined}
            data-loop={stage.loops?.includes("RImgBg"+i+"Shake2")}>
            <Plate instant={!motion} retain={view.forward && !skipped} asset={p.asset} index={i} duration={fade} paused={paused} />
          </div>}
        </div>;
      })}
      {Object.entries(stage.galleries ?? {}).map(([layer,group])=>{
        // 本批所有组图每组至多只有一张可核实的图，留在原图层直至 isClose。
        const n = Number(layer);
        return <div key={layer} className="sr-plane" data-gallery={n} style={{zIndex:n<3?n:n+12}}>
          <Still name="sr-layer" asset={group.images?.find(Boolean)} />
        </div>;
      })}
    </div>
    {native && scene.id==="zx07126ba" && <Chapter44Spine kind="star" paused={paused}
      active={stage.rigScene?.spine==="v49uimoivecg_tuixingxing"}/>}
    <div ref={group} className="sr-cast" data-count={people} data-fit={!!fit}
      style={fit ? {"--vn-cast":108000/span+"cqw"} as CSSProperties : undefined}>
      {cast.map(({value:a,key,exit})=>{
        const image=scene.actors[a.who];
        const [w,h,x,y,fw,fh]=image.box;
        const speaking=stage.talk.includes(a.at);
        const face=a.face!=null && (native || a.face>0) ? image.faces[a.face] : null;
        const linked=stage.filters?.some(c=>c.fx?.includes("Tongxun") && c.effectActorIndex===a.at);
        const person = <div key={key} data-id={key} data-slot={a.at} className="sr-actor" data-speaks={speaking}
          style={{...pose(a),aspectRatio:w+"/"+h,height:h/10.8+"%", zIndex:Math.round(5000-a.z*2)+a.at+(speaking ? 100 : 0),
            opacity:exit ? 0 : a.alpha,filter:native ? (!speaking && (talking || view.shown) ? "brightness(.49)" : undefined) :
              talking && !speaking ? "brightness(.7) saturate(.8)" : undefined}}>
          <div className="sr-portrait" data-loop={stage.loops?.includes("PanelActor"+a.at+"Shake2")} data-linked={linked}>
            <Still name="sr-body" asset={image.base} />
            {fw>0 && fh>0 && <Still asset={face} name="sr-expression" style={{
              left:x*100/w+"%",top:-y*100/h+"%",width:fw*100/w+"%",height:fh*100/h+"%",
            }} />}
          </div>
        </div>;
        if (!native) return person;
        // 通讯槽和现场槽分别限制在自己的画面内，出入场时保留人物 DOM 与正在运行的镜头。
        const remote = a.at >= 11 && a.at < 15;
        return <div key={key} className="vn-person" data-remote={remote} style={split ?
          {zIndex:Math.round(5000-a.z*2)+a.at+(speaking ? 100 : 0)} : undefined}>{person}</div>;
      })}
    </div>
    {stage.filters?.map((c,i)=>{
      if (c.fx?.includes("Tongxun") && c.effectActorIndex) return null;
      const zIndex=c.effectLayer===0 || native && c.effectLayer===1 ? 4 : 22;
      return native && c.fx && hasEmitter(c.fx)
        ? <SceneParticles key={c.fx} fx={c.fx} level={zIndex} paused={paused} />
        : <div key={c.fx+"-"+i} className="sr-filter" data-fx={c.fx} style={{zIndex}}/>;
    })}
    <div className="sr-insert" data-side={stage.insetSide}><Still name="sr-inset" asset={stage.inset} /></div>
    {accents.map(t=><div key={t} className="sr-accent" data-accent={t} />)}
    {native && <svg className="vn-claw" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
      <path data-stroke="FxUiMovieDao" pathLength="1" d="M-90 960 Q490 515 1300 160"/>
      <path data-stroke="FxUiMovieDao01" pathLength="1" d="M1870 1100 Q1280 275 165 -15"/>
    </svg>}
    {native && <><div className="vn-black"/><div className="vn-bleach"/><div className="vn-pulse"/></>}
    <div className="sr-impact" /><div className="sr-curtain" /><div className="sr-shading" />
  </div>;
}

function anchor(k=5) {
  return k>=1 && k<=9 ? ((k-1)%3)*50+"% "+Math.floor((k-1)/3)*50+"%" : "center";
}
