// 界面样式里写死的数：颜色、圆角、间距、动作的快慢。写死的在工作台里拉不动。
// 样片服务用它查 src/components/ui 里的新组件（ui-lab-parts.cjs）。
const NAMED='white|black|red|green|blue|yellow|orange|gray|grey|silver|gold|purple|pink|brown|cyan|magenta|navy|teal|crimson|tomato';
const COLOR=new RegExp(String.raw`#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*(?!from\b)[\d.]|(?<![\w-])(?:${NAMED})(?![\w-])`,'i'),LENGTH=/(?<![\w-])(?:\d*\.)?\d+(?:px|r?em)\b/g,TIME=/(?<![\w-])(?:\d*\.)?\d+m?s\b/g;
const KINDS=[
  ['颜色',/^--|color$|^(background|border|outline|fill|stroke|box-shadow|text-shadow|filter|backdrop-filter|mask)/,value=>COLOR.test(value)],
  ['圆角',/radius$/,value=>some(value,LENGTH)],
  ['间距',/^(padding|margin|gap|row-gap|column-gap)/,value=>some(value,LENGTH)],
  ['快慢',/^(transition|animation)(-duration)?$/,value=>some(value,TIME)],
];
/** 有不是 0 的数。 */
const some=(value,test)=>[...value.matchAll(test)].some(([one])=>parseFloat(one)>0);
/** 和公共数值算在一起的整段拿掉（calc、color-mix 这些），剩下的才看是不是写死的。 */
function loose(value){let was='',now=value.replace(/var\(--u-[^()]*\)/g,'§');while(was!==now){was=now;now=now.replace(/[\w-]*\([^()]*§[^()]*\)/g,'§');}return now;}
/** 一条一条的样式，带行号。注释和网址里的不算。 */
function linesOf(css){
  const blank=text=>text.replace(/[^\n]/g,' '),clean=css.replace(/\/\*[\s\S]*?\*\//g,blank).replace(/url\([^)]*\)/g,blank),out=[];
  for(const found of clean.matchAll(/(?<=[{;]\s*)([\w-]+)\s*:\s*([^;{}]+)/g))out.push({name:found[1].toLowerCase(),value:found[2].trim(),line:clean.slice(0,found.index).split('\n').length});
  return out;
}
/** 写死了哪几样，和用了哪些不存在的公共数值。known 是所有公共数值的名字。 */
function faultsOf(css,known){
  const out=[];
  for(const {name,value,line} of linesOf(css)){
    for(const [what,where,bad] of KINDS)if(where.test(name)&&bad(loose(value)))out.push({what,line,say:`${what}是写死的，调不了（第 ${line} 行 ${name}）`});
    if(known)for(const [,id] of value.matchAll(/var\(--u-([\w-]+)/g))if(!known.has(id))out.push({what:'名字',line,say:`没有“--u-${id}”这个公共数值（第 ${line} 行）`});
  }
  return out;
}
module.exports={COLOR,faultsOf,linesOf};
