(() => {
  'use strict';
  const media = new URL('game-directory-art/', document.currentScript.src);
  const active = new WeakMap();
  const node = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  function image(file, cls) {
    if (!file) return null;
    const e = node('img', cls);
    e.alt = ''; e.draggable = false; e.loading = 'lazy';
    e.src = new URL(file, media).href;
    return e;
  }
  function button(label, cls, handler) {
    const b = node('button', cls, label);
    b.type = 'button'; b.onclick = handler;
    return b;
  }
  function preferredCover(id) {
    try { return localStorage.getItem('pgr-plot-cover/'+id); } catch { return null; }
  }
  function mount({shell, ctx, state, openSection, showLocations, showMap, characterId, onRole, onPlay}) {
    const data = window.PGRPlotExhibitionData;
    const app = node('section','gr-app');
    shell.append(app);
    if (!data?.roles?.length) {
      app.append(node('p','gr-empty','这份离线目录暂缺角色剧情配置。'));
      return;
    }
    if(data.background) shell.style.setProperty('--gr-bg','url("'+new URL(data.background,media).href+'")');
    state ||= {};
    state.forces ||= [];
    const roles = [...data.roles].sort((a,b) => a.priority-b.priority || a.id-b.id);
    const roleById = new Map(roles.map(r => [r.id,r]));
    const forces = new Map(data.forces.map(f => [f.id,f]));
    const books = new Map(ctx.books.map(b => [b.id,b]));
    const progressCache = new Map();
    const members = role => role.characters.map(id => data.characters[id]).filter(Boolean);
    const fullName = c => [c.name,c.trade].filter(Boolean).map(name => siteText(name)).join(' · ');
    const chapterName = c => c.regionalNames?.[ctx.lang] || c.title;
    function sections(story) {
      const b = books.get(story.book);
      if (story.locations?.length) return story.locations.flatMap(loc => {
        const book=books.get(loc.book), ch=book?.chapters.find(ch => ch.id===loc.section);
        return ch ? [{book,ch,title:loc.title}] : [];
      });
      if (!b) return [];
      const ids = Array.isArray(story.sections) ? new Set(story.sections) : null;
      return b.chapters.filter(ch => !ids || ids.has(ch.id)).map(ch => ({book:b,ch}));
    }
    function progress(stories, key) {
      if (progressCache.has(key)) return progressCache.get(key);
      const lines = new Set();
      for (const s of stories) for (const {book,ch} of sections(s)) lines.add(JSON.stringify([book.id,ch.id]));
      let read = 0;
      for (const k of lines) if (Object.hasOwn(ctx.positions || {},k)) read++;
      const p = {read,total:lines.size,percent:lines.size ? Math.round(100*read/lines.size) : 0};
      progressCache.set(key,p); return p;
    }
    function report(p) {return !p.total ? '暂无可读小节' : p.percent>=100 ? '已读完' : p.read ? '读了一部分' : '';}
    function progressLine(target,p) {
      target.style.setProperty('--gr-progress', p.percent+'%');
      target.title = '本站已访问 '+p.read+' / '+p.total+' 节';
    }
    function roleCover(r) {
      return members(r).find(c => String(c.id) === String(preferredCover(r.id))) || members(r).at(-1);
    }
    let picker = null, detailScroll = null, listScroll = null;
    function remember() {
      if (listScroll?.isConnected) state.gridScroll=listScroll.scrollTop;
      if (detailScroll?.isConnected) state.detailScroll=detailScroll.scrollTop;
    }
    function reset() { app.replaceChildren(); picker=null; listScroll=null; detailScroll=null; }
    function focusReturn(key) {app.querySelector(key)?.focus({preventScroll:true});}
    function matches(r) {
      const chars = members(r);
      return !state.forces.length || chars.some(c => c.forces.some(id => state.forces.includes(id)));
    }
    function filteredGrid(grid) {
      grid.replaceChildren();
      for (const r of roles.filter(matches)) {
        const chars=members(r), card=node('article','gr-tile'), cover=roleCover(r);
        const select=button(null,'gr-open-role',()=>{
          remember(); state.role=state.last=r.id; state.character=chars.at(-1)?.id;
          state.detailScroll=null; state.storyFocus=null; onRole?.(r.id); detail(true);
        });
        select.dataset.grRole=r.id; select.setAttribute('aria-label',siteText(r.name)+'，'+chars.length+' 个机体');
        select.append(node('span','gr-title-tag',siteText(r.name)));
        const portrait=image(cover?.portrait,'gr-portrait'); if (portrait) select.append(portrait);
        const p=progress(chars.flatMap(c=>c.stories),'r'+r.id);
        const foot=node('span','gr-tile-foot'); foot.append(node('span','gr-count',chars.length+' 机体'),node('span','',report(p)));
        progressLine(foot,p); select.append(foot); card.append(select);
        if (chars.length>1) {
          const change=button('↻','gr-change',()=>{remember(); chooseCover(r);});
          change.setAttribute('aria-label','更换'+siteText(r.name)+'的封面'); change.title='更换封面'; change.dataset.grChange=r.id; card.append(change);
        }
        grid.append(card);
      }
      if (!grid.childElementCount) grid.append(node('p','gr-empty','所选势力没有对应角色。'));
    }
    function chooseCover(role) {
      picker=role.id;
      const panel=node('section','gr-cover-layer'), h=node('h3','','更换封面 · '+siteText(role.name));
      panel.setAttribute('aria-label',h.textContent);
      const cancel=button('返回','gr-compact',()=>{main();focusReturn('[data-gr-change="'+role.id+'"]');});
      const choices=node('div','gr-cover-choices'); panel.append(h,cancel,choices);
      const cover=roleCover(role);
      for (const c of members(role).reverse()) {
        const choice=button(null,'gr-cover-choice',()=>{
          try {localStorage.setItem('pgr-plot-cover/'+role.id,String(c.id));} catch {}
          main(); focusReturn('[data-gr-change="'+role.id+'"]');
        });
        choice.setAttribute('aria-pressed',String(c.id===cover?.id)); choice.dataset.grCover=c.id;
        const portrait=image(c.portrait,''); if (portrait) choice.append(portrait);
        choice.append(node('span','',fullName(c))); choices.append(choice);
      }
      app.querySelector('.gr-main').inert=true; app.append(panel); cancel.focus({preventScroll:true});
    }
    function main(focusKey) {
      reset(); state.role=null;
      const panel=node('div','gr-main'), heading=node('header','gr-bar'), h=node('h2','','角色剧情'); h.tabIndex=-1;
      const toggle=button('筛选','gr-compact',()=>{remember(); state.filter=!state.filter; main('[data-gr-filter]');});
      toggle.dataset.grFilter=''; toggle.setAttribute('aria-expanded',String(!!state.filter));
      if (state.forces.length) toggle.textContent+=' · '+state.forces.length;
      heading.append(h,toggle); panel.append(heading);
      const body=node('div','gr-body'); panel.append(body);
      const grid=node('div','gr-grid'); listScroll=grid; filteredGrid(grid); body.append(grid); app.append(panel);
      if (state.filter) {
        panel.classList.add('gr-filtering');
        const drawer=node('aside','gr-forces'), title=node('header','gr-force-heading');
        const close=button('×','gr-force-close',()=>{remember();state.filter=false;main('[data-gr-filter]');});
        close.setAttribute('aria-label','收起势力筛选');
        title.append(node('h3','','势力'),close); drawer.append(title);
        const list=node('div','gr-force-list');
        const update=()=>{
          for (const btn of list.children) btn.setAttribute('aria-pressed',String(state.forces.includes(Number(btn.dataset.grForce))));
          toggle.textContent=state.forces.length?'筛选 · '+state.forces.length:'筛选';
          filteredGrid(grid);
        };
        for (const f of data.forces) {
          const b=button(null,'gr-force',()=>{
            state.forces=state.forces.includes(f.id)?state.forces.filter(id=>id!==f.id):[...state.forces,f.id];
            state.gridScroll=grid.scrollTop=0;update();
          });
          b.dataset.grForce=f.id; b.setAttribute('aria-pressed',String(state.forces.includes(f.id)));
          const logo=image(f.logo,''); if (logo) b.append(logo); b.append(node('span','',siteText(f.name))); list.append(b);
        }
        const clear=button('取消筛选','gr-compact',()=>{state.forces=[];state.gridScroll=grid.scrollTop=0;update();});
        clear.dataset.grClear=''; drawer.append(list,clear); body.append(drawer);
      }
      grid.scrollTop=state.gridScroll || 0;
      grid.onscroll=()=>{state.gridScroll=grid.scrollTop;};
      if (focusKey) focusReturn(focusKey);
    }
    function setCharacter(id, focus=false) {
      state.character=id;
      for (const b of app.querySelectorAll('[data-gr-character]')){
        const yes=b.dataset.grCharacter===String(id);
        b.setAttribute('aria-current',yes?'true':'false');
        if (yes && focus) b.focus({preventScroll:true});
      }
    }
    function detail(focus=false) {
      reset();
      const role=roleById.get(state.role); if (!role) return main();
      const chars=members(role).reverse(), pane=node('div','gr-detail');
      const lhs=node('div','gr-characters'); lhs.setAttribute('aria-label','机体');
      const rhs=node('div','gr-stories');
      const blocks=new Map();
      for (const c of chars) {
        const choose=button(null,'gr-character',()=>{
          state.character=c.id; const first=blocks.get(c.id);
          if(first) scroller.scrollTop=topOf(first); setCharacter(c.id);
        });
        choose.dataset.grCharacter=c.id; choose.setAttribute('aria-label',fullName(c));
        const head=image(c.head || c.portrait,'gr-head'); if(head) choose.append(head);
        const names=node('span','gr-char-name'), p=progress(c.stories,'c'+c.id);
        names.append(node('small','','机体'),node('strong','',fullName(c)),node('span','',report(p))); choose.append(names); lhs.append(choose);
        const group=node('section','gr-char-stories');group.dataset.grSection=c.id;blocks.set(c.id,group);
        for (const story of c.stories) {
          const tile=node('article','gr-story'), top=node('header','gr-story-head');
          top.append(node('strong','gr-title-tag',fullName(c)));
          const forceTags=node('div','gr-emblems');
          for (const id of (story.forces || c.forces)) {
            const f=forces.get(id); if(!f)continue;
            const b=button(null,'gr-emblem',()=>{const box=tile.querySelector('.gr-force-note'); if(box)box.remove(); else {
              const note=node('p','gr-force-note',siteText(f.name)+(f.description?'　'+siteText(f.description):''));top.after(note);
            }});
            b.title=siteText(f.name); b.setAttribute('aria-label','势力 · '+b.title); const icon=image(f.logo,''); if(icon)b.append(icon);else b.textContent=b.title;
            forceTags.append(b);
          }
          top.append(forceTags);tile.append(top);
          const p=progress([story],'s'+c.id+'/'+story.id), b=button(null,'gr-story-button',()=>{
            remember(); state.storyFocus=String(story.id); state.character=c.id;
            const trustMap=story.type===108 && window.PGRSideExhibitionData?.trustMaps?.[c.id];
            if(trustMap && showMap) showMap(trustMap);
            else if(story.locations?.length) showLocations(siteText(story.title),story.locations,role.id);
            else if(Array.isArray(story.sections)) showLocations(siteText(story.title),sections(story).map(({book,ch})=>({book:book.id,section:ch.id,title:chapterName(ch)})),role.id);
            else openSection(books.get(story.book),role.id);
          });
          b.disabled=!p.total; b.dataset.grStory=story.id;
          const artwork=image(story.art,'gr-story-art'); if(artwork)b.append(artwork);
          const foot=node('span','gr-story-foot');
          foot.append(node('strong','',siteText(story.title)), node('small','',!p.total?'暂未收录':report(p)),node('span','',p.total?'前往剧情　▸':''));
          progressLine(foot,p);b.append(foot);tile.append(b);group.append(tile);
        }
        if(!c.stories.length)group.append(node('p','gr-empty',fullName(c)+'　暂无关联剧情。'));
        rhs.append(group);
      }
      pane.append(lhs,rhs);
      // 上面是这个人在主线和活动里的一条线，下面是原来的角色剧情（person-thread.mjs）。目录还没备好时只放角色剧情。
      const thread=window.PGRPersonThread?.dress({app,role,portrait:roleCover(role)?.portrait,stories:pane,ctx,state,onJump:onPlay});
      const scroller=detailScroll=thread?.scroller||rhs, topOf=block=>thread?thread.topOf(block):block.offsetTop;
      if(!thread)app.append(pane);
      const select=state.character || chars[0]?.id;
      scroller.scrollTop=state.detailScroll ?? (thread?0:blocks.get(select)?.offsetTop) ?? 0;
      setCharacter(select);
      scroller.onscroll=()=>{
        state.detailScroll=scroller.scrollTop;
        let id=chars[0]?.id;
        for(const [key, block] of blocks) if(topOf(block)<=scroller.scrollTop+4)id=key;
        if(scroller.scrollTop>0 && scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2)id=chars.at(-1)?.id;
        if(id!=null)setCharacter(id);
      };
      if(focus) {
        if(state.storyFocus && rhs.querySelector('[data-gr-story="'+state.storyFocus+'"]'))focusReturn('[data-gr-story="'+state.storyFocus+'"]');
        else if(thread)thread.focus();
        else setCharacter(select,true);
      }
    }
    function goBack(){
      if(picker!=null){const key=picker;main('[data-gr-change="'+key+'"]');return true;}
      // Opened straight from a chapter: leaving leads back there, not to the list the reader never saw.
      if(state.role!=null&&state.direct===state.role){state.role=state.direct=null;return false;}
      if(state.role!=null){const key=state.role;state.storyFocus=null;main('[data-gr-role="'+key+'"]');return true;}
      if(state.filter){remember();state.filter=false;main('[data-gr-filter]');return true;}
      return false;
    }
    active.set(shell,goBack);
    if(characterId!=null) {
      const role=roles.find(r=>r.characters.some(id=>String(id)===String(characterId)));
      if(role){state.role=state.direct=role.id;state.character=data.characters[characterId].id;state.detailScroll=null;state.storyFocus=null;}
    }
    if(state.role!=null)detail(true);
    else {main('h2');if(state.last!=null)focusReturn('[data-gr-role="'+state.last+'"]');}
  }
  window.PGRGameRoles={mount, back:shell=>active.get(shell)?.() || false};
})();
