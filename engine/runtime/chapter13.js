(() => {
  'use strict';
  const art = new URL('game-directory-art/chapter13/', document.currentScript.src);
  const running = new WeakMap();
  const unity = window.PGRUnityLayout;
  const savedKey = 'pgr-chapter13-return-v1';
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = siteText(text);
    return node;
  };
  function button(text, key, run, cls) {
    const b = el('button', cls, text);
    b.type = 'button'; b.dataset.c13 = String(key); b.onclick = run;
    return b;
  }
  function image(file) {
    const img = el('img'); img.src = new URL(file, art).href; img.alt = ''; img.draggable = false; return img;
  }
  function box(node, rect) {
    unity.place(node, unity.topLeft(rect));
    node.classList.add('c13-placed');
    return node;
  }
  function has(bookId) { return bookId === 'pgr-1013' && !!window.PGRChapter13Data?.areas?.length; }

  function mount({shell,ctx,book,state,onPlay}) {
    if (!has(book.id)) return false;
    window.PGRSiteMusic?.at(book.id);
    const data = window.PGRChapter13Data;
    const chapterMap = new Map(ctx.books.map(b => [b.id,new Map(b.chapters.map(ch => [ch.id,ch]))]));
    const label = (entry) => entry?.regionalNames?.[ctx.lang] || entry?.title || '';
    const complete = ref => !!(ctx.positions?.[JSON.stringify([ref[0],ref[1]])]?.readToEnd || ctx.positions?.[JSON.stringify([ref[0]])]?.readConfirmed);
    const unique = refs => [...new Map(refs.map(ref => [JSON.stringify(ref.slice(0,2)),ref])).values()];
    const percent = refs => { const rows=unique(refs); return rows.length ? Math.round(100*rows.filter(complete).length/rows.length) : 0; };
    let history = state[book.id]?.chain;
    if (!history?.length) {
      history=[{page:'home',mode:'normal'}];
      try {
        const saved=JSON.parse(sessionStorage.getItem(savedKey) || 'null');
        if (Array.isArray(saved) && saved.length && saved[0].page==='home') history=saved;
        sessionStorage.removeItem(savedKey);
      } catch {}
    }
    const wrap=el('section','c13-screen');
    shell.append(wrap); let scroll;
    const model=()=>history[history.length-1];
    function remember() {
      if(scroll) model().scroll=scroll.scrollLeft;
      state[book.id]={chain:history};
    }
    function next(page) {
      remember(); history.push({...model(),selected:null,scroll:0,...page}); draw(true);
    }
    function play(ref) {
      if (!chapterMap.get(ref[0])?.has(ref[1])) return;
      remember();
      const resume=history[0].page==='home'?history:[{page:'home',mode:model().mode},...history];
      try {sessionStorage.setItem(savedKey,JSON.stringify(resume));} catch {}
      onPlay(ref[1],ref[0]);
    }
    function back() {
      if (wrap.querySelector('.c13-detail:not([data-leaving])')) {closeDetail();return true;}
      if (history.length===1) return false;
      history.pop(); draw(true); return true;
    }
    function closeDetail() {
      wrap.querySelector('.c13-detail:not([data-leaving])')?.remove();
      const selected=model().selected; model().selected=null;
      if (selected!=null) wrap.querySelector('[data-c13="'+CSS.escape(String(selected))+'"]')?.focus({preventScroll:true});
      remember();
    }
    function detail(item,focus=true) {
      wrap.querySelector('.c13-detail:not([data-leaving])')?.remove();
      model().selected=item.id;
      const panel=el('section','c13-detail'); panel.setAttribute('aria-label','剧情详情');
      const close=button('×','dismiss',closeDetail,'c13-close'); close.setAttribute('aria-label','关闭详情'); panel.append(close);
      if(item.detail) panel.append(image(item.detail));
      const h=el('h3','',item.name);h.tabIndex=-1;panel.append(h);
      if(item.desc && item.desc!==item.name) panel.append(PGRText.original(el('p','',item.desc)));
      const refs=item.sections || item.parts?.flatMap(p=>p.sections) || [];
      for(const ref of refs) {
        const chapter=chapterMap.get(ref[0])?.get(ref[1]);
        if (!chapter)continue;
        const source=item.parts?.find(p=>p.sections.some(record=>record[2]===ref[2]));
        if(source)panel.append(PGRText.original(el('p','',source.desc)));
        const text=refs.length===1?'播放剧情':'播放 · '+label(chapter);
        const b=button(text,ref[2],()=>play(ref),'c13-play');b.title=label(chapter);panel.append(b);
      }
      if (!refs.length)panel.append(el('p','','此节点没有关联的可播放剧情。'));
      wrap.append(panel); if(focus)h.focus({preventScroll:true});
    }
    function header(text,options=[]) {
      const bar=el('header','c13-bar');const h=el('h2','',text);h.tabIndex=-1;
      bar.append(h,...options);wrap.append(bar);return bar;
    }
    function backdrop(file) { if(file) wrap.style.backgroundImage='url("'+new URL(file,art).href+'")'; }
    function home(m) {
      const layout=data[m.mode];
      const plane=el('div','c13-home');plane.dataset.prefab=layout.prefab;
      for(const l of layout.layers){
        const poster=image(l.image);
        plane.append(box(window.PGRChapterSpine?.homeLayer(m.mode,l,poster) || poster,l.rect));
      }
      const heading=box(el('h2','c13-title','终 焉 福 音'),layout.title);plane.append(heading);
      for(const [i,definition] of layout.entrances.entries()) {
        const area=data.areas[i];
        const target=button('',area.id,()=>next({page:m.mode==='normal'?'map':'regions',area:area.id,group:null}),'c13-area');
        const name=m.mode==='normal'?area.archives[0].name:area.name;
        const percentage=percent(m.mode==='normal'?area.normal.nodes.flatMap(n=>n.sections):area.regions.flatMap(r=>r.places.flatMap(p=>p.nodes.flatMap(n=>n.sections))));
        target.setAttribute('aria-label',siteText(name)+' · '+percentage+'%'); target.title=siteText(name);
        for(const l of definition.images)plane.append(box(image(l.image),l.rect));
        if(!definition.images.length)target.append(el('span','c13-area-name',name));
        target.append(el('small','c13-percent',percentage+'%'));
        plane.append(box(target,definition.rect));
      }
      const toggle=button(m.mode==='normal'?'探索模式':'常规模式','switch',()=>{
        m.mode=m.mode==='normal'?'explore':'normal'; m.selected=null;draw(true);
      },'c13-switch');
      plane.append(box(toggle,layout.switch));wrap.append(plane);
      const actions=el('div','c13-tools');
      const prelude=()=>detail({id:'prelude',name:'暗潮涌动 · 回顾',parts:data.prelude});
      if(data.prelude?.length)actions.append(button('前传回顾','prelude',prelude));
      if(data.intro?.length)actions.append(button('开篇剧情','intro',()=>detail({id:'intro',name:'开篇剧情',sections:data.intro})));
      if(m.mode==='explore')actions.append(button('战术档案','archive',()=>next({page:'archive',area:1,group:data.areas[0].archives[0].id})));
      const achievements=el('div','c13-achievement');
      window.PGRStageAchievements?.mount({host:achievements,book,ctx,mainId:1013});
      actions.append(achievements);wrap.append(actions);
      if(m.selected==='intro')detail({id:'intro',name:'开篇剧情',sections:data.intro},false);
      if(m.selected==='prelude')prelude();
    }
    function map(m,a,tab) {
      backdrop(a.bg);
      const archive=m.page==='archive';
      header(archive?'战术档案 · '+siteText(a.name):a.archives[0].name);
      if(archive){
        const nav=el('div','c13-tabs');
        function select(label,items,current,change) {
          const sel=el('select'); sel.setAttribute('aria-label',label);
          for(const it of items){const o=el('option','',it.name);o.value=it.id;sel.append(o);}
          sel.value=current;sel.onchange=()=>change(Number(sel.value));nav.append(sel);
        }
        select('区域',data.areas,a.id,id=>{m.area=id;m.group=data.areas.find(x=>x.id===id).archives[0].id;m.scroll=0;m.selected=null;draw();});
        select('档案分组',a.archives,tab.id,id=>{m.group=id;m.scroll=0;m.selected=null;draw();});wrap.append(nav);
      }
      const viewport=el('div','c13-pan');
      viewport.tabIndex=0;viewport.setAttribute('aria-label','水平滚动关卡地图');scroll=viewport;
      const track=el('div','c13-map');track.dataset.prefab=tab.prefab;
      const end=Math.max(...tab.positions.map(p=>p[0]))+300;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 '+end+' 1000');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
      for(const [x1,y1,x2,y2] of tab.lines) {
        const l=document.createElementNS(svg.namespaceURI,'line');
        for(const [key,val] of Object.entries({x1,y1,x2,y2}))l.setAttribute(key,val);svg.append(l);
      }
      track.append(svg);
      for(const [i,item] of tab.nodes.entries()) {
        const b=button('',item.id,()=>detail(item),'c13-stage');
        unity.place(b,unity.topLeft(tab.positions[i],end,1000));
        if(item.icon)b.append(image(item.icon));
        else b.append(el('span','c13-disc','▶'));
        b.append(el('strong','',item.name));
        if(item.sections.length && item.sections.every(complete))b.dataset.read='true';
        track.append(b);
      }
      const fit=()=>{track.style.width=Math.max(viewport.clientWidth,end*viewport.clientHeight/1000)+'px';};
      viewport.append(track);wrap.append(viewport);fit();
      const observer=new ResizeObserver(()=>{if(!viewport.isConnected){observer.disconnect();return;}fit();});
      observer.observe(viewport);viewport.scrollLeft=m.scroll || 0;
      viewport.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.ctrlKey){viewport.scrollLeft+=e.deltaY;e.preventDefault();}},{passive:false});
      // Mouse drag mirrors the original ScrollRect; touch uses the browser's native horizontal panning.
      let drag;
      viewport.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0)drag={x:e.clientX,left:viewport.scrollLeft,moved:false,id:e.pointerId};});
      viewport.addEventListener('pointermove',e=>{if(!drag || !(e.buttons&1))return;
        const dx=e.clientX-drag.x;
        if(Math.abs(dx)>5 && !drag.moved){drag.moved=true;viewport.setPointerCapture(e.pointerId);}
        if(drag.moved)viewport.scrollLeft=drag.left-dx;
      });
      viewport.addEventListener('click',e=>{if(drag?.moved){e.stopPropagation();drag=null;}},true);
      viewport.addEventListener('pointerup',()=>{if(drag?.moved)setTimeout(()=>{drag=null;},0);else drag=null;});
      viewport.addEventListener('pointercancel',()=>{drag=null;});
      const chosen=tab.nodes.find(n=>n.id===m.selected);if(chosen)detail(chosen,false);
    }
    function explore(m,a) {
      const region=a.regions.find(r=>r.id===m.region);
      const place=region?.places.find(p=>p.id===m.place);
      backdrop(region?.bg||a.regionBg);
      header(m.page==='regions'?a.name:m.page==='places'?region.name:place.name);
      const grid=el('div','c13-regions');wrap.append(grid);
      const parts=m.page==='regions'?a.regions:m.page==='places'?region.places:place.nodes;
      if(!parts.length)grid.append(el('p','c13-empty','此地点没有关联的可播放剧情。'));
      for(const [i,item] of parts.entries()){
        const id=item.id??i;
        const b=button('',id,()=>m.page==='regions'?next({page:'places',region:id}):
          m.page==='places'?next({page:'functions',place:id}):detail({...item,id}),'c13-region');
        if(item.image)b.append(image(item.image));b.append(el('span','',item.name));grid.append(b);
        if(m.page==='functions' && m.selected===id)detail({...item,id},false);
      }
    }
    function draw(focus) {
      const m=model();scroll=null;wrap.replaceChildren();wrap.style.backgroundImage='';wrap.dataset.screen=m.page;wrap.dataset.mode=m.mode;
      const a=data.areas.find(area=>area.id===m.area);
      if(m.page==='home'||!a)home(m);
      else if(m.page==='map'||m.page==='archive')map(m,a,m.page==='map'?a.normal:a.archives.find(t=>t.id===m.group) || a.archives[0]);
      else explore(m,a);
      if(focus){const node=wrap.querySelector('h2');if(node){node.tabIndex=-1;node.focus({preventScroll:true});}}
    }
    running.set(shell,back);draw();return true;
  }
  window.PGRChapter13={has,mount,back:shell=>running.get(shell)?.() || false};
})();
