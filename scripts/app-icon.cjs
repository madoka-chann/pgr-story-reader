// 添加到桌面以后的图标：深底、一本打开的书、一条红色书签。自己画的，不取自游戏；仓库里不放图片，用到时现画成 PNG。
// 主要图形都在中间八成里，手机把图标裁成圆形也不会缺。
'use strict';
const {deflateSync,crc32}=require('node:zlib');
const BACK=[17,23,32],PAGE=[244,246,247],SHADE=[196,204,211],MARK=[217,44,66];
// 从下往上叠：颜色和顶点，坐标是边长的几分之几。
const SHAPES=[[PAGE,[[.2,.31],[.488,.38],[.488,.74],[.2,.67]]],[SHADE,[[.512,.38],[.8,.31],[.8,.67],[.512,.74]]],
  [MARK,[[.62,.3],[.72,.276],[.72,.56],[.67,.52],[.62,.584]]]];
const inside=(points,x,y)=>{let hit=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const [a,b]=points[i],[c,d]=points[j];if(b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;}return hit;};
function chunk(type,data){
  const body=Buffer.concat([Buffer.from(type),data]),size=Buffer.alloc(4),sum=Buffer.alloc(4);
  size.writeUInt32BE(data.length);sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size,body,sum]);
}
/** 边长 size 的正方形 PNG。每个点取 9 处平均，斜边才不带锯齿。 */
exports.appIcon=size=>{
  const raw=Buffer.alloc((size*3+1)*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const sum=[0,0,0];
    for(let n=0;n<9;n++){
      const px=(x+(n%3+.5)/3)/size,py=(y+(Math.floor(n/3)+.5)/3)/size;
      const color=SHAPES.findLast(([,points])=>inside(points,px,py))?.[0]??BACK;
      for(let i=0;i<3;i++)sum[i]+=color[i];
    }
    for(let i=0;i<3;i++)raw[y*(size*3+1)+1+x*3+i]=Math.round(sum[i]/9);
  }
  const head=Buffer.alloc(13);head.writeUInt32BE(size,0);head.writeUInt32BE(size,4);head[8]=8;head[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
};
/** 浏览器把网站装成 App 时读的说明。Chrome 和 Edge 要有名字、192 和 512 的图标、起始页和独立窗口，才让网页自己弹出安装。
    安卓照 display_override 连状态栏一起收起；苹果不认这一项，用 display。id 保持 `/` 不变，避免切语言后被当成两个应用。 */
const APP_NAME='战双阅读器';
const APP_NAMES={zh:APP_NAME,...require('../engine/i18n/interface.json')[APP_NAME]};
const APP_TAGS={zh:'zh-CN',tw:'zh-Hant',ja:'ja',ko:'ko',en:'en'};
exports.appLanguages=Object.keys(APP_NAMES);
exports.appManifestFor=(lang='zh')=>{
  const code=APP_NAMES[lang]?lang:'zh',title=APP_NAMES[code];
  return JSON.stringify({id:'/',name:title,short_name:title,lang:APP_TAGS[code],start_url:'/',scope:'/',display:'standalone',display_override:['fullscreen','standalone'],
    background_color:'#111720',theme_color:'#111720',
    icons:[192,512].map(size=>({src:'/app-icon-'+size+'.png',sizes:size+'x'+size,type:'image/png',purpose:'any maskable'}))});
};
exports.appManifest=exports.appManifestFor('zh');
/** 按请求头 Accept-Language 选出站内支持的语言，繁简判法同 engine/runtime/site-text.js 的 native()。 */
exports.pickAppLang=(header='')=>{
  const tags=String(header).split(',').map(part=>{
    const [tag,...params]=part.trim().split(/\s*;\s*/),q=params.find(p=>p.startsWith('q='));
    return {tag,q:q===undefined?1:Number(q.slice(2))};
  }).filter(x=>x.tag&&x.tag!=='*'&&x.q>0).sort((a,b)=>b.q-a.q);
  for(const {tag} of tags)try{
    const {language,script}=new Intl.Locale(tag).maximize(),code=language==='zh'&&script==='Hant'?'tw':language;
    if(APP_NAMES[code])return code;
  }catch{/* not a language tag */}
  return 'zh';
};
