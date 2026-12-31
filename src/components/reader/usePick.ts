import { useSyncExternalStore } from "react";

// 工作台里“能换的样子”写在 <html data-名字="…"> 上，换了就重画。没写就是空的，用默认那一种。
const watch=(run:()=>void)=>{
  const observer=new MutationObserver(run);
  observer.observe(document.documentElement,{attributes:true});
  return ()=>observer.disconnect();
};
export const usePick=(name:string)=>useSyncExternalStore(watch,()=>document.documentElement.dataset[name]??"");
