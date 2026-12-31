(() => {
  'use strict';
  const art = new URL('game-directory-art/', document.currentScript.src);
  const prefix = 'pgr-stage-achievement-v1/';
  const buttons = new Set();
  const memory = new Map();
  let active = null;

  function get(key) {
    try { return localStorage.getItem(prefix+key) === '1'; }
    catch { return memory.get(key) === true; }
  }
  function set(key, value) {
    if (value) memory.set(key,true); else memory.delete(key);
    try { if (value) localStorage.setItem(prefix+key,'1'); else localStorage.removeItem(prefix+key); } catch {}
  }
  function element(tag, cls, value) {
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(value!=null)n.textContent=siteText(value);
    return n;
  }
  function button(cls,label,action) {
    const b=element('button',cls,label);
    b.type='button';b.onclick=action;return b;
  }
  function img(name) {
    const i=element('img');i.src=new URL(name,art).href;i.alt='';return i;
  }
  function mainFor({mainId,book}) {
    const data=window.PGRStageAchievementData;
    return data?.main[mainId] || data?.main[data.books[book?.id]];
  }
  const keyFor = (sid,slot) => sid+'/'+slot;
  const claimKey = main => 'collection/'+main.reward.id;
  function readingScores(main, positions={}) {
    const finished=section=>positions[JSON.stringify([main.book,section])]?.readToEnd===true;
    const bookDone=positions[JSON.stringify([main.book])]?.readConfirmed===true ||
      (main.sections.length>0 && main.sections.every(finished));
    const auto=new Set();
    let obtained=0;
    for (const [sid,stage] of Object.entries(main.stages)){
      if(bookDone || (stage.sections.length>0 && stage.sections.every(finished)))auto.add(sid);
      for (const c of stage.conditions)
        if(c.type!==3 && (auto.has(sid) || get(keyFor(sid,c.index))))obtained++;
    }
    return {auto,obtained};
  }
  function refresh() {
    for (const source of buttons) {
      if(source.button.isConnected)source.render();
      else buttons.delete(source);
    }
  }
  window.addEventListener('storage',e=>{
    if(e.key && !e.key.startsWith(prefix))return;
    refresh(); if(active?.dialog.isConnected) active.render();
  });
  function stageIds(main,id) {
    return id==null ? (main.stageOrder||Object.keys(main.stages)) : (main.combined[id]||[id]).filter(sid=>main.stages[sid]);
  }
  function present(main, origin, ctx, id=null) {
    if(active?.dialog.isConnected)return;
    const badge=main.reward, dialog=element('dialog','pgr-ach-dialog'), body=element('section','pgr-ach-body');
    dialog.setAttribute('aria-label', id==null?'收藏品详情':'本关成就');
    document.body.append(dialog);dialog.append(body);
    let page=id==null?'detail':'conditions', reveal=false;
    const ids=stageIds(main,id);
    function close(){dialog.close();}
    dialog.addEventListener('close',()=>{
      dialog.remove();active=null;
      if(origin.isConnected)origin.focus({preventScroll:true});
    },{once:true});
    dialog.addEventListener('keydown',e=>{
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopPropagation();
      if(page==='conditions' && id==null){page='detail';render('conditions');}
      else close();
    });
    dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)close();}});
    function render(focusKey) {
      const scroll=body.querySelector('.pgr-ach-scroll')?.scrollTop;
      const previous=focusKey || (body.contains(document.activeElement) && document.activeElement.dataset.achFocus);
      const heading=element('h2','',page==='detail'?'收藏品详情':id==null?'章节成就':'本关成就');
      heading.tabIndex=-1;
      const x=button('pgr-ach-close','×',close);x.setAttribute('aria-label','关闭成就详情');
      body.replaceChildren(heading,x);
      const {obtained:n,auto}=readingScores(main,ctx?.positions), ready=n>=main.target, claimed=get(claimKey(main)) && ready;
      if(page==='detail') {
        const feature=element('div','pgr-ach-feature');
        feature.append(img(ready?badge.collection:badge.locked));
        const text=element('div','pgr-ach-copy');
        text.append(element('h3','',badge.name),PGRText.original(element('p','',badge.description)),element('small','',badge.method));
        feature.append(text);body.append(feature);
        const actions=element('footer','pgr-ach-actions');
        const inspect=button('pgr-ach-action','查看成就条件',()=>{page='conditions';render();});
        inspect.dataset.achFocus='conditions';actions.append(inspect);
        actions.append(element('span','pgr-ach-status',(claimed?'本地已收藏 · ':'本地记录 ')+Math.min(n,main.target)+' / '+main.target));
        if(ready && !claimed){
          const claim=button('pgr-ach-primary','领取收藏品',()=>{
            if(readingScores(main,ctx?.positions).obtained<main.target)return;
            set(claimKey(main),true);refresh();render('conditions');
          });
          actions.append(claim);
        }
        body.append(actions);
      } else {
        body.append(element('p','pgr-ach-note','读完对应剧情即可达成本关成就。普通和特殊成就计入章节目标，隐藏成就可单独查看。'));
        const entries=element('div','pgr-ach-scroll');
        for(const sid of ids) {
          const st=main.stages[sid];
          const ordered=st.conditions.toSorted((a,b)=>a.type-b.type||a.index-b.index);
          const group=element('section','pgr-ach-stage');
          group.append(element('h3','',st.name));
          group.append(element('small','pgr-ach-scope',st.scope==='book'?'解锁方式：读完整章':(st.scope==='group'?'读完同一入口的 ':'读完本关的 ')+st.sections.length+' 节剧情'));
          for(const c of ordered) {
            const k=keyFor(sid,c.index), automatic=auto.has(String(sid)), legacy=get(k), done=automatic || legacy;
            if(c.type===3 && !done && !reveal)continue;
            const label=element('div','pgr-ach-item');label.dataset.achievement=k;label.dataset.achieved=String(done);
            const item=element('span','pgr-ach-item-copy');
            item.append(element('strong','',c.name),element('small','',c.type===3?'隐藏 · 不计入总数':c.type===2?'特殊':'普通'));
            item.append(element('span','pgr-ach-earned',automatic?'已随剧情达成':legacy?'已导入的完成记录':'待阅读'));
            const explanation=done ? [c.description,c.brief].filter(Boolean).join('　') : c.undone;
            if(explanation){const told=element('span');told.append('游戏条件：',window.PGRText?window.PGRText.original(element('span','',explanation)):explanation);item.append(told);}
            label.append(item);group.append(label);
            if(legacy && !automatic){
              const undo=button('pgr-ach-action','撤销旧记录',()=>{set(k,false);if(readingScores(main,ctx?.positions).obtained<main.target)set(claimKey(main),false);refresh();render();});
              label.append(undo);
            }
          }
          if(group.children.length>2)entries.append(group);
        }
        body.append(entries);
        const actions=element('footer','pgr-ach-actions');
        if(id==null){
          const back=button('pgr-ach-action','返回收藏品',()=>{page='detail';render('conditions');});actions.append(back);
        }
        if(ids.some(sid=>main.stages[sid].conditions.some(c=>c.type===3))){
          const show=button('pgr-ach-action',reveal?'收起未获得的隐藏成就':'显示未获得的隐藏成就',()=>{reveal=!reveal;render('hidden');});
          show.dataset.achFocus='hidden';show.setAttribute('aria-pressed',String(reveal));actions.append(show);
        }
        const total='章节目标 '+Math.min(n,main.target)+' / '+main.target;
        actions.append(element('span','pgr-ach-status',n>main.target?total+' · 已达成 '+n+' 项':total));body.append(actions);
        if(scroll!=null)entries.scrollTop=scroll;
      }
      const target=previous && [...body.querySelectorAll('[data-ach-focus]')].find(b=>b.dataset.achFocus===previous);
      (target||heading).focus({preventScroll:true});
    }
    active={dialog,render};
    dialog.showModal();render();
  }
  function attach(options,stage=false){
    const {host,stageId}=options, main=mainFor(options);
    if(!main || !host)return false;
    const ids=stage ? stageIds(main,stageId) : [];
    if(stage && (!stageId || !ids.length))return false;
    const b=button(stage?'pgr-ach-stage-btn':'pgr-ach-badge','',()=>present(main,b,options.ctx,stage?stageId:null));
    if(stage)b.dataset.stageAchievement=String(stageId);else b.dataset.chapterAchievement=String(main.reward.id);
    function render(){
      const {obtained:n,auto}=readingScores(main,options.ctx?.positions),ready=n>=main.target;
      b.replaceChildren();
      if(stage) {
        const total=ids.flatMap(sid=>main.stages[sid].conditions.filter(c=>c.type!==3 || auto.has(String(sid)) || get(keyFor(sid,c.index)))).length;
        b.append(element('span','','本关成就 · '+total));
      } else {
        b.append(img(ready?main.reward.icon:main.reward.locked));
        const label=element('span','');
        const score=Math.min(n,main.target)+' / '+main.target;
        const count=element('strong','',String(Math.min(n,main.target)));
        count.append(element('span','','/'+main.target));
        label.append(count,element('small','','关卡成就'));
        if(ready)label.append(element('small','pgr-ach-ready',get(claimKey(main))?'已收藏':'可领取'));
        b.append(label);b.setAttribute('aria-label','关卡成就 '+score+'，'+siteText(main.reward.name));
      }
    }
    refresh();host.append(b);render();buttons.add({button:b,render});return true;
  }
  function progress(options) {
    const main=mainFor(options);if(!main)return null;
    const completed=readingScores(main,options.ctx?.positions || options.positions).obtained, unlocked=completed>=main.target;
    return {completed,target:main.target,unlocked,claimed:unlocked && get(claimKey(main))};
  }
  // What a stage's tile shows of its achievements: [type, achieved], a hidden one only once it is found.
  function marks({book,mainId,stageId,ctx}) {
    const main=mainFor({book,mainId});if(!main)return [];
    const {auto}=readingScores(main,ctx?.positions);
    return stageIds(main,stageId).flatMap(sid=>main.stages[sid].conditions.map(c=>[c.type,auto.has(String(sid)) || get(keyFor(sid,c.index))]))
      .filter(([type,got])=>type!==3 || got);
  }
  function exportRecords(positions){
    const completed=[],collections=[];
    for(const m of Object.values(window.PGRStageAchievementData?.main || {})){
      for(const [sid,s] of Object.entries(m.stages))
        for(const c of s.conditions){const k=keyFor(sid,c.index);if(get(k))completed.push(k);}
      if(readingScores(m,positions).obtained>=m.target && get(claimKey(m)))collections.push(m.reward.id);
    }
    return {version:1,completed,collections};
  }
  function importRecords(data,positions){
    if(data?.version!==1 || !Array.isArray(data.completed) || !Array.isArray(data.collections))return;
    const completed=new Set(data.completed),collections=new Set(data.collections);
    for(const m of Object.values(window.PGRStageAchievementData?.main || {})){
      for(const [sid,s] of Object.entries(m.stages))
        for(const c of s.conditions){const k=keyFor(sid,c.index);if(completed.has(k))set(k,true);}
      if(collections.has(m.reward.id) && readingScores(m,positions).obtained>=m.target)set(claimKey(m),true);
    }
    refresh(); if(active?.dialog.isConnected)active.render();
  }
  window.PGRStageAchievements={mount:options=>attach(options),stageButton:options=>attach(options,true),marks,progress,exportRecords,importRecords};
})();
