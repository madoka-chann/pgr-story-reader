// 没有正式素材时用的示例包：把 engine/shell 里的网站外壳、sample/ 里自己写的剧情，拼成和正式素材包同样结构的一份，放在 dist/sample。
// 外壳的先后顺序在 engine/shell/order.json：字符串是一个文件，列表是合成一个文件的几段，@ 开头的是数据。
"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{gzipSync}=require("node:zlib");
const root=path.resolve(__dirname,".."),shell=path.join(root,"engine/shell");
const sha=body=>createHash("sha256").update(body).digest("hex");
const text=file=>fs.readFileSync(file,"utf8").replace(/\r\n/g,"\n");
const assign=(name,value)=>"window."+name+"="+JSON.stringify(value)+";";

/** 把 sample/story.cjs 的一串步骤写成阅读器认的一节。 */
function scene({id,steps},roles){
  const nodes=[],lines=[],marks=new Map(),jumps=[],byName=new Map(Object.entries(roles).map(([role,{name}])=>[name,role])),slots=new Map();
  const add=(type,params,more={})=>{const node={id:nodes.length+1,actionId:nodes.length+1,type,params,next:nodes.length+2,...more};nodes.push(node);return node;};
  for(const step of steps){
    if(step.mark){marks.set(step.mark,nodes.length+1);continue;}
    if(step.bg)add(101,{1:"sample/"+step.bg+".png"});
    else if(step.music)add(401,{1:"1",2:step.music});
    else if(step.show){slots.set(step.show[1],step.show[0]);add(201,{1:String(step.show[0]),2:step.show[1],4:step.show[0]===1?"-420":"420",5:"0",6:"0"});}
    else if(step.hide)add(202,Object.fromEntries(step.hide.map((slot,i)=>[i+1,String(slot)])));
    else if(step.say){
      const [speaker,words]=step.say,slot=slots.get(byName.get(speaker));
      const node=add(301,{1:"1",...speaker&&{2:speaker},3:words,...slot&&{4:String(slot)},...step.voice&&{18:step.voice}},{line:lines.length});
      lines.push({id:"a"+node.actionId,text:{zh:words},...speaker&&{speaker,speakers:{zh:speaker}}});
    }else if(step.ask){
      const node=add(302,{},{delayKey:null,line:lines.length}),line={id:"a"+node.actionId,text:{zh:""},choices:[]};
      step.ask.forEach(([label,to],i)=>{
        const choice={id:String(i+1),label:{zh:label}};line.choices.push(choice);
        jumps.push([to,target=>{node.params[2+i*2]=label;node.params[3+i*2]=String(target);choice.actionId=String(target);choice.target=target;}]);
      });
      lines.push(line);
    }else if(step.go){const last=nodes.at(-1);jumps.push([step.go,target=>{last.next=target;}]);}
    else if(step.end)Object.assign(nodes.at(-1),{next:null,isEnd:1});
    else throw Error(id+" 有一步看不懂："+JSON.stringify(step));
  }
  for(const [mark,set] of jumps){if(!marks.has(mark))throw Error(id+" 没有这个 mark："+mark);set(marks.get(mark));}
  return {id,format:1,languages:["zh"],entry:1,nodes,lines,sources:{zh:"sample/story.cjs"}};
}

