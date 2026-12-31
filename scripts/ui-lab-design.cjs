// node scripts/ui-lab-design.cjs <输出目录>
// 样片：把“细线”的元素写成 Claude Design 里 Design System 用的文件（project/…）。数值读 ui-lab.css，名字和说明读 ui-lab-tokens.mjs，
// 每个元素的样子在 scripts/ui-lab-design/ 的 parts.cjs 和 bundle.css，只有界面元素和自写的占位文字，不带游戏的图和台词。
// 那边改完的 tokens.json 全文贴进网站样片小窗口的“拿走，拿回来”，就用到网站上。
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const runtime=path.join(__dirname,'../engine/runtime');
/** 每一套的数值，现在只有细线。给了屏幕宽高，就把这种屏幕另写的也算上。 */
function numbers(width,height){
  const css=fs.readFileSync(path.join(runtime,'ui-lab.css'),'utf8'),sets={};
  for(const [,id,body] of css.matchAll(/^html:root\[data-sys=([a-d])\]\{((?:--u-[a-z-]+:[^;]+;)+)\}\r?$/gm))sets[id]=Object.fromEntries([...body.matchAll(/--u-([a-z-]+):([^;]+);/g)].map(m=>[m[1],m[2]]));
  const fits=rule=>rule.split(',').some(one=>/^\(max-(width|height):(\d+)px\)$/.test(one.trim())&&(RegExp.$1==='width'?width:height)<=Number(RegExp.$2));
  if(width)for(const [,rule,id,body] of css.matchAll(/^@media ?([^{]+)\{html:root\[data-sys=([a-d])\]\{((?:--u-[a-z-]+:[^;]+;)+)\}\}/gm))if(fits(rule))for(const [,name,value] of body.matchAll(/--u-([a-z-]+):([^;]+);/g))sets[id][name]=value;
  return sets;
}
async function files(){
  const {SETS,TOKENS:ALL,MOBILE,PARTS,PHONE}=await import(pathToFileURL(path.join(runtime,'ui-lab-tokens.mjs'))),TOKENS=Object.fromEntries(Object.entries(ALL).filter(([,one])=>!one.of&&!one.as)),sets=numbers(),ids=Object.keys(SETS);
  const {components,cover,readme}=require('./ui-lab-design/parts.cjs'),out={},{choices}=JSON.parse(fs.readFileSync(path.join(__dirname,'../ui-harness.json'),'utf8')).sets.c,first={c:{sea:choices.sea,sew:choices.sew}};
  Object.assign(components,require('./ui-lab-design/search.cjs')({SETS,PARTS,PHONE,first}));
  for(const id of ids)for(const name of Object.keys(TOKENS))if(!sets[id]?.[name])throw Error(`ui-lab.css 里没有 ${id} 的 ${name}`);
  const sizes=list=>({tokens:list.flatMap(name=>ids.map(id=>({name:`${name}-${id}`,value:sets[id][name],usage:`${SETS[id]}的${TOKENS[name].name}。${TOKENS[name].note}`})))});
  const round=['key-round','panel-round','box-round','pic-round'],other=Object.keys(TOKENS).filter(name=>TOKENS[name].type==='size'&&!round.includes(name)),phone=[...MOBILE.flatMap(([,list])=>Object.keys(list)).filter(name=>name in TOKENS),'face','cols'],times=Object.keys(TOKENS).filter(name=>TOKENS[name].type==='time');
  out['tokens.json']=JSON.stringify({name:'战双剧情站设计元素',version:1,
    color:{themes:ids.map(id=>({id,name:SETS[id]})),tokens:Object.keys(TOKENS).filter(name=>TOKENS[name].type==='color').map(name=>({name,value:Object.fromEntries(ids.map(id=>[id,sets[id][name]])),usage:`${TOKENS[name].name}：${TOKENS[name].note}`}))},
    type:{fonts:[],families:{sans:'"Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif'},groups:[{name:'界面文字',family:'sans',styles:[
      {name:'page-title',fontSize:'21px',lineHeight:'30px',fontWeight:600,sample:'章节名',usage:'章节名、页面标题。'},{name:'panel-title',fontSize:'18px',lineHeight:'24px',fontWeight:600,sample:'阅读选项',usage:'面板和弹窗的标题。'},
      {name:'body',fontSize:'15px',lineHeight:'24px',fontWeight:400,sample:'选项里的一行',usage:'面板里的正文和每一行。'},{name:'key-text',fontSize:'15px',lineHeight:'20px',fontWeight:600,sample:'开始读',usage:'按钮上的字。'},{name:'small',fontSize:'13px',lineHeight:'20px',fontWeight:400,sample:'读到一半',usage:'说明和数量。'}]}]},
    radius:{tokens:sizes(round).tokens},spacing:{tokens:sizes(other.filter(name=>!phone.includes(name))).tokens},search:{tokens:sizes(phone).tokens},duration:{tokens:sizes(times).tokens}},null,1);
  const local=Object.keys(TOKENS).filter(name=>TOKENS[name].type!=='color');
  out['components/bundle.css']='/* 圆角、大小和快慢 */\n'+ids.map((id,i)=>`${i?'':':root,'}[data-theme="${id}"]{${local.map(name=>`--${name}:var(--${name}-${id});`).join('')}}`).join('\n')+'\n'+['bundle.css','phone.css'].map(name=>fs.readFileSync(path.join(__dirname,'ui-lab-design',name),'utf8').replace(/\r\n/g,'\n')).join('\n');
  for(const [name,{group,title,height,guide,html,whole}] of Object.entries(components)){
    out[`components/${name}/preview.html`]=`<!-- @dsCard group="${group}" height=${height} -->\n<!doctype html>\n<html lang="zh-CN">\n<head><meta charset="utf-8"><title>${title}</title></head>\n<body>\n${whole??`<div class="four">\n${ids.map(id=>`<section class="set" data-theme="${id}" data-look="${id}"><h2>${SETS[id]}</h2>${html(id)}</section>`).join('\n')}\n</div>`}\n</body>\n</html>\n`;
    out[`components/${name}/README.md`]=`# ${title}\n\n${guide}\n`;
  }
  out['components/Cover/preview.html']=cover;out['README.md']=readme;
  return out;
}
module.exports={files,numbers};
if(require.main===module)files().then(all=>{
  const root=path.resolve(process.argv[2]||'reports/ui-lab-design');
  for(const [name,body] of Object.entries(all)){const file=path.join(root,'project',name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);}
  console.log(`写好 ${Object.keys(all).length} 个文件：${root}`);
},error=>{console.error(error);process.exitCode=1;});
