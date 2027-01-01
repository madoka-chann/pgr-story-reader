// 搜索、存图、反馈和回看用的纯文字：去掉排版标记，剧情自己写的尖括号一个不少。
const assert=require('node:assert/strict'),path=require('node:path'),{buildSync}=require('esbuild');
const built=buildSync({entryPoints:[path.resolve(__dirname,'../src/lib/storyText.ts')],bundle:true,write:false,format:'cjs',platform:'node'}),box={exports:{}};
new Function('module','exports',built.outputFiles[0].text)(box,box.exports);
const {withoutMarks}=box.exports;
for(const text of ['<//收割者>','Gestalt<//CAGE>','死刑<execution>','<身影>','<Alpha>','<ME>','>>'])assert.equal(withoutMarks(text),text);
for(const [text,shown] of [
  ['能被<phonetic=高维文明>帕弥什</phonetic><//收割者>捕捉','能被帕弥什<//收割者>捕捉'],
  ['<M>他</M>来了','他来了'],['<W>她</W>来了','她来了'],
  ['<o=2>描边</o>','描边'],['<u>下划线</u>','下划线'],['<ud>下划线</ud>','下划线'],['<s>删除线</s>','删除线'],
  ['<link=12>词条</link>','词条'],['<color=#ff0000><size=40><b><i>大字</i></b></size></color>','大字'],
])assert.equal(withoutMarks(text),shown);
console.log('纯文字检查通过');
