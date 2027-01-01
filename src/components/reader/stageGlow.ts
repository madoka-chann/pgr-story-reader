// 竖屏沉浸式里画面上下空出来的地方：把画面的颜色和光往外接，越远越暗（用户 2027-01-01 从几版里选定）。
// 一层很小的画布铺满舞台，中间挖空露出画面。不用 CSS 的大面积模糊，iPhone 上会很慢，也占内存。
import { useEffect } from "react";

const SRC_W=32, SRC_H=18, W=32, H=64, OUT_W=64, OUT_H=128;
/** 画面往上、往下接着画时拉长多少。 */
const UP=1.9, DOWN=2.55;
/** 颜色比画面浓一点，压暗以后才看得出来。 */
const VIVID=1.3;
/** 画面自己会淡入淡出，这里只补上两次取色之间的空当，所以跟得上画面。 */
const FADE=240, TICK=100;
type Field={w:number;h:number;d:Float32Array};
type Box={top:number;height:number};

const LINEAR=Float32Array.from({length:256},(_,i)=>{const v=i/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
const encode=(v:number)=>255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055);
const luma=(d:Float32Array,i:number)=>d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722;
const clamp=(v:number,most:number)=>v<0?0:v>most?most:v;

/** 双线性取一点，乘上份量加进 out。 */
function add({w,h,d}:Field,u:number,v:number,k:number,out:Float32Array) {
  const x=clamp(u*w-.5,w-1), y=clamp(v*h-.5,h-1), i=x|0, j=y|0, p=x-i, q=y-j;
  const a=(j*w+i)*3, b=a+(i<w-1?3:0), c=a+(j<h-1?w*3:0), e=c+b-a;
  const ka=k*(1-p)*(1-q), kb=k*p*(1-q), kc=k*(1-p)*q, ke=k*p*q;
  for(let n=0;n<3;n++)out[n]+=d[a+n]*ka+d[b+n]*kb+d[c+n]*kc+d[e+n]*ke;
}
/** Dual Kawase 模糊的一步（Marius Bjørge，ARM，SIGGRAPH 2015）：往下缩小一半，往上放大一倍。 */
function kawase(f:Field,w:number,h:number):Field {
  const d=new Float32Array(w*h*3), o=new Float32Array(3), x=.5/f.w, y=.5/f.h, up=w>f.w;
  for(let j=0,at=0;j<h;j++)for(let i=0;i<w;i++,at+=3) {
    const u=(i+.5)/w, v=(j+.5)/h;
    o.fill(0);
    if(up) {
      for(const [dx,dy] of [[-2,0],[2,0],[0,-2],[0,2]])add(f,u+dx*x,v+dy*y,1/12,o);
      for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]])add(f,u+dx*x,v+dy*y,1/6,o);
    } else {
      add(f,u,v,1/2,o);
      for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]])add(f,u+dx*x,v+dy*y,1/8,o);
    }
    d.set(o,at);
  }
  return {w,h,d};
}

/** 画面（32×18 的像素）在整个舞台上接出去的样子。按真实的光混色，颜色不会发灰。 */
export function spread(pixels:Uint8ClampedArray,box:Box):Field {
  const picture:Field={w:SRC_W,h:SRC_H,d:new Float32Array(SRC_W*SRC_H*3)};
  for(let i=0;i<SRC_W*SRC_H;i++)for(let n=0;n<3;n++)picture.d[i*3+n]=LINEAR[pixels[i*4+n]];
  // 亮的地方多给一点份量，灯和天光才会像一道光，不会被旁边的暗处拉平。
  for(let i=0;i<picture.d.length;i+=3){const k=.8+.9*luma(picture.d,i);for(let n=0;n<3;n++)picture.d[i+n]*=k;}
  const d=new Float32Array(W*H*3), o=new Float32Array(3);
  for(let j=0,at=0;j<H;j++) {
    const y=((j+.5)/H-box.top)/box.height, v=y<0?-y/UP:y>1?1-(y-1)/DOWN:y;
    for(let i=0;i<W;i++,at+=3){o.fill(0);add(picture,(i+.5)/W,v,1,o);d.set(o,at);}
  }
  let f:Field={w:W,h:H,d};
  for(const k of [2,1,2,1])f=kawase(f,W/k,H/k);
  for(let i=0;i<f.d.length;i+=3) {
    const grey=luma(f.d,i);
    for(let n=0;n<3;n++)f.d[i+n]=Math.max(0,grey+(f.d[i+n]-grey)*VIVID);
  }
  return f;
}

function canvas(w:number,h:number,read=false) {
  const c=document.createElement("canvas");
  c.width=w;c.height=h;
  return c.getContext("2d",{willReadFrequently:read});
}

type Layer={node:HTMLElement;pic:CanvasImageSource|undefined;ready:boolean;opacity:number;light:number;
  x:number;y:number;w:number;h:number;cover:number;key:string};

