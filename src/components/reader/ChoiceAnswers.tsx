import { useLayoutEffect, useRef } from "react";
import { Button } from "@base-ui/react/button";
import { isPrompt, type StoryFrame } from "@/lib/storyReader";
import { StyledLine } from "./ScriptLine";
import { ControlIcon } from "./ControlIcon";
import { Also, Pen } from "./StoryBook";
import { tag } from "@/lib/tongue";
import type { Line } from "./library/model";

type Place={right:number; top:number; size:number};
/** 现在看到的位置和字号，正在动的也算。 */
function placeOf(card:HTMLElement,box:DOMRect):Place{
  const now=card.getBoundingClientRect();
  return {right:now.right-box.left,top:now.top-box.top,size:parseFloat(getComputedStyle(card).fontSize)*(now.width/card.offsetWidth||1)};
}

/** 小说里的回应：几句靠右竖着排。选了以后，选中的在上面，没选的缩小排到它下面，点一下就换过来。 */
export function ChoiceAnswers({frame,line,marked,asked,answer}:{
  frame:StoryFrame; line:Line; marked:boolean; asked:(label:string)=>boolean; answer:(choice:number)=>void;
}){
  const box=useRef<HTMLDivElement>(null),before=useRef<Place[]>(undefined);
  const answered=!isPrompt(frame);
  const cards=()=>[...box.current!.querySelectorAll<HTMLElement>(".sr-answer")];
  function choose(i:number){
    const around=box.current!.getBoundingClientRect();
    before.current=cards().map(card=>placeOf(card,around));
    answer(i);
  }
  // 每一句从原来的地方挪到新的地方，大小也跟着变。
  useLayoutEffect(()=>{
    const from=before.current;
    before.current=undefined;
    if(!from)return;
    const around=box.current!.getBoundingClientRect(),all=cards();
    const to=all.map(card=>{for(const running of card.getAnimations())if(running.id==="move")running.cancel();return placeOf(card,around);});
    all.forEach((card,i)=>{
      const move=card.animate([{transform:`translate(${from[i].right-to[i].right}px,${from[i].top-to[i].top}px) scale(${from[i].size/to[i].size})`},{transform:"none"}],
        {duration:380,easing:"cubic-bezier(.3,.7,.2,1)"});
      move.id="move";
    });
  },[frame.answer]);
  return <div ref={box} className="sr-answers" data-answered={answered||undefined} role="group" aria-label="选择回应">
    {frame.options?.map((option,i)=>{
      const chosen=frame.answer===i,other=answered&&!chosen;
      return <Button key={i} className="sr-answer" data-choice-id={line.choices?.[i].id} aria-pressed={chosen} data-asked={asked(option.label)?"问过":undefined}
        title={other?"换成这一句":undefined} onClick={()=>choose(i)}>
        <Pen on={marked&&chosen}><span lang={tag(option.lang)}><StyledLine value={option.label}/></span></Pen><Also said={option.also} quoted/>{other&&<ControlIcon name="restart" size={15}/>}</Button>;
    })}
  </div>;
}
