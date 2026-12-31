// The words of the interface in the other languages, all in engine/i18n: Chinese text → {tw,ja,ko,en}.
//   interface.json   the texts of this site, translated here
//   names.json       short names out of the game's tables. Not in this repository; read from private/text (own-text.cjs)
//   game-words.json  taken from the game itself; wins over both
// `node scripts/interface-words.cjs [file.csv]` writes one table of them all, with where each comes from.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const folder=path.resolve(__dirname,'../engine/i18n');
const {own}=require('./own-text.cjs');
const LANGS=['tw','ja','ko','en'];
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'));
function sources(){
  const {groups,words}=read('game-words.json');
  return {names:own('names.json')?JSON.parse(fs.readFileSync(own('names.json'),'utf8')):{},interface:read('interface.json'),official:{...groups,...words}};
}
function tables(){
  const all=Object.assign({},...Object.values(sources()));
  return Object.fromEntries(LANGS.map(lang=>[lang,Object.fromEntries(Object.entries(all).map(([zh,row])=>[zh,row[lang]]))]));
}
module.exports={tables,sources,LANGS,folder};
if(require.main===module){
  const from={official:'官方',interface:'自译 · 界面',names:'自译 · 游戏里的短名字'},all=sources(),seen=new Set();
  const cell=text=>'"'+String(text??'').replace(/"/g,'""')+'"',rows=[['来源','简体中文','繁體中文','日本語','한국어','English']];
  for(const kind of ['official','interface','names'])for(const [zh,row] of Object.entries(all[kind])){
    if(seen.has(zh))continue;seen.add(zh);rows.push([from[kind],zh,...LANGS.map(lang=>row[lang])]);
  }
  const out=path.resolve(process.argv[2]||'reports/界面译文表.csv');
  fs.mkdirSync(path.dirname(out),{recursive:true});
  // The mark in front makes Excel read it as UTF-8.
  fs.writeFileSync(out,'\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n'));
  console.log(rows.length-1,'→',out);
}