/** 有画面又有台词的舞台。放影片时不算，上下留纯黑。 */
function stageNow() {
  const body=document.querySelector<HTMLElement>("#reading .rs-stage.pgr-immersive .rs-stage-body"), art=body?.querySelector<HTMLElement>(":scope>.rs-stage-art");
  return body&&art&&body.querySelector(":scope>.rs-stage-speech")&&!body.querySelector("video:not([data-pgr-layer])")?{body,art}:undefined;
}

class Glow {
  private readonly source=canvas(SRC_W,SRC_H,true)!;
  private from=canvas(W,H)!;
  private to=canvas(W,H)!;
  private readonly view=canvas(OUT_W,OUT_H)!;
  /** 大图缩小一次就留着，换句、移动镜头时不再碰大图。 */
  private readonly small=new Map<string,ImageBitmap|HTMLImageElement|undefined>();
  private key="";
  private since=-FADE;
  private tickAt=-TICK;
  private fresh=true;
  private frame=0;
  private watched:ParentNode|undefined;
  /** 每翻一句，舞台整块换成新的。底色要在这一帧画出来之前搬过去，等下一次取色会空一下，看着像闪。 */
  private readonly swaps=new MutationObserver(()=>{
    const body=stageNow()?.body;
    if(body&&!this.fresh&&this.view.canvas.parentNode!==body)body.prepend(this.view.canvas);
  });

