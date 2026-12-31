// 示例用的图和声音，全部用代码现画、现算，仓库里不放图片和音频文件。
"use strict";
const {deflateSync,crc32}=require("node:zlib");
function chunk(type,data){
  const body=Buffer.concat([Buffer.from(type),data]),size=Buffer.alloc(4),sum=Buffer.alloc(4);
  size.writeUInt32BE(data.length);sum.writeUInt32BE(crc32(body));return Buffer.concat([size,body,sum]);
}
/** 一张 PNG。dot(x, y) 收 0 到 1 的位置，回 [红, 绿, 蓝, 不透明度]。 */
function png(width,height,dot){
  const raw=Buffer.alloc((width*4+1)*height),head=Buffer.alloc(13);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const [r,g,b,a=255]=dot((x+.5)/width,(y+.5)/height),at=y*(width*4+1)+1+x*4;
    raw[at]=r;raw[at+1]=g;raw[at+2]=b;raw[at+3]=a;
  }
  head.writeUInt32BE(width,0);head.writeUInt32BE(height,4);head[8]=8;head[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",head),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*Math.max(0,Math.min(1,t)));
const hill=(x,seed)=>Math.sin(x*7+seed)*.03+Math.sin(x*17+seed*2)*.012;
/** 背景：天空、远山、海面，再加各处自己的东西。 */
const SCENES={
  harbor:{sky:[[24,38,58],[118,134,146]],sea:[34,52,66],light:[.74,.36],own:(x,y)=>Math.abs(x-.74)<.012+.012*(y-.36)&&y>.36&&y<.63},
  pier:{sky:[[30,32,48],[142,112,98]],sea:[42,44,56],light:[.3,.52],own:(x,y)=>y>.7&&y<.74||y>.74&&y<.9&&(x*9%1)<.12},
  tower:{sky:[[16,22,40],[64,82,110]],sea:[20,30,46],light:[.5,.24],own:(x,y)=>Math.abs(x-.5)<.06+.05*y&&y>.28},
};
function background(name){
  const {sky,sea,light,own}=SCENES[name];
  return png(960,540,(x,y)=>{
    let color=y<.63?mix(sky[0],sky[1],y/.63):mix(sea,[10,16,24],(y-.63)/.37);
    if(y<.63&&y>.56+hill(x,light[0]*9))color=mix(sky[0],sea,.6);
    if(own(x,y))color=[18,24,34];
    const glow=Math.exp(-(((x-light[0])*1.78)**2+(y-light[1])**2)*38);
    return mix(color,[255,214,150],glow*.85);
  });
}
/** 人物：只有一个剪影，没有脸。 */
const figure=color=>png(500,540,(x,y)=>{
  const head=((x-.5)/.085)**2+((y-.2)/.1)**2<1,neck=Math.abs(x-.5)<.035&&y>.26&&y<.36;
  const body=y>.33&&Math.abs(x-.5)<.08+Math.min(.13,Math.sqrt(Math.max(0,y-.33))*.32)+(y>.6?(y-.6)*.2:0);
  return head||neck||body?[...mix(color,[24,30,40],y*.9),255]:[0,0,0,0];
});
/** 一段 16 位单声道 WAV。note(秒) 回 -1 到 1。 */
function wav(seconds,note,rate=22050){
  const count=Math.round(seconds*rate),out=Buffer.alloc(44+count*2);
  out.write("RIFF",0);out.writeUInt32LE(36+count*2,4);out.write("WAVEfmt ",8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*2,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write("data",36);out.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++)out.writeInt16LE(Math.round(Math.max(-1,Math.min(1,note(i/rate)))*32000),44+i*2);
  return out;
}
const tone=(f,t)=>Math.sin(2*Math.PI*f*t);
const CHORDS=[[220,261.63,329.63],[174.61,220,261.63],[196,246.94,293.66],[164.81,196,246.94]];
const music=()=>wav(16,t=>{const i=Math.floor(t/4)%4,at=t%4,soft=Math.min(1,at,4-at);return CHORDS[i].reduce((sum,f)=>sum+tone(f,t),0)*.07*soft;});
/** 配音的替身：几声哼鸣，只用来试播放、快慢和高亮。 */
const voice=base=>wav(1.8,t=>{const at=t%.3;return tone(base*(1+.12*Math.sin(Math.floor(t/.3)*2.1)),t)*.22*Math.sin(Math.PI*at/.3);});
module.exports={background,figure,music,voice};
