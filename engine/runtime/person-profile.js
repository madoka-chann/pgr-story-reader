/* Dossiers are shared by reader names, scene portraits and character search. */
(() => {
  'use strict';
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const action=(text,fn,cls,opts)=>PGRUI.button(text,fn,{variant:'ghost',size:'sm',cls,...opts});
  // A collapsible section; its contents go into the returned body.
  const section=(summary,cls)=>{
    const node=PGRUI.details(summary,null,{cls});
    return [node,node.querySelector('[data-slot=collapsible-content]')];
  };
  const roleFor=cast=>cast&&window.PGRProfiles?.roles[(cast.spine?'s':'r')+cast.roleId];
  const playerName=(key,p)=>key[0]==='c'?p.name.split('·')[0]:p.name;
  let directory;
  function profiles(){
    if(directory)return directory;
    const groups=new Map(),records=window.PGRProfiles?.records||{};
    for(const [id,record] of Object.entries(records)){
      for(const key of new Set([playerName(id,record),record.name])){
        if(!groups.has(key))groups.set(key,new Map());
        groups.get(key).set(id,record);
      }
    }
    for(const role of Object.values(window.PGRProfiles?.roles||{})){
      if(!groups.has(role.name))continue;
      for(const id of role.family||[])if(records[id])groups.get(role.name).set(id,records[id]);
    }
    directory={groups,records};return directory;
  }
  function actorName(cast){
    const role=roleFor(cast);if(!role)return '';
    const {groups,records}=profiles();
    if(groups.has(role.name))return playerName(role.profile||'',records[role.profile]||{name:role.name});
    if(role.profile&&records[role.profile])return playerName(role.profile,records[role.profile]);
    // Only strip explicit costume descriptors following a registered character name.
    const suffix=/^(?:[ABSA]{1,2}(?:机体|伴生皮)|[（(]|压黑|泳装)/;
    const base=[...groups.keys()].filter(n=>role.name.startsWith(n)&&suffix.test(role.name.slice(n.length))).sort((a,b)=>b.length-a.length)[0];
    return base||role.name;
  }
  function info(line,requested,cast){
    const canonical=cast?actorName(cast):(line?.speakers?.zh||requested);
    if(!cast&&line?.cast){
      const matching=line.cast.filter(c=>roleFor(c)?.name===canonical||actorName(c)===canonical);
      const talking=matching.filter(c=>(c.spine?line.talkingSpineSlots:line.talkingSlots)?.includes(c.slot));
      cast=talking.length===1?talking[0]:matching.length===1?matching[0]:null;
    }
    const role=roleFor(cast);
    const {groups,records}=profiles();
    const pictureRecord=records[role?.profile],sheets=new Map(groups.get(canonical)||[]);
    if(pictureRecord)sheets.set(role.profile,pictureRecord);
    return {canonical,cast,role,pictureRecord,sheets};
  }
  function search(ctx,name,open=window.PGRLibrarySearch.openPerson){
    dismiss();
    return open({
      books:ctx.books||window.PGRCatalog.books,book:ctx.book,chapter:ctx.chapter,lang:ctx.lang,onJump:ctx.go,openDialog:ctx.openDialog
    },name);
  }
  function art(subject,box){
    const cast=subject.cast;
    if(!cast)return null;
    const frame=el('div',null,'pp-figure');
    if(box){
      const originals=[...box.querySelectorAll('img,video')],first=originals[0];
      if(!first)return null;
      const w=first.naturalWidth||first.videoWidth||parseFloat(box.style.width);
      const h=first.naturalHeight||first.videoHeight||parseFloat(box.style.height);
      if(w&&h)frame.style.aspectRatio=w+'/'+h;
      for(const original of originals){
        const layer=original.cloneNode(false);
        layer.removeAttribute('id');layer.removeAttribute('data-spine-url');layer.alt='';
        if(layer.tagName==='VIDEO'){layer.autoplay=false;layer.loop=false;layer.muted=true;layer.controls=false;layer.addEventListener('loadedmetadata',()=>{if(Number.isFinite(original.currentTime))layer.currentTime=original.currentTime;},{once:true});}
        frame.append(layer);
      }
      return frame;
    }
    const file=!cast.spine&&window.PGRAvatars?.[cast.roleId];
    if(!file)return null;
    const img=el('img');img.src='art/reader-avatars/'+file;img.alt='';img.className='pp-avatar';return img;
  }
  function factList(facts){
    const dl=el('dl',null,'pp-facts');for(const [label,value] of facts||[])dl.append(el('dt',siteText(label)),el('dd',siteText(value)));return dl;
  }
  // The name of a file on the left, its code on the right.
  function fileName(profile,tag){
    const title=el(tag,null,'pp-name'),code=profile.facts?.find(([label])=>label==='代号')?.[1];
    title.append(el('span',siteText(profile.name)));
    if(code)title.append(el('small',code));
    return title;
  }
  function fileBody(profile){
    const contents=el('div',null,'pp-sheet-body');contents.append(el('small',siteText(profile.source),'pp-meta'));
    if(profile.bio)contents.append(PGRText.original(el('p',profile.bio)));
    if(profile.facts?.length)contents.append(factList(profile.facts));
    if(profile.records?.length){
      const [stories,list]=section('档案故事 · '+profile.records.length+' 条（含剧透）','pp-records');
      stories.ontoggle=()=>{
        if(!stories.open||list.childElementCount)return;
        for(const item of profile.records)list.append(PGRUI.details(siteText(item.title),PGRText.original(el('p',item.text))));
      };contents.append(stories);
    }
    return contents;
  }
  function archive(card,id,profile){
    const [sheet,body]=section(fileName(profile,'span'),'pp-sheet');
    sheet.ontoggle=()=>{if(sheet.open&&!body.childElementCount)body.append(fileBody(profile));};
    sheet.dataset.profile=id;card.append(sheet);return sheet;
  }
  const hasArchives=name=>Boolean(profiles().groups.get(name)?.size);
  // All files of a person under one heading, for the page of the search.
  function archives(name){
    if(!hasArchives(name))return null;
    const records=profiles().groups.get(name),panel=el('section',null,'pp-files'),head=el('div',null,'sfd-head'),list=el('div',null,'pp-list');
    head.append(el('h3','人物档案 · '+records.size+' 份'));panel.append(head,list);
    for(const [id,p] of records){const sheet=archive(list,id,p);if(records.size===1)sheet.open=true;}
    return panel;
  }
  let movieLocations;
  function appearances(ctx,role){
    if(!movieLocations){
      movieLocations=new Map();
      for(const book of window.PGRCatalog.books)for(const chapter of book.chapters)if(!movieLocations.has(chapter.movie))movieLocations.set(chapter.movie,{book,chapter,order:movieLocations.size});
    }
    const places=(role?.appear||[]).flatMap(([id,line])=>movieLocations.has(id)?[{...movieLocations.get(id),line}]:[]).sort((a,b)=>a.order-b.order);
    const [list,body]=section('此造型登场的剧情（'+places.length+' 节）','pp-places');
    let pos=0;
    const more=action('显示更多',draw,undefined,{variant:'outline',iconEnd:'chevron-down'});
    function draw(){more.remove();for(const {book,chapter,line} of places.slice(pos,pos+24)){
      body.append(action((book.regionalNames?.[PGRText.lang]||book.title)+' / '+(chapter.regionalNames?.[PGRText.lang]||chapter.title),()=>ctx.go(book.id,chapter.id,line),'pp-place',{wrap:true}));
    }pos+=24;if(pos<places.length)body.append(more);}
    list.ontoggle=()=>{if(list.open&&!pos)draw();};return list;
  }
  function open(ctx,name,line,portrait){
    dismiss();
    const subject=info(line,name,portrait?.cast),{canonical,role,cast,pictureRecord,sheets}=subject;
    const display=portrait?siteText(pictureRecord?.name||role?.name||name):line?.speakers?.[ctx.lang]||PGRText.called(name,ctx.lang);
    const body=ctx.openDialog(display);
    // The dark panel every other dialog of the reader has. The next dialog sets its own.
    body.closest('#dialog')?.setAttribute('data-archive-panel','person');
    const card=el('section',null,'pp-card'),hero=el('div',null,'pp-hero'),picture=art(subject,portrait?.box);
    if(picture)hero.append(picture);
    const intro=el('div',null,'pp-intro');
    // The heading of the dialog already says who this is.
    intro.append(el('small',portrait?'剧情立绘':'剧情人物','pp-meta'));
    if(portrait&&canonical!==display)intro.append(el('p','关联姓名　'+siteText(canonical)));
    else if(canonical!==display)intro.append(el('p',siteText(canonical),'pp-meta'));
    if(pictureRecord&&!portrait)intro.append(el('p','本场造型　'+siteText(pictureRecord.name)));
    else if(role&&!portrait)intro.append(el('p','本场立绘　'+siteText(role.name)));
    intro.append(el('small',(ctx.book.regionalNames?.[PGRText.lang]||ctx.book.title)+' / '+(ctx.chapter.regionalNames?.[PGRText.lang]||ctx.chapter.title),'pp-meta'));
    hero.append(intro);if(portrait&&picture)card.dataset.figure='';
    const main=el('div',null,'pp-main'),nav=el('div',null,'pp-nav'),tabs=el('div',null,'pp-tabs'),links=el('div',null,'pp-go'),content=el('div',null,'pp-body');let tab=portrait?'look':'person';
    const buttons=new Map();
    for(const [key,title] of [['person','人物档案'],...(cast?[['look','当前造型']]:[])]){
      const b=action(title,()=>{tab=key;draw();});buttons.set(key,b);tabs.append(b);
    }
    if(window.PGRLibrarySearch.follows(canonical))links.append(action('顺着读',()=>search(ctx,canonical,window.PGRLibrarySearch.openThread)));
    links.append(action('相关剧情 →',()=>search(ctx,canonical)));
    nav.append(tabs,links);main.append(nav,content);card.append(hero,main);
    function draw(){
      for(const [key,b] of buttons)PGRUI.setPressed(b,tab===key);
      content.replaceChildren();
      if(tab==='look'){
        if(pictureRecord)content.append(...(portrait?[]:[fileName(pictureRecord,'h3')]),fileBody(pictureRecord));
        else content.append(el('p','游戏立绘表收录了此造型，未提供对应的独立档案。'));
        const list=el('div',null,'pp-list');content.append(list);
        list.append(appearances(ctx,role),PGRUI.details('素材信息',el('p','演员编号　'+cast.roleId+'　 /　'+(cast.spine?'动态角色':'静态立绘'))));
      }else{
        if(!sheets.size){content.append(el('p','目前收录了「'+siteText(canonical)+'」的剧情署名，可在相关剧情中查看台词和提及。'));return;}
        if(sheets.size>1)content.append(el('p','按游戏档案名列出，机体和代号可分别查看。','pp-meta'));
        const list=el('div',null,'pp-list');content.append(list);
        for(const [id,p] of sheets){
          const sheet=archive(list,id,p);if(sheets.size===1||id===role?.profile)sheet.open=true;
        }
      }
    }
    draw();body.append(card);
  }
  let popup,anchor,hoverTarget,showTimer,hideTimer,anchorObserver;
  function cancelPreview(){clearTimeout(showTimer);hoverTarget=null;}
  function dismiss(){
    cancelPreview();clearTimeout(hideTimer);
    anchorObserver?.disconnect();anchorObserver=null;
    if(anchor){anchor.removeAttribute('aria-controls');anchor.removeAttribute('aria-expanded');}
    popup?.remove();popup=null;anchor=null;
  }
  function cancelHide(){clearTimeout(hideTimer);}
  function leave(){
    cancelPreview();cancelHide();
    hideTimer=setTimeout(()=>{if(!popup?.matches(':hover')&&!popup?.contains(document.activeElement)&&document.activeElement!==anchor)dismiss();},160);
  }
  function position(){
    if(!anchor?.isConnected||!popup?.isConnected){dismiss();return;}
    const rect=anchor.getBoundingClientRect();
    if(rect.bottom<=0||rect.top>=innerHeight){dismiss();return;}
    const w=popup.offsetWidth,h=popup.offsetHeight;
    popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-w-8))+'px';
    popup.style.top=Math.max(8,Math.min(rect.bottom+7+h<=innerHeight?rect.bottom+7:rect.top-h-7,innerHeight-h-8))+'px';
  }
  function bind(trigger,line,ctx){
    function show(){
      if(!trigger.isConnected||document.querySelector('pgr-dialog[open],dialog[open]')&&!trigger.closest('pgr-dialog[open],dialog[open]'))return;
      if(anchor===trigger&&popup){cancelHide();return;}
      dismiss();anchor=trigger;
      const name=line.speakers?.zh||line.speaker,subject=info(line,name);
      const display=line.speakers?.[ctx.lang]||PGRText.called(name,ctx.lang);
      popup=el('aside',null,'pp-peek');popup.id='pgr-person-preview';popup.setAttribute('aria-label',display+' · 人物预览');
      trigger.setAttribute('aria-controls',popup.id);trigger.setAttribute('aria-expanded','true');
      const header=el('header'),picture=art(subject);
      if(picture)header.append(picture);
      const names=el('div');names.append(el('small','剧情人物','pp-meta'),el('strong',display));header.append(names);popup.append(header);
      if(subject.pictureRecord){
        popup.append(el('small','本场造型　'+siteText(subject.pictureRecord.name),'pp-meta'));
        if(subject.pictureRecord.bio)popup.append(PGRText.original(el('p',subject.pictureRecord.bio,'pp-excerpt')));
      }else if(subject.sheets.size)popup.append(el('p','收录 '+subject.sheets.size+' 份游戏档案。'));
      const links=el('div',null,'pp-links');
      links.append(action('人物档案',()=>{dismiss();trigger.click();}),action('相关剧情',()=>search(ctx,subject.canonical)));
      popup.append(links);popup.onpointerenter=cancelHide;popup.onpointerleave=leave;popup.onfocusin=cancelHide;popup.onfocusout=leave;
      (trigger.closest('pgr-dialog[open] [data-slot=dialog-content],dialog[open]')||document.fullscreenElement||document.body).append(popup);position();
      anchorObserver=new MutationObserver(()=>{if(!trigger.isConnected)dismiss();});
      const reader=trigger.closest('#reading');if(reader)anchorObserver.observe(reader,{childList:true,subtree:true});
    }
    // A stage switch or scroll can place a newly created name beneath a stationary pointer.
    // Only start the hover timer when the mouse moves over this name, never on layout alone.
    trigger.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons)return;
      cancelHide();
      if(hoverTarget===trigger||anchor===trigger)return;
      cancelPreview();
      hoverTarget=trigger;
      showTimer=setTimeout(()=>{
        hoverTarget=null;
        if(trigger.matches(':hover'))show();
      },200);
    });
    trigger.addEventListener('pointerleave',leave);
    trigger.addEventListener('focus',()=>{if(trigger.matches(':focus-visible'))show();});
    trigger.addEventListener('blur',leave);
    trigger.addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'&&anchor===trigger&&popup){e.preventDefault();e.stopPropagation();popup.querySelector('button')?.focus();}
    });
    trigger.addEventListener('click',dismiss);
  }
  document.addEventListener('keydown',e=>{
    if(!popup||e.key!=='Escape')return;
    e.preventDefault();e.stopPropagation();const back=anchor;
    if(popup.contains(document.activeElement))back?.focus({preventScroll:true});dismiss();
  },true);
  document.addEventListener('pointerdown',e=>{
    cancelPreview();
    if(popup&&e.target!==anchor&&!popup.contains(e.target))dismiss();
  },true);
  document.addEventListener('scroll',()=>{if(popup)position();},true);
  window.addEventListener('resize',()=>{if(popup)position();});
  window.PGRPersonProfile={open,bind,search,archives,hasArchives,fromPortrait:(ctx,line,cast,box)=>open(ctx,roleFor(cast)?.name||'角色 '+cast.roleId,line,{cast,box})};
})();
