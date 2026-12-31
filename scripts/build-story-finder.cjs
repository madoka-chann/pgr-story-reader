// 重做“谁在哪出现过”的索引 engine/runtime/story-finder-index.mjs。资源包更新后，或改了地点名单后运行：
//   node scripts/build-story-finder.cjs
// 地点和人物名单在 engine/runtime/story-finder-lists.mjs，由人核对。台词、立绘名字和图片只从 PGR_RELEASE
// 指定的资源包读取，不写进结果。结果只有小节编号、行号、人名和地点。需要 Playwright 和 Edge，用来看图片是否盖满画面。
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {gunzipSync,gzipSync}=require('node:zlib'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {route}=require('../engine/runtime/story-graph.js');
const {resolveRelease}=require('./release.cjs');
const runtime=path.join(__dirname,'../engine/runtime'),out=path.join(runtime,'story-finder-index.mjs');
const load=name=>import(pathToFileURL(path.join(runtime,name)).href);
const key=value=>String(value||'').replaceAll('\\','/').trim().toLowerCase();

// ---- 资源包 ----
function openResources(){
  const site=path.join(resolveRelease(),'site'),routes=JSON.parse(fs.readFileSync(path.join(site,'../routes.json'),'utf8'));
  const run=file=>{const scope={};scope.window=scope;vm.runInNewContext(fs.readFileSync(path.join(site,file),'utf8'),scope);return scope;};
  const actors=fs.readdirSync(path.join(site,'art/actor-info')).filter(name=>name.endsWith('.js')).map(name=>run('art/actor-info/'+name)).find(scope=>scope.PGRProfiles);
  if(!actors)throw Error('资源包里没有找到立绘名字表。');
  // 没有单独成册的故事由哪些小节组成，写在目录数据和角色剧情表里。目录模块从 window 读它们。
  globalThis.window=run(fs.readFileSync(path.join(site,'index.html'),'utf8').match(/data-directory-src="([^"]+)"/)[1]);
  for(const name of fs.readdirSync(path.join(site,'pgr')).filter(name=>name.endsWith('.js'))){
    const plot=fs.readFileSync(path.join(site,'pgr',name),'utf8').match(/^window\.PGRPlotExhibitionData=(\{.*\});?$/m)?.[1];
    if(plot)window.PGRPlotExhibitionData=JSON.parse(plot);
  }
  if(!window.PGRPlotExhibitionData)throw Error('资源包里没有找到角色剧情表。');
  return {
    site,books:run(routes['catalog.js']).PGRCatalog.books,assets:run(routes['art/reader-art.js']).PGRArt.assets,
    roles:Object.fromEntries(Object.entries(actors.PGRProfiles.roles).map(([id,role])=>[id,role.name])),
    scene(id){
      const packed=fs.readFileSync(path.join(site,'scenes',id+'.js'),'utf8').match(/^PGRLocal\.register\("[^"]+","([A-Za-z0-9+/=]+)"\);?\s*$/)?.[1];
      if(!packed)throw Error('小节文件格式变了：'+id);
      return JSON.parse(gunzipSync(Buffer.from(packed,'base64')));
    }
  };
}

// 能盖满画面的图：full 按原大小铺满，stretched 要放大才铺满，solid 是纯色。透明的和小块的图不在里面。
async function measure({site,assets},used){
  const kinds={},unsure=[];
  for(const name of used){
    const asset=assets[name];
    if(!asset||asset.w/asset.h<1.5||asset.w/asset.h>2.6)continue;
    // 只有带透明通道的图和特别小的文件才需要打开看。
    if(asset.alpha||asset.bytes<60000)unsure.push(name);
    kinds[name]=asset.w>=1920&&asset.h>=1080?'full':'stretched';
  }
  const browser=await chromium.launch({channel:process.env.PGR_BROWSER||'msedge'});
  try{
    const page=await browser.newPage();
    for(const name of unsure){
      const file=path.join(site,'art',assets[name].file),type=/\.png$/.test(file)?'png':/\.webp$/.test(file)?'webp':'jpeg';
      const {opaque,range}=await page.evaluate(async url=>{
        const image=new Image();image.src=url;await image.decode();
        const canvas=document.createElement('canvas');canvas.width=32;canvas.height=18;
        const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0,32,18);
        const data=context.getImageData(0,0,32,18).data,low=[255,255,255],high=[0,0,0];let alpha=0;
        for(let i=0;i<data.length;i+=4){alpha+=data[i+3];for(let c=0;c<3;c++){low[c]=Math.min(low[c],data[i+c]);high[c]=Math.max(high[c],data[i+c]);}}
        return {opaque:alpha/(data.length/4)/255,range:Math.max(...high.map((v,c)=>v-low[c]))};
      },`data:image/${type};base64,${fs.readFileSync(file).toString('base64')}`);
      if(opaque<.98)delete kinds[name];else if(range<=9)kinds[name]='solid';
    }
  }finally{await browser.close();}
  return kinds;
}

// ---- 每一句看得到什么 ----
// 这一句真正露在最上面的整张图。黑场、纯色和盖住画面的插图都会让地点看不见。
function visiblePicture(line,kinds){
  if(line.mask)return '';
  const order=rows=>rows.some(r=>r.imageLayer)?rows.slice().sort((a,b)=>(a.imageLayer?.[1]??0)-(b.imageLayer?.[1]??0)):rows;
  for(const layer of [...order(line.backgrounds),...order(line.overlays)].reverse()){
    const picture=key(layer.path),kind=kinds[picture];
    if(!kind||Math.min(1,layer.alpha??1)<=.85)continue;
    if(layer.anchor>=1&&layer.anchor<=9&&kind==='stretched')continue;
    return kind==='solid'?'':picture;
  }
  return '';
}

// 先走默认路线，再把每个问题的其他选项各走一次，这样只有选了才看得到的句子也在里面。
function allLines(scene){
  const seen=new Map(),tried=new Set(),queue=[{}];
  for(const answers of queue){
    const before={};
    for(const line of route(scene,answers,{lang:'zh'}).lines){
      if(!seen.has(line.sourceId))seen.set(line.sourceId,line);
      if(!line.choices?.length)continue;
      if(line.resolvedChoice!=null)tried.add(line.sourceId+'|'+line.resolvedChoice);
      for(const choice of line.choices){
        const mark=line.sourceId+'|'+choice.id;
        if(!tried.has(mark)){tried.add(mark);queue.push({...before,[line.id]:choice.id});}
      }
      if(line.resolvedChoice!=null)before[line.id]=line.resolvedChoice;
    }
  }
  return [...seen.values()];
}

// ---- 谁在画面里 ----
// “士兵A”“研究员”“老人”这类没有名字的称呼不收。
const NAMELESS=/^[？?！…\s]*$|[【<■█]|(士兵|战士|队员|队长|成员|人员|居民|村民|民众|难民|流民|灾民|顾客|客人|店员|老板|商贩|摊主|店主|员工|工人|工匠|研究员|研究者|科学家|学者|学生|老师|教授|教官|医生|护士|医师|医疗官|医疗兵|助手|助理|秘书|议员|军官|副官|参谋|警卫|守卫|卫兵|保安|安保|监察员|调度员|操作员|驾驶员|司机|水手|船员|船长|船工|乘客|旅客|记者|主持人|解说|播报|广播|旁白|系统|系统音|通讯|通讯器|终端|警报|程序|录音|录像|投影|数据体|意识体|感染体群?|机械体|机械|机器人|构造体|仿生人|异合生物|拾荒者|佣兵|雇佣兵|代表|负责人|高层|领队|领袖|首领|头领|指挥官|指挥员|使者|信徒|修女|神父|牧师|主教|老人|老者|老妇人|老婆婆|老头|少年|少女|青年|男孩|女孩|男人|女人|男子|女子|男性|女性|妇人|妇女|孩子|孩童|小孩|婴儿|母亲|父亲|妈妈|爸爸|妻子|丈夫|姐姐|哥哥|妹妹|弟弟|爷爷|奶奶|众人|人群|大家|声音|女声|男声|人声|音|路人|守林人|官员?|同事|同学|军人|通讯员|通信员|通讯兵|传令兵|遗忘者|劫机者|幸存者|嘉宾|保镖|追兵|少校|中将|少将|小姐|先生|提示|留言|内容|报告|通知|杂音|全员|双方|旁观者|公务员|店长|小贩|小弟|老大|勤务兵|技术员|流浪者|讲述者|村长|新兵|影像|来信|字迹|频道|声|们|公告|日志|信号|AI-|市民|平民|观众|食客|渔民|渔夫|农夫|猎人|裁缝|院长|会长|部长|主管|经理|主编|导游|导演|演员|众|人类|人鱼|喂|怪物|恶魔|天使|虚影|幻影|身影|黑影|心像|玩家|牌手|选手|裁判|侍者|侍从|管家|女佣|女仆|国王|王后|公主|王子|骑士|魔王|勇者|女巫|巫师|法官|警员|警察|侦探|囚犯|犯人|病人|患者|伤员|志愿者|高位权限|妇|男|女)[A-Za-z0-9０-９ⅠⅡⅢ一二三四五六七八九十甲乙丙丁·号的之]*$/;
// 以这些字结尾但确实是人名的，以及一个字的名字：说得够多才收，免得把“喂”“白”这类署名当成人。
const NAMED=new Set(['回音','海妲魔女','大迫正男','无名贤者']);
const named=(name,lines)=>NAMED.has(name)||([...name].length===1?lines>=20&&name!=='喂':!NAMELESS.test(name));
// 引号、问号和“的声音”去掉后算同一个名字；两人齐声说话算两个人都在。
const cleaned=raw=>raw.replace(/<[^>]*>/g,'').split(/[&＆\/、]/).map(name=>name.trim().replace(/^[“‘"']+|[”’"']+$/g,'').replace(/[（(]?[？?]+[）)]?$/,'').replace(/^[“‘"']+|[”’"']+$/g,'').replace(/的(声音|全息录像|录音)$/,'').trim()).filter(Boolean);

const talking=line=>line.cast.filter(actor=>line.talkingSlots?.includes(actor.slot+(actor.spine?100:0)));
const actorKey=actor=>(actor.spine?'s':'r')+actor.roleId;

// 立绘是谁：立绘表的名字以某个说话人开头，而且这张立绘也常替他说话；否则看它七成以上的台词署谁的名（至少五句）。
function portraits(votes,roles,known){
  const owner=new Map();
  for(const [role,names] of votes){
    const title=roles[role]||'',total=[...names.values()].reduce((sum,n)=>sum+n,0),share=name=>(names.get(name)||0)/total;
    if(/通用|NPC|路人|LOGO/.test(title))continue;
    const prefix=[...names.keys()].filter(name=>title.startsWith(name)).sort((a,b)=>b.length-a.length)[0];
    const top=[...names.keys()].sort((a,b)=>names.get(b)-names.get(a))[0];
    const name=prefix&&share(prefix)>=.3?prefix:total>=5&&share(top)>=.7?top:'';
    if(name&&known.has(name))owner.set(role,name);
  }
  // 从没开口的造型（剪影、背影、换装）跟着同名立绘走。
  for(const [role,title] of Object.entries(roles)){
    if(votes.has(role)||/通用|NPC|路人|LOGO/.test(title))continue;
    const name=[...known].filter(name=>name.length>1&&title.startsWith(name)&&/^(压黑|机体|伴生|泳装|涂装|战损|背面|[（(]|$)/.test(title.slice(name.length))).sort((a,b)=>b.length-a.length)[0];
    if(name)owner.set(role,name);
  }
  return owner;
}

// 按目录的阅读顺序列出全部小节：正章、挂在它下面的隐藏剧情、番外，最后是目录里没有的。
// 返回 [小节, 所属故事]，目录里另有叫法的书名，以及由几册或散落小节拼成的故事。
function readingOrder(books,{allNodes,extras}){
  const own=new Map(books.map(book=>[book.id,book])),movies=new Map(books.flatMap(book=>book.chapters.map(chapter=>[book.id+'|'+chapter.id,chapter.movie])));
  const sections=new Map(),titles={},stories={};
  const add=(story,list)=>{for(const movie of list)if(movie&&!sections.has(movie))sections.set(movie,story);};
  const book=(id,title)=>{add(id,own.get(id).chapters.map(chapter=>chapter.movie));if(title&&title!==own.get(id).title)titles[id]=title;};
  for(const node of [...allNodes,...extras]){
    if(node.bookIds.length===1)book(node.bookId,node.code?'':node.title);
    else{
      const id=node.bookId||node.id,list=node.bookId?node.bookIds.flatMap(item=>own.get(item).chapters.map(chapter=>chapter.movie)):
        (node.entries||[]).map(entry=>movies.get(entry.book+'|'+entry.section)).filter(Boolean);
      if(list.length){stories[id]=[node.title,...list];add(id,list);}
    }
    for(const {book:hidden,label} of node.attached||[])if(hidden)book(hidden.id,`${hidden.title}（${label}）`);
  }
  const listed=new Set(sections.values());
  for(const {id} of books)book(id);
  return {sections:[...sections],listed,titles,stories};
}

async function build(){
  const resources=openResources(),{PLACES,FOLLOWED,THREADS,IMAGE_ROOT}=await load('story-finder-lists.mjs'),{buildLifeTreeModel}=await load('life-tree-data.mjs');
  const model=buildLifeTreeModel(resources.books,()=>({read:0,ended:0,confirmed:false,complete:false,total:0,percent:0}));
  const {sections,listed,titles,stories}=readingOrder(resources.books,model);
  const pictures=PLACES.flatMap(([,,images],place)=>images.map(image=>[key(IMAGE_ROOT+image),place])),pictureOf=new Map(pictures.map(([image],i)=>[image,i]));
  for(const [image] of pictures)if(!resources.assets[image])throw Error('资源包里没有这张地点图：'+image);

  const counts=new Map(),votes=new Map(),spoken=[],used=new Set();
  for(const [movie] of sections)for(const line of allLines(resources.scene(movie))){
    if(!line.text?.zh)continue;
    const names=cleaned(line.speakers?.zh||''),active=talking(line);
    for(const name of names)counts.set(name,(counts.get(name)||0)+1);
    if(names.length===1&&active.length===1){
      const role=actorKey(active[0]);if(!votes.has(role))votes.set(role,new Map());
      const row=votes.get(role);row.set(names[0],(row.get(names[0])||0)+1);
    }
    const {mask,backgrounds,overlays}=line;
    // 画面里没有地点图的句子用不上。
    if(![...backgrounds,...overlays].some(layer=>pictureOf.has(key(layer.path))))continue;
    for(const layer of [...backgrounds,...overlays])used.add(key(layer.path));
    spoken.push({movie,line:Number(line.sourceId.slice(1)),mask,backgrounds,overlays,names,
      seen:line.cast.filter(actor=>actor.alpha>0).map(actorKey),active:active.map(actorKey)});
  }
  const kinds=await measure(resources,used),people=new Set([...counts].filter(([name,lines])=>named(name,lines)).map(([name])=>name)),owner=portraits(votes,resources.roles,people);

  // 人 → 地点 → 小节 → [图, 行]。每节只记第一处，默认路线上的优先。
  const first=new Map();
  for(const row of spoken){
    const picture=pictureOf.get(visiblePicture(row,kinds));
    if(picture===undefined)continue;
    const here=new Set(row.names.filter(name=>people.has(name)));
    for(const role of row.seen){
      const name=owner.get(role);
      // 立绘正替别的名字说话（例如长得一样的另一个人），这一句不算他在场。
      if(name&&!(row.active.includes(role)&&row.names.length&&!row.names.includes(name)))here.add(name);
    }
    for(const name of here){
      if(!first.has(name))first.set(name,new Map());
      const spots=first.get(name),place=pictures[picture][1];if(!spots.has(place))spots.set(place,new Map());
      const hits=spots.get(place);if(!hits.has(row.movie))hits.set(row.movie,[picture,row.line]);
    }
  }
  const found=new Set([...first.values()].flatMap(spots=>[...spots.values()].flatMap(hits=>[...hits.keys()])));
  const movies=sections.map(([movie])=>movie).filter(movie=>found.has(movie)),at=new Map(movies.map((movie,i)=>[movie,i]));
  const size=spots=>[...spots.values()].reduce((sum,hits)=>sum+hits.size,0);let total=0;
  const rows=[...first].sort((a,b)=>size(b[1])-size(a[1])||(a[0]<b[0]?-1:1)).map(([name,spots])=>{
    const byPicture=new Map();
    for(const hits of spots.values())for(const [movie,[picture,line]] of hits){if(!byPicture.has(picture))byPicture.set(picture,[]);byPicture.get(picture).push([at.get(movie),line]);total++;}
    return [name,...[...byPicture].sort((a,b)=>a[0]-b[0]).map(([picture,hits])=>{let before=0;return [picture,...hits.sort((a,b)=>a[0]-b[0]).flatMap(([movie,line])=>{const step=movie-before;before=movie;return [step,line];})];})];
  });
  const body=`// 由 node scripts/build-story-finder.cjs 生成，不要手改。
// TITLES 是目录里另有叫法的书名。STORIES 是由几册或散落小节拼成的故事：[名字, 小节……]。
// MOVIES 按阅读顺序排。SEEN 每行是：人名，再接若干组 [第几张地点图, 小节, 行号, 小节, 行号……]，小节写成与前一个的差。
export const TITLES = ${JSON.stringify(titles)};
export const STORIES = ${JSON.stringify(stories)};
export const MOVIES = ${JSON.stringify(movies.join(' '))}.split(' ');
export const SEEN = [
${rows.map(row=>JSON.stringify(row)).join(',\n')}
];
`;
  fs.writeFileSync(out,body);
  console.log(JSON.stringify({小节:sections.length,人物:rows.length,地点:PLACES.length,用到的小节:movies.length,条目:total,字节:Buffer.byteLength(body),压缩后:gzipSync(body).length}));
  // 名单是人工定的。目录顺序里的章节出现了名单上的人却没列进去，在这里提醒。
  const storyOf=new Map(sections),books=new Map(resources.books.map(book=>[book.id,book.title])),main=new Set(model.allNodes.flatMap(node=>[node.id,...node.bookIds,...(node.attached||[]).map(item=>item.book?.id)]));
  for(const name of FOLLOWED){
    const known=new Set(THREADS[name].map(([story])=>story)),missing=new Set();
    for(const story of known)if(!listed.has(story))console.log(`${name}的名单里有目录没有的章：${story}`);
    for(const hits of first.get(name)?.values()||[])for(const movie of hits.keys()){const story=storyOf.get(movie);if(main.has(story)&&!known.has(story))missing.add(titles[story]||stories[story]?.[0]||books.get(story));}
    if(missing.size)console.log(`${name}在这些章里出现过，但不在顺着读的名单里：${[...missing].join('、')}`);
  }
}
build().catch(error=>{console.error(error);process.exitCode=1;});
