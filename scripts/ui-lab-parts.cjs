// 样片的组件专区，服务这一半：读 src/components/ui 里的新组件，查说明齐不齐、数值有没有写死，记下用户点的“用它”“不要”。
// 一个组件三个文件：名字.ts（结构）、名字.css（样子，最外面那层的 class 是 ui-名字）、名字.json（说明）。写法见 DESIGN.md。
// 用户点的记在 docs/ui-lab-parts/名字.txt，一个组件一个文件，进 Git。这里只写文件，不提交：由做这个组件的会话和组件一起提交。
const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url'),{faultsOf}=require('./ui-rules.cjs');
const ID=/^[a-z][a-z\d-]{0,16}$/,SAY={yes:'用它',no:'不要'},BASE=new Set(['base','draw']),text=(value,most=300)=>typeof value==='string'?value.trim().slice(0,most):'';

function openParts({dir,said,runtime}){
  let list=[],tokens=null;
  const open=file=>fs.readFile(file,'utf8').then(body=>body.replaceAll('\r\n','\n'),error=>{if(error.code==='ENOENT')return null;throw error;});
  async function one(id){
    const [about,css,code,word]=await Promise.all([open(path.join(dir,id+'.json')),open(path.join(dir,id+'.css')),open(path.join(dir,id+'.ts')),said?open(path.join(said,id+'.txt')):null]),faults=[];let own={};
    if(!ID.test(id))faults.push('文件名只用小写英文字母、数字和短横线，最多 17 个字');
    if(about===null)faults.push(`还没有说明（${id}.json）`);else try{own=JSON.parse(about);if(!own||typeof own!=='object')throw Error();}catch{own={};faults.push(`说明写错了，读不出来（${id}.json）`);}
    if(about!==null){
      if(!/^[A-Z][A-Za-z ]* \p{Script=Han}/u.test(text(own.name)))faults.push('说明里的名字要英文通用名在前、中文在后，比如“Rating 评分”');
      for(const [field,what] of [['when','什么时候用'],['why','已有的为什么不够用'],['phone','手机上有没有单独的数值']])if(!text(own[field]))faults.push(`说明里没写${what}（${field}）`);
      if(!own.states||typeof own.states!=='object'||!Object.hasOwn(own.states,'平常'))faults.push('说明里没写有哪些状态，至少要有“平常”（states）');
    }
    if(code===null)faults.push(`还没有结构（${id}.ts）`);else{if(!new RegExp(`(?<![\\w-])ui-${id}(?![\\w-])`).test(code))faults.push(`最外面那层要有 ui-${id} 这个 class，不然认不出来`);if(/#[\da-f]{6}\b|\brgba?\(/i.test(code))faults.push(`颜色写在了程序里，调不了（${id}.ts）`);}
    if(css===null)faults.push(`还没有样式（${id}.css）`);else faults.push(...faultsOf(css,tokens).map(fault=>fault.say));
    const say=Object.entries(SAY).find(([,name])=>word?.split('\n')[0].trim()===name)?.[0]??'';
    return {id,name:text(own.name,60)||id,when:text(own.when),why:text(own.why),phone:text(own.phone),states:Object.entries(own.states&&typeof own.states==='object'?own.states:{}).slice(0,12).map(([name,props])=>[name.slice(0,20),props&&typeof props==='object'?props:{}]),faults:faults.slice(0,12),say,v:createHash('sha256').update([about,css,code,await open(path.join(dir,'base.ts'))].join('\0')).digest('hex').slice(0,10)};
  }
  const read=async()=>{
    tokens??=new Set(Object.keys((await import(pathToFileURL(path.join(runtime,'ui-lab-tokens.mjs')).href)).TOKENS));
    const names=await fs.readdir(dir).catch(error=>{if(error.code==='ENOENT')return [];throw error;}),ids=[...new Set(names.filter(name=>/\.(ts|css|json)$/.test(name)).map(name=>name.replace(/\.\w+$/,'')))].filter(id=>!BASE.has(id)).sort();
    list=await Promise.all(ids.map(one));return list;
  };
  return {
    read,list:()=>list,keeps:Boolean(said),
    /** 用户点了“用它”“不要”，或撤销。没补齐的不能用。返回还差什么。 */
    async say({id,say}){
      if(!said||say!==''&&!Object.hasOwn(SAY,say??''))return null;const part=(await read()).find(part=>part.id===id);if(!part||!ID.test(id))return null;
      if(say==='yes'&&part.faults.length)return {faults:part.faults};const file=path.join(said,id+'.txt');
      if(!say)await fs.rm(file,{force:true});else{await fs.mkdir(said,{recursive:true});await fs.writeFile(file,`${SAY[say]}\n${part.name}\n${new Date().toLocaleString('sv')}\n`);}
      await read();return {faults:[]};
    },
    /** 给专区画出来用的程序和样式。 */
    async file(name){
      const [,id,kind]=/^([a-z][a-z\d-]*)\.(js|css)$/.exec(name)??[];if(!id||BASE.has(id))return null;if(kind==='css')return open(path.join(dir,id+'.css'));
      const {outputFiles}=await require('esbuild').build({stdin:{contents:`export {make} from './base'; export {default} from './${id}';`,resolveDir:dir,loader:'ts'},bundle:true,format:'esm',platform:'browser',target:'es2022',write:false,logLevel:'silent'});return outputFiles[0].text;
    },
  };
}
module.exports={openParts};
