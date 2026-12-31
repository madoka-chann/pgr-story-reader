import { useEffect, useLayoutEffect, useRef } from "react";

/** 临时打开面板保留当前停留时间，不重新计满整段。 */
export function useAdvance(token:number, delay:number | undefined, frozen:boolean, next:()=>void) {
  const action = useRef(next);
  useLayoutEffect(()=>{ action.current = next; });
  const remain = useRef(0);
  useEffect(()=> { remain.current = delay ?? 0; }, [token, delay]);
  useEffect(()=>{
    if (delay === undefined || frozen) return;
    let cancelled = false;
    const start = performance.now();
    const id = window.setTimeout(()=>{ if (!cancelled) action.current(); },remain.current);
    return ()=>{
      cancelled = true;
      window.clearTimeout(id);
      remain.current = Math.max(0, remain.current - (performance.now()-start));
    };
  },[token, delay, frozen]);
}
