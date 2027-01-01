// repo-rules.cjs 的每一条都要真的拦得住：给一份犯规的和一份守规矩的。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{RULES,SOFT,partsOf,realDay}=require('./repo-rules.cjs');
const repo=tree=>({files:Object.keys(tree),read:file=>tree[file]}),words=zh=>({zh,tw:'a',ja:'a',ko:'a',en:'a'});
const day=(zh,more={})=>({'engine/i18n/site-updates.json':JSON.stringify([{date:'2026-12-27',new:[words(zh)],...more}])});
const CASES={
  不写减少动效:[{'src/a.css':'@media (prefers-reduced-motion:reduce){}'},{'docs/a.md':'prefers-reduced-motion'}],
  整页的has:[{'src/a.css':'.x{color:red}\nbody:has(>.sfd[open]) .y{color:red}'},{'src/a.css':'body:has(.sfd){overflow:hidden}.card:has(.x) .y{color:red}/* body:has(.a) .b{} */'}],
  从图标打开:[{'src/a.ts':"matchMedia('(display-mode:standalone)')"},{'engine/runtime/phone-screen.js':"matchMedia('(display-mode:standalone)')"}],
  工作台的页面:[{'ui-harness.json':'{"pages":{"mine":{"extra":true}}}'},{'ui-harness.json':'{"pages":{"mine":{},"found":{"extra":true}}}'}],
  过程文件:[{'docs/a.md':'见 .scratch/x/spec.md'},{'AGENTS.md':'.scratch/ 不进 Git'}],
  文档里的路径:[{'docs/a.md':'[没有](gone.md) 和 `src/lib/gone.ts`'},{'docs/a.md':'[有](b.md) 和 `src/lib/`','docs/b.md':'','src/lib/c.ts':''}],
  说明的大小:[{'AGENTS.md':'长'.repeat(9999),'.cursor/rules/a.mdc':'x'},{'AGENTS.md':'短','docs/a.md':'长'.repeat(9999)}],
  多出来的文档:[{'docs/agents/a.md':'','NOTES.md':''},{'AGENTS.md':'','docs/adr/0002-a.md':'','tools/a/README.md':''}],
  各语言的README:[{'README.md':'# 题\n## 一\n- `npm run a`','README.en.md':'# T\n## One'},{'README.md':'# 题\n- `a` 和 `b`','README.en.md':'# T\n- `b` and `a`'}],
  更新公告:[day('这一句更新公告写得实在是太长了'),day('背景音乐调小')],
};
assert.deepEqual(Object.keys(CASES).sort(),Object.keys(RULES).sort(),'每条规矩都要有样例');
assert.deepEqual([...SOFT].filter(name=>!RULES[name]),[],'只提醒的规矩要真的有');
for(const [name,[bad,good]] of Object.entries(CASES)){assert(RULES[name](repo(bad)).length,name+'：犯规的没查出来');assert.deepEqual(RULES[name](repo(good)),[],name+'：守规矩的被说了');}
assert.equal(RULES.文档里的路径(repo(CASES.文档里的路径[0])).length,2);assert.equal(RULES.说明的大小(repo(CASES.说明的大小[0])).length,2);
assert.deepEqual(['2026-12-27','2028-02-29','2027-02-29','2027-02-30','2027-13-01','2027-2-3',undefined].map(realDay),[true,true,false,false,false,false,false]);
assert.equal(RULES.更新公告(repo({'engine/i18n/site-news.json':JSON.stringify([{id:'a',date:'2027-02-30',title:{zh:'题'}}])})).length,2);
// 改了什么跑什么：表里的命令真的有，每一行都对得上文件，新写的测试都登记了。
const {TABLE,BYHAND,testsFor}=require('./changed-tests.cjs'),here=path.join(__dirname,'..'),tracked=require('node:child_process').execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{cwd:here,encoding:'utf8',maxBuffer:1<<26}).split('\0'),{scripts}=require('../package.json');
const reached=new Set();for(const [where,tests] of TABLE){
  assert(tracked.some(file=>where.test(file)),where+' 对不上任何文件');
  for(const test of tests){const [,named]=/^npm run (\S+)$/.exec(test)??[],text=named?scripts[named]:test;assert(text,test+' 没有这条命令');for(const [name] of text.matchAll(/(test|check)-[\w-]+\.[cm]js/g)){assert(fs.existsSync(path.join(__dirname,name)),name);reached.add(name);}}
}
assert.deepEqual(fs.readdirSync(__dirname).filter(name=>/^test-.*\.[cm]js$/.test(name)&&!BYHAND.has(name)&&!reached.has(name)),[],'没登记进 changed-tests.cjs 的测试');
assert(testsFor(['engine/runtime/story-graph.js']).includes('npm run test:story-walk'));assert.deepEqual(testsFor(['启动剧情网站.cmd']),[]);
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'repo-rules-')),put=(file,text)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),text);};
  try{
    fs.mkdirSync(path.join(dir,'engine/runtime'),{recursive:true});for(const name of fs.readdirSync(path.join(__dirname,'../engine/runtime')).filter(name=>/^ui-lab-tokens|^ui-harness/.test(name)))fs.copyFileSync(path.join(__dirname,'../engine/runtime',name),path.join(dir,'engine/runtime',name));
    for(const name of ['ui-harness.json','package.json'])fs.copyFileSync(path.join(__dirname,'..',name),path.join(dir,name));
    put('src/components/ui/rating.ts',"export default ()=>h('div',{class:'ui-rating'});");put('src/components/ui/rating.css','.ui-rating{color:var(--u-ink);}');
    put('src/components/ui/rating.json',JSON.stringify({name:'Rating 评分',when:'打分',why:'没有',phone:'没有',states:{平常:{}}}));
    assert.match((await partsOf(dir)).join(),/用它/,'没点过的组件');put('docs/ui-lab-parts/rating.txt','用它\nRating 评分\n');assert.deepEqual(await partsOf(dir),[]);
    put('src/components/ui/rating.css','.ui-rating{color:#123456;}');assert.match((await partsOf(dir)).join(),/颜色是写死的/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
  console.log(`PASS 仓库规矩自身：${Object.keys(CASES).length} 条都查得出，组件要点过“用它”`);
})();
