// 台词在客户端里的原始写法：彩字、大小、斜体、虚线词条。剧情包里的台词只留了注音和下划线这几样，
// 官方样式的回顾要用全套，所以从本机的客户端解包里现取。文件不进 Git；没有时照包里的台词显示。
'use strict';
const fsp=require('node:fs').promises;
const {privatePath}=require('./private-path.cjs');
const path=require('node:path');
const beside=process.env.PGR_LIFE_TREE_ASSETS||privatePath('client-update/life-tree-assets');
const root=process.env.PGR_CLIENT_STORIES||path.join(beside,'..');
const PLACES=['client-drama-normalized','client-legacy-normalized'];
// 词条说明取自客户端 MovieKeyword 表。
const words=process.env.PGR_STORY_KEYWORDS||privatePath('review/keywords.json');
const MARK=/<(?:color|size|b|i|u|ud|s|o|link|phonetic)(?:=[^<>]*)?>/i;
const read=file=>fsp.readFile(file,'utf8').then(JSON.parse,error=>{if(error.code==='ENOENT')return null;throw error;});

function openRichLines(){
  const cache=new Map();
  let terms;
  async function load(movie){
    let story;
    for(const place of PLACES)if((story=await read(path.join(root,place,'stories',movie+'.json'))))break;
    if(!story)return null;
    const lines={},used={};
    for(const node of story.nodes??[]){
      const marked=Object.values(node.params??{}).filter(value=>typeof value==='string'&&MARK.test(value));
      if(marked.length)lines['a'+node.actionId]=marked;
    }
    const ids=new Set(JSON.stringify(lines).match(/<link=\d+/g)?.map(tag=>Number(tag.slice(6))));
    if(ids.size)for(const term of await (terms??=read(words))??[])if(ids.has(term.Id))used[term.Id]=[term.KuroTerm,term.Interpretation];
    return Buffer.from(JSON.stringify({lines,words:used}));
  }
  return {read(movie){
    if(!cache.has(movie)){
      if(cache.size>200)cache.clear();
      cache.set(movie,load(movie).catch(error=>{cache.delete(movie);throw error;}));
    }
    return cache.get(movie);
  }};
}
module.exports={openRichLines};
