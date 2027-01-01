// 界面样式里写死的颜色怎么认，和把样式拆成一条一条。ui-check.cjs 用。
const NAMED='white|black|red|green|blue|yellow|orange|gray|grey|silver|gold|purple|pink|brown|cyan|magenta|navy|teal|crimson|tomato';
const COLOR=new RegExp(String.raw`#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*(?!from\b)[\d.]|(?<![\w-])(?:${NAMED})(?![\w-])`,'i');
/** 一条一条的样式，带行号。注释和网址里的不算。 */
function linesOf(css){
  const blank=text=>text.replace(/[^\n]/g,' '),clean=css.replace(/\/\*[\s\S]*?\*\//g,blank).replace(/url\([^)]*\)/g,blank),out=[];
  for(const found of clean.matchAll(/(?<=[{;]\s*)([\w-]+)\s*:\s*([^;{}]+)/g))out.push({name:found[1].toLowerCase(),value:found[2].trim(),line:clean.slice(0,found.index).split('\n').length});
  return out;
}
module.exports={COLOR,linesOf};
