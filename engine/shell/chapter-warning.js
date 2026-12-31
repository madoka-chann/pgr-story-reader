(() => {
  'use strict';
  const key='pgr:directory:skip-prerequisites';
  let fallback=false;
  function muted(){
    try {return sessionStorage.getItem(key)==='1';} catch {return fallback;}
  }
  function mute(value){
    fallback=value;
    try {if(value)sessionStorage.setItem(key,'1');else sessionStorage.removeItem(key);} catch {}
  }
  function el(tag,cls,text){
    const item=document.createElement(tag);
    if(cls)item.className=cls;
    if(text!=null)item.textContent=text;
    return item;
  }
  function button(cls,text,run){
    const item=el('button',cls,text);item.type='button';item.onclick=run;return item;
  }
  function open({shell,missing,selected,books,stats,title,asset,lang,go,role}){
    const dialog=el('dialog','gd-warning');
    dialog.setAttribute('aria-labelledby','gd-warning-title');
    dialog.setAttribute('aria-describedby','gd-warning-description');
    const close=(run)=>{dialog.close();dialog.remove();if(run)run();};
    const body=el('div','gd-warning-body');
    const heading=el('h2','','提示');heading.id='gd-warning-title';heading.tabIndex=-1;
    const x=PGRUI.iconButton('x','关闭前置章节提示',()=>close(),{cls:'gd-warning-close'});
    const description=el('p','','先阅读以下章节有助于理解「'+title(books.get(selected.book),lang)+'」。可以先读推荐章节，也可以继续打开原章节。');
    description.id='gd-warning-description';
    const list=el('div','gd-warning-cards');
    const data=window.PGRPlotExhibitionData;
    for(const card of missing){
      const book=books.get(card.book);
      const section=el('div','gd-warning-card');
      const b=button('gd-warning-chapter','',()=>close(()=>go(card)));
      b.dataset.preChapter=String(card.id);
      const art=el('img');art.alt='';art.src=asset(card.art);
      const count=stats(book);
      const progress=el('span','gd-warning-progress',count.ended+' / '+count.total+' 节读至末尾');
      b.append(art,progress,el('strong','',title(book,lang)+'　›'));
      section.append(b);
      const ids=data?.preCast?.[card.id]||[];
      const cast=ids.map(id=>data.characters[id]).filter(Boolean);
      if(cast.length && role){
        const castLabel=el('span','gd-warning-cast-title','关联角色');
        const heads=el('div','gd-warning-cast');
        for(const char of cast){
          const label=[char.name,char.trade].filter(Boolean).join(' · ');
          const link=button('gd-warning-person','',()=>close(()=>role(char.id)));
          link.setAttribute('aria-label',label);link.title=label;
          if(char.head){const head=el('img');head.src=asset(char.head);head.alt='';link.append(head);}
          else link.textContent=label;
          heads.append(link);
        }
        section.append(castLabel,heads);
      }
      list.append(section);
    }
    const actions=el('div','gd-warning-actions');
    // The checkbox carries the name; the text beside it toggles it as a <label> would.
    const label=el('div','gd-warning-mute'),caption=el('span','','本标签页不再提示');caption.setAttribute('aria-hidden','true');
    const check=PGRUI.checkbox(muted(),v=>mute(v),{attrs:{label:'本标签页不再提示'}});
    label.append(check,caption);label.onclick=e=>{if(!check.contains(e.target))check.click();};
    const proceed=PGRUI.button('继续打开',()=>close(()=>go(selected)),{variant:'default',size:'lg',cls:'gd-warning-continue'});
    actions.append(label,proceed);body.append(heading,x,description,list,actions);dialog.append(body);shell.append(dialog);
    dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}});
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
    dialog.showModal();heading.focus();
  }
  window.PGRChapterWarning={open,muted,mute};
})();

