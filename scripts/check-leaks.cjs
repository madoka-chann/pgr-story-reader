// 仓库里不该有的东西：游戏素材、剧情台词、密钥、私人信息。只说在哪个文件哪一行、是哪一类，不把内容印出来。
//   node scripts/check-leaks.cjs                   现在的全部文件
//   node scripts/check-leaks.cjs --staged          这次要提交的
//   node scripts/check-leaks.cjs --range <base>    base 之后每个提交里的，后来删掉的也算；公开以后历史里的谁都能看到
// 提交时、npm run check 和 GitHub 上都会跑。台词要和正式素材比，没有素材的地方只查前面三类，并说明没查。
const fs=require('node:fs'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const lineOf=(text,index)=>text.slice(0,index).split('\n').length;

// 别人的许可证原文和锁文件里有作者的邮箱、长串的校验值，都不是我们写的。
const OTHERS=/(^|\/)(package-lock\.json|pnpm-lock\.yaml|THIRD-PARTY-LICENSES\.txt)$/;
// 说明和输入框里拿来举例的写法。
const EXAMPLE=/@(?:[\w-]+\.)*(?:example\.(?:com|org|net|invalid)|noreply\.github\.com)$|^noreply@|^git@github\.com$|^192\.168\.1\.5$/i;
const PRIVATE=[
  ['邮箱',/(?<![\w.%+-])[\w.%+-]+@[a-z\d-]+(?:\.[a-z\d-]+)*\.(?!(?:png|jpe?g|webp|svg|gif)\b)[a-z]{2,}(?![\w-])/gi],
  ['带用户名的本机文件夹',/\b[a-z]:[\\/]+Users[\\/]+(?!(?:Public|Default|<|%|\$))[^\\/\s"'`<>|]+|(?<![\w.~-])\/(?:Users|home)\/(?!(?:runner|user|username)\b)[a-z][\w.-]*(?=\/)/gi],
  ['局域网地址',/(?<![\d.])(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\d.])/g],
  ['手机号',/(?<![\w.])(?:\+?86[- ]?)?1[3-9]\d{9}(?![\w.])/g],
  ['身份证号',/(?<!\w)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\w)/g]
];
const ASSETS=[
  ['素材包里打包好的剧情',/PGRLocal\.register\(\s*["']s\/[^"']+["']\s*,\s*["'][A-Za-z\d+/=]{200,}/g],
  ['塞在文字里的图片、声音或字体',/data:(?:image|audio|video|font)\/[\w.+-]+(?:;[\w=-]+)*;base64,[A-Za-z\d+/=]{2000,}/g],
  ['一大段编码过的数据',/[A-Za-z\d+/]{4000,}/g]
];
const search=(rules,file,text)=>rules.flatMap(([kind,pattern])=>[...text.matchAll(pattern)].filter(([found])=>!EXAMPLE.test(found)).map(found=>`${file}:${lineOf(text,found.index)} ${kind}`));

// 密钥用现成的 secretlint：各家的密钥、私钥、带密码的网址都由它认。
async function secrets(){
  try{
    const [{lintSource},{creator}]=await Promise.all([import('@secretlint/core'),import('@secretlint/secretlint-rule-preset-recommend')]);
    const config={rules:[{id:creator.meta.id,rule:creator}]};
    return async(file,text)=>(await lintSource({source:{content:text,filePath:path.join(root,file),ext:path.extname(file),contentType:'text'},options:{config}}))
      .messages.map(({loc,messageId})=>`${file}:${loc.start.line} 密钥（${messageId}）`);
  }catch(error){if(error.code==='ERR_MODULE_NOT_FOUND')return null;throw error}
}

/** `items` 是 {file, body}，body 是 Buffer。返回问题清单，不含原文。 */
async function scan(items,findSecrets){
  const problems=[];
  for(const {file,label='',body} of items){
    const from=problems.length;
    // README 的演示图，名单和 commit-rules.cjs 的 README_PICTURE 一样；得真是 WebP
    if(/^docs\/readme\/[a-z-]+\.webp$/.test(file)&&body.toString('latin1',0,4)==='RIFF'&&body.toString('latin1',8,12)==='WEBP')continue;
    if(body.includes(0)||!Buffer.from(body.toString('utf8')).equals(body)){problems.push(`${label}${file} 不是文字文件。图片、声音、模型和程序不进仓库`);continue}
    const text=body.toString('utf8');
    if(findSecrets)problems.push(...await findSecrets(file,text));
    if(!OTHERS.test(file))problems.push(...search(ASSETS,file,text),...search(PRIVATE,file,text));
    // 哪个提交里的，写在最前面。
    for(let i=from;i<problems.length;i++)problems[i]=label+problems[i];
  }
  return [...new Set(problems)];
}

const git=(args,options={})=>execFileSync('git',args,{cwd:root,maxBuffer:256*1024*1024,...options});
const names=(...args)=>git(args).toString('utf8').split('\0').filter(Boolean);
/** 一次读出许多个版本里的文件，不逐个启动 git。 */
function blobs(list){
  if(!list.length)return [];
  const out=git(['cat-file','--batch'],{input:list.map(({at,file})=>at+':'+file+'\n').join('')});let from=0;
  return list.map(({file,label=''})=>{
    const end=out.indexOf(10,from),[,type,size]=out.toString('utf8',from,end).split(' ');
    if(type!=='blob')throw Error('读不到 '+file);
    const body=out.subarray(end+1,end+1+Number(size));from=end+2+Number(size);
    return {file,label,body};
  });
}
function wanted(mode,base){
  if(mode==='--staged')return blobs(names('diff','--cached','--name-only','-z','--diff-filter=ACMR').map(file=>({at:'',file})));
  if(mode==='--range'){
    if(!base)throw Error('--range 后面写从哪个提交开始');
    // 新仓库的第一次推送没有上一个提交，从头查。
    const known=!/^0+$/.test(base)&&spawnSync('git',['cat-file','-e',base+'^{commit}'],{cwd:root}).status===0;
    const commits=git(['rev-list','--reverse',known?base+'..HEAD':'HEAD']).toString().split('\n').filter(Boolean);
    return blobs(commits.flatMap(at=>names('diff-tree','--root','-m','--no-commit-id','--name-only','-r','-z','--diff-filter=ACMR',at).map(file=>({at,file,label:at.slice(0,7)+'：'}))));
  }
  if(mode)throw Error('不认识 '+mode);
  return require('./shared-files.cjs').sharedFiles().filter(file=>fs.existsSync(path.join(root,file))).map(file=>({file,body:fs.readFileSync(path.join(root,file))}));
}
/** 有正式素材就比台词。返回 null 是没有素材，没比。 */
function quotes(){
  const {resolveRelease}=require('./release.cjs');
  // 写了位置却打不开是出错，不能当成没有素材。
  try{resolveRelease()}catch(error){if(process.env.PGR_RELEASE)throw error;return null}
  const {status,stderr}=spawnSync(process.execPath,[path.join(__dirname,'check-quotes.cjs')],{cwd:root,encoding:'utf8',maxBuffer:64*1024*1024});
  if(status===0)return [];
  const lines=(stderr||'').split('\n').filter(line=>/ repeats a line of /.test(line));
  return lines.length?lines.map(line=>line.replace(/ repeats a line of (.+)/,' 和剧情 $1 的台词一样')):['台词没比成：'+(stderr||'没有输出').trim().slice(0,300)];
}

// 这个仓库的历史从一个干净的提交开始。多出一个起点，就是把别的仓库的历史（可能带素材和文字）接进来了。
const strangers=()=>git(['rev-list','--max-parents=0','HEAD']).toString().split('\n').filter(Boolean).length>1?['混进了另一个仓库的历史：有不止一个起始提交。改动要重新提交，不能合并那边的分支']:[];

async function main([mode,base]){
  const findSecrets=await secrets(),items=wanted(mode,base),problems=await scan(items,findSecrets);
  if(mode==='--range')problems.push(...strangers());
  // 提交时要快；台词由 npm run check 比。
  const compared=mode?null:quotes();
  if(compared)problems.push(...compared);
  if(!findSecrets){
    if(mode!=='--staged')throw Error('没装 secretlint，密钥没法查。先 npm ci。');
    console.error('提醒：没装 secretlint，密钥没查。先 npm ci。');
  }
  if(problems.length){
    console.error('仓库里有不该有的东西：\n'+problems.map(problem=>'- '+problem).join('\n')+'\n真是误判时改 scripts/check-leaks.cjs。真的密钥要马上作废换新的，只删掉不够。');
    process.exitCode=1;return;
  }
  if(mode!=='--staged')console.log(`PASS ${items.length} 个文件里没有素材、密钥和私人信息${compared?'，也没有剧情台词':mode?'':'；这里没有正式素材，台词没比'}`);
}
module.exports={scan,secrets};
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1});
