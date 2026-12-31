(() => {
  'use strict';
  const art = new URL('game-directory-art/', document.currentScript.src);
  const controllers = new WeakMap();
  const elem = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = siteText(text);
    return e;
  };
  function button(text, cls, action) {
    const b = elem('button', cls, text);
    b.type = 'button'; b.onclick = action;
    return b;
  }
  const src = name => new URL(name, art).href;
  function label(row, lang) { return row?.regionalNames?.[lang] || row?.title || ''; }
  function place(el, coords) {
    el.dataset.fallback=coords.join(',');
    el.style.left = coords[0] + '%'; el.style.top = coords[1] + '%';
  }
  function relativePoints(nodes) {
    const xs = nodes.map(n=>n.pos[0]), ys = nodes.map(n=>n.pos[1]);
    const xmin = Math.min(...xs), ymin = Math.min(...ys);
    const xmax = Math.max(...xs), ymax = Math.max(...ys);
    return nodes.map(n => [13+74*(n.pos[0]-xmin)/(xmax-xmin || 1), 14+72*(ymax-n.pos[1])/(ymax-ymin || 1)]);
  }

  function mount({shell,ctx,book,state,onPlay}) {
    const data = window.PGRSpecialMainlineData?.[book.id];
    if (!data) return false;
    const polar = data.ui==='UiMainLineLuosaitaMain';
    const terrain=polar?null:window.PGRIslandCamera?.create(data.geometry,data.areas);
    const chapters = new Map(book.chapters.map(c=>[c.id,c]));
    const saved = state[book.id] ||= {};
    let area = data.areas.find(a=>a.id===saved.specialArea) || (polar ? data.areas[0] : null);
    let sheet=null, returnTo=null, board, view;
    const root = elem('section','sl-screen '+(polar?'sl-polar':'sl-island'));
    root.dataset.specialMainline = data.ui;
    const head=elem('header','sl-head'), title=elem('h2','',label(book,ctx.lang));
    title.tabIndex=-1;
    const actions=elem('div','sl-actions'), body=elem('div','sl-body');
    head.append(title,actions); root.append(head,body); shell.append(root);

    const badge=elem('div','sl-achievement');
    if(window.PGRStageAchievements?.mount({host:badge,book,ctx}))root.append(badge);
    function closeSheet(focus=true) {
      if (!sheet) return false;
      sheet.remove(); sheet=null;
      terrain?.focus(area,null);
      if (focus && returnTo?.isConnected) returnTo.focus({preventScroll:true});
      returnTo=null;
      return true;
    }
    function sheetFor(name, anchor) {
      closeSheet(false);
      returnTo=anchor; sheet=elem('section','sl-sheet'); sheet.setAttribute('role','region');
      sheet.setAttribute('aria-label',siteText(name));
      const bar=elem('div','sl-sheet-head'), h=elem('h3','',name); h.tabIndex=-1;
      const close=button('×','sl-dismiss',()=>closeSheet());
      close.setAttribute('aria-label','关闭详情');
      bar.append(h,close); sheet.append(bar); root.append(sheet);
      h.focus({preventScroll:true}); return sheet;
    }
    function chooseArea(next) {
      closeSheet(false); area=next; saved.specialArea=next?.id || null; paint();
      title.focus({preventScroll:true});
    }
    function captions(n) {
      return n.sections?.map(id=>chapters.get(id)).filter(Boolean) || [];
    }
    function displayNode(n, anchor) {
      const card = sheetFor(n.name,anchor);
      terrain?.focus(area,n);
      const lines=captions(n);
      const loc=elem('p','sl-meta',siteText(area.name)+(n.stage?' · '+stageNumber(n):''));
      card.append(loc);
      if (n.head) {
        const portrait=elem('img','sl-portrait'); portrait.alt=''; portrait.src=src(n.head);
        card.append(portrait);
      }
      if (n.desc) card.append(PGRText.original(elem('p','sl-description',n.desc.replaceAll('\\n','\n'))));
      if (lines.length) {
        const group=elem('div','sl-stories');
        for(const ch of lines) group.append(button(lines.length===1?'播放剧情':label(ch,ctx.lang),'sl-play',()=>onPlay(ch.id)));
        card.append(group);
      }
      if(n.stage && !lines.length) card.append(elem('p','sl-meta','这一关没有收录的剧情。'));
    }
    function stageNumber(node) {
      const first=captions(node)[0];
      const num=first?.title.match(/^(\d+[-–]\d+)/)?.[1];
      return num || (node.stage?'关卡 '+node.number:'');
    }
    function documents(anchor) {
      const card=sheetFor('文件回顾',anchor);
      card.append(elem('p','sl-meta',area.name));
      const ids=area.docs || [];
      if(!ids.length) card.append(elem('p','sl-description','这一阶段没有剧情文件。'));
      for(const id of ids) {
        const doc=data.documents[id];
        const item=elem('details','sl-file');
        item.append(elem('summary','',doc.name),PGRText.original(elem('p','sl-description',doc.desc)));
        card.append(item);
      }
    }
    function areaList(anchor) {
      const card=sheetFor(area.name,anchor);
      for(const n of area.nodes.filter(n=>n.type===4)) {
        const b=button(stageNumber(n)+'　'+siteText(n.name),'sl-file-link',()=>displayNode(n,anchor));
        card.append(b);
      }
    }
    function paint() {
      closeSheet(false); actions.replaceChildren(); body.replaceChildren();
      root.dataset.area=area?.id || '';
      window.PGRSiteMusic?.at(book.id+(polar&&area?'-'+area.id:''));
      if (area) {
        if (polar) {
          const groups=elem('div','sd-groups');
          for(const a of data.areas){
            const stages=a.nodes.filter(n=>n.sections?.length);
            const done=stages.filter(n=>n.sections.every(id=>ctx.positions?.[JSON.stringify([book.id,id])]?.readToEnd)).length;
            const row=window.PGRStageDirectory.groupButton(a.name,done,stages.length,()=>chooseArea(a));
            row.setAttribute('aria-pressed',String(a===area));
            groups.append(row);
          }
          const docs=button('文件回顾','',()=>documents(docs)); actions.append(groups,docs);
        } else actions.append(button('返回区域总览','',()=>chooseArea(null)));
        const stages=button('本区关卡','',()=>areaList(stages)); actions.append(stages);
      }

      view=elem('div','sl-viewport');
      view.tabIndex=0; view.setAttribute('role','region'); view.setAttribute('aria-label',siteText(area?.name) || '区域总览');
      board=elem('div','sl-map');
      const pic=elem('img','sl-map-image'); pic.alt=''; pic.draggable=false; pic.src=src(area?.image || data.image);
      board.append(pic); view.append(board); body.append(view);
      if (!area) {
        for(const a of data.areas) {
          const b=button(a.name,'sl-zone',()=>chooseArea(a)); b.dataset.zone=a.id;
          place(b,a.anchor); board.append(b);
        }
        terrain?.bind(board,area);
        return;
      }
      if (polar) {
        const [w,h]=area.size;
        board.style.setProperty('--sl-aspect',w+'/'+h);
      } else {
        const crumb=elem('p','sl-subtitle',area.name); body.append(crumb);
      }
      const points=polar?area.nodes.map(n=>n.pos):relativePoints(area.nodes);
      for(let i=0;i<area.nodes.length;i++) {
        const n=area.nodes[i]; if(n.type===5) continue;
        const name=n.name || '';
        const dot=button('', 'sl-node sl-type-'+n.type, ()=>displayNode(n,dot));
        dot.dataset.slot=n.key; if(n.stage) dot.dataset.stage=n.stage;
        dot.setAttribute('aria-label',(n.stage?stageNumber(n)+' ':'')+siteText(name));
        dot.title=dot.getAttribute('aria-label'); place(dot,points[i]);
        if(n.head) {
          const head=elem('img',''); head.alt=''; head.src=src(n.head); head.draggable=false; dot.append(head);
        } else dot.append(elem('span','sl-glyph',n.stage?'◇':'·'));
        if(n.stage) dot.append(elem('span','sl-stage-label',stageNumber(n)));
        board.append(dot);
      }
      terrain?.bind(board,area);
      if(polar) {
        // Match Lua's map dragging while keeping ordinary click and keyboard activation intact.
        let drag=null, moved=false;
        view.onpointerdown=e=>{
          if(e.pointerType!=='mouse' || e.button!==0 || e.target.closest('button'))return;
          drag={x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop};moved=false;
        };
        view.onpointermove=e=>{
          if(!drag || !(e.buttons&1)) {drag=null;return;}
          let dx=e.clientX-drag.x,dy=e.clientY-drag.y;
          if(!moved && Math.hypot(dx,dy)<4)return;
          if(!moved){moved=true;view.setPointerCapture(e.pointerId);}
          view.scrollTo(drag.left-dx,drag.top-dy);
        };
        view.onpointerup=view.onpointercancel=()=>{drag=null;};
        const first=area.nodes.find(n=>n.type===4);
        if(first) requestAnimationFrame(()=>{if(view.isConnected) view.scrollTo(Math.max(0,board.clientWidth*first.pos[0]/100-view.clientWidth*.5),Math.max(0,board.clientHeight*first.pos[1]/100-view.clientHeight*.5));});
      }
    }
    controllers.set(shell,()=>{
      if(!root.isConnected)return false;
      if(closeSheet())return true;
      if(!polar && area){chooseArea(null);return true;}
      return false;
    });
    if(terrain){
      const cleanup=new MutationObserver(()=>{if(!root.isConnected){terrain.dispose();cleanup.disconnect();}});
      cleanup.observe(shell.parentNode,{childList:true,subtree:true});
    }
    paint();title.focus({preventScroll:true});return true;
  }
  window.PGRSpecialMainline={has:id=>Boolean(window.PGRSpecialMainlineData?.[id]),mount,back:shell=>controllers.get(shell)?.()||false};
})();
