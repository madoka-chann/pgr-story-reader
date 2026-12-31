// 样片的单子：用户浏览时点一块、框一块，能写一句，能当场拉它拆出来的几样，再勾选或一次全交给 Claude；Claude 改好后回一句，还能放几版让用户当场切换着挑。
// 没写字就交来的，意思是“把它拆成单独的零件、能调的都放进面板”。
// 样片服务（ui-lab-serve.cjs）用它存标记；Claude 用下面的命令收和回：
//   node scripts/ui-lab-marks.cjs wait                       等到用户按“交给 Claude”，打印标记后退出（放在后台跑，退出就是有新标记）
//   node scripts/ui-lab-marks.cjs list | look 3              看全部；看一条的全部细节（位置、样式、管着它的规则、图）
//   node scripts/ui-lab-marks.cjs done 3 "说一句" [版本.json]   回一条。版本是 [{"name":"更松","css":"…"}]，用户在小窗口里切换
//   node scripts/ui-lab-marks.cjs assign 3 "谁" 文件…       分给助手或新会话时记下谁在改、动哪几个文件；文件还在别人手里会拦下
//   node scripts/ui-lab-marks.cjs hold 3 "说一句"           卡在要用户点一下的地方时用（比如新会话的卡片等他点开始）；小窗口上写“等你”和这一句
//   node scripts/ui-lab-marks.cjs finish 3                   用户选的那一版已经写进源码，把这条收掉
// 单子只由一个主会话收（第二个 wait 会被拒绝）。每条写着去向：自己做、派助手、开新会话；由主会话判断能不能分，做完由它检查。
// 都能加 --port=18940。标记和图存在 reports/ui-lab-marks，不进 Git。
const fs=require('node:fs'),path=require('node:path');
const TRAITS=new Set(['size','width','height','font-size','padding-inline','padding-block','gap','border-radius','color','background-color']),fine=v=>typeof v==='number'?Number.isFinite(v)&&v>=0&&v<=4000:/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v);
const FIELDS={path:300,query:300,place:20,at:900,like:120,text:200,name:60,within:20,html:3000},LINES=new Set(['new','sent','taken','done','kept']);

