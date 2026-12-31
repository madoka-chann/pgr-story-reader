// The interface is written in Chinese in the source. When the site is put together, every Chinese string of the
// program becomes a look-up: '第 '+n+' 节' turns into siteText("第 {0} 节",n). engine/runtime/site-text.js answers it
// from the words in engine/i18n. Comparisons, object keys and patterns stay as they are.
// 写代码时：
// - 人名、章节名在程序里一律用简中做标识，只在显示时换：siteText(变量)。模块会被测试直接引用时，写 globalThis.siteText ? siteText(x) : x。
// - 拿来比对的中文，前面写 /* 原文 */，整块不改；自己的名号前面写 /* 不译 */。
// - 一个词在两处意思不同，用 ## 分开：'书签##一页' 是书签页，'书签' 是加书签的键，## 后面不显示。
// - 译文里 {0} 是值，{0|chapter|chapters} 按数量挑词，{0} 必须都在。只有简中的长文字用 PGRText.original(node)。
// - 本站的字译在 interface.json，游戏里的短名字放在 private/text/names.json，game-words.json 是官方用词，优先于这两份。
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const HAN=/[\u3400-\u9fff]/, CJK=/[\u3400-\u9fff、，。：；！？（）《》]/;
const runtime=path.resolve(__dirname,'../engine/runtime');
// Not part of what readers see: the sample workbench, texts that are kept but not shown, and generated lists.
const SKIP=/(?:^|[\\/])(?:ui-lab[\w-]*|story-finder-index|site-text)\.m?js$/;
// Words the program compares with. They stay Chinese everywhere; where they are shown, the source says siteText(...).
const KEPT=new Set(require('../engine/i18n/kept-words.json'));
const TESTS=new Set(['includes','startsWith','endsWith','indexOf','lastIndexOf','split','replace','replaceAll','match','matchAll','test','has','get','set','delete','add','search','querySelector','querySelectorAll','closest','matches','getItem','setItem','removeItem']);

const isText=node=>ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node);
const isPlus=node=>ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken;
const bare=node=>{while(ts.isParenthesizedExpression(node))node=node.expression;return node;};
function stringy(node){node=bare(node);return isText(node)||ts.isTemplateExpression(node)||isPlus(node)&&(stringy(node.left)||stringy(node.right));}
/** Text and values of a chain like a+'字'+b, from left to right. */
function flatten(node){
  if(isText(node))return [node.text];
  if(ts.isTemplateExpression(node))return [node.head.text,...node.templateSpans.flatMap(span=>[span.expression,span.literal.text])];
  if(isPlus(node)&&stringy(node.left))return [...flatten(node.left),...(stringy(node.right)&&!ts.isParenthesizedExpression(node.right)?flatten(node.right):isText(bare(node.right))?[bare(node.right).text]:[node.right])];
  // Before the first text the values are still added up as numbers.
  if(isPlus(node)&&stringy(node.right))return [node.left,...flatten(bare(node.right))];
  return [node];
}
/** Strings that say something to the program, not to the reader. */
function spoken(node){
  const parent=node.parent;
  if(!parent)return true;
  if(ts.isParenthesizedExpression(parent))return spoken(parent);
  if((ts.isPropertyAssignment(parent)||ts.isPropertySignature(parent)||ts.isMethodDeclaration(parent)||ts.isPropertyDeclaration(parent)||ts.isEnumMember(parent))&&parent.name===node)return false;
  if(ts.isElementAccessExpression(parent)&&parent.argumentExpression===node)return false;
  if(ts.isImportDeclaration(parent)||ts.isExportDeclaration(parent)||ts.isLiteralTypeNode(parent)||ts.isExternalModuleReference(parent)||ts.isExpressionStatement(parent))return false;
  if(ts.isCaseClause(parent)||ts.isTaggedTemplateExpression(parent))return false;
  if(ts.isBinaryExpression(parent)&&[ts.SyntaxKind.EqualsEqualsEqualsToken,ts.SyntaxKind.ExclamationEqualsEqualsToken,ts.SyntaxKind.EqualsEqualsToken,ts.SyntaxKind.ExclamationEqualsToken].includes(parent.operatorToken.kind))return false;
  if(ts.isCallExpression(parent)&&parent.arguments.includes(node)){
    const call=parent.expression;
    if(ts.isPropertyAccessExpression(call)&&TESTS.has(call.name.text)&&!(call.name.text==='replace'||call.name.text==='replaceAll'||call.name.text==='set'||call.name.text==='add'?parent.arguments.indexOf(node)>0||call.name.text==='add':false))return false;
    if(/^(?:siteText|RegExp|require|Symbol)$/.test(call.getText()))return false;
    if(/^console\./.test(call.getText()))return false;
  }
  if(ts.isNewExpression(parent)&&/^RegExp$/.test(parent.expression.getText()))return false;
  return true;
}

