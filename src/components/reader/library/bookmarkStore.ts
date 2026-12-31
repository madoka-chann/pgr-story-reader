import { saveLocation, shelf, type LocationMark } from "@/lib/storyProgress";
import { chapterCode, type Book, type Chapter, type Favorite, type Line, type Reading } from "./model";

// 书签存在两处：现在的归阅读程序存，早先版本留下的在 pgr:story:v1:pins。读者看到的是同一份，
// 加、移除、撤销和打开的规则都写在这里，沉浸式、小说、回顾、书签页和目录都用它。

/** 书签页需要的东西。阅读时就是 Reading，从目录打开时由 BookmarkDesk 拼出来。 */
export type MarkHost=Pick<Reading,"books"|"favorites"|"resumePin"|"setResumePin"|"removePin"|"go"|"notify">&{
  chapter?:Chapter; lines:Line[]; mode?:Reading["mode"];
};

export const partOf=(books:Book[],item:LocationMark)=>{
  const book=books.find(b=>chapterCode(b)===item.chapter);
  return {book,chapter:book?.chapters.find(c=>(c.movie||c.id).toLowerCase()===item.scene.toLowerCase())};
};
export const oldLine=(item:LocationMark)=>item.node!=null?"a"+item.node:undefined;
export const sameLine=(item:Favorite,book:string|undefined,chapter:string|undefined,line:string|undefined)=>
  item.kind==="sentence"&&item.bookId===book&&item.chapterId===chapter&&item.lineId===line;

/** 早先版本留在这一节的书签。 */
export const oldMarks=({book,chapter}:Reading)=>shelf("pins").filter(item=>
  item.chapter===chapterCode(book)&&item.scene.toLowerCase()===(chapter.movie||chapter.id).toLowerCase());

/** 移除早先版本的书签，返回撤销。 */
export function dropOld(items:LocationMark[]){
  const before=shelf("pins");
  for(const item of items)saveLocation("pins",item,true);
  // 每次存入都放在最前，倒着重存一遍，顺序和续读位置就与移除前相同。
  return ()=>{for(const item of before.toReversed())saveLocation("pins",item);};
}

/** 同一句的书签一起移除，“下次从这里读”也随之取消。返回撤销，两样都放回原处。 */
export function removeMarks(ctx:MarkHost,items:Favorite[],old:LocationMark[]){
  const back=items.map(item=>window.PGRHome?.keepBookmark(item));
  if(old.length)back.push(dropOld(old));
  // 空编号不移除任何书签，只借它保存并刷新正文。
  for(const id of items.length?items.map(item=>item.id):[""])ctx.removePin(id);
  return ()=>{for(const restore of back)restore?.();ctx.removePin("");};
}

/** 每节只有一句“下次从这里读”，换一句时原来那句让开，撤销时换回去。 */
export function toggleResume(ctx:MarkHost,item:Favorite,title:string){
  const on=!ctx.resumePin(item);
  const other=on?ctx.favorites().find(f=>f.bookId===item.bookId&&f.chapterId===item.chapterId&&ctx.resumePin(f)):undefined;
  ctx.setResumePin(item);
  window.PGRNotice?.show(on?"下次打开《"+title+"》，从这句开始。":"下次打开《"+title+"》，接着上次读到的地方。",
    {undo(){ctx.setResumePin(other??item);}});
}

/** 去书签那一句。原来读到哪里会被换掉，所以给一条回去的路。 */
export async function openMark(place:{bookId:string;chapterId:string},go:()=>Promise<void>){
  if(!window.PGRHome)return go();
  const trip=await window.PGRHome.visit(place,go);
  if(trip)window.PGRNotice?.show("已到书签这一句。",{more:[trip.inReader?"回到刚才那里":"去上次读到的那句",()=>void trip.back()]});
}

/** 旧书签指向已合并的重复动作时，落到保留的那一句。 */
export async function resolveTarget(chapter:Chapter|undefined,lineId:string|undefined){
  if(!lineId||!chapter?.movie||!window.PGRStoryGraph?.resolveLineId||!window.PGRLocal?.scene)return lineId;
  try{return window.PGRStoryGraph.resolveLineId(await window.PGRLocal.scene(chapter.movie),lineId)??lineId;}
  catch{return lineId;}
}

/** 打开早先版本的书签或最近阅读的一条。 */
export async function openPlace(ctx:MarkHost,item:LocationMark,mark=false){
  const {book,chapter}=partOf(ctx.books,item);
  if(!book||!chapter){ctx.notify("当前版本未收录这一节");return;}
  const go=async()=>ctx.go(book.id,chapter.id,await resolveTarget(chapter,oldLine(item)),
    {decisions:item.decisions,mode:item.read==="novel"?"illustrated":item.read==="immersive"?"theater":ctx.mode});
  await (mark?openMark({bookId:book.id,chapterId:chapter.id},go):go());
}
