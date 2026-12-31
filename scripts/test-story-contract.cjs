// What the service and the directory promise about the locked story package. Needs the release, but no browser.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {once}=require("node:events");
const {gunzipSync,gzipSync}=require("node:zlib");
const {openRelease}=require("./site-server.cjs");
const {resolveRelease}=require("./release.cjs");
const {buildReader}=require("./assemble.cjs");
const {openDramaStage}=require("./drama-stage.cjs");

const REGIONS=["升格","感染","漩涡","灾诞","命途","未央","闭环","祈旅","归航","洄洋"];

async function service(release,site){
  const server=release.server().listen(0,"127.0.0.1");await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  try{
    // Chapter, section and action IDs reach the reader exactly as the package has them. Bookmarks and links depend on it.
    const routes=JSON.parse(fs.readFileSync(path.join(site,"../routes.json"),"utf8"));
    const packed=JSON.parse(fs.readFileSync(path.join(site,routes["catalog.js"]),"utf8").trim().slice("window.PGRCatalog=".length).replace(/;$/,""));
    const catalog=await fetch(base+"/api/v1/catalog").then(r=>r.json());
    assert.deepEqual(catalog,packed);
    const staged=await openDramaStage();
    for(const id of ["ZX07125EA",packed.books.at(-1).chapters.at(-1).movie,...Object.keys(staged.scenes)]){
      const text=fs.readFileSync(path.join(site,"scenes",id+".js"),"latin1"),start=text.indexOf('","')+3;
      const scene=JSON.parse(gunzipSync(Buffer.from(text.slice(start,text.lastIndexOf('")')),"base64")));
      const served=await fetch(base+"/api/v1/movies/"+id).then(r=>r.json());
      // A restaged section has more actions, but the same lines and options: bookmarks and choices are kept by them.
      if(!Object.hasOwn(staged.scenes,id)){assert.deepEqual(served,scene,id);continue;}
      const kept=lines=>lines.map(line=>({...line,choices:line.choices?.map(({target,...choice})=>choice)}));
      assert.deepEqual(kept(served.lines),kept(scene.lines),id);
      const actions=new Set(served.nodes.map(node=>node.id));
      for(const line of served.lines)for(const {target} of line.choices??[])assert(actions.has(target),id+" option leads to "+target);
    }
    // One policy on every kind of answer: nothing from another origin, no evaluated code.
    for(const [url,status] of [["/",200],["/api/v1/catalog",200],["/api/v1/lifetree-assets/none.glb",404],["/movie/none",404]]){
      const answer=await fetch(base+url);assert.equal(answer.status,status,url);
      const policy=answer.headers.get("content-security-policy")||"";
      assert.match(policy,/default-src 'self'/,url);assert.match(policy,/frame-ancestors 'none'/,url);
      assert.doesNotMatch(policy,/unsafe-eval|https?:|\*/,url);
      assert.equal(answer.headers.get("x-content-type-options"),"nosniff",url);
    }
    // The service only reads.
    for(const method of ["POST","PUT","DELETE"])assert.equal((await fetch(base+"/api/v1/catalog",{method})).status,405,method);
    // The renderer loads with the directory, not with the page, and stays small enough for a phone.
    const page=await fetch(base+"/").then(r=>r.text()),names=[...page.matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
    const texts=await Promise.all(names.map(name=>fetch(base+"/"+name).then(r=>r.text())));
    const later=[...new Set(texts.join("").match(/pgr\/app-[a-f0-9]{24}\.js/g))].filter(name=>!names.includes(name));
    const bodies=await Promise.all(later.map(async name=>Buffer.from(await fetch(base+"/"+name).then(r=>r.arrayBuffer()))));
    const stage=bodies.filter(body=>body.includes("WebGLRenderer"));
    assert.equal(stage.length,1,"the renderer is a module of its own");
    assert(!texts.some(text=>text.includes("WebGLRenderer")),"the page starts without the renderer");
    const zip=gzipSync(stage[0]).length;assert(zip<220*1024,"renderer is "+zip+" bytes compressed");
    return catalog.books;
  }finally{server.close();server.closeAllConnections()}
}

async function directory(books){
  const {LIFE_TREE_REGIONS,buildLifeTreeModel}=await import("../engine/runtime/life-tree-data.mjs");
  const {readingBooks,sectionAcross,sectionAfterAttached,sectionInPrologue,passageBooks}=await import("../engine/runtime/reading-order.mjs");
  assert.deepEqual(LIFE_TREE_REGIONS.map(r=>r.name),REGIONS);
  assert.deepEqual(LIFE_TREE_REGIONS.map(r=>r.cycle),[1,1,1,1,1,1,1,2,2,2]);
  const {allNodes,extras}=buildLifeTreeModel(books,()=>({read:0,percent:0,total:1}));
  assert.deepEqual([1,2].map(cycle=>allNodes.filter(n=>n.cycle===cycle).length),[111,43]);
  assert.deepEqual(allNodes.map(n=>n.globalOrder),allNodes.map((_,i)=>i+1),"one place each");
  assert.equal(new Set([...allNodes,...extras].map(n=>n.id)).size,allNodes.length+extras.length);
  const main=allNodes.filter(n=>n.isMain).map(n=>Number(n.code));
  assert.deepEqual(main,[...main].sort((a,b)=>a-b),"main chapters in order");
  const held=new Set([...allNodes,...extras].flatMap(n=>[...n.bookIds,...n.attached.map(a=>a.book.id)]));
  assert.deepEqual(books.filter(b=>!held.has(b.id)).map(b=>b.id),[],"books out of reach");
  // PGRText.name() in site-text.js counts the scripts without a home by their titles, the directory by what is left over.
  assert.deepEqual(extras.filter(n=>n.regionId==="canpian").map(n=>n.note),books.filter(b=>/^[\dA-Z]+ — [\dA-Z]+$|^未编目剧本/.test(b.title)).map(b=>b.title),"the same numbers everywhere");

  // From the last section of a chapter into the next one of the order, and back. Other books keep their neighbours.
  const order=readingBooks(books),byId=new Map(books.map(b=>[b.id,b]));
  for(let i=1;i<order.length;i++){
    const a=byId.get(order[i-1]),b=byId.get(order[i]);
    assert.deepEqual(sectionAcross(books,order,a,a.chapters.at(-1),1),[b.id,b.chapters[0].id]);
    assert.deepEqual(sectionAcross(books,order,b,b.chapters[0],-1),[a.id,a.chapters.at(-1).id]);
  }
  const last=byId.get(order.at(-1)),outside=books.find(b=>b.chapters.length&&!order.includes(b.id));
  assert.equal(sectionAcross(books,order,last,last.chapters.at(-1),1),null);
  assert.equal(sectionAcross(books,order,outside,outside.chapters.at(-1),1),undefined);
  // The prologue runs through both of its books and on into chapter 1, forth and back.
  const told=[["pgr-1000","100001-ZX00000BA"]],section=(book,id)=>byId.get(book).chapters.find(c=>c.id===id);
  for(let next;(next=sectionInPrologue(books,byId.get(told.at(-1)[0]),section(...told.at(-1)),1));)told.push(next);
  assert.deepEqual(told.map(([,id])=>id.split("-")[1]),["ZX00000BA","MC00000BA","ZX00001BA","ZX00002BA","ZX00003BA","ZX00003CG","ZX00003EA"]);
  assert.deepEqual(told.at(-1),["pgr-1000",byId.get("pgr-1000").chapters.at(-1).id],"its last section leads on through the order");
  assert(byId.get("pgr-1000").chapters.concat(byId.get("stg-229").chapters).every(c=>told.some(([,id])=>id===c.id)),"nothing of it is left out");
  told.forEach(([book,id],i)=>assert.deepEqual(sectionInPrologue(books,byId.get(book),section(book,id),-1),told[i-1]));
  // A story hung on a chapter leads on to the chapter after it.
  assert.equal(sectionAfterAttached(books,order,byId.get("stg-230"))[0],order[1]);
  for(const n of allNodes)for(const {book} of n.attached){
    const after=order[order.indexOf(n.bookIds.at(-1))+1];
    assert.deepEqual(sectionAfterAttached(books,order,book),after&&[after,byId.get(after).chapters[0].id],book.id);
  }
  const turns=passageBooks(books);
  assert(turns.has(allNodes.find(n=>n.code==="33").bookId),"time turns back after chapter 33");
  return allNodes.length+extras.length;
}

(async()=>{
  const release=resolveRelease();
  const books=await service(await openRelease(release,await buildReader()),path.join(release,"site"));
  console.log("PASS "+books.length+" books with their own IDs, read-only service, one policy, "+await directory(books)+" chapters in order");
})().catch(error=>{console.error(error);process.exitCode=1});