/** Every text met since this process began: text → {at, kept}. scripts/interface-keys.cjs reads it after a build. */
const seen=new Map();
function wrap(source,file){
  const name=path.basename(file),keys=[];// {key, at, kept: a list that is looked up, shown through siteText(value)}
  if(SKIP.test(file)||!CJK.test(source))return {code:source,keys,compared:[]};
  const kind=/\.tsx$/.test(file)?ts.ScriptKind.TSX:/\.ts$/.test(file)?ts.ScriptKind.TS:ts.ScriptKind.JS;
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,kind);
  const edits=[],compared=[];
  const at=node=>name+':'+(tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1);
  /** The code of a node with everything inside it already wrapped. */
  function code(node){
    const start=node.getStart(tree),inner=[];
    visit(node,inner);
    return apply(source.slice(start,node.end),inner,start);
  }
  function call(parts,node){
    let key='';const values=[];
    for(const part of parts){
      if(typeof part==='string')key+=part;
      else {key+='{'+values.length+'}';values.push(part);}
    }
    keys.push({key,at:at(node)});
    return 'siteText('+[JSON.stringify(key),...values.map(value=>{const text=code(value);return ts.isBinaryExpression(value)&&value.operatorToken.kind===ts.SyntaxKind.CommaToken?'('+text+')':text;})].join(',')+')';
  }
  const worth=parts=>parts.some(part=>typeof part==='string'&&CJK.test(part))&&!(parts.length===1&&(KEPT.has(parts[0])||!HAN.test(parts[0])&&parts[0].length>1&&!/^[、，。：；！？（）《》\s]+$/.test(parts[0])));
  function children(list,out){
    // Words and simple values that follow one another are one sentence.
    let run=[];
    const flush=()=>{
      const first=run.find(child=>!ts.isJsxText(child)||child.text.trim()),last=run.findLast(child=>!ts.isJsxText(child)||child.text.trim());
      if(first&&run.some(child=>ts.isJsxText(child)&&CJK.test(child.text))){
        const parts=[];
        for(const child of run){
          if(!ts.isJsxText(child)){parts.push(isText(child.expression)?child.expression.text:child.expression);continue;}
          // White space with a line break in it is only layout.
          const text=child.text.split('\n').map((line,i,all)=>(i?line.trimStart():line)&&(i<all.length-1?(i?line.trimStart():line).trimEnd():i?line.trimStart():line)).filter(Boolean).join(' ');
          if(text)parts.push(text);
        }
        const start=run[0].getFullStart(),end=run.at(-1).end;
        const lines=source.slice(start,end).split('\n').length-1;
        out.push([start,end,'{'+call(parts,first)+'}'+'\n'.repeat(0)]);
        void lines;void last;
      }else for(const child of run)visit(child,out);
      run=[];
    };
    for(const child of list){
      const value=ts.isJsxExpression(child)&&child.expression;
      if(ts.isJsxText(child)||value&&!child.dotDotDotToken&&!marked(value))run.push(child);
      else {flush();visit(child,out);}
    }
    flush();
  }
  const marked=node=>{let found=false;(function look(n){if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n)||ts.isJsxFragment(n))found=true;else if(!found)ts.forEachChild(n,look);})(node);return found||ts.isCallExpression(node)&&!/^(?:siteText|titleOf|window\.PGRText\.list|.*\.join)$/.test(node.expression.getText(tree))||ts.isIdentifier(node)&&/^(?:children|content|body|words|now|speaker|mini|end|picture)$/.test(node.text);};
  function visit(node,out){
    if(ts.isJsxElement(node)||ts.isJsxFragment(node)){
      if(ts.isJsxElement(node))visit(node.openingElement,out);
      children(node.children,out);return;
    }
    if(ts.isJsxAttribute(node)&&node.initializer&&ts.isStringLiteral(node.initializer)){
      const text=node.initializer.text;
      if(CJK.test(text)&&!KEPT.has(text))out.push([node.initializer.getStart(tree),node.initializer.end,'{'+call([text],node.initializer)+'}']);
      return;
    }
    // A list that starts with /* 原文 */ holds the game's own names. It is looked up with them, so it stays as written.
    if((ts.isObjectLiteralExpression(node)||ts.isArrayLiteralExpression(node)||ts.isNewExpression(node)||isText(node))&&
      /\/\* 原文 \*\/\s*$/.test(source.slice(node.getFullStart(),node.getStart(tree)))){
      (function look(child){
        if(ts.isPropertyAssignment(child)&&/^(?:alias|chars|who|now|from|id)$/.test(child.name.getText(tree)))return;
        if(isText(child)&&HAN.test(child.text)&&!/^[\d.]+(?:万字|小时)$/.test(child.text)&&spoken(child))keys.push({key:child.text,at:at(child),kept:true});
        ts.forEachChild(child,look);
      })(node);
      return;
    }
    // Somebody's own name for themselves.
    if(isText(node)&&/\/\* 不译 \*\/\s*$/.test(source.slice(node.getFullStart(),node.getStart(tree))))return;
    // {zh:'…',tw:'…'} already holds every language.
    if(ts.isPropertyAssignment(node)&&node.name.getText(tree)==='zh')return;
    if(ts.isTypeNode(node)||ts.isInterfaceDeclaration(node)||ts.isTypeAliasDeclaration(node))return;
    if((isText(node)||ts.isTemplateExpression(node)||isPlus(node)&&stringy(node))){
      if(ts.isCallExpression(node.parent)&&node.parent.expression.getText(tree)==='siteText'&&node.parent.arguments[0]===node&&isText(node)){
        if(HAN.test(node.text))keys.push({key:node.text,at:at(node)});return;
      }
      if(!spoken(node)){if(isText(node)&&HAN.test(node.text))compared.push({key:node.text,at:at(node)});return isText(node)?undefined:ts.forEachChild(node,child=>visit(child,out));}
      const parts=flatten(node);
      if(worth(parts)){
        const property=node.parent&&ts.isShorthandPropertyAssignment(node.parent);
        if(!property){out.push([node.getStart(tree),node.end,call(parts,node)]);return;}
      }
    }
    if(ts.isPropertyAssignment(node)&&isText(node.name)&&HAN.test(node.name.text))compared.push({key:node.name.text,at:at(node)});
    ts.forEachChild(node,child=>visit(child,out));
  }
  visit(tree,edits);
  for(const {key,at,kept} of keys)if(HAN.test(key)||CJK.test(key)){const row=seen.get(key)||{at:[],kept:true};row.at.push(at);row.kept&&=!!kept;seen.set(key,row);}
  return {code:apply(source,edits,0),keys,compared};
}
function apply(source,edits,from){
  let out='',at=0;
  for(const [start,end,text] of [...edits].sort((a,b)=>a[0]-b[0])){
    out+=source.slice(at,start-from)+text;
    // Line numbers in error reports stay right.
    const gone=source.slice(start-from,end-from).split('\n').length-text.split('\n').length;
    if(gone>0)out+='\n'.repeat(gone);
    at=end-from;
  }
  return out+source.slice(at);
}
/** For esbuild: the same treatment for everything it reads from src and engine/runtime. */
const plugin={name:'site-text',setup(build){
  build.onLoad({filter:/[\\/](?:src|engine[\\/]runtime)[\\/].*\.(?:tsx?|m?js)$/},args=>{
    const source=fs.readFileSync(args.path,'utf8');
    return {contents:wrap(source,args.path).code,loader:args.path.endsWith('.tsx')?'tsx':args.path.endsWith('.ts')?'ts':'js',resolveDir:path.dirname(args.path)};
  });
}};
module.exports={wrap,seen,plugin,SKIP,HAN,runtime};
