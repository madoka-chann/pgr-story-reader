// 仓库里的规矩，不用素材和浏览器就能查：node scripts/repo-rules.cjs。提交时用 --staged 按要提交的内容查，GitHub 上每次推送也跑。
// 每条是一个函数，收 {files, read}，回问题清单；报错里写明怎么改，所以不用另写文档。样例见 test-repo-rules.cjs。
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),PAGE=/^(src|engine\/(?!shell\/)).*\.(css|[cm]?[jt]sx?|html)$/,LANGS=['zh','tw','ja','ko','en'];
const lineOf=(text,index)=>text.slice(0,index).split('\n').length;
const search=({files,read},wanted,pattern,say)=>files.filter(wanted).flatMap(file=>[...read(file).matchAll(pattern)].map(found=>`${file}:${lineOf(read(file),found.index)} ${say}`));

/** 从整页往里管的 :has()：页面上任何一处小改动都会牵动一大片样式重算，手机上慢十倍。 */
function pageHas(selector){
  for(let i=0;(i=selector.indexOf(':has(',i))>=0;){
    let from=i,deep=0,to=i+4;while(from&&(deep||!/[\s>+~,(]/.test(selector[from-1]))){if(')]'.includes(selector[from-1]))deep++;if('(['.includes(selector[from-1]))deep--;from--}
    for(deep=0;to<selector.length;to++){if(selector[to]==='(')deep++;if(selector[to]===')'&&!--deep)break}
    while(to+1<selector.length&&!/[\s>+~,]/.test(selector[to+1]))to++;
    if(/^(html|body|:root|#pgr-home)(?![\w-])/.test(selector.slice(from,i))&&/^\s*[^\s,)]/.test(selector.slice(to+1)))return true;
    i=to;
  }
  return false;
}
function selectors(css){
  const clean=css.replace(/\/\*[^]*?\*\//g,text=>text.replace(/[^\n]/g,' '));
  return [...clean.matchAll(/(?<=^|[{};])([^{};]*:has\([^{};]*)\{/g)].map(found=>({text:found[1].trim(),line:lineOf(clean,found.index+found[1].search(/\S/))}));
}

// 随时占着上下文的说明，各最多多少字节。写不下就把规矩改成检查，不是把数调大。
const ALWAYS={'AGENTS.md':1900,'CLAUDE.md':12};
// 对照实验里多给说明没有让活做得更好，所以说明文档只留这几份。
const DOCS=new Set(['README.md','CONTRIBUTING.md','SECURITY.md','AGENTS.md','CLAUDE.md','DESIGN.md','README.en.md','README.ja.md','README.ko.md','README.zh-TW.md','THIRD-PARTY.md','docs/product-rules.md','docs/资源与接入.md','docs/开发手册.md']);
/** 样式里第一次写的那个值：先看全站的“整套”，再看它下面垫的那份。calc(变量*倍数) 算成数。 */
const LOOKS=['engine/runtime/site-design.css','engine/runtime/site-look.css'];
function lookValue(css,name){
  const value=css.match(new RegExp(`(?<![\\w-])${name}:([^;}]+)`))?.[1].trim(),times=value?.match(/^calc\(var\((--[\w-]+)\)\*([\d.]+)\)$/);
  if(!times)return value;
  const [,number,unit]=lookValue(css,times[1])?.match(/^([\d.]+)(\D*)$/)??[];
  return number&&Number((number*times[2]).toFixed(2))+unit;
}
/** 日历上真有的日子，写成 2026-01-31。 */
const realDay=text=>/^\d{4}-\d\d-\d\d$/.test(text)&&new Date(text+'T00:00Z').toJSON()?.startsWith(text)===true;

/** 只是习惯的几条：提醒，不拦。 */
const SOFT=new Set(['说明的大小','多出来的文档']);

const RULES={
  不写减少动效:repo=>search(repo,file=>PAGE.test(file),/prefers-reduced-motion/g,'不写“减少动效”的选项和判断，删掉这一处'),
  整页的has:({files,read})=>files.filter(file=>PAGE.test(file)&&file.endsWith('.css')).flatMap(file=>selectors(read(file)).filter(({text})=>pageHas(text)).map(({line})=>`${file}:${line} 不从 html、body、#pgr-home 上用 :has() 管里面的东西，手机上会很慢。由脚本把状态写成 body 上的属性，再按属性写样式`)),
  从图标打开:repo=>search(repo,file=>PAGE.test(file)&&file!=='engine/runtime/phone-screen.js'&&!file.endsWith('.css'),/display-mode\s*:/g,'是不是从桌面图标打开的，看 PGRScreen.app；网页自己全屏时 display-mode 也会变'),
  过程文件:repo=>search(repo,file=>/\.(md|[cm]?[jt]sx?|css|json|yml)$/.test(file)&&!/^AGENTS\.md$|repo-rules\.cjs$/.test(file),/\.scratch\//g,'不引用 .scratch/ 里的 spec 和 ticket，别人看不到'),
  文档里的路径({files,read}){
    const all=new Set(files),dirs=new Set(files.flatMap(file=>file.split('/').slice(0,-1).map((_,i,parts)=>parts.slice(0,i+1).join('/'))));
    return files.filter(file=>file.endsWith('.md')&&!/\/(legacy|skills)\//.test(file)).flatMap(file=>{
      const text=read(file),out=[],at=path.posix.dirname(file);
      for(const found of text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)|`((?:src|engine|scripts|docs|clients|sample)\/[\w./\u4e00-\u9fff-]+)`/g)){
        const to=(found[1]?path.posix.normalize(path.posix.join(at,decodeURI(found[1]).replace(/#.*/,''))):found[2]).replace(/\/$/,'');
        if(!all.has(to)&&!dirs.has(to)&&!/^docs\/adr/.test(to))out.push(`${file}:${lineOf(text,found.index)} 指向的 ${to} 不存在`);
      }
      return out;
    });
  },
  说明的大小:({files,read})=>[
    ...Object.entries(ALWAYS).filter(([file])=>files.includes(file)).filter(([file,most])=>Buffer.byteLength(read(file).replaceAll('\r\n','\n'))>most).map(([file,most])=>`${file} 超过 ${most} 字节。每次对话都要读它：能查的写成检查，只在一处用到的写在那段代码旁边`),
    ...files.filter(file=>/^(\.claude\/rules\/|\.cursor\/|\.github\/copilot|GEMINI\.md|\.cursorrules)|(^|\/)(AGENTS|CLAUDE)\.md$/.test(file)&&!Object.hasOwn(ALWAYS,file)).map(file=>`${file} 是每次对话都要读的说明，没有登记。能不加就不加，要加就写进 repo-rules.cjs 的 ALWAYS`),
  ],
  多出来的文档:({files})=>files.filter(file=>/^(docs\/.*|[^/]+)\.md$/.test(file)&&!file.startsWith('docs/adr/')&&!DOCS.has(file)).map(file=>`${file} 是新的说明文档。能查的写成检查，原因写在代码旁边；维护者要的才留，并登记进 repo-rules.cjs 的 DOCS`),
  各语言的README({files,read}){
    // 五份说的是同一件事：标题层级、图、命令和链接要一样多、一样的顺序，只有文字不同。
    const main='README.md',shape=file=>[...read(file).matchAll(/^(#+) |^- |^\| |docs\/readme\/[\w-]+|^(?:npm|git|cd) .*|`[^`\n]*`/gm)].map(([all,level])=>level??all);
    return files.includes(main)?files.filter(file=>/^README\.[\w-]+\.md$/.test(file)).filter(file=>shape(file).sort().join('\n')!==shape(main).sort().join('\n')).map(file=>`${file} 和 ${main} 对不上：少了或多了标题、条目、图或命令。改 README 时五种语言一起改`):[];
  },
  设计说明的数值({files,read}){
    const name='DESIGN.md';if(!files.includes(name))return [];
    const text=read(name).replaceAll('\r\n','\n'),css=LOOKS.filter(file=>files.includes(file)).map(read).join('\n').replace(/\/\*[^]*?\*\//g,''),out=[];
    for(const [block,inner] of text.matchAll(/^```yaml\n([^]*?)^```/gm))for(const found of inner.matchAll(/^ +[\w-]+: *("[^"\n]*"|[^"#\s][^"#\n]*?) +# (--[\w-]+)/gm)){
      const said=found[1].replaceAll('"',''),real=lookValue(css,found[2]);
      if(said!==real)out.push(`${name}:${lineOf(text,text.indexOf(block)+'```yaml\n'.length+found.index)} ${found[2]} 写的是 ${said}，样式里是 ${real??'没有这个名字'}。以 ${LOOKS[0]} 为准，改这里`);
    }
    for(const one of new Set(text.match(/--[a-z][\w-]*/g)))if(!new RegExp(`(?<![\\w-])${one}:`).test(css)&&!out.some(say=>say.includes(` ${one} `)))out.push(`${name} 提到的 ${one} 样式里没有`);
    for(const one of new Set((css.match(/\[data-sys=c\]\{--u-accent:[^}]*/)?.[0]??'').match(/--u-[\w-]+(?=:)/g)))if(!new RegExp(`${one}(?![\\w-])`).test(text))out.push(`${name} 没写 ${one}，在对应那一节的 yaml 里补一行`);
    return out;
  },
  更新公告({files,read}){
    const out=[],news='engine/i18n/site-news.json',name='engine/i18n/site-updates.json',kinds=['new','better','fixed'];
    if(files.includes(news))for(const item of JSON.parse(read(news))){
      if(!realDay(item.date))out.push(`${news} ${item.id} 的日期 ${item.date} 不对，要写成 2026-01-31，日历上要有`);
      for(const words of [item.title,item.text].filter(Boolean)){const gone=LANGS.filter(lang=>!words[lang]);if(gone.length)out.push(`${news} ${item.id}“${words.zh}”缺 ${gone}`);}
    }
    if(!files.includes(name))return out;
    const days=JSON.parse(read(name));
    days.forEach((day,i)=>{
      if(!realDay(day.date)||i&&day.date>=days[i-1].date)out.push(`${name} ${day.date} 日期要写成 2026-01-31，新的放前面，一天只写一条`);
      const odd=Object.keys(day).filter(key=>!['date',...kinds].includes(key));if(odd.length)out.push(`${name} ${day.date} 只有 new、better、fixed 三类，不认识 ${odd}`);
      const lines=kinds.flatMap(kind=>day[kind]??[]);if(!lines.length)out.push(`${name} ${day.date} 一句也没写`);
      for(const line of lines){
        const gone=LANGS.filter(lang=>!line[lang]);if(gone.length)out.push(`${name} ${day.date}“${line.zh}”缺 ${gone}`);
        if([...line.zh??''].length>10)out.push(`${name} ${day.date}“${line.zh}”超过 10 个字，公告要超级简练`);
      }
    });
    return out;
  },
};

module.exports={RULES,SOFT,realDay,pageHas};
if(require.main===module){
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:1<<26}),list=(...args)=>git(...args).split('\0').filter(Boolean),staged=process.argv.includes('--staged');
  // 同一个文件夹里别人改到一半的，不算进这次提交：改过没暂存的读暂存区里那份。
  const loose=new Set(staged?list('diff','--name-only','-z'):[]),files=staged?list('ls-files','-z','--cached'):list('ls-files','-z','--cached','--others','--exclude-standard').filter(file=>fs.existsSync(path.join(root,file))),kept=new Map();
  const read=file=>kept.get(file)??kept.set(file,loose.has(file)?git('show',':'+file):fs.readFileSync(path.join(root,file),'utf8')).get(file);
  const found=soft=>Object.entries(RULES).filter(([name])=>SOFT.has(name)===soft).flatMap(([,rule])=>rule({files,read})),changed=staged&&list('diff','--cached','--name-only','-z'),notes=found(true).filter(one=>!changed||changed.some(file=>one.startsWith(file+' ')));
  if(notes.length)console.error('提醒（不拦）：\n'+notes.map(one=>'- '+one).join('\n'));
  const problems=found(false);
  if(problems.length){console.error('仓库规矩没过：\n'+problems.map(one=>'- '+one).join('\n'));process.exit(1);}
  console.log(`PASS 仓库规矩：${Object.keys(RULES).length} 条，${files.length} 个文件`);
}
