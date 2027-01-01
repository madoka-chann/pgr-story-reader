// 给 .js、.cjs、.mjs 也查类型。旧文件里还有很多没写清类型的地方，先记在 js-types-todo.json 里放过；
// 不在名单上的文件（包括新写的）一处都不能错。名单只减不增：改好一个，就用 --save 把它划掉。
// node scripts/check-js-types.cjs [--save | 文件…]   写文件名就列出这些文件里的每一处。
"use strict";
const fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),{sharedFiles}=require("./shared-files.cjs");
const root=path.resolve(__dirname,".."),LIST=path.join(__dirname,"js-types-todo.json"),args=process.argv.slice(2),save=args.includes("--save"),named=args.filter(word=>!word.startsWith("--")).map(file=>file.replaceAll("\\","/"));
const files=sharedFiles().map(file=>file.replaceAll("\\","/")).filter(file=>/^(scripts|engine|clients|sample)\/.*\.[cm]?js$/.test(file)&&!file.startsWith("engine/shell/"));
const config=ts.parseJsonConfigFileContent({extends:"./tsconfig.json",compilerOptions:{allowJs:true,checkJs:true,strict:false,types:["node"]},files:[...files,...sharedFiles().filter(file=>/^src.*\.d\.ts$/.test(file.replaceAll("\\","/")))],include:[]},ts.sys,root);
const program=ts.createProgram(config.fileNames,config.options),found=new Map();
for(const file of files){
  const source=program.getSourceFile(path.join(root,file).replaceAll("\\","/"));if(!source)throw Error("没读到 "+file);
  const wrong=[...program.getSyntacticDiagnostics(source),...program.getSemanticDiagnostics(source)];if(wrong.length)found.set(file,wrong);
}
const show=file=>(found.get(file)??[]).map(({start=0,messageText,code})=>{const at=program.getSourceFile(path.join(root,file).replaceAll("\\","/")).getLineAndCharacterOfPosition(start);return file+":"+(at.line+1)+":"+(at.character+1)+"  "+ts.flattenDiagnosticMessageText(messageText," ").slice(0,300)+"（TS"+code+"）";});
if(named.length){const lines=named.flatMap(show);console.log(lines.join("\n")||"没有问题");process.exit(lines.length?1:0);}
const todo=fs.existsSync(LIST)?JSON.parse(fs.readFileSync(LIST,"utf8")):[...found.keys()],fresh=[...found.keys()].filter(file=>!todo.includes(file)),done=todo.filter(file=>!found.has(file));
if(save)fs.writeFileSync(LIST,JSON.stringify(todo.filter(file=>found.has(file)).sort(),null,1)+"\n");
if(fresh.length){console.error("这些文件有类型错误：\n"+fresh.flatMap(show).join("\n"));process.exitCode=1;}
else if(done.length&&!save){console.error("这些文件已经没有类型错误，请执行 node scripts/check-js-types.cjs --save 把它们从名单里划掉：\n"+done.join("\n"));process.exitCode=1;}
else console.log("PASS JS 类型："+(files.length-found.size)+" 个文件没有错，"+found.size+" 个旧文件还没整理");