function files(){
  const media=require("../sample/media.cjs"),data=require("../sample/data.cjs"),{book,sections,roles}=require("../sample/story.cjs");
  const out=new Map(),scenes=sections.map(section=>scene(section,roles));
  const put=(name,body)=>{out.set(name,Buffer.from(body));return name;};
  const named=(folder,ext,body)=>put(folder+"app-"+sha(body).slice(0,24)+ext,body);
  const pack=(key,name,value)=>put(name,`PGRLocal.register(${JSON.stringify(key)},"${gzipSync(JSON.stringify(value)).toString("base64")}");\n`);
  for(const one of scenes)pack("s/"+one.id,"scenes/"+one.id+".js",one);

  // 图片和声音
  const art={schema:1,stats:{},roles:{},assets:{}};
  const picture=(name,body,w,h,alpha)=>{const digest=sha(body).slice(0,24),file="media/"+digest.slice(0,2)+"/"+digest+".png";put("art/"+file,body);art.assets[name]={file,w,h,alpha,bytes:body.length};return "art/"+file;};
  for(const name of ["harbor","pier","tower"])picture("sample/"+name+".png",media.background(name),960,540,false);
  put("pgr/game-directory-art/sample-cover.png",media.background("harbor"));
  // 登记了但不放文件：看缺图时的占位。
  art.assets["sample/missing.png"]={file:"media/00/"+"0".repeat(24)+".png",w:960,h:540,alpha:false,bytes:0};
  for(const [id,{name,color}] of Object.entries(roles)){const body="sample/role-"+id+".png";picture(body,media.figure(color),1000,1080,true);art.roles[id]={name,body,faceX:0,faceY:0,faces:{}};}
  const logo=picture("sample/logo.png",require("./app-icon.cjs").appIcon(96),96,96,false);
  const sound=body=>put("audio/"+sha(body).slice(0,24)+".wav",body);
  const audio={version:2,source:"sample/media.cjs",cues:{1:{file:sound(media.music()),kind:"music",ms:16000}},
    voices:{900101:{file:sound(media.voice(210)),kind:"voice",ms:1800},900102:{file:sound(media.voice(240)),kind:"voice",ms:1800}}};

  // 目录、人物和搜索
  const catalog={books:[{...book,author:"示例",languages:["zh"],pgr:true,chapters:sections.map((section,i)=>({id:section.id+"-"+section.id,title:section.title,movie:section.id,count:scenes[i].lines.length,lines:[],languages:["zh"]}))}],
    stats:{scripts:scenes.length,lines:scenes.reduce((n,one)=>n+one.lines.length,0),nodes:scenes.reduce((n,one)=>n+one.nodes.length,0),indexed:scenes.length,groups:[],missing:[],languages:{zh:scenes.length}},
    placementViews:[],search:[{file:"000",ids:scenes.map(one=>one.id)}],dates:[],languageNames:{zh:"简体中文"}};
  const people=Object.values(roles).map(({name})=>[name,{zh:[name]},Object.fromEntries(scenes.flatMap(one=>{const own=one.lines.filter(line=>line.speaker===name);return own.length?[[one.id,[own.length,own[0].id]]]:[];}))]);
  const profiles={roles:Object.fromEntries(Object.entries(roles).map(([id,{name}])=>["r"+id,{name,appear:scenes.flatMap(one=>{const own=one.lines.find(line=>line.speaker===name);return own?[[one.id,own.id]]:[];})}])),records:{}};
  pack("q/000","search/000.js",scenes.map(one=>[one.id,one.lines.map(line=>[line.id,[line.speaker,line.text.zh].filter(Boolean).join("　")])]));
  pack("ls/index","library-search/index.js",{v:2,groups:[["b000",scenes.map(one=>one.id)]],languages:{zh:{readableScripts:scenes.length,text:0,options:0}},people:people.length});
  pack("ls/people","library-search/people.js",people);
  pack("ls/b000","library-search/b000.js",scenes.map(one=>[one.id,one.lines.map(line=>[line.id,line.speakers??{},[line.text,...(line.choices??[]).map(choice=>choice.label)],line.choices?302:301])]));
  pack("ci/index","library-search/characters/index.js",{version:1,size:32,actors:people.map(([name])=>name),scenes:scenes.map(one=>one.id)});

  // 外壳
  const body={"@catalog":assign("PGRCatalog",catalog),"@art":assign("PGRArt",art),"@audio":assign("PGRAudio",audio),"@PGRProfiles":assign("PGRProfiles",profiles)};
  const own=new Set(require("../engine/modules.json"));
  const part=name=>{
    if(data[name])return assign(...data[name]);
    // 这些会由 scripts/assemble.cjs 换成 engine/runtime 里的同名文件，这里只占位置。performance.js 要带一行它的参数。
    if(own.has(name))return name==="performance.js"?'  const {ui,opening,emitters,chapterEffects,theme}={"ui":{},"opening":{},"emitters":{},"chapterEffects":{},"theme":{}};':"/* engine/runtime */";
    return text(path.join(shell,name)).trimEnd();
  };
  const compose=(entry,ext)=>{
    if(Array.isArray(entry))return named("pgr/",ext,entry.map((name,i)=>"/* pgr/"+name+" */\n"+part(name)+(ext===".js"&&i+1<entry.length?"\n;\n":"\n")).join(""));
    if(entry==="@reader")return named("",ext,ext===".js"?'window.PGRReaderVoices={"format":2,"chapters":{}};\n':".story-reader{}\n");
    if(entry==="@wave")return named("pgr/",ext,"/* The original UiDrama Wave particle program follows actual dialogue audio playback. */\n");
    if(entry[0]==="@")return named(entry==="@art"?"art/":"",ext,(body[entry]??assign(...data[entry]))+"\n");
    return named(entry==="video-placement.js"?"pgr/":"",ext,text(entry==="reading-shell.js"?path.join(root,"engine/runtime",entry):path.join(shell,entry)));
  };
  const order=JSON.parse(text(path.join(shell,"order.json"))),place=new Map();
  const list=(kind,ext)=>order[kind].map(entry=>{const name=compose(entry,ext);if(typeof entry==="string")place.set(entry,name);return name;});
  const styles=list("styles",".css"),scripts=list("scripts",".js");
  const directory=named("pgr/",".js",data.directory.map(row=>assign(...row)).join("\n")+"\n");
  put("pgr/stage-effects-timeline.js",text(path.join(shell,"stage-effects-timeline.js")));
  put("index.html",`<!doctype html>\n<html lang="zh-CN" data-visitor="true" data-directory-src="${directory}">\n<head>\n<script type="application/json" id="published-library">{"edition":"-sample"}</script>\n`+
    styles.map(name=>`<link rel="stylesheet" href="${name}">`).join("\n")+"\n"+scripts.map(name=>`<script defer src="${name}"></script>`).join("\n")+`\n</head>\n<body><img src="${logo}" alt=""></body>\n</html>\n`);
  return {out,routes:{"catalog.js":place.get("@catalog"),"art/reader-art.js":place.get("@art"),"audio-manifest.js":place.get("@audio"),"pgr/story-special-data.js":place.get("@PGRStorySpecialData")}};
}

/** 做好示例包，回它的文件夹。内容没变就用上次那份。 */
function buildSample(home=path.join(root,"dist/sample")){
  const {out,routes}=files(),manifest=JSON.stringify(Object.fromEntries([...out].map(([name,body])=>[name,sha(body)]).sort()));
  const folder=path.join(home,sha(manifest+JSON.stringify(routes)).slice(0,16));
  if(fs.existsSync(path.join(folder,"sha256.json")))return folder;
  for(const [name,body] of out){const file=path.join(folder,"site",name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);}
  fs.writeFileSync(path.join(folder,"routes.json"),JSON.stringify(routes));
  // 最后才写清单：中途断掉的那份没有它，下次会重做。
  fs.writeFileSync(path.join(folder,"sha256.json"),manifest);
  return folder;
}
module.exports={buildSample,scene};
if(require.main===module)console.log(buildSample());
