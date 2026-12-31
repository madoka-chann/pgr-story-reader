// 一节剧情用得到的素材目录。全站的图片和声音目录合起来压缩后约 1.5 MB，而一节平均只用其中几 KB。
// 挑选规则宁多勿少：剧情数据里出现过的每个值，只要是图片路径、角色编号、声音编号，就带上对应条目，角色带全部表情。
// 页面程序自己点名、剧情数据里没有的声音和背景，从程序文本里找，所以换了点名的写法要跑 test-scene-assets.cjs，它用真实页面逐节核对没有漏。
"use strict";
const lower = value => value.replaceAll("\\","/").trim().toLowerCase();

function table(source,name) {
  const text = source.toString("utf8").trim(), start = "window."+name+"=";
  if (!text.startsWith(start)) throw Error("Unexpected manifest: "+name);
  return JSON.parse(text.slice(start.length).replace(/;$/,""));
}

/** always：不写在剧情数据里、由页面程序直接点名的声音编号、图片路径和说话人名字。extra(id)：页面另外接在这一节后面的内容，例如战斗台词。 */
function openSceneAssets({art:artSource,audio:audioSource,always=[],extra=()=>[]}) {
  const art = table(artSource,"PGRArt"), audio = table(audioSource,"PGRAudio");
  const named = new Map();
  for (const [id,{name}] of Object.entries(art.roles)) {
    if (!name) continue;
    if (!named.has(name)) named.set(name,[]);
    named.get(name).push(id);
  }
  return function pick(scene,id) {
    const result = {art:{assets:{},roles:{}},audio:{cues:{},voices:{}}};
    const take = (from,to,key) => { if (Object.hasOwn(from,key)) to[key] = from[key]; };
    const picture = path => { if (typeof path === "string") take(art.assets,result.art.assets,lower(path)); };
    const seen = new Set(always), speakers = new Set(always);
    (function walk(value) {
      if (value && typeof value === "object") return Object.values(value).forEach(walk);
      if (typeof value === "number") seen.add(String(value));
      else if (typeof value === "string") { seen.add(value.trim()); if (value.includes("|")) value.split("|").forEach(part => seen.add(part.trim())); if (value.length < 40) speakers.add(value); }
    })([scene,extra(id)]);
    for (const value of seen) {
      picture(value);
      take(audio.cues,result.audio.cues,value);
      take(audio.voices,result.audio.voices,value);
      if (!Object.hasOwn(art.roles,value)) continue;
      const role = result.art.roles[value] = art.roles[value];
      picture(role.body);
      Object.values(role.faces ?? {}).forEach(picture);
    }
    // 头像按说话人的名字找，要知道同名的角色一共有几个。这些只留名字。
    for (const name of speakers) for (const id of named.get(name) ?? []) result.art.roles[id] ??= {name};
    return result;
  };
}
module.exports = {openSceneAssets};
