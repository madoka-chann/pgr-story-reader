// 提交时提醒：这次新写的界面里，有没有另画按钮、写死颜色和圆角。只看比上一版多出来的，不翻旧账；只提醒，不拦提交。规矩见 DESIGN.md。
// 真有理由的，在同一行或上一行写一句“规矩例外：原因”，就不再提。
// 拿最近的提交试：node scripts/ui-check.cjs 120
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{COLOR,linesOf}=require('./ui-rules.cjs');
const FILE=/^(src|engine\/runtime)\/.*\.(css|[jt]sx?|mjs|html)$/,DESIGN=/(^|\/)site-design\.css$/,REASON=/规矩例外[:：]\s*\S{2,}/;
const BUTTON=/<button\b[^>]{0,300}|createElement\(\s*['"]button['"]\s*\)?[^;\n]{0,160}/g,PAINT=/color$|^(background|border|outline)(-(top|right|bottom|left|image|block|inline))*$|^(fill|stroke)$/;
/** 和变量算在一起的整段不算写死，比如 color-mix(in srgb,var(--page) 80%,#fff)。 */
function loose(value){let was='',now=value.replace(/var\([^()]*\)/g,'§');while(was!==now){was=now;now=now.replace(/[\w-]*\([^()]*§[^()]*\)/g,'§');}return now;}
/** 圆角：0、整圆（50%）和两头全圆的（99px 以上）不算。 */
const hardRound=value=>[...loose(value).matchAll(/(?<![\w-])((?:\d*\.)?\d+)(px|r?em)\b/g)].some(([,size,unit])=>Number(size)>0&&!(unit==='px'&&Number(size)>=99));
function found(file,text){
  text=text.replaceAll('\r\n','\n');const lines=text.split('\n'),out=[],add=(what,line,say)=>{if(!REASON.test(lines[line-1])&&!REASON.test(lines[line-2]??''))out.push({what,line,say,key:what+'|'+say});};
  if(/\.css$/.test(file))for(const {name,value,line} of linesOf(text)){
    if(PAINT.test(name)&&COLOR.test(loose(value)))add('颜色',line,`${name}:${value}`);else if(/radius$/.test(name)&&hardRound(value))add('圆角',line,`${name}:${value}`);
  }else for(const {0:tag,index} of text.matchAll(BUTTON))if(!(tag.match(/[\w-]+/g)??[]).some(word=>KNOWN.has(word)))add('按钮',text.slice(0,index).split('\n').length,tag.replace(/\s+/g,' '));
  return out;
}
/** 网站已有的组件，和它们在网页上的写法。新做的组件加在这里。 */
const PARTS={
  'Button 按钮':'.gd-tool,.gd-native-nav,.lt-tool,.lt-overview,.lt-info,.pgr-back,.sr-gear,.sr-bar-actions button,.sr-book-controls button,.sr-listener button,.sfd-filter,.sfd-tools button,.so-more,.vn-client-actions button,.sr-float-full,.lt-era-go,.so-cast-key',
  'Tabs 分类':'.so-tabs,.sfd-tabs,.lt-cycles,.lt-era-styles',
  'Switch 开关':'.so-toggle',
  'Slider 滑块':'.so-slide',
  'Segmented control 几选一':'.so-pick',
  'Stepper 加减':'.so-step',
  'Swatch 纸色':'.so-papers',
  'Setting row 一行设置':'.so-row',
  'Search field 搜索框':'.sfd-field',
  'Avatar 人物头像':'.sfd-person,.lt-person',
  'Image card 地点图':'.sfd-place,.sfd-tile',
  'Dialogue line 一句台词':'button.sfd-line',
  'Section heading 小节标题':'.sfd-part,.sfd-sec',
  'Close button 关闭键':'.sfd-close,.sr-close,.lt-close',
  'Scrubber 进度条':'.lt-scrub',
  'Toast 提示条':'.pgr-notice',
  'Coach mark 第一次来的提示':'.lt-first',
  'Panel 面板':'.sfd-box,.sfd-sheet,.sr-drawer,.gd-more,.lt-page,.lt-drawer,.sd-extras',
  'Banner 章节牌':'.sr-book-banner',
};
const KNOWN=new Set(Object.values(PARTS).flatMap(css=>css.match(/(?<=\.)[\w-]+/g)));
/** 新的比旧的多出来的。同样的写法挪个地方、和别的挤在一行都不算新写。 */
function added(file,before,after){const had=new Map();for(const {key} of found(file,before))had.set(key,(had.get(key)??0)+1);return found(file,after).filter(({key})=>{const left=had.get(key)??0;had.set(key,left-1);return left<=0;}).map(one=>({...one,file}));}
const wanted=file=>FILE.test(file)&&!DESIGN.test(file);
const HELP={按钮:'先看能不能用已有的 Button，写法见这个文件里的 PARTS',颜色:'换成公共数值 --u-*（名字见 DESIGN.md）',圆角:'按钮用 --u-key-round，面板用 --u-panel-round'};
/** files 是改过的文件；before、after 给文件名，回那一版的全文。没有要说的就回空字。 */
function notes(files,before,after){
  const all=files.filter(wanted).flatMap(file=>added(file,before(file),after(file)));if(!all.length)return '';
  return '\n提醒（不拦提交）：这次新写的界面里，有 '+all.length+' 处没用公共的。\n'+Object.entries(HELP).flatMap(([what,help])=>{const some=all.filter(one=>one.what===what);return some.length?[`- ${what} ${some.length} 处。${help}：`,...some.slice(0,5).map(({file,line,say})=>`    ${file}:${line}　${say.slice(0,90)}`),...some.length>5?[`    还有 ${some.length-5} 处`]:[]]:[];}).join('\n')+'\n真有理由的，在同一行或上一行写“规矩例外：原因”。规矩见 DESIGN.md。\n';
}
module.exports={added,notes,wanted};

if(require.main===module){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:1<<28,stdio:['ignore','pipe','ignore']}),at=commit=>file=>{try{return git('show',commit+':'+file);}catch{return '';}},sum={};let many=0,hit=0;
  for(const commit of git('rev-list','--no-merges','-n',String(Number(process.argv[2])||60),'HEAD').trim().split('\n')){
    const files=git('diff-tree','--root','--no-commit-id','--name-only','-r','--diff-filter=ACMR',commit).trim().split('\n').filter(wanted);if(!files.length)continue;many++;
    const all=files.flatMap(file=>added(file,at(commit+'^')(file),at(commit)(file)));if(!all.length)continue;hit++;for(const {what} of all)sum[what]=(sum[what]??0)+1;
    console.log(commit.slice(0,7),git('log','-1','--format=%s',commit).trim().slice(0,28),all.length,'\n    '+all.slice(0,3).map(one=>one.what+' '+one.say.slice(0,80)).join('\n    '));
  }
  console.log(`改界面的提交 ${many} 个，会提醒的 ${hit} 个`,JSON.stringify(sum));
}
