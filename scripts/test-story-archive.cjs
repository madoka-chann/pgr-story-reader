const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const runtime=fs.readFileSync(require.resolve('../engine/runtime/local.js'),'utf8');
const organize=vm.runInNewContext(runtime.slice(runtime.indexOf('const interludes='),runtime.indexOf('async function catalogReady()'))+'\norganizeArchive');
const catalog={books:[{id:'pgr-1045',chapters:[{movie:'ZX07211BA',title:'45-11'}]},
  {id:'native-drama-unplaced',chapters:['HG17101BA','HG17102BA','HG17103BA','HG17104BA','HG17105EA','HG17106BA','ZX07211BB'].map(movie=>({id:movie+'-'+movie,movie}))}]};
const invalid=structuredClone(catalog);
invalid.books[1].chapters.pop();
assert.equal(organize(invalid),false);
assert.equal(organize({books:[]}),false);
assert.ok(organize(catalog));
assert.equal(catalog.books[1].chapters.length,6);
assert.equal(organize(catalog),false);
for(const entry of [...catalog.books[1].chapters,catalog.books[0].chapters[1]]){
  for(const lang of ['tw','ja','en','ko'])assert.ok(require('../engine/i18n/interface.json')[entry.title.replace(/ [1-6]$/," {0}")][lang]);
}
assert.equal(catalog.books[0].chapters[1].id,'ZX07211BB-ZX07211BB');
assert.equal(new Set(catalog.books.flatMap(b=>b.chapters.map(c=>c.movie))).size,8);
console.log('PASS 剧情整理：保留编号、检查新增与缺节');
