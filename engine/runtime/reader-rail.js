/* Reuse the reader's controls so navigation, persisted positions and dialog focus
   behave identically from either the masthead, rail or reading toolbar. */
(() => {
  'use strict';
  const shell = document.querySelector('.shell');
  const rail = shell?.querySelector(':scope > .rail');
  const nav = rail?.querySelector('nav');
  const brand = rail?.querySelector('.brand');
  const hasRail = !!(brand && nav);

  let masthead, light;
  if (hasRail) {
    masthead = document.createElement('header');
    masthead.className = 'reader-masthead';
    masthead.append(brand);
    shell.prepend(masthead);

    light = PGRUI.button('', null, {variant:'ghost', size:'sm', cls:'raven-light'});
    masthead.append(light);
  }
  function appearance(dark, toggle) {
    if (!light) return;
    light.onclick = toggle;
    const title = dark ? '切换为浅色模式' : '切换为深色模式';
    if (light.title === title) return;
    light.title = title;
    light.setAttribute('aria-label', title);
    const label = document.createElement('span');
    label.textContent = dark ? '浅色模式' : '深色模式';
    light.replaceChildren(PGRUI.icon(dark ? 'sun' : 'moon'), label);
  }

  // Both switchers share the same choices. The drawer instance owns no global listeners.
  const designs = [
    {id:'raven', name:'灰鸦', icon:'layers', hint:'战术档案'},
    {id:'folio', name:'书简', icon:'book-open', hint:'纸本精读'},
    {id:'orbit', name:'星轨', icon:'sparkles', hint:'星图漫游'}
  ];
  function designPicker(change, previews=false) {
    const group = document.createElement('div');
    group.className = previews ? 'pr-themes' : 'reader-designs';
    group.setAttribute('role','group');
    group.setAttribute('aria-label','界面方案');
    for (const {id,name,icon,hint} of designs) {
      const item = PGRUI.button(name, () => change(id), {
        variant:'ghost', size:'sm', cls:previews?'pr-theme':'reader-design',
        icon:previews?undefined:icon, title:name+' · '+hint
      });
      item.dataset.scheme = id;
      item.setAttribute('aria-label',name);
      if (previews) {
        const sample = document.createElement('span');
        sample.className = 'design-sample';
        sample.setAttribute('aria-hidden','true');
        const detail = document.createElement('small');
        detail.textContent = hint;
        const tick = PGRUI.icon('check');
        tick.classList.add('design-tick');
        item.prepend(sample);
        item.append(detail, tick);
      }
      group.append(item);
    }
    return {group, select(id) {
      for (const item of group.children) {
        const selected = item.dataset.scheme === id;
        if (item.getAttribute('aria-pressed') !== String(selected)) PGRUI.setPressed(item, selected);
      }
    }};
  }
  let quick;
  function applyDesign(value, change) {
    const selected = designs.find(item=>item.id===value)?.id || designs[0].id;
    if (!quick && hasRail && masthead && light) {
      quick = designPicker(change);
      masthead.insertBefore(quick.group, light);
    }
    if (document.body.dataset.design !== selected) {
      document.body.dataset.design = selected;
      quick?.select(selected);
    }
    return selected;
  }

  // Retain the unmodified title for breadcrumbs, copies and assistive technology.
  function setHeading(el, text, movie) {
    const head = el?.closest('.chapter-head');
    if (!head) return;
    const parts = /^(\d[\w.-]*)(　)(.+)$/u.exec(text);
    el.textContent = text;
    if (parts) {
      const number = document.createElement('span');
      number.className = 'raven-index';
      number.textContent = parts[1];
      const gap = document.createElement('span');
      gap.className = 'raven-gap';
      gap.textContent = parts[2];
      el.replaceChildren(number, gap, parts[3]);
    }
    let ref = head.querySelector('.raven-file');
    if (!movie) { ref?.remove(); return; }
    if (!ref) {
      ref = document.createElement('span');
      ref.className = 'raven-file';
      ref.setAttribute('aria-hidden','true');
      head.append(ref);
    }
    ref.textContent = movie;
  }

  const controls = new Map();
  if (hasRail) {
    const settings = PGRUI.button('设置', null, {variant: 'ghost', icon: 'settings', title: '阅读设置'});
    settings.dataset.action = 'settings';
    nav.append(settings);
    for (const button of rail.querySelectorAll('button[data-action]')) controls.set(button.dataset.action, button);
    // Keep all eight actions on a narrow phone. Only the visible caption is shortened.
    for (const key of ['report', 'import']) {
      const item = controls.get(key);
      const label = item && [...item.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
      if (!label || label.textContent.trim().length !== 4) continue;
      const caption = document.createElement('span'), detail = document.createElement('span');
      item.setAttribute('aria-label', label.textContent.trim());
      detail.className = 'rail-caption-extra';
      detail.textContent = label.textContent.trim().slice(2);
      caption.append(label.textContent.trim().slice(0,2), detail);
      label.replaceWith(caption);
    }
    for (const action of ['directory', 'reading', 'favorites', 'download', 'search', 'settings', 'report']) {
      const item = controls.get(action);
      if (item) nav.append(item);
    }

    // File readers allow local images even when the browser refuses file-backed CSS masks.
    const art = new URL('reader-ui-art/', document.currentScript.src);
    const pictures = {directory:'catalog', reading:'reading', favorites:'bookmark', download:'download', search:'search', settings:'settings'};
    for (const [action, name] of Object.entries(pictures)) {
      // The template's Lucide icon (index.html, PGRUI.upgrade) gives way to the game's own picture.
      const slot = controls.get(action)?.querySelector('svg[data-icon], i');
      if (!slot) continue;
      const image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      image.src = new URL('reader-' + name + '.png', art).href;
      const holder = document.createElement('i');
      holder.setAttribute('aria-hidden', 'true');
      holder.className = 'rail-game-icon';
      holder.append(image);
      slot.replaceWith(holder);
    }
  }

  const sections = new Map([
    ['剧情目录', 'directory'], ['战双 · 剧情目录', 'directory'], ['文库目录', 'directory'],
    ['搜索', 'search'], ['搜索全文', 'search'], ['搜索文库', 'search'],
    ['我的书签', 'favorites'], ['下载本书', 'download'], ['阅读设置', 'settings'],
    ['收录与时间线', 'report'], ['导入自己的作品', 'import']
  ]);
  function select(action) {
    for (const [name, item] of controls) {
      if (name === action) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
  }
  // Secondary dialogs (a person or dictionary entry) retain their containing section.
  function enter(title) {
    const action = sections.get(title);
    if (action && controls.has(action)) select(action);
    if (title===siteText('本节定位')) dialog.dataset.archivePanel = 'locate';
    else if (action && action !== 'directory') dialog.dataset.archivePanel = action;
    else delete dialog.dataset.archivePanel;
  }
  const dialog = document.getElementById('dialog');
  dialog.addEventListener('close', () => { if (!dialog.open) select('reading'); });
  select('reading');

  // The breadcrumb row. Where it stays on screen (reader-rail.css) the reading toolbar sticks below it, at
  // --pgr-top-h; and when the heading has scrolled under it, the section title joins the breadcrumb.
  const top = document.querySelector('main > .top'), heading = document.getElementById('chapterTitle');
  const crumb = document.getElementById('breadcrumb');
  if (top && heading && crumb) {
    const title = document.createElement('span');
    title.className = 'pgr-crumb-title';
    title.setAttribute('aria-hidden', 'true');
    crumb.after(title);
    const name = () => {
      title.textContent = heading.textContent;
      crumb.title = crumb.textContent;
    };
    new MutationObserver(name).observe(heading, {childList: true, characterData: true, subtree: true});
    name();
    let frame = 0;
    function update() {
      frame = 0;
      const stuck = getComputedStyle(top).position === 'sticky';
      const row = top.getBoundingClientRect(), box = heading.getBoundingClientRect();
      const style = document.documentElement.style, height = (stuck ? top.offsetHeight : 0) + 'px';
      if (style.getPropertyValue('--pgr-top-h') !== height) style.setProperty('--pgr-top-h', height);
      const away = stuck && box.height > 0 && box.bottom < row.bottom + 2;
      if (away !== (document.body.dataset.pgrHeading === 'away')) {
        if (away) document.body.dataset.pgrHeading = 'away';
        else delete document.body.dataset.pgrHeading;
      }
    }
    const schedule = () => { frame ||= requestAnimationFrame(update); };
    addEventListener('scroll', schedule, {passive: true});
    addEventListener('resize', schedule, {passive: true});
    new ResizeObserver(schedule).observe(top);
    new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class','data-design']});
    update();
  }
  // Use the same resolved route and cursor as the illustrated reader. Building
  // previews only on demand keeps a scroll update independent of chapter length.
  const count = document.createElement('span');
  count.className = 'raven-position-count';
  const locate = PGRUI.button(['本节定位',count], () => openLocator(), {
    cls:'raven-locate', variant:'ghost', size:'sm', icon:'list', title:'按编号、角色或台词定位',
    attrs:{'aria-haspopup':'dialog'}
  });
  document.querySelector('main > .top .utilities')?.prepend(locate);
  const meter=document.createElement('span');
  meter.className='raven-meter';
  meter.setAttribute('aria-hidden','true');
  locate.hidden=true;
  let route;
  function position(ctx) {
    route=ctx.settings.mode==='illustrated' && ctx.lines.length ? ctx : null;
    locate.hidden=!route;
    if(!route)return;
    const {lines,index}=route;
    const label=(index+1)+' / '+lines.length;
    if(count.textContent!==label)count.textContent=label;
    locate.setAttribute('aria-label','本节定位，第 '+(index+1)+' 句，共 '+lines.length+' 句');
    meter.style.transform='scaleX('+((index+1)/lines.length)+')';
  }
  function mountMeter(bar){bar.append(meter);}
  function openLocator(){
    if(!route)return;
    const {lines,index,settings,openDialog,closeDialog,setIndex}=route;
    const body=openDialog('本节定位');
    const make=(tag,cls,text)=>{
      const node=document.createElement(tag);
      node.className=cls;
      if(text)node.textContent=text;
      return node;
    };
    const heading=make('div','raven-where',route.title || document.getElementById('chapterTitle')?.textContent || document.title);
    const status=make('span','raven-hits');
    status.setAttribute('role','status');
    const list=make('div','raven-lines');
    const tools=make('div','raven-find');
    const search=PGRUI.input({type:'search',label:'在本节查找',placeholder:'输入句子编号、角色或台词',
      onInput:filter,onEnter:(value,event)=>{
        // Closing restores focus to the opener. Do not let this Enter activate it again.
        event.preventDefault();
        event.stopPropagation();
        list.querySelector(clean(value)?'button':'[aria-current]')?.click();
      }});
    const reset=PGRUI.button('当前句',()=>{search.value='';filter('');focusCurrent();},
      {variant:'outline',size:'sm',title:'清空搜索并回到当前句'});
    const pageSize=36;
    const previous=PGRUI.button('上一组',()=>show(start-pageSize),{variant:'ghost',size:'sm'});
    const next=PGRUI.button('下一组',()=>show(start+pageSize),{variant:'ghost',size:'sm'});
    const foot=make('div','raven-pages');
    tools.append(search,reset);foot.append(previous,status,next);
    body.append(heading,tools,list,foot);
    const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
    const rows=lines.map((line,i)=>{
      const first=PGRReaderControls.variant(line.text,settings.lang);
      const second=settings.showTranslation && settings.second && line.text?.[settings.second];
      const name=window.PGRNarration?.isLine(line)?'旁白':clean(line.speakers?.[settings.lang]||line.speaker);
      const text=clean(first?.value)||(line.choices?.length?'回应选项':line.videos?.length?'影片':'演出');
      const translation=second && first?.lang!==settings.second ? clean(second) : '';
      return {name,text,translation,i,keywords:[name,text,translation].join(' ').toLowerCase()};
    });
    let matches=rows,start=0;
    function focusCurrent(){
      const active=list.querySelector('[aria-current]');
      if(!active)return;
      list.scrollTop=active.offsetTop-(list.clientHeight-active.clientHeight)/2;
      if(!matchMedia('(any-pointer: coarse)').matches)active.focus({preventScroll:true});
    }
    function filter(value){
      const q=clean(value).toLowerCase();
      matches=!q?rows:/^#?\d+$/.test(q)?rows.filter(r=>r.i+1===Number(q.replace('#',''))):rows.filter(r=>r.keywords.includes(q));
      show(q?0:Math.floor(index/pageSize)*pageSize);
    }
    function snippet(tag,value){
      const text=make(tag,'',value);
      const q=clean(search.value).toLowerCase();
      const i=q ? value.toLowerCase().indexOf(q) : -1;
      if(i>=0){
        // Keep the hit in view even when the full line is wider than the preview.
        const prefix=i>10 ? '…'+value.slice(i-8,i) : value.slice(0,i);
        text.replaceChildren(prefix,make('mark','',value.slice(i,i+q.length)),value.slice(i+q.length));
      }
      return text;
    }
    function show(from){
      start=Math.max(0,from);
      const end=Math.min(matches.length,start+pageSize);
      list.replaceChildren();
      for(const row of matches.slice(start,end)){
        const number=make('span','raven-line-no',String(row.i+1).padStart(2,'0'));
        const preview=make('span','raven-snippet');
        if(row.name)preview.append(snippet('b',row.name));
        preview.append(snippet('span',row.text));
        if(row.translation)preview.append(snippet('small',row.translation));
        const target=PGRUI.button([number,preview],()=>{
          if(route?.lines!==lines)return;
          closeDialog();
          setIndex(row.i);
        },{variant:'ghost',cls:'raven-hit',wrap:true});
        target.dataset.ravenLine=String(row.i+1);
        if(row.i===index)target.setAttribute('aria-current','step');
        list.append(target);
      }
      if(!matches.length)list.append(make('p','raven-empty','本节没有匹配的台词。换个关键词试试。'));
      previous.disabled=start===0;next.disabled=end>=matches.length;
      previous.hidden=next.hidden=matches.length<=pageSize;
      status.textContent=matches.length>pageSize?(start+1)+' – '+end+' / '+matches.length:'共 '+matches.length+' 句';
      list.scrollTop=0;
    }
    filter('');
    requestAnimationFrame(()=>{if(list.isConnected && !search.value)focusCurrent();});
  }
  window.PGRReaderRail = {enter, appearance, designPicker, applyDesign, heading:setHeading, position, openLocator, mountMeter};
})();
