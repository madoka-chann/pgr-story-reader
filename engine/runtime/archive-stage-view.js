(() => {
  'use strict';
  const artRoot = new URL('game-directory-art/archive-stage/', document.currentScript.src);
  const active = new WeakMap();
  const tags = {zh:'zh-Hans', tw:'zh-Hant', en:'en', ja:'ja', ko:'ko'};
  const data = () => window.PGRArchiveStageData;
  const has = id => Object.hasOwn(data()?.books || {}, id);
  const picture = name => 'url("' + new URL(name, artRoot).href + '")';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = siteText(text);
    return node;
  }

  // RectTransform centers use positive Y upwards. The DOM uses the upper left corner.
  function position(node, rect, parent) {
    const [x,y,w,h] = rect;
    const [cx,cy,width,height] = parent;
    node.style.left = (50 + (x-cx-w/2) / width * 100) + '%';
    node.style.top = (50 - (y-cy+h/2) / height * 100) + '%';
    node.style.width = (w / width * 100) + '%';
    node.style.height = (h / height * 100) + '%';
  }

  function font(node, style) {
    node.style.setProperty('--archive-font', style.size);
    node.style.color = style.color;
    node.style.textAlign = ['left','center','right'][style.align % 3];
  }

  function label(parent, tag, cls, text, style, frame) {
    const node = el(tag, 'ar-label ' + cls, text);
    position(node,style.rect,frame);
    font(node,style);
    parent.append(node);
    return node;
  }

  function close(shell) {
    const state = active.get(shell);
    if (!state?.dialog?.isConnected) return false;
    state.dialog.remove();
    state.dialog = null;
    state.page.inert = false;
    state.opener?.focus({preventScroll:true});
    return true;
  }

  function mount({shell, ctx, book, places = {}, onPlay, back, home, openBook}) {
    if (!has(book?.id)) return false;
    const saved = places[book.id] ||= {};
    const {books,layout,text} = data();
    const chapter = books[book.id];
    const page = layout.page;
    const lang = ctx?.lang || 'zh';
    const sections = new Map(book.chapters.map(s => [s.id,s]));
    const frame = [0,0,...layout.size];
    const title = book.regionalNames?.[lang] || chapter.name || book.title;
    const previous = active.get(shell);
    if (previous?.root.isConnected) previous.root.remove();
    const root = el('section','ar-stage');
    root.dataset.archiveBook = book.id;
    root.setAttribute('aria-label',title);
    const screen = el('div','ar-screen');
    root.append(screen);
    const backdrop = el('div','ar-backdrop');
    backdrop.style.backgroundImage = picture(chapter.picture);
    const [bw,bh] = chapter.ratio;
    if (bw > 0 && bh > 0) backdrop.style.setProperty('--archive-image-ratio',String(bw/bh));
    const chrome = el('div','ar-chrome');
    chrome.style.backgroundImage = picture(page.chrome);
    screen.append(backdrop,chrome);
    label(screen,'h2','ar-heading',title,page.fonts.StoryTitleTxt,frame);
    const nativeRows = chapter.rows.filter(row => !row.supplement);
    // The client's place for the number fits right behind the Chinese words only.
    const count = nativeRows.filter(row => row.links.length).length + '/' + nativeRows.length, apart = window.PGRText?.lang === 'zh';
    label(screen,'span','ar-count-label',siteText(page.fonts.LevelTitle.text) + (apart ? '' : ' ' + count),page.fonts.LevelTitle,frame);
    if (apart) label(screen,'span','ar-count',count,page.fonts.LevelText,frame);

    const state = {root,page:screen,dialog:null,opener:null};
    active.set(shell,state);
    const members = Object.entries(books).filter(([,entry]) => entry.group === chapter.group);
    const index = members.findIndex(([id]) => id === book.id);
    function control(key, name, run) {
      if (!run) return;
      const spec = page[key];
      const button = el('button','ar-control ar-' + key);
      button.type = 'button';
      button.title = button.ariaLabel = name;
      button.dataset.archiveControl = key;
      position(button,spec.rect,frame);
      button.style.backgroundImage = picture(spec.art);
      if (spec.label) label(button,'span','ar-control-label',spec.label.text,spec.label,spec.rect);
      button.addEventListener('click',run);
      screen.append(button);
    }
    control('BtnBack','返回',back);
    control('BtnMainUi','主界面',home);
    if (members.length > 1 && openBook) {
      control('BtnLeft','上一章',() => openBook(members[(index+members.length-1)%members.length][0]));
      control('BtnRight','下一章',() => openBook(members[(index+1)%members.length][0]));
    }

    const strip = el('div','ar-strip');
    position(strip,page.viewport,frame);
    strip.style.setProperty('--archive-spacing',page.spacing);
    strip.style.setProperty('--archive-padding',page.padding);
    strip.style.setProperty('--archive-card-width',page.cardSize[0]);
    strip.style.setProperty('--archive-card-height',page.cardSize[1]);
    strip.setAttribute('aria-label','剧情条目');
    strip.addEventListener('scroll',() => {saved.strip=strip.scrollLeft;},{passive:true});
    strip.addEventListener('wheel',event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || strip.scrollWidth <= strip.clientWidth) return;
      event.preventDefault();
      strip.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    },{passive:false});
    screen.append(strip);

    function openDialog(row, opener, name, number) {
      if (state.dialog) close(shell);
      state.opener = opener;
      const spec = layout.dialog;
      const modal = el('div','ar-dialog');
      modal.dataset.archiveDialog = String(row.id || row.links[0]?.section || '');
      modal.style.backgroundImage = picture(spec.chrome);
      modal.setAttribute('role','dialog');
      modal.setAttribute('aria-modal','true');
      const caption = number + (number && ['en','ko'].includes(lang) ? ' ' : '') + name;
      modal.setAttribute('aria-label',caption);
      const heading = label(modal,'h3','ar-dialog-title',caption,spec.title,frame);
      const desc = label(modal,'p','ar-description',row.description || '',spec.description,frame);
      desc.lang = tags.zh;
      const first = sections.get(row.links[0]?.section);
      if (first && lang !== 'zh' && window.PGRArchiveDescriptions) {
        window.PGRArchiveDescriptions.get(book,first,lang).then(result => {
          if (result && state.dialog === modal) {
            desc.textContent = result.text;
            desc.lang = tags[result.lang] || result.lang;
          }
        }).catch(() => {});
      }
      const actions = el('div','ar-actions');
      const [w,h] = spec.buttonSize;
      const width = w*row.links.length + spec.buttonGap*Math.max(0,row.links.length-1);
      position(actions,[spec.buttonPivot[0]-width/2,spec.buttonPivot[1],width,h],frame);
      actions.style.setProperty('--archive-gap',spec.buttonGap);
      for (const link of row.links) {
        const key = row.storyCount > 1 ? (link.ordinal === 1 ? 'PlayBeforeStory' : 'PlayAfterStory') : 'PlayStory';
        const button = el('button','ar-play',text[key]);
        button.type = 'button';
        button.dataset.archiveSection = link.section;
        button.style.backgroundImage = picture(spec.button);
        font(button,spec.buttonText);
        button.addEventListener('click',() => { close(shell); onPlay(link.section); });
        actions.append(button);
      }
      modal.append(actions);
      const mask = el('button','ar-mask');
      mask.type = 'button';
      mask.setAttribute('aria-label','关闭剧情详情');
      mask.addEventListener('click',() => close(shell));
      modal.prepend(mask);
      // Text and actions remain selectable. The native click mask fills the outside of the paper panel.
      const paper = el('div','ar-paper-hit');
      modal.insertBefore(paper,heading);
      modal.addEventListener('keydown',event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); close(shell);
        } else if (event.key === 'Tab') {
          const all = [...modal.querySelectorAll('button')];
          if (event.shiftKey && document.activeElement === all[0]) {
            event.preventDefault(); all.at(-1).focus();
          } else if (!event.shiftKey && document.activeElement === all.at(-1)) {
            event.preventDefault(); all[0].focus();
          }
        }
      });
      screen.inert = true;
      state.dialog = modal;
      root.append(modal);
      (actions.firstElementChild || mask).focus({preventScroll:true});
    }

    for (const row of chapter.rows) {
      const [title,rawNumber] = row.regional?.[lang] || [row.name,row.number || ''],name = siteText(title);
      const number = String(rawNumber || '').replaceAll('_','-');
      const button = el('button','ar-entry');
      button.type = 'button';
      button.dataset.archiveDetail = String(row.id || row.links[0]?.section || '');
      button.style.backgroundImage = picture(page.card);
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-label',[number,name].filter(Boolean).join(' '));
      button.title = [number,name].filter(Boolean).join(' ');
      const lines = el('span','ar-entry-labels');
      const [tx,ty,tw,th] = page.cardText;
      const [ix,,iw] = page.cardIcon;
      const left = tx-tw/2;
      const right = Math.min(ix-iw/2,tx+tw/2);
      position(lines,[(left+right)/2,ty,right-left,th],page.cardRect);
      if (number) {
        const num = el('span','ar-entry-number',number);
        font(num,page.fonts.ChapterTitleNum);
        lines.append(num);
      }
      const caption = el('span','ar-entry-title',name);
      font(caption,page.fonts.ChapterTitle);
      lines.append(caption);
      button.append(lines);
      button.disabled = !row.links.length;
      button.addEventListener('click',() => openDialog(row,button,name,number));
      strip.append(button);
    }
    shell.append(root);
    strip.scrollLeft = saved.strip || 0;
    return true;
  }

  window.PGRArchiveStage = {has, mount, back:close};
})();
