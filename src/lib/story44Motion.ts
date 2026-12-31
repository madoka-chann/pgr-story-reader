import tracks from "@/data/story44Motion.json";

type Curve=number[][];
type Track={ms:number; x?:Curve; y?:Curve; z?:Curve; opacity?:Curve; width?:Curve; active?:Curve; scale?:Curve};
export type Clip44=keyof typeof tracks;
export const chapter44Clips=tracks;

// StreamedClip 存储局部三次多项式，不再给整段动作额外套一次网页缓动。
function at(curve:Curve, seconds:number) {
  let i=0;
  while(i+1<curve.length && seconds>=curve[i+1][0])i++;
  const [start,value,c1,c2,c3]=curve[i];
  if(i===curve.length-1 || seconds<=start)return value;
  const t=seconds-start;
  if(c1===undefined){
    const [next,end]=curve[i+1];
    return value+(end-value)*t/(next-start);
  }
  return ((c3*t+c2)*t+c1)*t+value;
}
export function clip44(name:Clip44,unit:number) {
  const track:Track=tracks[name];
  const last=track.ms/1000;
  const samples=new Set<number>([0,last]);
  for (const curve of Object.values(track) as (Curve|number)[]) {
    if(typeof curve==="number")continue;
    for(let n=0;n<curve.length;n++){
      const [t,,a,b,c]=curve[n];
      if(t>=0 && t<=last)samples.add(t);
      // 直线段只需起止两个关键帧。非线性轨按原始秒数采样。
      if(n+1<curve.length && a!==undefined && (b || c)){
        for(let j=t+1/60;j<Math.min(last,curve[n+1][0]);j+=1/60)samples.add(j);
      }
    }
  }
  const frames=Array.from(samples).sort((a,b)=>a-b).map(time=>{
    const f:Keyframe={offset:time/last};
    if(track.x || track.y || track.z){
      const axis=(c?:Curve)=>c?at(c,time)*unit:0;
      f.translate=axis(track.x)+"px "+(-axis(track.y))+"px "+axis(track.z)+"px";
    }
    if(track.scale)f.scale=at(track.scale,time);
    if(track.opacity)f.opacity=track.active && !at(track.active,time)?0:Math.max(0,Math.min(1,at(track.opacity,time)));
    if(track.width)f.width=at(track.width,time)*unit+"px";
    return f;
  });
  return {ms:track.ms,frames};
}
