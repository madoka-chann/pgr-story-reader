(() => {
  'use strict';
  const tags={zh:'zh-Hans',tw:'zh-Hant',en:'en',ja:'ja',ko:'ko'};
  const names={zh:'简中',tw:'繁中',en:'英文',ja:'日文',ko:'韩文'};
  function span(cls,text){
    const node=document.createElement('span');
    node.className=cls;
    if(text)node.textContent=text;
    return node;
  }
  function block(items,requested){
    if(!items.length)return null;
    const group=span('gd-description-group');
    for(const item of items){
      const line=span('gd-description-line');
      if(item.label)line.append(span('gd-description-source',item.label+'　'));
      if(item.lang!==requested)line.append(span('gd-description-language',names[item.lang]+'　'));
      const copy=span('gd-description-text',item.text);
      copy.lang=tags[item.lang]||item.lang;
      line.append(copy);group.append(line);
    }
    return group;
  }
  function distinct(rows,labels){
    const items=new Map();
    rows.forEach((row,i)=>{
      if(!row?.text)return;
      const key=JSON.stringify([row.lang,row.text]);
      if(!items.has(key))items.set(key,{...row,label:labels[i]});
    });
    const entries=Array.from(items.values());
    if(entries.length===1 && rows.every(row=>row?.text))entries[0].label=null;
    return entries;
  }
  async function show(host,{book,sections,lang,stages}){
    const group=span('gd-descriptions');
    host.append(group);
    const source=window.PGRArchiveDescriptions;
    // The story recap, unlabelled. The stage's own description mostly repeats it, so that one only
    // stands in where a stage has no recap.
    let items=distinct(await (source?.getMany(book,sections,lang)||[]),sections.map(ch=>ch.regionalNames?.[lang]||ch.title));
    if(!items.length){
      const briefs=await Promise.all(stages.map(s=>source?.stage?.(s,lang) || (s.desc?{text:s.desc,lang:'zh'}:null)));
      items=distinct(briefs,stages.map(s=>s.name));
    }
    if(!group.isConnected)return;
    const copy=block(items,lang);
    if(copy)group.append(copy);
  }
  // 图文: the recap opens a section, before its first line. It is a note, not a line of the script: no number,
  // no bookmark, no place in the line count. A section split in two (战前 / 战后) shows it on the first part.
  const entry=section=>/^(\d+)-/.exec(section?.id||'')?.[1];
  function firstPart(book,section){
    const list=book?.chapters||[],at=list.indexOf(section),id=entry(section);
    return !id || at<=0 || entry(list[at-1])!==id;
  }
  // The note for what has arrived so far, and whether a language it needs is still on its way.
  function recap(ctx){
    const source=window.PGRArchiveDescriptions;
    const second=ctx.secondLang && ctx.settings?.showTranslation!==false ? ctx.secondLang : null;
    const main=source.peek(ctx.book,ctx.chapter,ctx.lang);
    const other=second ? source.peek(ctx.book,ctx.chapter,second,true) : null;
    const pending=main===undefined || other===undefined;
    if(!main)return {note:null,pending};
    const note=document.createElement('div');
    note.className='pgr-section-recap';note.setAttribute('role','note');note.setAttribute('aria-label','剧情回顾');
    for(const item of [main,other]){
      if(!item || item!==main && (item.lang===main.lang || item.text===main.text))continue;
      const line=document.createElement('p');
      line.textContent=item.text;line.lang=tags[item.lang]||item.lang;
      note.append(line);
    }
    return {note,pending};
  }
  const waiting=new WeakSet();
  function intro(transcript,ctx){
    const source=window.PGRArchiveDescriptions;
    if(!source?.peek || !transcript || ctx?.mode!=='illustrated' || !firstPart(ctx.book,ctx.chapter))return;
    if(transcript.querySelector(':scope > .pgr-section-recap'))return;
    const {note,pending}=recap(ctx);
    if(note)transcript.prepend(note);
    if(!pending || waiting.has(transcript))return;
    // The text of a language arrives once. A reader still at the top gets it then; one further down is left
    // alone (text added above would move the reading position) and gets it with the next repaint, where the
    // note is in place before the text is aligned.
    waiting.add(transcript);
    source.ready([ctx.lang,ctx.secondLang].filter(Boolean)).then(()=>{
      const first=transcript.querySelector(':scope > [data-stage-row]');
      if(!transcript.isConnected || !first || transcript.scrollTop>1)return;
      const late=recap(ctx).note,old=transcript.querySelector(':scope > .pgr-section-recap');
      if(!late)return;
      if(old)old.replaceWith(late);else first.before(late);
    });
  }
  function forBook(book){
    const entries=new Map();
    for(const v of window.PGRStageDirectoryData?.[book.id]?.variants||[])
      for(const s of v.stages)for(const id of s.sections){
        if(!entries.has(id))entries.set(id,[]);
        entries.get(id).push(s);
      }
    return entries;
  }
  window.PGRSectionDescriptions={show,forBook,intro};
})();

