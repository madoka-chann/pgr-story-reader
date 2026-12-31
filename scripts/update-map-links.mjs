// 世界地图更新后重新核对两边：node scripts/update-map-links.mjs
// 从已上线的地图读公开的地点、人物和事件表，写成 engine/runtime/world-map-places.json。只留编号和名字，不带原文。
import fs from 'node:fs';

const HOME = 'https://gray-raven-fan-club.github.io/pgr-story-map/data/', FILE = new URL('../engine/runtime/world-map-places.json', import.meta.url);
const read = async name => {
  const reply = await fetch(`${HOME}${name}.json`);
  if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
  return reply.json();
};
const [earth, other, { people }, { events }] = await Promise.all(['earth', 'other', 'people', 'story'].map(read));
const sections = {}, places = [...earth, ...other], ids = new Set(places.map(place => place.id));
// 地图给每个地点记了一节出处，按片段编号对，不按名字猜。
for (const { id, name, cite } of places) if (cite?.movie) (sections[cite.movie.toUpperCase()] ||= []).push([id, name]);
// 地图按名字找人。左边是这边可能用的叫法，右边是地图用的名字。
const called = Object.fromEntries([...people.flatMap(person => person.aka.map(name => [name, person.name])), ...people.map(person => [person.name, person.name])]);
const sorted = object => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a < b ? -1 : 1));
const lines = object => Object.entries(sorted(object)).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n');
const known = events.filter(event => event.places.some(id => ids.has(id))).map(event => event.id).sort();
fs.writeFileSync(FILE, `{\n  "sections": {\n${lines(sections)}\n  },\n  "people": {\n${lines(called)}\n  },\n  "events": ${JSON.stringify(known)}\n}\n`);
console.log(`${Object.keys(sections).length} 节写到 ${Object.values(sections).flat().length} 个地点，${people.length} 个人，${known.length} 件事`);
