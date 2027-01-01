import { useEffect, useRef, useState } from "react";
import type { StoryFrame } from "@/lib/storyReader";
import type { Figures } from "@/lib/story44Reading";
import { Magnify } from "./SceneStill";
import type { Line, Reading } from "./library/model";
import { withoutMarks } from "@/lib/storyText";
import { colon, nameOf, tag, titleOf } from "@/lib/tongue";

/** 把这一句的画面（背景和立绘）照舞台的摆法画成一张图。 */
async function sceneOn(pen:CanvasRenderingContext2D,line:Line,wide:number,high:number){
  const host=document.createElement("div");
  Object.assign(host.style,{position:"fixed",left:"-9999px",top:"0",width:wide+"px",height:high+"px"});
  document.body.append(host);
  try{
    window.PGRActors?.paint(host,line,window.PGRArt,{base:"art/manifest.js",replay:false,portraits:true,backgrounds:true,art:true,externalClock:true});
    const images=[...host.querySelectorAll("img")];
    await Promise.all(images.map(image=>image.decode().catch(()=>{})));
    const drawn=images.filter(image=>image.naturalWidth);
    if(!drawn.some(image=>image.offsetWidth>=wide*.9))return false;
    const root=host.querySelector(".pgr-scene-layers"),corner=host.getBoundingClientRect();
    const layer=(image:Element)=>{let node=image;while(node.parentElement&&node.parentElement!==root)node=node.parentElement;return Number(getComputedStyle(node).zIndex)||0;};
    pen.save();pen.beginPath();pen.rect(0,0,wide,high);pen.clip();pen.fillStyle="#000";pen.fillRect(0,0,wide,high);
    for(const image of drawn.map(image=>({image,at:layer(image)})).sort((a,b)=>a.at-b.at).map(item=>item.image)){
      let alpha=1,flip=false,filter="";
      for(let node:Element|null=image;node&&node!==host;node=node.parentElement){const style=getComputedStyle(node);alpha*=style.visibility==="hidden"||style.display==="none"?0:Number(style.opacity);
        if(style.filter!=="none")filter+=" "+style.filter;if(style.transform!=="none"&&new DOMMatrix(style.transform).a<0)flip=!flip;}
      if(!alpha)continue;
      const box=image.getBoundingClientRect(),fit=getComputedStyle(image).objectFit;
      let w=box.width,h=box.height;
      if(fit!=="fill"){const scale=(fit==="cover"?Math.max:Math.min)(w/image.naturalWidth,h/image.naturalHeight);w=image.naturalWidth*scale;h=image.naturalHeight*scale;}
      pen.save();pen.globalAlpha=alpha;pen.filter=filter||"none";
      pen.translate(box.left-corner.left+box.width/2,box.top-corner.top+box.height/2);if(flip)pen.scale(-1,1);
      pen.drawImage(image,-w/2,-h/2,w,h);pen.restore();
    }
    pen.restore();
    return true;
  }finally{window.PGRActors?.stop(host);host.remove();}
}
const load=(src:string)=>new Promise<HTMLImageElement|undefined>(done=>{
  const image=new Image();image.onload=()=>done(image);image.onerror=()=>done(undefined);image.src=src;
});
function wrap(pen:CanvasRenderingContext2D,text:string,wide:number){
  const rows=[""];
  // 西文和韩文按词换行，中日文逐字换。
  for(const char of text.match(/[\u0020-\u007e\u00a0-\u024f\u2018\u2019\uac00-\ud7a3]+?(?:\s+|$)|[\s\S]/g)??[]){
    if(char==="\n"){rows.push("");continue;}
    if(pen.measureText(rows.at(-1)!+char).width>wide&&!/[，。、！？：；”’）】」』…]/.test(char))rows.push("");
    rows[rows.length-1]+=char;
  }
  return rows;
}
/** 画面就是这一句的场景，没有背景时用附近的插图，再没有用本章封面。只在本机生成，不上传。 */
export default function KeepPicture({ctx,frame,index,art,close}:{ctx:Reading; frame:StoryFrame; index:number; art:Figures; close:()=>void}){
  const paper=useRef<HTMLCanvasElement>(null);
  const [ready,done]=useState(false);
  const text=withoutMarks(frame.text).trim();
  const speaker=nameOf(frame);
  useEffect(()=>{
    let gone=false;
    void (async()=>{
      const line:Line=ctx.lines[index];
      const stage=document.createElement("canvas");stage.width=1080;stage.height=608;
      const staged=await sceneOn(stage.getContext("2d")!,line,1080,608);
      const near=[...art].filter(([at])=>at<=index+3).sort(([a],[b])=>b-a)[0]?.[1].at(-1)?.src;
      const picture=staged?stage:await load(near??line.illustration??line.image??ctx.place?.cover??"");
      const canvas=paper.current;if(gone||!canvas)return;
      const pen=canvas.getContext("2d")!,W=1080,face=getComputedStyle(canvas).getPropertyValue("--serif")||'"Songti SC","Noto Serif CJK SC",SimSun,serif';
      const size=text.length>90?42:text.length>40?50:60;
      pen.font=size+"px "+face;
      const rows=wrap(pen,text,W-192),top=picture?Math.round(W*9/16):120,H=Math.max(1080,top+rows.length*size*1.7+330);
      canvas.width=W;canvas.height=H;
      pen.fillStyle="#f1eadd";pen.fillRect(0,0,W,H);
      if(picture){
        const scale=Math.max(W/picture.width,top/picture.height),w=picture.width*scale,h=picture.height*scale;
        pen.save();pen.beginPath();pen.rect(0,0,W,top);pen.clip();pen.drawImage(picture,(W-w)/2,(top-h)/2,w,h);pen.restore();
      }
      const start=top+(H-top-190-rows.length*size*1.7)/2+size;
      pen.fillStyle="#2f2a22";pen.font=size+"px "+face;
      rows.forEach((row,i)=>pen.fillText(row,96,start+i*size*1.7));
      pen.font='34px "Microsoft YaHei","PingFang SC",sans-serif';pen.fillStyle="#776754";
      if(speaker)pen.fillText("—— "+speaker,96,H-128);
      pen.font='26px "Microsoft YaHei","PingFang SC",sans-serif';
      pen.fillText("战双帕弥什 · "+titleOf(ctx.book)+" · "+titleOf(ctx.chapter),96,H-70);
      done(true);
    })();
    return ()=>{gone=true;};
  },[ctx,index,art,text,speaker]);
  function save(){
    paper.current!.toBlob(blob=>{
      if(!blob)return;
      const link=document.createElement("a"),url=URL.createObjectURL(blob);
      link.href=url;link.download=(speaker?speaker+"-":"")+text.slice(0,12).replace(/[\\/:*?"<>|\s]/g,"")+".png";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    },"image/png");
  }
  return <Magnify label="存成图片" close={close}>
    <div className="sr-keep"><canvas ref={paper} lang={tag(frame.lang)} role="img" aria-label={(speaker&&speaker+colon(frame.lang))+text}/>
      <button disabled={!ready} onClick={save}>保存到本机</button></div>
  </Magnify>;
}
