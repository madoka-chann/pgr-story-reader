import "@/lib/translated";
import { createRoot, type Root } from "react-dom/client";
import Reader from "./Reader";
import { readerTip } from "../readerTip";
import { titleOf } from "@/lib/tongue";
import { resumePins, shelf } from "@/lib/storyProgress";
import type { Reading, Theater } from "./model";
import { openDesk } from "./BookmarkDesk";
import { About } from "./About";
import { Language } from "./Language";
import { openInstall, addWhy, canAdd, canAsk } from "../TurnTour";
import "./reset.css";
import "../reader.css";
import "../stage.css";
import "../novel.css";
import "../native.css";
import "../client44.css";
import "../illustrated44.css";
import "./library.css";
import "./options.css";
import "./feedback.css";
import "../chapter-ending.css";
import "../ending-looks.css";
import "../story-memory.css";
import "../line-marks.css";
import "../line-voice.css";
import "../book-look.css";
import "../choice-answers.css";
import "../story-review.css";
import "../reading-extras.css";
import "./language.css";

const host=document.getElementById("story-reader")!;
let mounted:Root|undefined;
host.classList.add("story-reader");
host.setAttribute("role","region");
host.setAttribute("aria-labelledby","name-section");
// 目录里的“书签”和阅读时抽屉里的是同一页。
const tools=window.ReaderTools;
if(tools){
  const open=tools.open;
  tools.open=(kind,ctx)=>kind==="favorites"?openDesk(ctx,backup=>open(kind,backup)):open(kind,ctx);
}
window.PGRReader={
  resume(book,movie){
    if(book!=="pgr-1044")return;
    return resumePins(shelf("pins")).get(movie.toLowerCase());
  },
  render(ctx:Reading,stage:Theater){
    host.hidden=false;
    document.getElementById("name-section")!.textContent=titleOf(ctx.chapter);
    const root=mounted??=createRoot(host);
    root.render(<Reader ctx={ctx} stage={stage}/>);
    readerTip();
  },
  about(box){
    const root=createRoot(box);root.render(<About/>);
    return ()=>root.unmount();
  },
  language(box,from){
    const root=createRoot(box);root.render(<Language ctx={from}/>);
    return ()=>root.unmount();
  },
  canAdd,
  canAsk,
  addWhy,
  openInstall,
  close(){
    mounted?.unmount();mounted=undefined;
    host.hidden=true;
  },
};
