import { useEffect, useRef, useState, type RefObject } from "react";

/** 刚在 at 处选了回应。选择会让正文分几次更新，since 之后 WAIT 以内的更新都算这一次的。from 是点下去时的位置：正文中途会短一下，浏览器会把位置往上压。shown 是新的正文第一次出来的时候。 */
export type GlideTo={at:number; since:number; from?:number; shown?:number; ghost?:HTMLElement};
export type Glide=RefObject<GlideTo|undefined>;
const LENGTH=650,WAIT=1500,OUT=200,IN=420;
const after=(area:HTMLElement,at:number)=>{
  const rows:HTMLElement[]=[],low=area.getBoundingClientRect().bottom+area.clientHeight*.5;
  for(let row=area.querySelector('[data-row="'+at+'"]')?.nextElementSibling as HTMLElement|null;row?.dataset.row!=null&&row.getBoundingClientRect().top<low;row=row.nextElementSibling as HTMLElement|null)rows.push(row);
  return rows;
};

/** 就要换掉的那几段，照原样留一份盖在上面，等新的正文出来再淡出去。放在正文外面，不会被当成正文来找。 */
function keepOld(area:HTMLElement,at:number){
  const book=area.firstElementChild as HTMLElement,rows=after(area,at).filter(row=>!row.querySelector("video,canvas,iframe"));
  if(!rows.length)return;
  const view=area.getBoundingClientRect(),top=rows[0].getBoundingClientRect().top;
  const ghost=document.createElement("div"),page=book.cloneNode(false) as HTMLElement;
  ghost.className="sr-book-ghost";ghost.setAttribute("aria-hidden","true");ghost.inert=true;
  for(const row of rows){const copy=row.cloneNode(true) as HTMLElement;copy.removeAttribute("data-answered");page.append(copy);}
  Object.assign(ghost.style,{left:"0",top:"0",width:view.width+"px",height:view.height+"px"});
  Object.assign(page.style,{position:"absolute",margin:"0",padding:"0",maxWidth:"none",boxSizing:"border-box",width:rows[0].offsetWidth+"px",left:rows[0].getBoundingClientRect().left-view.left+"px",top:"0"});
  ghost.append(page);area.parentElement!.append(ghost);
  const box=ghost.getBoundingClientRect();
  ghost.style.left=view.left-box.left+"px";ghost.style.top=view.top-box.top+"px";
  // 第一段的上边距可能还在，量一次再对齐。
  page.style.top=top-(page.firstElementChild as HTMLElement).getBoundingClientRect().top+"px";
  window.setTimeout(()=>ghost.remove(),WAIT);
  return ghost;
}
/** 点下去、正文还没换的时候调用。 */
export function startGlide(glide:Glide,area:HTMLElement|null,at:number){
  glide.current?.ghost?.remove();
  glide.current={at,since:performance.now(),from:area?.scrollTop,ghost:area?keepOld(area,at):undefined};
}
/** 原来的几段淡出去，新的几段显出来。正文会分几次更新，后来的几段接着同一个进度。 */
function swap(area:HTMLElement,to:GlideTo){
  const {ghost}=to,passed=performance.now()-(to.shown??=performance.now());
  to.ghost=undefined;
  if(ghost)void ghost.animate([{opacity:1},{opacity:0}],{duration:OUT,easing:"ease-out",fill:"forwards"}).finished.finally(()=>ghost.remove());
  if(passed>IN+OUT)return;
  for(const row of after(area,to.at)){
    if(row.getAnimations().some(running=>running.id==="fresh"))continue;
    const show=row.animate([{opacity:0,offset:0}],{duration:IN,delay:OUT*.6,fill:"backwards",easing:"ease-out"});
    show.id="fresh";show.currentTime=passed;
  }
}

/** 选完回应后，从读者正看着的位置滑到对应的那句。几句选项一起留在画面里，看得出是从哪里过来的。 */
export function useGlide(glide:Glide|undefined,areaRef:RefObject<HTMLDivElement|null>,done:()=>void){
  const [answered,mark]=useState<number>();
  const timer=useRef(0);
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  function follow(){
    const area=areaRef.current,to=glide?.current;
    if(!area||!to)return;
    if(performance.now()-to.since>WAIT){glide!.current=undefined;return;}
    const choice=area.querySelector<HTMLElement>('[data-row="'+to.at+'"]');
    const next=choice?.nextElementSibling as HTMLElement|null,line=next?.dataset.row!=null?next:undefined;
    if(!choice)return;
    let from=to.from??area.scrollTop,resting=false;
    const safe=(area.closest(".sr-content")?.querySelector<HTMLElement>(".sr-bar")?.offsetHeight??56)+14;
    swap(area,to);
    // 每一帧重新量：中间的插图可能刚载入，把后面的字往下推。
    const target=()=>{
      const zero=area.getBoundingClientRect().top-area.scrollTop,top=choice.getBoundingClientRect().top-zero;
      if(!line)return top-area.clientHeight*.3;
      const words=(line.querySelector(":scope > p")??line).getBoundingClientRect(),reply=words.top-zero;
      const whole=Math.min(reply-area.clientHeight*.42,top-safe);
      // 选项太高，和回话放不进同一屏时，以回话为准。
      return Math.max(whole,reply+Math.min(words.height,area.clientHeight*.4)-area.clientHeight+24);
    };
    // 新的正文可能比原来短，够不着原来的位置。滑的时候在后面垫一屏，到了再撤掉。
    const book=area.firstElementChild as HTMLElement,room=area.clientHeight,lowest=()=>area.scrollHeight-room-area.clientHeight;
    book.style.paddingBottom=parseFloat(getComputedStyle(book).paddingBottom)+room+"px";
    area.scrollTop=from;
    let id=0,wait=0,passed=0,last=performance.now();
    const stop=()=>{cancelAnimationFrame(id);window.clearTimeout(wait);book.style.paddingBottom="";for(const name of ["wheel","touchstart","pointerdown","keydown"])area.removeEventListener(name,end);};
    // 读者自己动了就停在那里。停的地方要是在垫出来的那一屏里，先不撤，不然手指底下的字会跳走；过一会儿再慢慢退回去。
    function end(event?:Event){
      if(event&&area!.scrollTop>lowest()+1){
        cancelAnimationFrame(id);window.clearTimeout(wait);glide!.current=undefined;
        wait=window.setTimeout(()=>{from=area!.scrollTop;resting=true;passed=0;last=performance.now();step();},350);
        return;
      }
      stop();glide!.current=undefined;done();}
    function step(){
      to!.from=undefined;
      // 刚换完正文的那几帧可能很慢。慢的一帧也只走一小步，不会一下跨过去。
      const now=performance.now();passed+=Math.min(34,now-last);last=now;
      const part=Math.min(1,passed/LENGTH),eased=part<.5?4*part**3:1-(2-2*part)**3/2;
      if(part===1)done();
      area!.scrollTop=from+((resting?lowest():Math.max(0,Math.min(target(),lowest())))-from)*eased;
      if(part<1)id=requestAnimationFrame(step);else end();
    }
    for(const name of ["wheel","touchstart","pointerdown","keydown"])area.addEventListener(name,end,{passive:true});
    window.clearTimeout(timer.current);
    mark(line?Number(line.dataset.row):undefined);
    timer.current=window.setTimeout(()=>mark(undefined),2600);
    id=requestAnimationFrame(step);
    return stop;
  }
  return {answered,follow};
}
