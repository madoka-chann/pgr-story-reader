// Reading progress lives in the page's localStorage. Both clients save and restore the whole store as one JSON file.
'use strict';
const FORMAT='pgr-story-progress';

const collect='JSON.stringify(Object.fromEntries(Object.entries(localStorage)))';
function pack(items,savedAt=new Date().toISOString()){
  return JSON.stringify({format:FORMAT,version:1,savedAt,items});
}
function unpack(text){
  let data;
  try{data=JSON.parse(text)}catch{throw Error('这不是进度文件')}
  if(data?.format!==FORMAT||data.version!==1||!data.items||typeof data.items!=='object'||Array.isArray(data.items)||
    !Object.values(data.items).every(value=>typeof value==='string'))throw Error('这不是进度文件');
  return data;
}
// Keys missing from the file stay as they are. Run it on a blank page: an open reader writes its own position on leaving.
const restore=items=>`(()=>{for(const [key,value] of Object.entries(${JSON.stringify(items)}))localStorage.setItem(key,value);return localStorage.length})()`;
module.exports={FORMAT,collect,pack,unpack,restore};
