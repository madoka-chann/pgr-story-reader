// 样片专用：打开网站，另外给一个单独的小窗口（/__lab）来调样片，网站当场跟着变；加 --lan 时，同一个 Wi‑Fi 里的手机打开同一个网站，也跟着变。
// node scripts/ui-lab-serve.cjs --port=18940 [--lan]
// 只有这台电脑能改，别的设备只能看。选定以后只删没选上的那几套样子，工作台留着；仍然只在这台电脑上用，不进网站。
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),dgram=require('node:dgram'),{watch}=require('node:fs'),{createHash}=require('node:crypto');
const {parseArgs}=require('node:util'),{openBook,usesOf}=require('./ui-lab-marks.cjs'),{openFinals}=require('./ui-lab-finals.cjs'),{openParts}=require('./ui-lab-parts.cjs'),{lookOf}=require('./site-server.cjs');
const RUNTIME=path.join(__dirname,'../engine/runtime'),TYPES={'.json':'application/json; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const page=(mark,script)=>`<!doctype html><html lang="zh-CN" ${mark} ${lookOf()}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="darkreader-lock"><title>样片</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/__lab/ui-lab.css"><link rel="stylesheet" href="/__lab/ui-lab-board.css"></head><body><script type="module" src="/__lab/${script}"></script></body></html>`;
// 组件专区里的那一页，装在小窗口里。网站自己的样式由它自己去取，这里不另写一份
const GALLERY='<!doctype html><html lang="zh-CN" data-lab-gallery '+lookOf()+'><head><meta charset="utf-8"><base href="/"><meta name="viewport" content="width=device-width"><meta name="darkreader-lock"><title>组件</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/__lab/ui-lab-gallery.css"></head><body><script type="module" src="/__lab/ui-lab-gallery.mjs"></script></body></html>';
// 小窗口；一个预览或“组件”单独的窗口（?view=tall、?view=parts）；小窗口搬走后留下的一页（?moved）
const pageFor=url=>{const query=new URL(url,'http://lab').searchParams,view=/^(tall|flat|pc|parts)$/.exec(query.get('view')??'');return view?page(`data-lab-view="${view[0]}"`,'ui-lab-view.mjs'):query.has('moved')?page('data-lab-moved','ui-lab-view.mjs'):page('data-lab-window','ui-lab-board.mjs');};
const FILES=['ui-lab.mjs','ui-lab-tokens.mjs','ui-lab.css','ui-lab-board.mjs','ui-lab-board.css','ui-lab-marks.mjs','ui-lab-marks.css','ui-lab-view.mjs','ui-lab-components.mjs','ui-lab-tray.mjs','ui-lab-words.mjs','ui-lab-mix.mjs','ui-lab-places.mjs','ui-lab-stand.mjs','ui-lab-walk.mjs','ui-lab-final.mjs','ui-lab-parts.mjs','ui-lab-uses.mjs','ui-lab-gallery.mjs','ui-lab-gallery.css','ui-lab-terms.json'];
const PREVIEW=/^preview-(tall|flat|pc|look|parts)\.localhost:(\d+)$/; // 每个预览一个地址，见 ui-lab-view.mjs 的 homeOf
const here=req=>/^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress||'');

// 给标记拍图用 impeccable 自带的 modern-screenshot（MIT）；这台电脑上没有就不拍，只交文字。
const SHOT=path.join(require('node:os').homedir(),'.claude/skills/impeccable/scripts/modern-screenshot.umd.js');