  constructor() {
    this.view.canvas.className="sr-stage-glow";
    this.view.canvas.setAttribute("aria-hidden","true");
    this.step=this.step.bind(this);
    this.frame=requestAnimationFrame(this.step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.swaps.disconnect();
    this.view.canvas.remove();
    for(const pic of this.small.values())if(pic instanceof ImageBitmap)pic.close();
    this.small.clear();
  }
  private shrunk(src:string,load:()=>Promise<HTMLImageElement>) {
    if(!this.small.has(src)) {
      this.small.set(src,undefined);
      // 缩小放到后台做。旧的 iPhone 不认缩小的参数，就直接用原图。
      void load().then(async img=>{
        const pic=await createImageBitmap(img,{resizeWidth:64,resizeHeight:36,resizeQuality:"medium"}).catch(()=>img);
        if(this.small.size>24)for(const [old,had] of this.small){if(had instanceof ImageBitmap)had.close();this.small.delete(old);break;}
        this.small.set(src,pic);
      },()=>{this.small.delete(src);});
    }
    return this.small.get(src);
  }
  private layers(art:HTMLElement,frame:DOMRect) {
    const root=art.querySelector<HTMLElement>(".pgr-scene-layers"), out:(Layer&{z:number})[]=[];
    for(const node of root?.querySelectorAll<HTMLImageElement|HTMLVideoElement>("img,video")??[]) {
      if(node.closest("[data-pgr-actor]"))continue;
      let opacity=1, top:HTMLElement=node;
      for(let at:HTMLElement|null=node;at&&at!==root;at=at.parentElement){opacity*=Number(getComputedStyle(at).opacity);top=at;}
      if(opacity<.02)continue;
      const r=node.getBoundingClientRect(), style=getComputedStyle(node), img=node instanceof HTMLImageElement;
      const pic=img?this.shrunk(node.currentSrc||node.src,async()=>{await node.decode();return node;}):node.readyState>1?node:undefined;
      const [nw,nh]=img?[node.naturalWidth,node.naturalHeight]:[node.videoWidth,node.videoHeight];
      const x=(r.x-frame.x)/frame.width, y=(r.y-frame.y)/frame.height, w=r.width/frame.width, h=r.height/frame.height;
      const light=Number(/brightness\(([\d.]+)\)/.exec(style.filter)?.[1]??1);
      out.push({node,pic,ready:!!pic,opacity,light,x,y,w,h,z:Number(getComputedStyle(top).zIndex)||0,
        cover:style.objectFit==="cover"&&nw&&nh?(nw/nh)/(r.width/r.height):1,
        key:[node.src,...[opacity,light,x,y,w,h].map(n=>Math.round(n*20))].join()});
    }
    out.sort((a,b)=>a.z-b.z);
    const host=art.querySelector<HTMLElement>("[data-story-stage3d]"), src=host&&/url\("(.+?)"\)/.exec(host.style.backgroundImage)?.[1];
    if(host&&src) {
      const pic=this.shrunk(src,async()=>{const img=new Image();img.src=src;await img.decode();return img;});
      out.push({node:host,pic,ready:!!pic,opacity:1,light:1,x:0,y:0,w:1,h:1,z:0,cover:1,key:src});
    }
    return out;
  }
  private sample(layers:Layer[]) {
    const g=this.source;
    g.globalAlpha=1;g.fillStyle="#000";g.fillRect(0,0,SRC_W,SRC_H);
    for(const {pic,opacity,light,x,y,w,h,cover} of layers) {
      if(!pic)continue;
      const pw=pic instanceof HTMLVideoElement?pic.videoWidth:(pic as ImageBitmap).width, ph=pic instanceof HTMLVideoElement?pic.videoHeight:(pic as ImageBitmap).height;
      const sw=cover>1?pw/cover:pw, sh=cover<1?ph*cover:ph, to=[x*SRC_W,y*SRC_H,w*SRC_W,h*SRC_H] as const;
      g.globalAlpha=opacity;
      g.drawImage(pic,(pw-sw)/2,(ph-sh)/2,sw,sh,...to);
      if(light<1){g.globalAlpha=opacity*(1-light);g.fillRect(...to);}
    }
    return g.getImageData(0,0,SRC_W,SRC_H).data;
  }
  /** 新的颜色。上一次过渡完才会换，所以不会跳。 */
  private aim(field:Field,now:number) {
    [this.from,this.to]=[this.to,this.from];
    const image=this.to.createImageData(W,H);
    for(let i=0;i<W*H;i++) {
      for(let n=0;n<3;n++)image.data[i*4+n]=encode(field.d[i*3+n])+Math.random()-.5;
      image.data[i*4+3]=255;
    }
    this.to.putImageData(image,0,0);
    this.since=this.fresh?now-FADE:now;
    this.fresh=false;
  }
  private mix(now:number){return clamp((now-this.since)/FADE,1);}
  private paint(now:number,box:Box,effects:HTMLCanvasElement|null) {
    const g=this.view, mix=this.mix(now), top=box.top*OUT_H, height=box.height*OUT_H, end=top+height;
    g.globalCompositeOperation="source-over";g.globalAlpha=1;
    if(mix<1)g.drawImage(this.from.canvas,0,0,OUT_W,OUT_H);
    g.globalAlpha=mix;g.drawImage(this.to.canvas,0,0,OUT_W,OUT_H);g.globalAlpha=1;
    // 演出的黑场、闪光也照到外面来。
    if(effects?.width)g.drawImage(effects,0,0,OUT_W,OUT_H);
    const shade=g.createLinearGradient(0,0,0,OUT_H), hole=g.createLinearGradient(0,top,0,end);
    const stop=(y:number,a:number)=>shade.addColorStop(clamp(y/OUT_H,1),`rgba(6,8,11,${a})`);
    // 台词从画面底边开始，那里起要一直够暗，白底的场景也看得清字；选了增强对比就再暗一截。
    stop(0,.74);stop(top,.12);stop(top+height*.7,.2);const text=document.body.dataset.contrast==="true"?.92:.7;
    stop(end,text);stop(end+OUT_H*.25,text+.04);stop(OUT_H,Math.max(.92,text+.04));
    g.fillStyle=shade;g.fillRect(0,0,OUT_W,OUT_H);
    for(const [at,a] of [[0,0],[.04,.35],[.1,.85],[.15,1],[.76,1],[.86,.8],[.95,.25],[1,0]])hole.addColorStop(at,`rgba(0,0,0,${a})`);
    g.globalCompositeOperation="destination-out";g.fillStyle=hole;g.fillRect(0,top,OUT_W,height);
  }
  private step(now:number) {
    this.frame=requestAnimationFrame(this.step);
    const moving=this.mix(now)<1;
    if(now-this.tickAt<(moving?30:TICK))return;
    this.tickAt=now;
    const shown=stageNow();
    if(!shown){this.watched=undefined;this.swaps.disconnect();this.view.canvas.remove();this.fresh=true;this.key="";return;}
    const {body,art}=shown;
    const stage=body.getBoundingClientRect(), frame=art.getBoundingClientRect();
    if(!frame.height||!stage.height)return;
    const box={top:(frame.y-stage.y)/stage.height,height:frame.height/stage.height};
    if(!moving) {
      const layers=this.layers(art,frame), key=[Math.round(box.top*200),Math.round(box.height*200),...layers.map(l=>l.key)].join("|");
      if(key!==this.key&&layers.every(l=>l.ready)){this.key=key;this.aim(spread(this.sample(layers),box),now);}
    }
    if(this.fresh)return;
    if(this.view.canvas.parentNode!==body)body.prepend(this.view.canvas);
    if(body.parentNode&&this.watched!==body.parentNode) {
      this.watched=body.parentNode;
      this.swaps.disconnect();
      this.swaps.observe(this.watched,{childList:true});
    }
    this.paint(now,box,art.querySelector<HTMLCanvasElement>('.pgr-fx-canvas[data-pgr-performance="full"]'));
  }
}

export function useStageGlow(on:boolean) {
  useEffect(()=>{
    if(!on)return;
    const upright=matchMedia("(orientation:portrait)");
    let glow:Glow|undefined;
    const turn=()=>{if(upright.matches)glow??=new Glow();else{glow?.stop();glow=undefined;}};
    turn();
    upright.addEventListener("change",turn);
    return ()=>{upright.removeEventListener("change",turn);glow?.stop();};
  },[on]);
}