const split=key=>[key.slice(0,key.indexOf('.')),key.slice(key.indexOf('.')+1)];
// 一个组件用在哪几页：按它的类名在源码里找，文件名换成读者认得的页名。拼出来的类名找不到。
const PAGES=[[/^story-find/,'搜索'],[/^life-tree-timeline/,'年表'],[/^(life-tree|home)/,'主线全景'],[/^game-roles/,'角色剧情'],[/^person-/,'一个人的线'],[/^(stage-|custom-mainline|special-mainline|chapter13|archive-stage|map-)/,'地图上的关卡'],[/^game-directory|^gray-raven/,'章节地图'],[/^game-side|^side-original/,'活动地图'],[/^notice/,'全站的提示'],[/^Options|^ReaderSettings/,'阅读选项'],[/^Bookmark/,'书签'],[/^About|^story-guide|^reading-guide/,'关于和指南'],[/^Panels|^index\.tsx/,'小说和沉浸式的面板'],[/^(BookPlayer|StoryBook|ReadingDock|reading-|narration|reader-|Reader\.tsx|useSpeech|RichLine|LineMarks)/,'小说'],[/^(StoryStage|StoryReview|StoryRecap|VoicePanel)/,'沉浸式'],[/^ChapterEnding|^chapter-ending/,'章末']];
let sources=null;const readSources=async()=>{const root=path.join(__dirname,'..'),out=[];for(const dir of ['engine/runtime','src/components/reader','src/components/reader/library'])for(const name of await fs.promises.readdir(path.join(root,dir)))if(/\.(m?js|tsx?)$/.test(name)&&!/^(ui-lab|key-face)/.test(name))out.push([name,await fs.promises.readFile(path.join(root,dir,name),'utf8')]);return out;};
async function usesOf(css){
  const names=[...new Set([...String(css??'').slice(0,900).matchAll(/\.([a-zA-Z][\w-]*)/g)].map(found=>found[1]))];if(!names.length)return {pages:[],files:[]};
  const word=new RegExp(`(?<![\\w-])(${names.map(name=>name.startsWith('ui-')?`ui/${name.slice(3)}`:name).join('|')})(?![\\w-])`),files=(await(sources??=readSources())).filter(([,text])=>word.test(text)).map(([name])=>name);
  return {pages:[...new Set(files.map(name=>PAGES.find(([test])=>test.test(name))?.[1]??name))],files};
}
function openBook(dir){
  const file=path.join(dir,'marks.json');let book={next:1,list:[],quick:[],tray:[],away:{},way:'here'},dropped=null,lifted=[];
  try{book={quick:[],tray:[],away:{},...JSON.parse(fs.readFileSync(file,'utf8'))};}catch(error){if(error.code!=='ENOENT')throw error;}
  let kept='';// 没变就不写。杀毒软件正看着这个文件时换不上，等一下再换
  const save=()=>{const now=JSON.stringify(book,null,1);if(now===kept)return;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file+'.new',now);for(let i=0;;i++)try{fs.renameSync(file+'.new',file);break;}catch(error){if(i>8||!/EPERM|EBUSY|EACCES/.test(error.code))throw error;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20);}kept=now;};
  const pair=(v,max=1e5)=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<max),words=(v,many,long)=>Array.isArray(v)?v.slice(0,many).map(one=>String(one).slice(0,long)):[],table=v=>Object.fromEntries(Object.entries(v&&typeof v==='object'?v:{}).slice(0,40).map(([k,one])=>[k.slice(0,40),String(one).slice(0,300)]));
  const hand=mark=>{if(mark.who)mark.was=mark.who;mark.times=(mark.times??0)+1;mark.state='sent';mark.way=book.way??'here';delete mark.who;delete mark.hold;};
  // 单子的编号：现有最大的加一，删掉的不占号，全删了从 1 开始。对比台上的东西另外编，不占单子的号
  // away：Claude 收下以后被删掉的，那边可能还在改，一天内不给新单子用，免得改完记错
  const PIECE=1e6,piece=()=>{book.next=Math.max(book.next,PIECE);return book.next++;},number=()=>{for(const [id,when] of Object.entries(book.away))if(Date.now()-when>864e5)delete book.away[id];const taken=new Set([...Object.keys(book.away).map(Number),...[...book.tray,...book.list.flatMap(one=>one.members??[])].map(one=>one.id)]);let id=Math.max(0,...book.list.map(one=>one.id))+1;while(taken.has(id))id++;if(dropped?.id===id)renumber(dropped,piece());return id;},
    renumber=(mark,id)=>{const old=mark.picture;mark.id=id;if(old){mark.picture=id+'.webp';try{fs.renameSync(path.join(dir,old),path.join(dir,mark.picture));}catch{mark.picture='';}}}; // 刚删的那条还能撤销，号被新的占了就先挪开
  const bunch=(members,note,want,state,laid,uses)=>{const own={id:number(),state,note:String(note??'').slice(0,2000),want:/^(add|all|variant|states)$/.test(want)?want:'',...Object.fromEntries(Object.keys(FIELDS).map(k=>[k,''])),path:members[0].path,name:`${members.length} 样${laid?'放在一起':'一起改'}：${members.map(one=>ring(one.n)+one.name).join('、')}`.slice(0,200),point:[0,0],area:null,tokens:[],choices:[],split:[],tune:{},rules:[],laid,members,uses:usesIn(uses)};if(state==='sent')hand(own);book.list.push(own);return {id:own.id};};
  const usesIn=list=>(Array.isArray(list)?list:[]).slice(0,8).filter(one=>/^[a-z\d-]{1,40}$/.test(one?.term)).map(({term,as,set})=>({term,as:/^(swap|add|self)$/.exec(as??'')?.[0]??'',set:Object.fromEntries(Object.entries(set&&typeof set==='object'?set:{}).slice(0,10).filter(([id,v])=>/^[a-z]{1,12}$/.test(id)&&(typeof v==='number'?Number.isFinite(v)&&v>=0&&v<=10000:/^[a-z\d/]{1,12}$/.test(v))))}));
  const putOf=put=>put&&/^[a-z\d-]{1,40}$/.test(put.term)&&/^(before|after|on|at|over)$/.test(put.how)?{term:put.term,how:put.how,edge:/^(left|right|top|bottom|middle|corner|full)$/.exec(put.edge??'')?.[0]??'',near:String(put.near??'').slice(0,60)}:null;
  const read=mark=>{
    if(!mark||typeof mark.at!=='string'||!pair(mark.point))return null;
    return {id:piece(),state:'new',note:'',...Object.fromEntries(Object.entries(FIELDS).map(([k,max])=>[k,String(mark[k]??'').slice(0,max)])),point:mark.point,area:Array.isArray(mark.area)&&mark.area.length===4&&mark.area.every(Number.isFinite)?mark.area:null,tokens:words(mark.tokens,14,20),choices:words(mark.choices,8,10),
        split:(Array.isArray(mark.split)?mark.split:[]).slice(0,6).filter(one=>typeof one?.kind==='string'&&one.kind.length<300&&!/[{};<]/.test(one.kind)&&Array.isArray(one.traits)).map(one=>({kind:one.kind,name:String(one.name).slice(0,40),traits:one.traits.filter(t=>Array.isArray(t)&&TRAITS.has(t[0])&&fine(t[1])).slice(0,10)})),tune:{},part:mark.part&&typeof mark.part==='object'?{id:String(mark.part.id??'').slice(0,20),name:String(mark.part.name??'').slice(0,60),css:String(mark.part.css??'').slice(0,500),many:Number(mark.part.many)||0}:null,rules:words(mark.rules,24,300),size:pair(mark.size)?mark.size:null,screen:pair(mark.screen)?mark.screen:null,look:table(mark.look),styles:table(mark.styles),preview:Boolean(mark.preview),put:putOf(mark.put),uses:usesIn(mark.uses)};
  };
  const OPS={
    add({mark}){const own=read(mark);if(!own)return null;own.id=number();book.list.push(own);return {id:own.id};},
    // 加上去的示意换了地方。写的字、交没交都不变
    move({mark:to},mark){const own=mark.put&&read(to);if(!own?.put)return null;const {id,state,note,tune,uses,...rest}=own;Object.assign(mark,rest);return {};},
    // 叠着用的词和参数；演一遍
    use({uses},mark){const own=usesIn(uses);if(JSON.stringify(own)!==JSON.stringify(mark.uses??[])){mark.uses=own;if(mark.state!=='sent')mark.state='new';}return {};},
    play(_,mark){mark.play=(mark.play??0)+1;return {};},
    // 对比台：放上来、挪动、拿走、拿回来。编号跟着东西走，拿走了也不改别的
    tray({marks,at}){
      const all=(Array.isArray(marks)?marks:[]).slice(0,24).map(read).filter(Boolean);if(!all.length)return null;const n=Math.max(0,...book.tray.map(one=>one.n)),z=Math.max(0,...book.tray.map(one=>one.z));let x=pair(at)?Math.max(0,at[0]):0,y=pair(at)?Math.max(0,at[1]):0;
      if(!pair(at)){const last=book.tray.at(-1);if(last){x=last.x+Math.max(last.w,120)+24;y=last.y;if(x>900){x=0;y=Math.max(...book.tray.map(one=>one.y+one.size[1]*one.w/one.size[0]))+50;}}}
      for(const [i,one] of all.entries()){Object.assign(one,{n:n+1+i,x,y,w:Math.max(24,one.size?.[0]??100),z:z+1+i,fade:0});if(one.part?.name)one.name=one.part.name;x+=Math.max(one.w,120)+24;}
      book.tray.push(...all);return {ids:all.map(one=>one.id)};
    },
    spot({id,spot}){const one=book.tray.find(item=>item.id===id);if(!one||!spot)return null;for(const k of ['x','y','w','z','fade'])if(Number.isFinite(spot[k])&&spot[k]>=0&&spot[k]<20000)one[k]=spot[k];return {};},
    off({id}){const gone=book.tray.filter(one=>id===undefined||one.id===id);if(!gone.length)return null;lifted=gone;book.tray=book.tray.filter(one=>!gone.includes(one));return {};},
    unlift(){book.tray.push(...lifted);lifted=[];return {};},
    // 台上的一起交：连同当时的摆法
    group({note}){if(!book.tray.length)return null;return bunch(book.tray.map(one=>JSON.parse(JSON.stringify(one))),note,'','sent',true);},
    // 网页上一次选了几个，写一句管全部
    bunch({marks,note,want,state,uses}){const all=(Array.isArray(marks)?marks:[]).slice(0,24).map(read).filter(Boolean);if(!all.length)return null;all.forEach((one,i)=>{one.n=i+1;if(one.part?.name)one.name=one.part.name;});return {...bunch(all,note,want,state==='sent'?'sent':'new',false,uses),ids:all.map(one=>one.id)};},
    picture({picture},mark){const data=/^data:image\/webp;base64,([\w+/=]+)$/.exec(picture??'');if(!data)return null;fs.mkdirSync(dir,{recursive:true});mark.picture=mark.id+'.webp';fs.writeFileSync(path.join(dir,mark.picture),Buffer.from(data[1],'base64'));return {};},
    note({note},mark){const text=String(note??'').slice(0,2000);if(text!==mark.note){mark.note=text;mark.state='new';}return {};},
    // 拿这个组件做什么；要换成它的那几处
    want({want,to},mark){if(!mark.part||want&&!/^(add|swap|all|variant|states)$/.test(want))return null;mark.want=want||'';mark.to=want==='swap'?(Array.isArray(to)?to:[]).slice(0,12).map(one=>({path:String(one?.path??'').slice(0,300),at:String(one?.at??'').slice(0,900),name:String(one?.name??'').slice(0,60),html:String(one?.html??'').slice(0,1500)})):[];return {};},
    drop(_,mark){dropped=mark;if(['taken','kept'].includes(mark.state))book.away[mark.id]=Date.now();book.list=book.list.filter(one=>one!==mark);return {};},
    back(){if(!dropped)return null;const mark=dropped;dropped=null;delete book.away[mark.id];if(mark.id>=PIECE)renumber(mark,number());book.list=[...book.list,mark].sort((a,b)=>a.id-b.id);dropped=null;return {};},
    // 交出去：一条（固定指令一点就走这里），或勾选的几条。不写字也行
    send({id,note,ids},mark){if(id!==undefined){if(!mark)return null;mark.note=String(note??mark.note).slice(0,2000);hand(mark);return {};}if(!Array.isArray(ids))return null;for(const one of book.list)if(one.state==='new'&&ids.includes(one.id))hand(one);return {};},
    // 交给谁做：当前会话、它派的助手、新开的会话。都由当前会话收下再分
    way({way}){if(!Object.hasOwn(WAYS,way))return null;book.way=way;return {};},
    // 拆出来的几样拉到多少，写成 {"0.size":48}：第几件、哪一样
    tune({tune},mark){const own={};for(const [key,value] of Object.entries(tune&&typeof tune==='object'?tune:{})){const [n,...rest]=key.split('.');if(mark.split?.[n]?.traits.some(([id])=>id===rest.join('.'))&&fine(value))own[key]=value;}mark.tune=own;return {};},
    quick({text,on}){const own=String(text??'').trim().slice(0,60);if(!own)return null;book.quick=book.quick.filter(one=>one!==own);if(on)book.quick=[...book.quick,own].slice(-20);return {};},
    pick({n},mark){if(n!==null&&!mark.tries?.[n])return null;mark.pick=n;return {};},
    // “可以了”：有几版的，选中的那版等 Claude 写进源码；没有的就收掉
    ok(_,mark){if(Number.isInteger(mark.pick)){mark.state='kept';mark.heard=false;}else OPS.drop(_,mark);return {};},
    // 下面几样是 Claude 用的
    take(){const fresh=book.list.filter(mark=>mark.state==='sent'||mark.state==='kept'&&!mark.heard);for(const mark of fresh)if(mark.state==='sent')mark.state='taken';else mark.heard=true;return {marks:fresh};},
    // 分出去：写上谁在改、动哪几个文件。文件还在别人手里就不给，免得互相盖掉
    assign({who,files},mark){const own=words(files,30,200),clash=book.list.find(one=>one!==mark&&one.files?.some(file=>own.includes(file)));if(clash)return {clash:clash.id,who:clash.who||clash.was||'当前会话',files:clash.files.filter(file=>own.includes(file))};mark.who=String(who??'').slice(0,40);mark.files=own;mark.state='taken';delete mark.hold;delete mark.was;return {};},
    hold({say},mark){const text=String(say??'').trim().slice(0,300);if(!text||mark.state!=='taken')return null;mark.hold=text;return {};},
    done({reply,tries},mark){mark.state='done';mark.times=0;delete mark.hold;delete mark.files;mark.reply=String(reply??'').slice(0,1000);if(Array.isArray(tries)){mark.tries=tries.slice(0,6).map(({name,css})=>({name:String(name).slice(0,20),css:String(css).slice(0,20000)}));mark.pick=mark.tries.length?0:null;}return {};},
    all:()=>({marks:book.list}),
  };
  return {
    /** 做一件事；认不出来的返回 null。 */
    run(task){const own=Object.hasOwn(OPS,task?.op??'')?OPS[task.op]:null;if(!own)return null;const mark=book.list.find(one=>one.id===task.id)??(task.op==='picture'?[...book.tray,...book.list.flatMap(one=>one.members??[])].find(one=>one.id===task.id):undefined);if(['picture','note','drop','pick','ok','done','tune','want','assign','hold','move','use','play'].includes(task.op)&&!mark){if(task.op==='done'&&book.away[task.id]){delete book.away[task.id];save();}return null;}const answer=own(task,mark);if(answer&&task.op!=='all')save();return answer;},
    /** 给网页看的：小窗口和网页要用的那几样。 */
    brief:()=>book.list.filter(mark=>LINES.has(mark.state)).map(({id,state,note,path,query,place,at,like,text,name,point,tokens,choices,split,tune,part,put,uses,play,want,to,members,laid,way,who,hold,reply,tries,pick,screen,preview,picture,area,within,size,rules})=>({hold,area,within,size,ruled:rules?.length??0,id,state,note,path,query,place,at,like,text,name,point,tokens,choices,split,tune,part,put,uses,play,spots:!laid&&uses?.length&&members?.map(one=>({path:one.path,at:one.at,like:one.like,text:one.text}))||undefined,want,to:to?.map(one=>({name:one.name})),members:members?.map(one=>`${ring(one.n)} ${one.name}`),way,who,reply,tries:tries?.map(one=>one.name),pick,screen,preview,picture:Boolean(picture)})),
    quick:()=>book.quick,
    /** 对比台上的东西，画出来和比差别要用的那几样。 */
    tray:()=>book.tray.map(({id,n,name,x,y,w,z,fade,size,styles,screen,look,path,picture})=>({id,n,name,x,y,w,z,fade,size,styles,screen,sys:look?.sys??'',path,picture:Boolean(picture)})),
    lifted:()=>lifted.length,
    way:()=>book.way??'here',
    /** 正试着的几版，和拆出来拉过的数，每一台都要穿上。 */
    wear:()=>[...book.list.filter(mark=>Number.isInteger(mark.pick)).map(mark=>mark.tries[mark.pick].css),...book.list.flatMap(mark=>Object.entries(mark.tune??{}).map(([key,value])=>{const [n,trait]=split(key),put=typeof value==='number'?value+'px':value;return `html:root ${mark.split[n].kind}:not(#x):not(#x):not(#x){${(trait==='size'?['width','height']:[trait]).map(name=>`${name}:${put}!important`).join(';')}}`;}))],
  };
}