/** 几个网页之间传样片：谁开着、现在选了什么，只记在内存里；标记存在 marks 这个文件夹里。定稿存进 finals 这个文件夹并提交；没给就没有定稿，自己另开一份来测的不会往仓库里写。 */
function openLab({phone=()=>'',marks=path.join(__dirname,'../reports/ui-lab-marks'),runtime=RUNTIME,rebuild,finals,ui=path.join(__dirname,'../src/components/ui'),partsSaid}={}){
  const open=new Set(),book=openBook(marks),kept=finals?openFinals({dir:finals,runtime}):null,parts=openParts({dir:ui,said:partsSaid,runtime});let last=null,marking='';const sites=new Set(),fresh={css:'',js:'',site:'',bad:'',again:false};
  // 标记只给这台电脑看；别的设备只穿上正在试的那几版样式。
  const news=own=>JSON.stringify({set:last,boards:[...open].filter(page=>page.board).length,phone:phone(),wear:book.wear(),fresh,...(own?{marking,claude:[...open].some(page=>page.claude),marks:book.brief(),tray:book.tray(),lifted:book.lifted(),way:book.way(),quick:book.quick(),finals:kept?kept.mark():null,parts:parts.list(),keeps:parts.keeps}:{})});
  // 和上次发的一样就不再发。等单子的会话每收到一条就来取一次，取了又发，会没完没了
  const tell=()=>{const [away,own]=[news(false),news(true)];for(const page of open){const now=page.own?own:away;if(page.told===now)continue;page.told=now;page.res.write(`data: ${now}\n\n`);}};
  // 源码改了：重新组一份网站换上，再告诉开着的网页。只改了样式的网页自己换，改了程序的提示刷新；组不成就先用旧的
  const mark=async type=>{const sum=createHash('sha256');for(const name of FILES)if(path.extname(name)===type)sum.update(await fs.readFile(path.join(runtime,name)));return sum.digest('hex').slice(0,12);};
  const look=async()=>{fresh.css=await mark('.css');fresh.js=await mark('.mjs')+await mark('.json');await parts.read();};look().then(()=>tell(),console.error); // 一开始就记下，第一次改动才比得出来
  async function renew(names=[]){
    try{if(rebuild){const next=await rebuild();for(const swap of sites)swap(next.server().listeners('request')[0]);fresh.site=next.version;}fresh.bad='';}catch(error){fresh.bad=String(error.message).split('\n')[0].slice(0,200);}
    await look();if(names.some(name=>/(^|[\\/])ui-(lab[\w-]*|rules)\.cjs$/.test(name)))fresh.again=true;tell();
  }
  // 只收这台电脑上、本网站自己的网页发来的。
  const mayTell=req=>req.method==='POST'&&here(req)&&req.headers.origin==='http://'+req.headers.host;
  const read=async(req,max)=>{const parts=[];let size=0;for await(const part of req){size+=part.length;if(size<=max)parts.push(part);}return size>max?null:Buffer.concat(parts).toString();};
  async function lab(req,res,name){
    const send=(status,type='text/plain; charset=utf-8',body='')=>res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'self'; img-src 'self' data:${name==='gallery'?' blob:':''}; frame-src ${['tall','flat','pc','look','parts'].map(id=>`http://preview-${id}.localhost:${req.socket.localPort}`).join(' ')}; ${name==='gallery'?`font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors http://127.0.0.1:${req.socket.localPort}`:"frame-ancestors 'none'"}`}).end(body);
    if(name==='events'){
      // 单子只给一个主会话收，免得同一条做两遍
      if(here(req)&&/[?&]claude\b/.test(req.url)&&[...open].some(page=>page.claude))return send(409);
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      const own=here(req),page={res,own,board:own&&/[?&]board\b/.test(req.url),claude:own&&/[?&]claude\b/.test(req.url)};open.add(page);tell();
      const beat=setInterval(()=>res.write(': \n\n'),15000);
      res.on('close',()=>{clearInterval(beat);open.delete(page);if(page.board||page.claude){if(![...open].some(one=>one.board))marking='';tell();}});return;
    }
    if(name==='set'){
      if(!mayTell(req))return send(403);
      const body=await read(req,100000);if(body===null)return send(413);
      let set;try{set=JSON.parse(body);}catch{return send(400);}
      if(typeof set?.sys!=='string'||typeof set.text!=='string'||typeof set.from!=='string')return send(400);
      last={sys:set.sys,text:set.text,from:set.from};tell();return send(204);
    }
    // 定稿会写进仓库，只收工作台自己的地址发来的
    if(name==='final'){
      if(!kept)return send(404);if(!mayTell(req)||!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host))return send(403);
      const body=await read(req,1e5);if(body===null)return send(413);
      let task;try{task=JSON.parse(body);}catch{return send(400);}
      let answer;try{answer=await kept.run(task);}catch(error){console.error('定稿没存下：'+error.message);return send(500);}if(!answer)return send(400);
      tell();return send(200,'application/json; charset=utf-8',JSON.stringify(answer));
    }
    // 组件专区里点的“用它”“不要”：也写进仓库，规矩和定稿一样
    if(name==='parts'){
      if(!parts.keeps)return send(404);if(!mayTell(req)||!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host))return send(403);
      const body=await read(req,1e4);if(body===null)return send(413);
      let task;try{task=JSON.parse(body);}catch{return send(400);}const answer=await parts.say(task??{});if(!answer)return send(400);
      tell();return send(200,'application/json; charset=utf-8',JSON.stringify(answer));
    }
    if(name==='marks'){
      if(!mayTell(req))return send(403);
      const body=await read(req,4e6);if(body===null)return send(413);
      let task;try{task=JSON.parse(body);}catch{return send(400);}
      const answer=task?.op==='mode'?(marking=[...open].some(page=>page.board)&&/^(any|part|add:[a-z\d-]{1,40})$/.exec(task.on)?.[0]||'',{}):task?.op==='uses'?await usesOf(task.css):book.run(task);if(!answer)return send(400);if(task.op==='add'&&task.mark.put)marking=''; // 一次放一个，放下就能写字
      if(!['all','uses'].includes(task.op))tell();return send(200,'application/json; charset=utf-8',JSON.stringify(answer));
    }
    // 标记和对比台的图只给这台电脑看
    if(/^pic\/\d+\.webp$/.test(name??''))return here(req)?fs.readFile(path.join(marks,name.slice(4))).then(data=>send(200,'image/webp',data),()=>send(404)):send(403);
    if(name?.startsWith('ui/')){if(!here(req))return send(403);let body;try{body=await parts.file(name.slice(3));}catch(error){return send(422,'text/plain; charset=utf-8',String(error.message).slice(0,400));}return body===null?send(404):send(200,TYPES[name.endsWith('.css')?'.css':'.mjs'],body);}
    if(name==='gallery')return here(req)?send(200,'text/html; charset=utf-8',GALLERY):send(403);
    if(name==='shot.js')return here(req)?fs.readFile(SHOT).then(code=>send(200,TYPES['.mjs'],code),()=>send(404)):send(403);
    if(!name)return here(req)?send(200,'text/html; charset=utf-8',pageFor(req.url)):send(403);
    if(FILES.includes(name))return send(200,TYPES[path.extname(name)],await fs.readFile(path.join(runtime,name)));
    send(404);
  }
  /** 在网站的服务前面加上样片这几条。小饼干告诉网页：这里有样片服务。 */
  const wrap=server=>{
    let [site]=server.listeners('request');sites.add(next=>{site=next;});server.removeListener('request',site);
    server.on('request',(req,res)=>{
      const part=/^\/__lab(?:\/((?:pic\/\d+)?[a-z.-]*|ui\/[\w.-]+))?(?:\?|$)/.exec(req.url);
      if(part)return lab(req,res,part[1]||'').catch(error=>{console.error(error);res.destroy();});
      res.setHeader('Set-Cookie',`pgr-lab-${req.socket.localPort}=1; Path=/; SameSite=Strict`);
      // 小窗口里的预览：只有它能把网站嵌进去。
      if(here(req)&&PREVIEW.exec(req.headers.host)?.[2]===String(req.socket.localPort)){
        const write=res.writeHead;res.writeHead=(status,head)=>{const own={...head};delete own['X-Frame-Options'];if(own['Content-Security-Policy'])own['Content-Security-Policy']=own['Content-Security-Policy'].replace(/frame-ancestors '\w+'/,`frame-ancestors http://127.0.0.1:${req.socket.localPort}`);return write.call(res,status,own);};
      }
      site(req,res);
    });
    return server;
  };
  wrap.renew=renew;return wrap;
}
/** 盯着这几个文件夹：停笔半秒再动手，一次没做完又有改动就接着再来一次。返回停下的函数。 */
function follow(dirs,run){
  let timer=0,busy=false,names=new Set();const go=async()=>{if(busy||!names.size)return;busy=true;const now=[...names];names=new Set();try{await run(now);}catch(error){console.error(error);}busy=false;if(names.size)timer=setTimeout(go,500);};
  const eyes=dirs.map(dir=>watch(dir,{recursive:true},(_,name)=>{if(!name||!/\.(css|c?js|mjs|tsx?|html|json)$/.test(name))return;names.add(name);clearTimeout(timer);timer=setTimeout(go,500);}));return()=>{clearTimeout(timer);for(const eye of eyes)eye.close();};
}
/** 这台电脑在家里网络上的地址。只问系统走哪张网卡，不发出任何东西。 */
const lanAddress=()=>new Promise(done=>{const s=dgram.createSocket('udp4'),end=at=>{s.close();done(/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(at)?at:'');};s.on('error',()=>end(''));s.connect(9,'192.0.2.1',()=>end(s.address().address));});

