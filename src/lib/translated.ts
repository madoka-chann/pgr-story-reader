import { useRef } from "react";

/* 浏览器自带的翻译（Chrome、Edge）会把网页里的文字换成它自己的节点。React 不知道，以后要删掉或挪动原来的文字时
   找不到，就报错并把整个阅读页收掉（react 的 issue 11538，官方没有修）。下面只管本来会报错的那几次，平时什么都不变。
   现成的 translation-resilience 做得更全，但这里只要不报错，正文另有 useWhole 重画，没有为它加一个依赖。 */
const {removeChild,insertBefore}=Node.prototype;
/** 被包进翻译节点里的，取包着它的最外面那一层；已经被换掉的取不到。 */
function within(parent:Node,child:Node){
  let at:Node|null=child;
  while(at&&at.parentNode!==parent)at=at.parentNode;
  return at;
}
Node.prototype.removeChild=function<T extends Node>(this:Node,child:T){
  if(child instanceof Node&&child.parentNode!==this){
    if(within(this,child))child.parentNode!.removeChild(child);
    return child;
  }
  return removeChild.call(this,child) as T;
};
Node.prototype.insertBefore=function<T extends Node>(this:Node,child:T,before:Node|null){
  return insertBefore.call(this,child,before instanceof Node&&before.parentNode!==this?within(this,before):before) as T;
};

/** 浏览器正在翻译这一页：两种浏览器都会把译成的语言写在 <html lang> 上。typewriter.js 用的是同一个办法。 */
export const translated=()=>document.documentElement.lang!==window.PGRText.tags[window.PGRText.lang];

/** 一段正文的 key。翻译过的段落已经不是 React 画的样子，字有变才整段重画，让浏览器再翻一次。
    字没变的不能动：选一次选项全文都会重新算，要是都重画，前面的译文会先变回原文再翻一遍，高度跟着变，读者的位置就会跳。 */
export function useWhole(content:string){
  const drawn=useRef({content,times:0});
  if(drawn.current.content!==content)drawn.current={content,times:drawn.current.times+(translated()?1:0)};
  return drawn.current.times;
}
