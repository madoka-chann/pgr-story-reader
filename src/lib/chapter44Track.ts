import source from "@/data/story44Route.json";

// FuBenNor44 的基础包仍是一条直线。以下只校正选关 UI，绝不用于修改剧情跳转。
// 对照 BV1vk4V6KE8B 各分 P 首尾关卡地图。1152×648 录屏中观察相邻圆心的
// 水平差和纵坐标，换回 1920×1080。分路再次出现时，从对应节点重新累计。
type Point=[number,number];
const measured:Point[]=[
  [0,474],[534,474],[444,287],[390,287],[360,364],[360,364],[360,364],
  [210,223],[360,223],[305,225],[378,335],
  [350,222],[240,222],[240,222],[240,222],[240,222],
  [0,468],[480,468],[480,468],
  [360,335],[300,240],[240,240],[420,335],[420,222],[430,222],[325,222],
  [360,335],[330,335],[360,222],[0,468],
];
export const points:Point[]=[];
for(const [index,[dx,y]] of measured.entries()){
  points.push([(index===16?points[11][0]:(points.at(-1)?.[0]??0))+dx/.6,(y-324)/.6]);
}
const edges:Point[][]=[];
for(let i=1;i<points.length;i++){
  if(![11,16,19,28,29].includes(i))edges.push([points[i-1],points[i]]);
}
function fork(single:number,top:number,bottom:number,delta:number) {
  const [x,y]=points[single];
  const a=points[top],b=points[bottom];
  const bend=x+delta/.6;
  edges.push([[x,y],[bend,y]],[[bend,a[1]],[bend,b[1]]],[[bend,a[1]],a],[[bend,b[1]],b]);
}
fork(10,11,16,216);
fork(19,15,18,-220);
fork(27,28,29,235);
export const connectors=edges.map(([[x,y],[r,b]])=>{
  const w=Math.hypot(r-x,b-y),h=source.line[0][3];
  return {left:x,top:y-h/2,width:w,height:h,transform:"rotate("+Math.atan2(b-y,r-x)+"rad)"};
});
// 同一屏的时间与进度可能有关。仅标记实录中观测到的状态，不为缺图添加调色滤镜。
export const plateAt=(i:number)=>i<5?"day":i<11?"blossom":i<19?"sunset":i<24?"evening":"night";
