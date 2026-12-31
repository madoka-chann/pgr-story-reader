// The program icon: an open book with a red ribbon, drawn here so that no game art is needed.
// The Android launcher icon (res/drawable/icon.xml) uses the same outline.
'use strict';
const {deflateSync,crc32}=require('node:zlib');
const shapes=[
  [[0xd9,0xe2,0xea],[[14,30],[47,38],[47,78],[14,70]]],
  [[0xb4,0xc2,0xcf],[[86,30],[53,38],[53,78],[86,70]]],
  [[0xc8,0x48,0x3f],[[62,28],[72,25.6],[72,56],[67,51],[62,58.4]]],
];
const background=[0x11,0x17,0x20];
function inside([x,y],points){
  let hit=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,ay]=points[i],[bx,by]=points[j];
    if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit;
  }
  return hit;
}
function sample(x,y){
  const r=18,dx=Math.max(r-x,x-(100-r),0),dy=Math.max(r-y,y-(100-r),0);
  if(Math.hypot(dx,dy)>r)return null;
  for(let i=shapes.length-1;i>=0;i--)if(inside([x,y],shapes[i][1]))return shapes[i][0];
  return background;
}
function png(size){
  const raw=Buffer.alloc(size*(size*4+1)),grid=4;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const sum=[0,0,0];let covered=0;
    for(let a=0;a<grid;a++)for(let b=0;b<grid;b++){
      const c=sample((x+(b+.5)/grid)*100/size,(y+(a+.5)/grid)*100/size);
      if(c){covered++;c.forEach((v,i)=>{sum[i]+=v})}
    }
    const at=y*(size*4+1)+1+x*4;
    if(covered)raw.set([...sum.map(v=>Math.round(v/covered)),Math.round(covered*255/grid/grid)],at);
  }
  const chunk=(type,data)=>{
    const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);
    out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc32(body)>>>0,body.length+4);return out;
  };
  const head=Buffer.alloc(13);head.writeUInt32BE(size);head.writeUInt32BE(size,4);head.set([8,6],8);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function ico(sizes=[16,24,32,48,64,256]){
  const images=sizes.map(png),head=Buffer.alloc(6+16*sizes.length);
  head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4);
  let offset=head.length;
  sizes.forEach((size,i)=>{
    const at=6+16*i;
    head.set([size%256,size%256],at);head.writeUInt16LE(1,at+4);head.writeUInt16LE(32,at+6);
    head.writeUInt32LE(images[i].length,at+8);head.writeUInt32LE(offset,at+12);offset+=images[i].length;
  });
  return Buffer.concat([head,...images]);
}
module.exports={png,ico};
