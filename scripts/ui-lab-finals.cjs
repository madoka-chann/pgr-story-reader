// 样片的定稿：把选定的一套和它调过的数值写成文字，一份一个文件，由样片服务（ui-lab-serve.cjs）存下并提交进 Git，以后能退回。
// 定稿只是留底，网站正式的样子不变。只有数值和用户写的备注，没有台词、媒体和密钥。
// 一份一个文件、名字带时间：两个分支各存各的，合并时不会改到同一个文件。
const fs=require('node:fs/promises'),path=require('node:path'),{existsSync}=require('node:fs'),{execFile}=require('node:child_process'),{pathToFileURL}=require('node:url');
const NAME=/^(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)(\d\d)-([a-d])\.txt$/,BODY='\n数值：\n';
// 正合并、变基到一半时不能插一笔进去
const MIDDLE=['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply'];
const pad=n=>String(n).padStart(2,'0'),stamp=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const plain=v=>String(v).replaceAll(' ','');

function openFinals({dir,runtime,now=()=>new Date()}){
  // 名字和范围随源码走：文件改过就重新读，免得新加的设置被当成不认识的
  const words=async()=>{const file=path.join(runtime,'ui-lab-tokens.mjs'),{mtimeMs}=await fs.stat(file);return import(pathToFileURL(file)+'?at='+mtimeMs);};
  const env=()=>({...Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('GIT_'))),GIT_TERMINAL_PROMPT:'0',LC_ALL:'C'});
  const git=(args,input)=>new Promise((done,fail)=>{const child=execFile('git',['-C',dir,...args],{env:env(),windowsHide:true,maxBuffer:1e7,encoding:'utf8'},(error,out,err)=>error?fail(Object.assign(Error((err||out||error.message).trim()),{busy:/index\.lock|cannot lock ref|\.lock'/.test(err)})):done(out));child.stdin.on('error',()=>{});child.stdin.end(input??'');});
  const names=async()=>(await fs.readdir(dir).catch(()=>[])).filter(name=>NAME.test(name)).sort();
  /** 已经在最近一次提交里的。说“进了 Git”只看这个。 */
  const inGit=async()=>new Set((await git(['ls-tree','--name-only','-z','HEAD'])).split('\0'));

  async function open(name,{fromText}){
    const [,day,h,m,s,sys]=NAME.exec(name),text=(await fs.readFile(path.join(dir,name),'utf8')).replaceAll('\r\n','\n'),at=text.indexOf(BODY),head=at<0?text:text.slice(0,at),body=at<0?'':text.slice(at+BODY.length),values=fromText(body)?.[sys]??{};
    return {id:name,at:`${day} ${h}:${m}:${s}`,sys,note:/^备注：(.*)$/m.exec(head)?.[1]??'',from:/^从(.+?)换成/m.exec(head)?.[1]??'',first:/^第一份定稿/m.test(head),changes:[...head.matchAll(/^  (.+)$/gm)].map(one=>one[1]),values,lost:Math.max(0,(body.match(/=/g)??[]).length-Object.keys(values).length)};
  }
  async function all(){
    const tokens=await words(),kept=await inGit().catch(()=>new Set()),list=[];
    for(const name of (await names()).reverse())try{list.push({...await open(name,tokens),git:kept.has(name)});}catch(error){console.error('这份定稿读不出来：'+name,error.message);}
    return list;
  }

  /** 只提交这一个文件。别人已暂存的、没提交的都不动，也不切分支、不推送。 */
  async function commit(one,{SETS}){
    const where=(await git(['rev-parse','--absolute-git-dir'])).trim();
    if(MIDDLE.some(name=>existsSync(path.join(where,name))))throw Object.assign(Error('正合并到一半'),{why:'这个文件夹里正在合并，等那边做完'});
    const branch=(await git(['symbolic-ref','-q','--short','HEAD']).catch(()=>'')).trim();
    if(!branch||branch==='main')throw Object.assign(Error('不在任务分支上：'+(branch||'没有分支')),{why:'这个文件夹现在不在任务分支上'});
    const title=`chore(lab): 样片定稿${SETS[one.sys]}，${one.first?`调过 ${one.changes.length} 处`:one.from?`从${one.from}换过来`:`改了 ${one.changes.length} 处`}`;
    const message=`${title}\n\n用户在样片工作台点的定稿，留着以后退回，网站正式样式没变。\n`;
    try{await git(['add','-N','--',one.id]);await git(['commit','-q','--only','-F','-','--',one.id],message);}
    catch(error){await git(['reset','-q','--',one.id]).catch(()=>{});throw error;}
  }
  /** 把还没进 Git 的几份从旧到新补进去。返回没成的原因，都进去了是空。 */
  async function push(){
    const tokens=await words();
    for(let turn=0;;turn++)try{
      const kept=await inGit(),late=(await names()).filter(name=>!kept.has(name));
      for(const name of late)await commit(await open(name,tokens),tokens);
      return '';
    }catch(error){
      if(error.busy&&turn<3){await new Promise(done=>setTimeout(done,500));continue;}
      console.error('定稿还没进 Git：'+error.message);return error.why??(error.busy?'Git 正被别处占用':'Git 没收下');
    }
  }

  async function keep(task){
    const tokens=await words(),{SETS,TOKENS,PARTS,clean,toText,fromText}=tokens,{sys,values,shown}=task;
    if(typeof sys!=='string'||!Object.hasOwn(SETS,sys)||!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>300)return null;
    // 一样都不能悄悄丢掉或改掉：不认识的、超出范围的，整份不收
    const own={};for(const [id,value] of Object.entries(values)){const good=clean(id,value);if(good===undefined||plain(good)!==plain(value).toLowerCase())return null;own[id]=good;}
    const note=typeof task.note==='string'?task.note.replace(/[\p{C}\s]+/gu,' ').trim().slice(0,200):'';
    const [last]=await all(),swap=last&&last.sys!==sys,old=last&&!swap?last.values:{},ids=[...new Set([...Object.keys(TOKENS),...Object.keys(PARTS)])].filter(id=>plain(old[id]??'')!==plain(own[id]??''));
    if(last&&!swap&&!ids.length)return {same:last.id,list:await all()};
    // 没单独调过的那一头，用网页算好的数（跟着谁、原来多少只有网页知道）
    const say=(id,value,side)=>{const good=value??clean(id,shown?.[id]?.[side]);return good===undefined?'原来的':PARTS[id]?PARTS[id][1][good]:TOKENS[id].steps?.[good]??(typeof good==='number'?String(Math.round(good*100)/100):plain(good));};
    const name=id=>PARTS[id]?.[0]??TOKENS[id].label??TOKENS[id].name,changes=ids.map(id=>`${name(id)}：${say(id,old[id],0)} → ${say(id,own[id],1)}`);
    const after=last?new Date(...last.at.split(/[- :]/).map((n,i)=>Number(n)-(i===1?1:0))).getTime()+1000:0,at=stamp(new Date(Math.max(now().getTime(),after))),id=`${at}-${sys}.txt`; // 电脑的钟往回拨过，也排在上一份后面
    const text=['样片定稿 '+at.replace(/-(\d\d)(\d\d)(\d\d)$/,' $1:$2:$3'),'哪一套：'+SETS[sys],...note?['备注：'+note]:[],'',
      !last?`第一份定稿，和这一套原来的比，调过 ${changes.length} 处${changes.length?'：':'。'}`:swap?`从${SETS[last.sys]}换成${SETS[sys]}（上一份是 ${last.at}），和这一套原来的比，调过 ${changes.length} 处${changes.length?'：':'。'}`:`比上一份（${last.at}）改了 ${changes.length} 处：`,
      ...changes.map(line=>'  '+line),BODY.slice(0,-1),...Object.entries(own).map(([id,value])=>`${SETS[sys]} ${sys}: ${id}=${plain(value)}`)].join('\n')+'\n';
    const back=fromText(text.slice(text.indexOf(BODY)+BODY.length))?.[sys]??{};if(toText({[sys]:back})!==toText({[sys]:own}))throw Error('定稿写出来和原来的数值对不上');
    await fs.writeFile(path.join(dir,id),text,{flag:'wx'});
    const why=await push();return {kept:id,why,list:await all()};
  }

  // 一次只做一件，两个网页同时点也不会撞
  let line=Promise.resolve(),mark=0;const run=async task=>{
    if(task?.op==='list')return {list:await all()};
    await fs.mkdir(dir,{recursive:true});
    const answer=task?.op==='keep'?await keep(task):task?.op==='push'?{why:await push(),list:await all()}:null;if(answer)mark++;return answer;
  };
  return {run:task=>line=line.catch(()=>{}).then(()=>run(task)),/** 变过几次，网页看到变了就来重取 */ mark:()=>mark};
}
module.exports={openFinals};