async function main(){
  const {values}=parseArgs({options:{port:{type:'string',default:'18940'},release:{type:'string'},lan:{type:'boolean'}}}),port=Number(values.port);
  const rebuild=async()=>require('./site-server.cjs').openRelease(require('./release.cjs').resolveRelease(values.release),await require('./assemble.cjs').buildReader(),{dev:true}),release=await rebuild();
  const lan=values.lan?await lanAddress():'',wrap=openLab({phone:()=>lan&&`http://${lan}:${port}/`,rebuild,finals:path.join(__dirname,'../docs/ui-lab-finals'),partsSaid:path.join(__dirname,'../docs/ui-lab-parts')});
  const listen=host=>new Promise((done,fail)=>{const server=wrap(release.server());server.on('error',fail);server.listen(port,host,done);});
  await listen('127.0.0.1');console.log(`这台电脑：http://127.0.0.1:${port}/  小窗口：http://127.0.0.1:${port}/__lab`);
  follow([RUNTIME,path.join(__dirname,'../src'),__dirname],names=>names.some(name=>!/\.cjs$/.test(name)||/ui-(lab|rules)/.test(name))&&wrap.renew(names));
  // 只开在 Wi‑Fi 那一个地址上，不开在别的网卡上。
  if(lan){await listen(lan);console.log(`同一个 Wi‑Fi 的手机：http://${lan}:${port}/`);}else if(values.lan)console.log('没找到家里网络的地址，手机暂时打不开。');
}
module.exports={openLab,follow};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