const ring=n=>n<=20?String.fromCodePoint(0x2460+n-1):`(${n})`;
const WAYS={here:'当前会话自己做',agent:'当前会话派助手去查或出几版，改动仍由当前会话来',session:'新会话。用户选了这一项就是让你开，收到就直接开，不用再问，也别只放一张等他点的卡片；开好了用 assign 记下是哪个会话、动哪些文件。应用不让直接开的，放卡片，再用 hold 告诉用户去哪里点。在自己的分支里做，做完由当前会话检查，合并前先问用户'};
// 交过不止一次的：先看上次那边，免得同一件事开两份
const againSay=mark=>mark.times>1?[`  第 ${mark.times} 次交了。${mark.was?`上次交给了“${mark.was}”，先看那边做到哪了，还在做就把新写的话转过去，别再开一份`:'上次没有人接手，多半是卡住了，先把它接起来'}`]:[];
const NEEDS={add:'用这个组件加一个功能',swap:'把下面几处换成这个组件',all:'所有用到它的地方一起改',variant:'照它做一个变体',states:'补齐它的其他状态（指到、按下、选中、不能点、手机上；没写就都补）'};
const say=(mark,dir,full)=>{const look=mark.look??{};if(mark.members)return [`#${mark.id} [${mark.state}] ${mark.members.length} 样${mark.laid?'放在对比台上一起说':'一起改'}`,`  去向：${WAYS[mark.way]??WAYS.here}${mark.who?`（${mark.who} 在改）`:''}`,...againSay(mark),`  用户写的：${mark.note||'（没写字）'}`,...usesSay(mark),...wordsIn(mark),...(mark.want?[`  想做：${NEEDS[mark.want]}`]:[]),...mark.members.map(one=>memberSay(one,dir,mark.laid)),...(mark.picture?[`  摆在一起的图：${path.join(dir,mark.picture)}`]:[]),...(mark.reply?[`  回过：${mark.reply}`]:[]),...(full?[JSON.stringify(mark.members,null,1)]:[])].join('\n');return [`#${mark.id} [${mark.state}] ${mark.name}`,`  去向：${WAYS[mark.way]??WAYS.here}${mark.who?`（${mark.who} 在改）`:''}`,...(mark.part?[`  组件：${mark.part.name}　${mark.part.css}　这一页 ${mark.part.many} 个`,`  想做：${NEEDS[mark.want]??'按写的做'}`,...(mark.to??[]).map(one=>`    换这里：${one.name}　${one.path}　${one.at}`)]:[]),`  用户写的：${mark.note||(mark.put?'（没写字：照示意做成真的）':mark.uses?.length?'（没写字：照下面的词改）':mark.part&&mark.want?'（没写字）':'（没写字：把它拆成单独的零件，能调的都放进面板）')}`,...(mark.put?[`  加一个新东西，位置：${PUTS[mark.put.how]}${mark.put.how==='over'?mark.put.edge:''}　挨着：${mark.put.near}　下面“找到它”写的就是挨着的那一样`]:[]),...usesSay(mark),...wordsIn(mark),...(Object.keys(mark.tune??{}).length?['  用户当场拉过：'+Object.entries(mark.tune).map(([key,value])=>{const [n,trait]=split(key),one=mark.split[n];return `${one.kind} ${trait} ${one.traits.find(([id])=>id===trait)[1]}→${value}`;}).join('；')]:[]),...(mark.split?.length?['  拆成：'+mark.split.map(one=>`${one.name} ${one.kind}`).join('；')]:[]),...(Number.isInteger(mark.pick)?[`  ${mark.state==='kept'?'用户选定':'正在试'}：${mark.tries[mark.pick].name}`]:[]),`  网页：${mark.path}${mark.query}${mark.place?'  这一页：'+mark.place:''}  屏幕 ${mark.screen?.join('×')}  这一块 ${mark.size?.join('×')}`,`  找到它：${mark.at}`,`  那时的样子：${Object.entries(look).filter(([k])=>k.length<4||k==='move').map(([k,v])=>k+'='+v).join(' ')||'现在（没选样片）'}`,`  管着它的设置：${[...mark.tokens,...mark.choices??[]].join(' ')||'没有'}`,...(mark.area?[`  框了一片：左 ${mark.area[0]} 上 ${mark.area[1]} 宽 ${mark.area[2]} 高 ${mark.area[3]}`]:[]),...(mark.picture?['  图：'+path.join(dir,mark.picture)]:[]),...(full?[JSON.stringify({part:mark.part,to:mark.to,split:mark.split,tune:mark.tune,rules:mark.rules,styles:mark.styles,html:mark.html,reply:mark.reply,tries:mark.tries},null,1)]:[])].join('\n')};
async function main(){
  const {values,positionals:[what='list',id,...rest]}=require('node:util').parseArgs({allowPositionals:true,options:{port:{type:'string',default:'18940'}}}),home=`http://127.0.0.1:${values.port}`,dir=path.join(__dirname,'../reports/ui-lab-marks');
  const ask=async task=>{const r=await fetch(home+'/__lab/marks',{method:'POST',headers:{origin:home},body:JSON.stringify(task)});if(!r.ok)throw Error(`样片服务没收（${r.status}）`);return r.json();};
  if(what==='list'||what==='look'){const {marks}=await ask({op:'all'}),some=marks.filter(mark=>what==='list'||mark.id===Number(id));console.log(some.map(mark=>say(mark,dir,what==='look')).join('\n\n')||'没有标记。');return;}
  if(what==='done'){const [reply,file]=rest;await ask({op:'done',id:Number(id),reply,tries:file?JSON.parse(fs.readFileSync(file,'utf8')):undefined});console.log('回好了。');return;}
  if(what==='hold'){await ask({op:'hold',id:Number(id),say:rest.join(' ')});console.log('写上了。');return;}
  if(what==='finish'){await ask({op:'drop',id:Number(id)});console.log('收掉了。');return;}
  if(what==='assign'){const [who,...files]=rest,held=await ask({op:'assign',id:Number(id),who,files});if(held.clash)throw Error(`先别分：${held.files.join('、')} 还在 ${held.clash} 号（${held.who}）手里，等它做完。`);console.log('记下了。');return;}
  if(what!=='wait')throw Error('不认识：'+what);
  for(let busy=0;;){
    // 连着样片服务，小窗口上就显示“Claude 在听”；服务重开时接着等
    try{const feed=await fetch(home+'/__lab/events?claude');if(feed.status===409){if(++busy>4){console.error('已经有一个会话在收单子了。单子只由一个主会话收，再由它分。');process.exit(2);}throw Error('busy');}for await(const part of feed.body)if(Buffer.from(part).includes('data:')){const {marks}=await ask({op:'take'});if(marks.length){console.log(marks.map(mark=>say(mark,dir)).join('\n\n'));process.exit(0);}}}catch{/* 服务没开或正在重开 */}
    await new Promise(done=>setTimeout(done,1500));
  }
}
/** 单子上用到的词各是什么意思，让两边说的是同一个东西。 */
let terms=null;const book2=()=>terms??=JSON.parse(fs.readFileSync(path.join(__dirname,'../engine/runtime/ui-lab-terms.json'),'utf8'));
/** 叠着用的词：每个参数是多少，跟着哪个设置；动作该用什么写。 */
const usesSay=mark=>{const {sets,knobs}=book2(),find=id=>sets.flatMap(set=>set.groups.flatMap(group=>group.terms)).find(term=>term.id===id);return mark.uses?.length?['  叠着用的词：',...mark.uses.map(use=>{const term=find(use.term);if(!term)return '    '+use.term;const own=(term.takes??[]).filter(id=>id!=='with').map(id=>{const knob=knobs[id],v=use.set[id];return `${knob.name} ${v===undefined?knob.token?`跟着设置（${knob.token==='move'?'data-move':'--u-'+knob.token}）`:`没定，平常用 ${knob.pick?.[knob.or]??knob.or+knob.unit}`:`用户定的 ${knob.pick?.[v]??v+knob.unit}`}`;}),tech=term.tech;return `    ${{swap:'换成',add:'加上',self:'就是这个'}[use.as]??''}${term.name}（${term.en}）：${term.plain}${own.length?'\n      '+own.join('；'):''}${use.set.with?`\n      用户要用 ${knobs.with.pick[use.set.with]} 写`:tech?`\n      建议用 ${tech.best} 写：${tech.why}${tech.unless?'。例外：'+tech.unless:''}${tech.fallback?'。老浏览器：'+tech.fallback:''}`:''}`;})]:[];};
const wordsIn=mark=>{const {sets}=book2(),used=new Map();for(const term of sets.flatMap(set=>set.groups.flatMap(group=>group.terms)))if(!used.has(term.name)&&(term.id===mark.put?.term||mark.note?.includes(term.name)||term.say&&mark.note&&term.say.split('{它}').filter(part=>part.length>3).some(part=>mark.note.includes(part))))used.set(term.name,`    ${term.name}（${term.en}）：${term.plain}${term.confuse?'。'+term.confuse:''}`);return used.size?['  用到的词：',...[...used.values()].slice(0,12)]:[];};
const PUTS={before:'插在它前面',after:'插在它后面',on:'贴在它上面',at:'浮在点的那个位置（point 是它里面的比例）',over:'浮在画面上：'};
const memberSay=(one,dir,laid)=>[`  ${ring(one.n)} ${one.name}　${one.path}　${one.at}`,`     那一套：${one.look?.sys||'现在'}　屏幕 ${one.screen?.join('×')}　大小 ${one.size?.join('×')}${laid?`　摆在 左 ${one.x} 上 ${one.y} 宽 ${one.w}${one.fade?'，透着叠':''}`:''}`,...(one.part?.css?[`     组件：${one.part.css}`]:[]),`     样子：${['font-size','color','background-color','border-radius','padding'].map(k=>`${k} ${one.styles?.[k]}`).join('；')}`,...(one.picture?[`     图：${path.join(dir,one.picture)}`]:[])].join('\n');
module.exports={openBook,usesOf,say};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
