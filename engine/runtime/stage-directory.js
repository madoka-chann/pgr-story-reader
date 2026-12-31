(() => {
  'use strict';
  const root=new URL('game-directory-art/',document.currentScript.src);
  const asset=name=>name?new URL(name,root).href:'';
  const instances=new WeakMap();
  const unity=window.PGRUnityLayout;
  const make=(tag,cls,txt)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(txt!=null)node.textContent=txt;
    return node;
  };
  const button=(label,cls,fn)=>{
    const b=make('button',cls,label);b.type='button';b.onclick=fn;return b;
  };
  function image(name,cls){
    const i=make('img',cls);i.alt='';i.draggable=false;i.src=asset(name);return i;
  }
  // `name` is the Chinese one of the data, `number` tells several of the same name apart.
  function groupButton(name,done,total,choose,number=''){
    const hidden=/^隐藏(剧情)?$/.test(name);
    const normal=/^普通(剧情)?$/.test(name);
    const row=button('','sd-group',choose);
    row.dataset.kind=hidden?'hidden':normal?'normal':'named';
    const progress=make('span','sd-percent',String(total?Math.floor(100*done/total):0));
    progress.append(make('small','','%'));
    const mark=make('i','',hidden?'H':normal?'N':'');
    mark.setAttribute('aria-hidden','true');
    row.append(progress,make('span','sd-name',hidden?'隐藏剧情':normal?'普通剧情':siteText(name)+number),mark);
    return row;
  }
  function special(id){return [window.PGRChapter13,window.PGRSpecialMainline].find(view=>view?.has(id));}
  // 客户端的关卡表漏了几段：战后那段只写在剧情档案里，或者整关一段也没登记。按档案的编号，或者按关号和关名，接回那一关。
  // 序章的正文整章没登记，按脚本编号接：ZX00002 是 0-2，编号 00 的开场归第一关。
  function link(books){
    const entry=id=>id.split('-')[0];
    for(const book of books){
      const stages=(window.PGRStageDirectoryData?.[book.id]?.variants||[]).flatMap(v=>v.stages);
      if(!stages.length)continue;
      const linked=new Set(stages.flatMap(s=>s.sections)),number=book.title.match(/^\d+/)?.[0].replace(/^0(?=\d)/,'');
      for(const ch of book.chapters){
        if(linked.has(ch.id))continue;
        const stage=stages.find(s=>s.sections.some(id=>entry(id)===entry(ch.id))) ||
          stages.find(s=>!s.sections.length && !s.externalSections?.length && ch.title===number+'-'+s.number+'　'+s.name) ||
          (book.id==='pgr-1000' && stages.find(s=>s.number===(Number(ch.movie?.match(/^ZX000(\d\d)/)?.[1])||1)));
        if(stage)stage.sections.push(ch.id);
      }
    }
  }
  function has(id){return Boolean(special(id)||window.PGRStageDirectoryData?.[id]?.variants?.length);}
  function stageRead(s,owner,ctx,stats){
    const ids=[...s.sections.map(id=>[owner,id]),...(s.externalSections||[]).map(ch=>[ch.book,ch.id])];
    const video=window.PGRStageCinematics?.entry(s.id);
    if(video?.mediaOnly)ids.push([video.book,video.chapter]);
    if(!ids.length)return stats(ctx.books.find(b=>b.id===owner)).complete;
    return ids.every(key=>ctx.positions?.[JSON.stringify(key)]?.readToEnd===true);
  }
  function entrancesFor(variant,native){
    if(native)return window.PGRStageOriginal.entrances(native,variant.stages);
    const slots=new Map();
    variant.stages.forEach((stage,i)=>{const slot=stage.slot??i+1;if(!slots.has(slot))slots.set(slot,[]);slots.get(slot).push(stage);});
    return [...slots.values()];
  }
  // A battle that tells nothing does not keep the stages it shares a spot with unread.
  const allRead=(rows,read)=>{const told=rows.filter(s=>s.sections.length);return (told.length?told:rows).every(s=>read(s));};
  // The entrances of a chapter's first map in order, for whoever draws them elsewhere: read or not, and how high they stand.
  function entrancesOf(id,ctx,stats){
    const variant=window.PGRStageDirectoryData?.[id]?.variants[0];
    if(!variant)return [];
    const whole=ctx.positions?.[JSON.stringify([id])]?.readConfirmed===true;
    return entrancesFor(variant,window.PGRStageOriginal?.map(variant)).map(rows=>({read:whole||allRead(rows,s=>stageRead(s,id,ctx,stats)),high:(rows[0].at||rows[0].rect)?.[1]||0}));
  }
  function mount(options){
    const {shell,ctx,book,state,showList}=options;
    const custom=special(book.id);
    if(custom){
      custom.mount(options);instances.set(shell,{close:()=>custom.back(shell)});return true;
    }
    const data=window.PGRStageDirectoryData?.[book.id];
    if(!data)return false;
    const sectionMap=new Map(book.chapters.map(ch=>[ch.id,ch]));
    const label=entry=>entry?.regionalNames?.[ctx.lang] || entry?.title;
    const cache=state[book.id] ||= {};
    let variant=data.variants.find(v=>v.id===cache.variant) || data.variants[0];
    let selected=null, supplement=null, taskPanel=null, entrances=[],nodes=[],positions=[],pictures=[],backgroundIndex=-1,scale=1;
    let sizes=[],decorations=[],layoutWidth=0;
    // The client's own drawing of this map, when the server holds one (stage-original.js), and the step last asked for.
    const originals=window.PGRStageOriginal;
    let waiting=Boolean(originals),native=null,cursor=null;
    // The stage whose story the reader has just come back from.
    let here=null;
    const onPlay=(id,owner=book.id,line)=>window.PGRHome.enter(nodes[selected],owner,id,()=>options.onPlay(id,owner,line));
    const focusAt=()=>native?.5:.3;
    const wrapper=make('section','sd-screen');wrapper.dataset.stageSystem=data.system;shell.append(wrapper);
    const layers=make('div','sd-layers'), header=make('header','sd-heading');
    const title=make('h2','',label(book));title.tabIndex=-1;
    const actions=make('div','sd-actions');
    const linked=new Set(data.variants.flatMap(v=>v.stages.flatMap(s=>s.sections)));
    const extra=book.chapters.filter(ch=>!ch.stageMediaOnly && !linked.has(ch.id));
    // Sections the map itself has a place for are not listed apart from it.
    const unplaced=()=>{const placed=new Set((native?.extras||[]).flatMap(e=>e.sections));return extra.filter(ch=>!placed.has(ch.id));};
    // “补充剧情”和普通、隐藏剧情排在一起，用法也一样：看读了多少，点它换过来，点别的换回去。
    let more=null;
    function extrasKey(list,from=book,open){
      const told=new Set(window.PGRStageDirectoryData[from.id].variants.flatMap(v=>v.stages.flatMap(s=>s.sections)));
      // 一篇分成两段的只算一篇，两段都读完才算读完，和面板里的行数一样。
      const tales=new Map();for(const ch of list){const id=ch.id.split('-')[0];tales.set(id,[...(tales.get(id)||[]),ch]);}
      const whole=ctx.positions?.[JSON.stringify([from.id])]?.readConfirmed;
      const done=[...tales.values()].filter(parts=>whole||parts.every(ch=>ctx.positions?.[JSON.stringify([from.id,ch.id])]?.readToEnd)).length;
      const key=groupButton('补充剧情',done,tales.size,open||(()=>{
        if(supplement){close();return;}
        const chapters=unplaced(),panel=make('section','sd-extras');
        supplement=make('div','sd-extras-layer');panel.setAttribute('role','region');panel.setAttribute('aria-label','补充剧情');
        const heading=make('h3','','补充剧情');heading.tabIndex=-1;
        const x=button('×','sd-close',()=>close());x.setAttribute('aria-label','关闭补充剧情');
        const note=make('div','sd-extras-note');note.append(make('p','','游戏地图上没有这几段，只收在剧情档案里。'));
        // 全都排在最后一关后面的，说清接在哪一关后面。
        const last=book.chapters.findLast(ch=>linked.has(ch.id)),from=book.chapters.indexOf(last);
        if(last && chapters.every(ch=>book.chapters.indexOf(ch)>from))note.append(make('p','','按档案的顺序，接在“'+label(last).replace('　',' ')+'”后面。'));
        const {list}=window.PGRGameDirectory.sectionList({ctx,book:{...book,chapters},parts:true,enter:id=>onPlay(id)});
        panel.append(x,heading,note,list);supplement.append(panel);
        // 电脑上紧挨着开它的那个键，右边对齐，不压住它。
        const view=wrapper.getBoundingClientRect(),key=more.getBoundingClientRect();
        supplement.style.setProperty('--sd-extras-top',key.bottom-view.top+'px');supplement.style.setProperty('--sd-extras-right',view.right-key.right+'px');
        wrapper.append(supplement);
        supplement.onclick=e=>{if(e.target===supplement)close();};
        scroller.inert=footer.inert=true;heading.focus({preventScroll:true});press();
      }));
      key.dataset.sdExtra='';
      // 按档案的顺序排：接在普通剧情后面的（10、11、EX01、EX02）放它后面，在第一关之前的（EX03）放它前面。
      const rows=[...groups.children].filter(row=>row.dataset.owner===String(from.id)),first=from.chapters.findIndex(ch=>told.has(ch.id));
      if(first>=0 && from.chapters.indexOf(list[0])<first)rows[0].before(key);else rows.at(-1).after(key);
      return key;
    }
    const variants=data.variants.map(v=>({v,owner:book.id}));
    const known=new Set(variants.map(({v})=>v.id));
    for(const other of ctx.books){
      const sibling=window.PGRStageDirectoryData[other.id];
      if(other.id===book.id || sibling?.mainId!==data.mainId || sibling.system!==data.system)continue;
      for(const v of sibling.variants){
        if(known.has(v.id))continue;
        known.add(v.id);variants.push({v,owner:other.id});
      }
    }
    // Keep normal routes above hidden ones even when entering via a hidden book.
    const hiddenRank=({v})=>Number(/^隐藏(剧情)?$/.test(v.name));
    variants.sort((a,b)=>hiddenRank(a)-hiddenRank(b));
    const groups=make('div','sd-groups');
    groups.dataset.sdVariant='';
    groups.setAttribute('role','group');
    groups.setAttribute('aria-label','关卡分组');
    for(const {v,owner} of variants){
      const peers=variants.filter(item=>item.v.name===v.name);
      const number=peers.length>1?' · '+(peers.findIndex(item=>item.v===v)+1):'';
      const stages=v.stages.filter(s=>!s.excludeFromProgress);
      const done=ctx.positions?.[JSON.stringify([owner])]?.readConfirmed?stages.length:stages.filter(s=>readStage(s,owner)).length;
      const row=groupButton(v.name,done,stages.length,()=>{
        if(v===variant){if(supplement)close(false);return;}
        if(owner!==book.id){options.switchBook(owner,v.id);return;}
        close(false);here=null;variant=v;cache.variant=v.id;cache.scroll=0;cache.mapX=cache.mapY=null;cache.selected=null;draw();
      },number);
      row.dataset.variantId=v.id;row.dataset.owner=owner;
      groups.append(row);
    }
    const press=()=>{for(const row of groups.children)row.setAttribute('aria-pressed',String(row===more?Boolean(supplement):!supplement && row.dataset.variantId===String(variant.id)));};
    // 普通和隐藏剧情是两本书，补充剧情只挂在其中一本上。在另一本里也留着这个键，点了就回到那一本并打开。
    function borrowed(){
      for(const {v,owner} of variants){
        const other=owner!==book.id && !special(owner) && ctx.books.find(b=>b.id===owner);
        if(!other)continue;
        const own=window.PGRStageDirectoryData[owner].variants.flatMap(x=>x.stages.flatMap(s=>s.sections));
        const placed=new Set([...own,...(originals?.map(v)?.extras||[]).flatMap(e=>e.sections)]);
        const list=other.chapters.filter(ch=>!ch.stageMediaOnly && !placed.has(ch.id));
        if(list.length)return extrasKey(list,other,()=>options.switchBook(owner,v.id,true));
      }
      return null;
    }
    // 哪些没有自己的关卡，要等原版地图到了才知道。
    function keys(){
      more?.remove();more=null;const left=waiting?[]:unplaced();
      more=left.length?extrasKey(left):waiting?null:borrowed();
      groups.firstChild.disabled=groups.children.length===1;press();
      header.style.setProperty('--sd-more-routes',String(groups.children.length-1));
      if(cache.extras && !waiting){delete cache.extras;if(left.length)more.click();}
    }
    header.append(title,actions,groups);
    const scroller=make('div','sd-rail'), board=make('div','sd-board');
    scroller.tabIndex=0;scroller.setAttribute('role','region');scroller.setAttribute('aria-label','横向关卡地图，左右方向键选关');
    const footer=make('footer','sd-footer'), achievementsHost=make('div','sd-achievements');
    const previous=button('‹','sd-pan',()=>step(-1)),next=button('›','sd-pan',()=>step(1));
    previous.setAttribute('aria-label','前一个关卡');next.setAttribute('aria-label','后一个关卡');
    const scroll=make('input','sd-slider');scroll.type='range';scroll.min='0';scroll.max='1000';scroll.value='0';
    scroll.setAttribute('aria-label','关卡地图位置');
    const nav=make('div','sd-controls');nav.append(previous,scroll,next);
    footer.append(achievementsHost,nav);scroller.append(board);wrapper.append(layers,header,scroller,footer);
    window.PGRStageAchievements?.mount({host:achievementsHost,book,ctx,mainId:data.mainId});
    function caption(s){
      const ch=s.sections.map(id=>sectionMap.get(id)).find(Boolean);
      const code=ch?.title?.match(/^(?:EX|ER|H)?\d+(?:[-–.]\d+)+/i)?.[0];
      const prefix=book.title.match(/^(?:ER|EX)?\d+/)?.[0];
      return code || (prefix?prefix.replace(/^0(?=\d)/,'')+'-'+s.number:String(s.number));
    }
    function currentStage(){
      const pos=scroller.scrollLeft+scroller.clientWidth*focusAt();
      // A map that also moves up and down has several stages one above the other.
      const row=native?.view==='drag'?scroller.scrollTop+scroller.clientHeight/2:null;
      const away=p=>row==null?Math.abs(p.left-pos):Math.hypot(p.left-pos,p.top-row);
      return positions.reduce((best,p,i)=>away(p)<away(positions[best])?i:best,0);
    }
    function backdrop(index){
      let use=0;const cuts=variant.cuts;
      if(native?.view!=='drag')for(let i=1;i<pictures.length;i++)if(index+1>=(cuts[i]??Infinity))use=i;
      if(backgroundIndex===use)return;
      const old=backgroundIndex;
      backgroundIndex=use;
      title.style.color=variant.titleColors?.[use] || '';
      const top=shell.querySelector('.gd-stage-header');
      top?.style.setProperty('--gd-navigation-color',variant.navigationColors?.[use] || '');
      pictures.forEach((p,i)=>p.classList.toggle('sd-active',i===use));
      window.PGRStageEffects?.backdrop?.(wrapper,variant,old,use,pictures);
    }
    function sync(){
      const limit=scroller.scrollWidth-scroller.clientWidth;
      // A browser may clamp scrollLeft before ResizeObserver delivers the new
      // width. Retain the design coordinate under the 30% focus line until fitted.
      if(layoutWidth===scroller.clientWidth && positions.length){
        cache.scroll=scroller.scrollLeft;
        cache.mapX=(cache.scroll+layoutWidth*focusAt()-positions[0].left)/scale;
        cache.mapY=native ? (scroller.scrollTop+scroller.clientHeight/2-positions[0].top)/scale : null;
      }
      scroll.disabled=limit<2;scroll.value=limit>0?Math.round(1000*scroller.scrollLeft/limit):0;
      previous.disabled=scroller.scrollLeft<2;next.disabled=scroller.scrollLeft>=limit-2;
      if(positions.length)backdrop(selected==null?currentStage():selected);
      if(native)originals.follow(native,pictures[0],scroller,scale);
      window.PGRStageMoments?.update(wrapper);
    }
    scroll.oninput=()=>{scroller.scrollLeft=(scroller.scrollWidth-scroller.clientWidth)*Number(scroll.value)/1000;};
    scroller.addEventListener('scroll',sync,{passive:true});
    scroller.addEventListener('wheel',e=>{
      if(native?.view==='drag' || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      if(scroller.scrollWidth>scroller.clientWidth){e.preventDefault();scroller.scrollLeft+=e.deltaY*(e.deltaMode===1?16:1);}
    },{passive:false});
    let drag=null,dragged=false;
    scroller.onpointerdown=e=>{
      dragged=false;
      if(e.pointerType==='mouse' && e.button===0)drag={start:e.clientX,left:scroller.scrollLeft,y:e.clientY,top:scroller.scrollTop};
    };
    scroller.onpointermove=e=>{
      if(!drag || e.buttons!==1){drag=null;return;}
      const dx=e.clientX-drag.start,dy=native?.view==='drag'?e.clientY-drag.y:0;
      if(Math.max(Math.abs(dx),Math.abs(dy))>5 && !dragged){dragged=true;scroller.setPointerCapture(e.pointerId);}
      if(dragged){scroller.scrollLeft=drag.left-dx;if(dy)scroller.scrollTop=drag.top-dy;}
    };
    scroller.onpointercancel=scroller.onpointerup=()=>{drag=null;};
    scroller.addEventListener('click',e=>{if(dragged && e.detail){e.stopPropagation();e.preventDefault();dragged=false;}},true);
    function align(index,focus=false){
      if(!positions[index])return;
      scroller.scrollTo({left:positions[index].left-scroller.clientWidth*focusAt(),
        ...(native?.view==='drag'?{top:positions[index].top-scroller.clientHeight/2}:{}),behavior:'instant'});
      // At either end of the map a stage cannot reach the middle; the next step still counts from it.
      cursor=native?{index,left:scroller.scrollLeft,top:scroller.scrollTop}:null;
      if(focus)nodes[index].focus({preventScroll:true});
    }
    function standing(){
      if(cursor && Math.abs(cursor.left-scroller.scrollLeft)<2 && Math.abs(cursor.top-scroller.scrollTop)<2)return cursor.index;
      return native && !cursor && scroller.scrollLeft<2?0:currentStage();
    }
    // Marks that stage and gives it the focus. The map stays where it was left as long as the stage is in sight.
    function stand(){
      const index=entrances.findIndex(rows=>rows.some(s=>s.id===here));
      if(index<0)return;
      const view=scroller.getBoundingClientRect(),box=nodes[index].getBoundingClientRect();
      const seen=box.left>=view.left && box.right<=view.right && box.top>=view.top && box.bottom<=view.bottom;
      if(!seen)align(index);
      nodes[index].setAttribute('aria-current','location');
      nodes[index].focus({preventScroll:true});
      return nodes[index];
    }
    function step(offset){align(Math.max(0,Math.min(nodes.length-1,standing()+offset)),true);}
    scroller.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','End','Home'].includes(e.key))return;
      e.preventDefault();
      const i=nodes.indexOf(document.activeElement), current=i<0?standing():i;
      align(e.key==='Home'?0:e.key==='End'?nodes.length-1:Math.max(0,Math.min(nodes.length-1,current+(e.key==='ArrowRight'?1:-1))),true);
    };
    let cameraFrame=0, sheetWatch=null;
    // Upright on a phone the card takes the bottom of the screen and the map is drawn smaller above it,
    // which moves every stage; the one that was chosen is brought back into sight.
    function inSight(index,panel){
      if(selected!==index || !panel.isConnected)return;
      const view=scroller.getBoundingClientRect(), box=nodes[index].getBoundingClientRect();
      if(panel.getBoundingClientRect().width<view.width-1)return;
      if(box.left>=view.left+8 && box.right<=view.right-8)return;
      scroller.scrollLeft+=box.left+box.width/2-(view.left+view.width/2);
    }
    function focusDrawer(index,panel){
      cancelAnimationFrame(cameraFrame);
      const config=native?originals.pan:window.PGRStageEffectsData?.drawerPan;
      if(!config || !positions[index])return;
      const width=scroller.clientWidth, unit=native?scale:width/unity.design[2];
      const left=scroller.getBoundingClientRect().left;
      // 卡片这时还在屏幕外往里滑，量它停下来的位置，不量眼下的。
      const room=panel.offsetWidth>=width-1?width:panel.offsetParent.getBoundingClientRect().left+panel.offsetLeft-left;
      const half=nodes[index].offsetWidth/2;
      if(room<half*2+12)return;
      const x=positions[index].left-scroller.scrollLeft;
      const local=(x-width/2)/unit;
      if(local>=config.minX && local<=config.maxX && x+half<room)return;
      const target=Math.max(half+6,Math.min(room-half-6,width/2+config.targetX*unit));
      const start=scroller.scrollLeft;
      const end=Math.max(0,Math.min(scroller.scrollWidth-width,positions[index].left-target));
      const startTop=scroller.scrollTop, endTop=native?.view==='drag'?positions[index].top-scroller.clientHeight/2:startTop;
      const since=performance.now();
      function pan(now){
        if(!panel.isConnected || selected!==index)return;
        const t=Math.min(1,(now-since)/(config.duration*1000));
        scroller.scrollLeft=start+(end-start)*Math.sin(t*Math.PI/2);
        if(endTop!==startTop)scroller.scrollTop=startTop+(endTop-startTop)*Math.sin(t*Math.PI/2);
        if(t<1)cameraFrame=requestAnimationFrame(pan);
      }
      if(end!==start || endTop!==startTop)cameraFrame=requestAnimationFrame(pan);
    }
    function close(restore=true){
      if(taskPanel){taskPanel.remove();taskPanel=null;if(restore)achievementsHost.querySelector('button')?.focus();return true;}
      if(supplement){supplement.remove();supplement=null;scroller.inert=footer.inert=false;press();if(restore)more.focus();return true;}
      if(selected==null)return false;
      const n=nodes[selected];wrapper.querySelector('.sd-detail-layer:not([data-leaving])')?.remove();
      sheetWatch?.disconnect();sheetWatch=null;wrapper.style.removeProperty('--sd-sheet');
      cancelAnimationFrame(cameraFrame);
      n.removeAttribute('aria-expanded');selected=null;scroller.inert=false;header.inert=false;footer.inert=false;
      if(restore)n.focus({preventScroll:true});sync();
      return true;
    }
    function details(index,member=0){
      const swap=selected!=null;
      close(false);
      const members=entrances[index],s=members[member];selected=index;cache.selected=s.id;
      here=null;for(const node of nodes)node.removeAttribute('aria-current');
      nodes[index].setAttribute('aria-expanded','true');backdrop(index);
      const overlay=make('div','sd-detail-layer');overlay.toggleAttribute('data-swap',swap);
      const isPanel=data.system!=='modern';
      const panel=make('section','sd-detail '+(isPanel?'sd-drawer':'sd-dialog'));
      const detailType={1:'story',2:'cg',3:'battle',4:'special',5:'boss'}[s.detail] || (s.type===2?'story':'battle');
      panel.dataset.kind=detailType;panel.dataset.sdDetail=s.id;
      panel.setAttribute('role','region');panel.setAttribute('aria-label','关卡详情');
      const x=button('×','sd-close',()=>close());x.setAttribute('aria-label','关闭关卡详情');
      const ch=s.sections.map(id=>sectionMap.get(id)).filter(Boolean);
      const h=make('h3','',s.nativeExtra?siteText(s.name):caption(s)+' '+siteText(s.name));h.tabIndex=-1;
      panel.append(x);
      const src=s.banner||s.icon;
      if(src){
        if(!isPanel && ['story','cg'].includes(detailType)){
          const cover=make('div','sd-detail-cover');
          cover.append(image(detailType==='story'?'stage-dialog-movie.webp':'stage-dialog-cg.webp','sd-cover-frame'),image(src,'sd-cover-art'));
          panel.append(cover);
        }else panel.append(image(src,'sd-detail-art'));
      }
      const text=make('div','sd-detail-copy');text.append(h);
      if(members.length>1){
        const label=make('label','sd-member','同一入口的关卡');
        const select=make('select');select.dataset.sdMember='';
        members.forEach((stage,i)=>{const o=make('option','',caption(stage)+' '+siteText(stage.name)+partOf(stage));o.value=i;select.append(o);});
        select.value=member;
        select.onchange=()=>{details(index,Number(select.value));wrapper.querySelector('[data-sd-member]').focus({preventScroll:true});};
        label.append(select);text.append(label);
      }
      window.PGRSectionDescriptions.show(text,{book,sections:ch,lang:ctx.lang,stages:[s]});
      window.PGRStageAchievements?.stageButton({host:text,book,ctx,mainId:data.mainId,stageId:s.id});
      const links=make('div','sd-play-actions');
      // Several sections of one stage repeat its name; the button says only what tells them apart (战前, 战后),
      // and keeps the whole name for a pointer and a screen reader.
      // A part numbered 1, 2 says nothing alone, and the dialog of the newer chapters keeps its full names.
      const tails=ch.map(item=>{const full=label(item)||'',at=full.lastIndexOf(' · ');return at>0?full.slice(at+3).trim():'';});
      const brief=isPanel && ch.length>1 && tails.every(tail=>tail && !/^\d+$/.test(tail)) && new Set(tails).size===tails.length;
      ch.forEach((item,i)=>{
        const b=button(ch.length===1?'播放剧情':brief?tails[i]:label(item),'sd-play',()=>onPlay(item.id));
        b.dataset.sdPlay=item.id;b.title=label(item);if(brief)b.setAttribute('aria-label',label(item));links.append(b);
      });
      for(const target of s.externalSections||[]){
        const link=button(target.after?'播放战后剧情':s.sections.length?'过场演出':'播放入场剧情','sd-play',()=>onPlay(target.id,target.book));
        link.title=target.movie;link.dataset.sdPlay=target.id;links.append(link);
      }
      // 序章一关的正文和影片分在两本书里，按故事顺序排。
      if(s.sections.length && s.externalSections?.length){
        const told=[...s.sections.map(id=>[book.id,id]),...s.externalSections.map(item=>[item.book,item.id])];
        for(const [,id] of options.inStoryOrder(told))links.append(links.querySelector('[data-sd-play="'+CSS.escape(id)+'"]'));
      }
      const sequence=window.PGRStageCinematics?.entry(s.id);
      if(sequence?.mediaOnly){
        const start=button('播放剧情','sd-play',()=>onPlay(sequence.chapter,sequence.book));
        start.dataset.sdPlay=sequence.chapter;links.append(start);
      }
      const review=window.PGRBattleReader?.mapEntry(s.id,book);
      if(review){
        const action=button('剧情回顾 · 战斗开始','sd-play',()=>onPlay(review.id,book.id,window.PGRBattleReader.firstLineId(s.id)));
        action.dataset.battleEntry=s.id;links.append(action);
      }
      const hasRecords=window.PGRBattleReader?.recordsForStage(text,s.id,ctx.lang);
      if(!ch.length && !s.externalSections?.length && !sequence?.mediaOnly && !review && !hasRecords){
        links.append(make('p','sd-empty','此关没有单独收录的剧情小节。'),button('查看本章全部小节','sd-play',showList));
      }
      panel.append(text,links);overlay.append(panel);wrapper.append(overlay);
      if(isPanel){
        // The card is as tall as what it holds, and the recap text arrives after it opens.
        sheetWatch=new ResizeObserver(()=>{
          wrapper.style.setProperty('--sd-sheet',panel.offsetHeight+'px');
          requestAnimationFrame(()=>requestAnimationFrame(()=>inSight(index,panel)));
        });
        sheetWatch.observe(panel);
      }
      if(isPanel && (native || data.system==='short'))focusDrawer(index,panel);
      window.PGRStageEffects?.select(wrapper,s,panel);
      window.PGRStagePlayEffect?.mount(panel,variant,s);
      window.PGRNativeStageDetail?.apply({panel,overlay,system:data.system,stage:s,copy:text,links,heading:h,complete:readStage(s)});
      scroller.inert=true;header.inert=true;footer.inert=true;
      overlay.onclick=e=>{if(e.target===overlay)close();};h.focus({preventScroll:true});
    }
    function makeDecorations(){
      // A map that the client draws larger as a whole takes its lines and words along with its stages.
      const grown=native?.zoom||1;
      const group=make('div','sd-map-decor');
      group.setAttribute('aria-hidden','true');
      board.append(group);
      const stages=new Map(variant.stages.map(stage=>[stage.id,stage]));
      return variant.mapDecor.filter(part=>part.visible && (part.image || part.text)
        && (!part.showAfterPass || (stages.has(part.showAfterPass) && readStage(stages.get(part.showAfterPass))))).map(p=>{
        const part=grown===1?p:{...p,rect:p.rect.map(v=>v*grown),fontSize:p.fontSize&&p.fontSize*grown};
        const element=part.image?image(part.image,'sd-map-part'):make('span','sd-map-part',siteText(part.text));
        element.dataset.sdDecorPath=part.path;
        element.dataset.kind=part.kind;
        if(!part.image){
          const align=part.alignment??4;
          element.style.justifyContent=['flex-start','center','flex-end'][align%3];
          element.style.alignItems=['flex-start','center','flex-end'][Math.floor(align/3)];
          element.style.color=part.color;
        }
        element.style.transform=unity.centeredTransform(part);
        // The page's own tiles let the boss emblem cross the battle thumbnail, below the clear badge. In the client it lies under the tile.
        const onTile=!native && part.kind==='marker' && part.path.endsWith('/BossIcon') && part.slot!=null;
        if(!onTile)group.append(element);
        return {element,part,onTile};
      });
    }
    function fitted(){
      if(!scroller.clientWidth || !scroller.clientHeight || !nodes.length)return;
      const w=scroller.clientWidth,h=scroller.clientHeight;
      if(native){
        const keep=(cache.scroll>0 || cache.mapY!=null) && cache.mapX!=null?[cache.mapX,cache.mapY||0]:null;
        const view=originals.frame(native,w,h);scale=view.scale;
        wrapper.style.setProperty('--so-u',scale+'px');
        const {box}=unity.projection(view.x,view.y,scale);
        board.style.width=view.width+'px';board.style.height=view.height+'px';
        for(const {element,part} of decorations){
          unity.place(element,box(part.rect),'px');
          if(part.fontSize)element.style.fontSize=part.fontSize*scale+'px';
        }
        positions=entrances.map(([s],i)=>box([...originals.at(native,s),...sizes[i]]));
        positions.forEach((p,i)=>unity.place(nodes[i],p,'px'));
        layoutWidth=w;
        scroller.scrollTo({left:keep?positions[0].left+keep[0]*scale-w/2:view.startX,top:keep?positions[0].top+keep[1]*scale-h/2:view.startY,behavior:'instant'});
        sync();return;
      }
      const mapX=cache.scroll>0 ? cache.mapX : null;
      const rects=entrances.map(([s],i)=>s.rect || [500+i*440,0,s.type===2?140:280,140]);
      const lower=Math.min(...rects.map(r=>r[1]-r[3]/2)),upper=Math.max(...rects.map(r=>r[1]+r[3]/2));
      scale=Math.min(1.15,Math.max(.3,w/unity.design[2]),Math.max(.18,(h-46)/(upper-lower||1)));
      const margin=Math.max(w*.285,70),baseline=(h+(upper+lower)*scale)/2;
      const {left,top,box}=unity.projection(margin,baseline,scale,rects[0][0]);
      const right=Math.max(...rects.map(r=>left(r[0]+r[2]/2)));
      const finalCenter=Math.max(...rects.map(r=>left(r[0])));
      board.style.width=Math.ceil(Math.max(w,right+w*.32,finalCenter+w*.70+1))+'px';
      if(Array.isArray(variant.mapDecor)){
        for(const {element,part,onTile} of decorations){
          if(onTile)continue;
          unity.place(element,box(part.rect),'px');
          if(part.fontSize)element.style.fontSize=part.fontSize*scale+'px';
        }
      }else{
        const wires=board.querySelector('svg');wires.replaceChildren();
        for(const [x1,y1,x2,y2] of variant.lines){
          const line=document.createElementNS(wires.namespaceURI,'line');
          for(const [key,v] of Object.entries({x1:left(x1),y1:top(y1),x2:left(x2),y2:top(y2)}))line.setAttribute(key,String(v));
          wires.append(line);
        }
      }
      positions=rects.map(box);
      positions.forEach((p,i)=>unity.place(nodes[i],p,'px'));
      layoutWidth=w;
      scroller.scrollLeft=mapX==null ? 0 : margin+mapX*scale-w*.3;
      sync();
    }
    function draw(){
      const first=cache.mapX==null;
      window.PGRStageMoments?.dispose(wrapper);
      window.PGRStageEffects?.dispose?.(wrapper);
      window.PGRCustomMainline?.dispose?.(wrapper);
      nodes=[];positions=[];sizes=[];cursor=null;backgroundIndex=-1;layers.replaceChildren();board.replaceChildren();
      native=originals?.map(variant)||null;
      entrances=entrancesFor(variant,native);
      keys();
      const light=native?native.light:variant.light;
      title.textContent=native?siteText(native.title):label(book);
      wrapper.classList.toggle('sd-light',light);
      window.PGRNativeStageDetail?.navigation?.(shell,data.system,light);
      wrapper.dataset.prefab=variant.prefab;
      window.PGRSiteMusic?.at(variant.prefab+'-'+variant.id);
      if(data.system==='classic')renderChapterTasks();
      board.style.removeProperty('height');
      scroller.dataset.sdFocus=focusAt();
      if(native)originals.dress(wrapper,layers,native);else originals?.undress(wrapper);
      // Full-screen Spine maps supply their own backdrop. Never mount the
      // prefab's unrelated placeholder, even while the first clip loads.
      const backgrounds=window.PGRCustomMainlineData?.variants[variant.id] ? {} : variant.backgrounds;
      pictures=Object.entries(backgrounds).sort((a,b)=>a[0]-b[0]).map(([,name])=>{const i=image(name,'sd-bg');layers.append(i);return i;});
      const nativeDecor=Array.isArray(variant.mapDecor);
      decorations=[];
      if(nativeDecor){
        decorations=makeDecorations();
      }else{
        const wires=document.createElementNS('http://www.w3.org/2000/svg','svg');
        wires.setAttribute('aria-hidden','true');board.append(wires);
      }
      for(const part of native?.decor||[]){
        const element=originals.piece(part);element.style.transform=unity.centeredTransform(part);board[part.under?'prepend':'append'](element);decorations.push({element,part});
      }
      const stageById=new Map((native?entrances.flat():variant.stages).map(s=>[s.id,s]));
      const read=ctx.positions||{};
      const whole=read[JSON.stringify([book.id])]?.readConfirmed===true;
      const finished=s=>s?.sections?.length>0 && s.sections.every(id=>read[JSON.stringify([book.id,id])]?.readToEnd===true);
      // A game-only battle without a script has no reading requirement on the website.
      const available=s=>s && (s.previousStages||[]).every(id=>{
        const prev=stageById.get(id);
        return !prev?.sections.length || finished(prev);
      });
      const suggested=s=>Array.isArray(s.previousStages) && !whole && s.sections.length && !finished(s) && available(s) &&
        !(s.nextStages||[]).some(id=>available(stageById.get(id)));
      for(const [i,members] of entrances.entries()){
        // Stages that take turns on one spot: the latest one that what has been read so far has opened.
        const s=native?members.filter((one,n)=>!n||whole||available(one)).at(-1):members[0];
        // It opens on the first one still to be read, so that nobody starts after the battle. The map keeps the picture.
        const b=button('','sd-node',()=>{const next=members.findIndex(one=>hasStory(one)&&!whole&&!readStage(one));details(i,next<0?members.indexOf(s):next);});b.dataset.sdStage=s.id;
        b.dataset.sdStages=members.map(s=>s.id).join(',');
        const slot=s.slot??variant.stages.indexOf(s)+1;if(slot)b.dataset.sdSlot=slot;
        b.dataset.sdAvailable=String(available(s));
        b.dataset.sdFinished=String(native?allRead(members,readStage):readStage(s));
        if(native && s.parts){
          b.title=siteText(s.name);b.setAttribute('aria-label',siteText(s.name));sizes.push(originals.again(b,s));
          nodes.push(b);board.append(b);continue;
        }
        if(s.nativeExtra){
          b.classList.add('sd-native-hotspot');
          b.title=[siteText(s.mapTitle),siteText(s.name)].filter(Boolean).join(' · ');
          b.setAttribute('aria-label',b.title);
          if(native)sizes.push(s.rect.slice(2));
          nodes.push(b);board.append(b);continue;
        }
        if(native){
          b.title=caption(s)+' '+siteText(s.name)+(members.length>1?' · 同一入口 '+members.length+' 关':'');b.setAttribute('aria-label',b.title);
          const marks=window.PGRStageAchievements?.marks({book,mainId:data.mainId,stageId:s.id,ctx})||[];
          sizes.push(originals.tile(b,native,s,{finished:b.dataset.sdFinished==='true',marks}));
          if(data.system!=='modern' && [1,2].includes(s.type) && suggested(s))window.PGRStageEffects?.markNext?.(b,s);
          nodes.push(b);board.append(b);continue;
        }
        const square=s.rect && s.rect[2]/Math.max(s.rect[3],1)<1.5;
        const story=s.type===2; b.classList.toggle('sd-square',!!square);
        b.title=caption(s)+' '+siteText(s.name)+(members.length>1?' · 同一入口 '+members.length+' 关':'');b.setAttribute('aria-label',b.title);
        const storyTile=s.storyTile || (story && square && variant.ui?.story);
        if(storyTile){
          const tile=image(storyTile,'sd-tile');
          if(s.storyTileRect && s.rect){
            const [, ,width,height]=s.rect;
            tile.classList.add('sd-source-tile');
            unity.place(tile,unity.relative(s.storyTileRect,[0,0,width,height],true));
          }
          b.append(tile);
        }
        else if(s.icon && !(story && square && data.system!=='modern'))b.append(image(s.icon,'sd-tile'));
        for(const {element,part} of decorations.filter(d=>d.onTile && d.part.slot===slot)){
          unity.place(element,unity.relative(part.rect,s.rect,true));
          b.append(element);
        }
        const lab=make('span','sd-caption',caption(s)+(data.system==='modern'?' '+siteText(s.name):''));
        b.append(lab);
        if(members.length>1)b.append(make('span','sd-member-count',members.length+' 关'));
        if(!nativeDecor && story && square && !storyTile)b.append(make('span','sd-disk','▸'));
        for(const marker of (nativeDecor?[]:s.markers||[])){
          if(!marker.asset || (marker.kind==='Icon' && i!==0))continue;
          const im=image(marker.asset,'sd-marker');im.dataset.kind=marker.kind;
          const [, ,width,height]=s.rect;
          const rect=[marker.x,marker.y,marker.width,marker.height];
          unity.place(im,unity.relative(rect,[0,0,width,height],true));
          b.append(im);
        }
        const stageFinished=b.dataset.sdFinished==='true';
        if(s.stars?.length && variant.ui?.star){
          const stars=make('span','sd-stars');stars.classList.toggle('sd-earned',stageFinished);
          for(const goal of s.stars)stars.append(image(variant.ui.star,''));
          stars.setAttribute('aria-label',s.stars.length+' 项关卡目标');b.append(stars);
        }
        if(stageFinished){
          const tick=variant.ui?.clear?image(variant.ui.clear,'sd-clear'):make('span','sd-tick','✓');tick.title='已读完';b.append(tick);
        }
        if(!nativeDecor && (s.label || (i===0 && !s.markers?.some(m=>m.kind==='Icon'&&m.asset)))){
          const intro=make('span','sd-first');
          if(s.label)intro.append(make('small','',s.label));
          intro.append(document.createTextNode('➜'));b.append(intro);
        }
        if(data.system!=='modern' && [1,2].includes(s.type) && suggested(s))
          window.PGRStageEffects?.markNext?.(b,s);
        nodes.push(b);board.append(b);
      }
      // Every map counts as unlocked, so the stories beside it are offered from the start. Only the tick on a stage waits for it to be read.
      if(native)originals.jumps(footer,native,id=>ctx.books.some(b=>b.id===id),options.openBook);
      fitted();
      // Opened anew, the map begins at the first stage still to be read.
      const next=first && !whole?entrances.findIndex(rows=>!allRead(rows,readStage)):0;
      if(next>0)align(next);
      window.PGRStageEffects?.mount(wrapper,variant,{positions:ctx.positions,book});
      window.PGRCustomMainline?.mount?.({wrapper,variant,book,ctx,board,scroller,layers,currentStage,header,footer,actions,onPlay,showList});
      window.PGRStageMoments?.mount({wrapper,board,scroller,layers,book,onPlay,positions:()=>positions,stages:entrances.map(rows=>rows[0]),
        read:entrances.map(rows=>whole||(native?allRead(rows,readStage):readStage(rows[0]))),waiting:waiting&&!native,returning:cache.scroll>0||cache.selected!=null||cache.focusStage!=null});
    }
    // Stages on one spot often share one name: 战前 or 战后 tells them apart, or that a battle has no story.
    function partOf(s){
      const full=s.sections.length===1&&label(sectionMap.get(s.sections[0]))||'',at=full.lastIndexOf(' · ');
      return hasStory(s)?at>0?full.slice(at):'':' · 没有剧情';
    }
    function hasStory(s){
      return s.sections.length>0 || s.externalSections?.length>0 || Boolean(window.PGRStageCinematics?.entry(s.id)?.mediaOnly);
    }
    function readStage(s,owner=book.id){
      return stageRead(s,owner,ctx,options.stats);
    }
    function renderChapterTasks(){
      achievementsHost.replaceChildren();
      const taskCfg=window.PGRStageTreasure?.chapter(data.system,variant.id);
      const goals=taskCfg?taskCfg.treasures.map(item=>item[1]):variant.treasures||[];
      if(!goals.length && !taskCfg?.tasks.length)return;
      const maximum=goals.at(-1)||0;
      const taskVariants=taskCfg?data.variants.filter(v=>window.PGRStageTreasure.chapter(data.system,v.id)===taskCfg):[variant];
      const uniqueStages=new Map(taskVariants.flatMap(v=>v.stages).map(s=>[s.id,s]));
      const earned=Math.min(maximum,Array.from(uniqueStages.values()).reduce((n,s)=>n+(!s.excludeFromProgress && readStage(s)?s.stars?.length||0:0),0));
      const taskState=taskCfg && window.PGRStageTreasure.progress(taskCfg,earned,taskVariants,readStage);
      const task=button(earned+'/'+maximum+'　章节任务','sd-task-button',()=>{
        if(taskPanel){close();return;}
        taskPanel=make('section','sd-supplement');taskPanel.setAttribute('aria-label','章节任务');
        const x=button('×','sd-close',()=>close());x.setAttribute('aria-label','关闭章节任务');
        taskPanel.append(x,make('h3','','章节任务'));
        for(const stars of goals)taskPanel.append(make('p','', (earned>=stars?'✓ ':'')+'收集 '+stars+' 颗关卡星'));
        window.PGRStageTreasure?.appendTasks(taskPanel,taskCfg,taskState);
        taskPanel.append(make('p','sd-empty','离线进度按已读剧情估算。装备、等级和奖励领取状态请以游戏内记录为准。'));wrapper.append(taskPanel);x.focus();
      });achievementsHost.append(task);
      window.PGRStageTreasure?.mount(task,taskCfg,taskState);
    }
    draw();
    if(cache.focusStage!=null){
      const target=cache.focusStage;
      delete cache.focusStage;
      const idx=entrances.findIndex(rows=>rows.some(s=>s.id===target));
      if(idx>=0){align(idx,true);details(idx,entrances[idx].findIndex(s=>s.id===target));}
    }
    const came=ctx.home?.came();
    if(came){
      const tells=s=>came.book===book.id && s.sections.includes(came.section) ||
        (s.externalSections||[]).some(ch=>ch.book===came.book && ch.id===came.section);
      const stages=entrances.flat(),pressed=stages.find(s=>s.id===cache.selected);
      here=(pressed && tells(pressed)?pressed:stages.find(tells)||pressed)?.id;
      ctx.home.land(stand());
    }
    // The first visit can be faster than the original's data; the map is drawn again once it is here.
    originals?.load().then(()=>{waiting=false;if(!wrapper.isConnected)return;if(!native && originals.map(variant)){const open=selected!=null;if(open)close(false);draw();stand();}else keys();});
    const resize=new ResizeObserver(fitted);resize.observe(scroller);
    const stop=new MutationObserver(()=>{if(!wrapper.isConnected){resize.disconnect();stop.disconnect();window.PGRStageMoments?.dispose(wrapper);window.PGRStageEffects?.dispose?.(wrapper);window.PGRCustomMainline?.dispose?.(wrapper);}});
    stop.observe(shell.parentNode,{childList:true,subtree:true});
    instances.set(shell,{close,fold:()=>{if(supplement)close(false);}});if(selected==null && here==null)title.focus({preventScroll:true});return true;
  }
  window.PGRStageDirectory={link,has,entrancesOf,mount,groupButton,back:shell=>instances.get(shell)?.close()||false,
    // “补充剧情”是和普通、隐藏剧情并排的一栏，不算多走了一步：点返回键时先收起它，再照常返回。
    fold:shell=>instances.get(shell)?.fold?.()};
})();
