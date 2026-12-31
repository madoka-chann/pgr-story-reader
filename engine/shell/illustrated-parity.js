/* Scene controls and in-text artwork for the illustrated view. */
(() => {
  'use strict';

  const key = 'folio-illustrated-layout-v1';
  let settings = {line:50};
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    if (Number.isFinite(value.line)) settings.line = Math.max(15, Math.min(85, value.line));
  } catch {}
  const cleanups = new WeakMap();
  const artwork = new WeakMap();

  function save() {
    try { localStorage.setItem(key, JSON.stringify(settings)); } catch {}
  }
  function button(text, fn, extra = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rs-stage-btn ip-control ' + extra;
    b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  }
  // Generic controls of the illustrated view are shadcn buttons (PGRUI, ui.js).
  function action(text, fn, extra = '', options = {}) {
    return PGRUI.button(text, fn, {variant:'outline', size:'xs', ...options, cls:('ip-control ' + extra).trim()});
  }

  function dialog(title, content, opener) {
    const modal = document.createElement('dialog');
    modal.className = 'ip-lightbox pgr-stage-surface';
    modal.setAttribute('aria-label', title);
    const bar = document.createElement('header');
    const heading = document.createElement('strong');
    heading.textContent = title;
    const close = action('关闭', () => modal.close(), '', {variant:'secondary', size:'sm', iconEnd:'x'});
    bar.append(heading, close);
    modal.append(bar, content);
    document.body.append(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
    modal.addEventListener('close', () => {
      modal.remove();
      if (opener?.isConnected) opener.focus({preventScroll:true});
    }, {once:true});
    modal.showModal();
    close.focus({preventScroll:true});
    return modal;
  }

  function enhance(root, ctx, tools) {
    cleanups.get(root)?.();
    const body = root.querySelector('.rs-stage-body');
    const transcript = body?.querySelector('.rs-stage-transcript');
    if (!transcript || ctx.mode !== 'illustrated') return;
    const rows = [...transcript.querySelectorAll('[data-stage-row]')];
    if (!rows.length) return;
    rows.forEach((row,i) => { row.dataset.readingLine = ctx.lines[i].id; });
    window.PGRSectionDescriptions?.intro?.(transcript, ctx);
    PGRReadingLayout.adopt?.(transcript, root, rows, ctx);
    const guided = true;
    const head = document.createElement('div');
    const tail = document.createElement('div');
    for (const space of [head,tail]) {
      space.className = 'ip-scroll-space';
      space.setAttribute('aria-hidden','true');
    }
    transcript.prepend(head);
    transcript.append(tail);
    const group = root.querySelector('.rs-stage-toolset:last-of-type') ||
      root.querySelector('.rs-stage-toolset');
    const bar = root.querySelector('.rs-stage-toolbar');
    const display = [...(bar?.querySelectorAll('.rs-stage-toolset') || [])].at(-1) || group;
    let index = tools.previewIndex?.() ?? ctx.index;
    let scheduled = 0;
    let observer;
    let enlarge;
    let live = true;
    let viewportWidth = 0, viewportHeight = 0, artworkChanged = false;
    const detachedImages = [];
    const earlyFrame = () => {
      if (!live || !root.isConnected || !body.isConnected) return;
      if (artworkChanged || viewportWidth !== transcript.clientWidth || viewportHeight !== transcript.clientHeight) {
        artworkChanged = false;
        PGRReadingLayout.resize(transcript, sizeSpaces, () => alignTo(ctx.index));
      }
      locateGuide();
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = requestAnimationFrame(() => { scheduled = 0; earlyFrame(); });
    };
    cleanups.set(root, () => {
      artwork.delete(root);
      live = false;
      cancelAnimationFrame(scheduled);
      observer?.disconnect();
      detachedImages.forEach(detach => detach());
    });


    function showAt(i, remember = false) {
      if (!ctx.lines[i]) return;
      if (body.querySelector('pgr-dialog[open],dialog[open]'))return;
      if (body.querySelector('.performance-overlay:not([hidden])') && i !== tools.previewIndex?.()) return;
      if ((!remember || tools.follow==='center' || tools.follow==='top') && i !== tools.previewIndex?.()) tools.preview?.(i);
      if (index !== i) rows[index]?.classList.remove('ip-followed');
      rows[i]?.classList.add('ip-followed');
      index = i;
      const art = body.querySelector('.rs-stage-art');

      decorateFigure();
      if (remember) tools.readingPosition?.(i);
    }

    function proseOnly() {
      return !body.querySelector('.rs-stage-floating');
    }
    function lineOffset() {
      if (proseOnly()) return 14;
      return tools.follow === 'top' ? 3 : transcript.clientHeight * settings.line / 100;
    }
    function rowOffset(row) {
      const half = row.getBoundingClientRect().height / 2;
      if (proseOnly()) return Math.min(14,half);
      return tools.follow === 'top' ? Math.min(2,half) : half;
    }
    function sizeSpaces() {
      viewportWidth = transcript.clientWidth;
      viewportHeight = transcript.clientHeight;
      const y = lineOffset();
      transcript.dataset.readingGuide = String(viewportHeight ? y / viewportHeight : .5);
      head.style.height = Math.ceil(Math.max(0,y - rowOffset(rows[0]))) + 'px';
      const last = rows[rows.length - 1];
      const below = last.getBoundingClientRect().height - rowOffset(last);
      tail.style.height = Math.ceil(Math.max(0,viewportHeight - y - below)) + 'px';
    }
    function alignTo(i) {
      if (!rows[i] || !transcript.clientHeight) return;
      sizeSpaces();
      if (i === 0) { transcript.scrollTop = 0; return; }
      const row = rows[i];
      transcript.scrollTop += row.getBoundingClientRect().top - transcript.getBoundingClientRect().top
        + rowOffset(row) - lineOffset();
    }
    function followAtLine() {
      if (!live || !transcript.isConnected || !transcript.clientHeight) return;
      const rect = transcript.getBoundingClientRect();
      const target = rect.top + lineOffset();
      let first = 0, last = rows.length - 1;
      while (first < last) {
        const mid = Math.floor((first + last) / 2);
        if (rows[mid].getBoundingClientRect().bottom < target) first = mid + 1;
        else last = mid;
      }
      showAt(first,true);
    }
    if (guided) transcript.addEventListener('scroll', followAtLine, {passive:true});
    transcript.addEventListener('scroll', () => PGRReadingLayout.remember(transcript), {passive:true});
    transcript.addEventListener('load', e => {
      if (e.target.matches?.('.ip-inline-art:not(.pgr-inline-cg) img')) {artworkChanged = true; schedule();}
    },true);
    // A dialog closing can place a row under a stationary pointer.
    // Only a deliberate movement should replace an explicitly opened line.
    transcript.addEventListener('pointermove', e => {
      if (tools.follow !== 'hover' || e.pointerType === 'touch') return;
      const row = e.target.closest('[data-stage-row]');
      if (row) showAt(Number(row.dataset.stageRow));
    });
    let guide;
    function locateGuide() {
      if (!guide) return;
      const t = transcript.getBoundingClientRect();
      const p = body.getBoundingClientRect();
      guide.style.left = (t.left - p.left) + 'px';
      guide.style.top = (t.top - p.top + t.height * settings.line / 100) + 'px';
      guide.setAttribute('aria-valuenow', String(100 - settings.line));
      guide.setAttribute('aria-valuetext', '距阅读区顶部 ' + settings.line + '%');
    }
    if (tools.follow !== 'top' && tools.follow !== 'select' && body.querySelector('.rs-stage-art')) {
      guide = document.createElement('div');
      guide.className = 'ip-reading-guide';
      guide.setAttribute('role','slider');
      guide.setAttribute('aria-label','场景阅读线');
      guide.setAttribute('aria-orientation','vertical');
      guide.setAttribute('aria-valuemin','15');
      guide.setAttribute('aria-valuemax','85');
      guide.title = '拖动或按上下方向键调整场景阅读线';
      guide.tabIndex = 0;
      function setLine(percent) {
        const before = head.offsetHeight;
        settings.line = Math.round(Math.max(15,Math.min(85,percent)));
        sizeSpaces();
        transcript.scrollTop += head.offsetHeight - before;
        locateGuide();
        if (tools.follow === 'center') followAtLine();
      }
      guide.onpointerdown = e => {
        if (e.button !== 0) return;
        e.preventDefault();
        guide.focus({preventScroll:true});
        guide.setPointerCapture(e.pointerId);
      };
      guide.onpointermove = e => {
        if (!guide.hasPointerCapture(e.pointerId)) return;
        const r = transcript.getBoundingClientRect();
        if (r.height) setLine((e.clientY - r.top) / r.height * 100);
      };
      guide.onlostpointercapture = save;
      guide.onkeydown = e => {
        const dest = {ArrowUp:settings.line-5,ArrowDown:settings.line+5,Home:85,End:15}[e.key];
        if (dest === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        setLine(dest);
        save();
      };
      body.append(guide);
    }

    function personForPortrait() {
      for (let i = index; i >= 0; i--) {
        const line = ctx.lines[i];
        if (!Object.hasOwn(line,'portrait')) continue;
        if (!line.portrait) return;
        const profileName = Object.entries(ctx.book.characters || {})
          .find(([,entry]) => entry.portrait === line.portrait)?.[0];
        const who = profileName || line.speaker;
        if (who) return {who,line};
        return;
      }
    }
    function art(src, label, trigger) {
      if (ctx.onArt) { ctx.onArt(src,label); return; }
      const img = document.createElement('img');
      img.className = 'ip-single-image';
      img.alt = label;
      const modal = dialog(label, img, trigger);
      if (window.ReaderMediaParity) {
        const detach = ReaderMediaParity.attach(img,ctx.book,src,() => {img.alt = label + '暂时无法加载';});
        modal.addEventListener('close',detach,{once:true});
      } else img.src = src;
    }
    function activateImage(img, trigger) {
      const person = img.matches('.rs-stage-portrait') && personForPortrait();
      if (person && (ctx.onPerson || ctx.onSpeaker)) {
        (ctx.onPerson || ctx.onSpeaker)(person.who,person.line,'appearances');
      } else {
        art(img.currentSrc || img.src, img.alt || '插画', trigger);
      }
    }
    function decorateFigure() {
      const fig = body.querySelector('.rs-stage-art');
      if (enlarge) enlarge.disabled = !fig?.querySelector('img:not([hidden]),video');
      if (!fig) return;
      const person = personForPortrait();
      for (const img of fig.querySelectorAll('.rs-stage-portrait,.rs-stage-illustration')) {
        if (img.dataset.ipInteractive) continue;
        img.dataset.ipInteractive = 'true';
        img.tabIndex = 0;
        img.setAttribute('role','button');
        img.setAttribute('aria-haspopup','dialog');
        img.setAttribute('aria-label',img.matches('.rs-stage-portrait') && person ?
          '查看' + person.who + '的资料' : '查看' + (img.alt || '插画'));
        img.addEventListener('click', () => activateImage(img,img));
        img.addEventListener('keydown',e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();e.stopPropagation();activateImage(img,img);
        });
      }
    }

    function showScene(trigger) {
      const scene = body.querySelector('.rs-stage-art');
      if (!scene || !scene.querySelector('img,video')) return;
      const copy = scene.cloneNode(true);
      copy.removeAttribute('data-follow-line');
      copy.classList.add('ip-scene-copy');
      copy.querySelectorAll('.performance-control').forEach(b=>b.remove());
      const video = copy.querySelector('video');
      if (video) {video.removeAttribute('autoplay');video.controls = true;}
      for (const item of copy.querySelectorAll('[data-ip-interactive]')) {
        const act = () => {
          const modal = copy.closest('#dialog,dialog');
          if (modal) modal.close();
          activateImage(item,trigger);
        };
        item.addEventListener('click',act);
        item.addEventListener('keydown', e => {if (e.key === 'Enter' || e.key === ' ') {e.preventDefault();act();}});
      }
      dialog('放大场景', copy, trigger);window.PGRActorInfo?.attachCopy(scene,copy);
    }
    const floater = body.querySelector('.rs-stage-floating');
    if (floater) {
      const large = action('大窗', () => {
        const active = floater.classList.toggle('pgr-roomy-float');
        large.textContent = active ? '小窗' : '大窗';
        PGRUI.setPressed(large,active);
      },'ip-float-size',{variant:'ghost',pressed:false});
      floater.querySelector('.rs-stage-float-tools')?.append(large);
    }

    rows.forEach((row,i) => {
      const line = ctx.lines[i];
      if ((ctx.onPerson || ctx.onSpeaker) && line.speaker && !PGRNarration.isLine(line)) {
        const old = row.querySelector('.rs-stage-speaker');
        if (old) {
          const trigger = button(line.speaker,() => (ctx.onPerson || ctx.onSpeaker)(line.speaker,line,'profile'),'ip-speaker');
          trigger.setAttribute('aria-haspopup','dialog');
          if(ctx.book?.pgr){
            trigger.textContent=line.speakers?.[ctx.lang]||line.speaker;
            window.PGRPersonProfile?.bind(trigger,line,ctx);
          }
          old.replaceWith(trigger);
        }
      }
      if (line.performance && tools.playPerformance) {
        row.append(action('观看演出', () => tools.playPerformance(i),'ip-performance',{icon:'play'}));
      }
    });
    function renderIllustrations(visible) {
      for(const detach of detachedImages.splice(0))detach();
      for(const thumb of transcript.querySelectorAll('.ip-inline-art'))thumb.remove();
      if(visible)rows.forEach((row,i) => {
        const line=ctx.lines[i];
      if (line.cgBefore) {
        PGRInlineCG.render(row,line,art);
        return;
      }
      if (!line.illustration) return;
      const caption = typeof line.caption === 'string' ? line.caption :
        line.caption?.[ctx.lang] || Object.values(line.caption || {}).find(Boolean);
      const label = caption || '剧情插画';
      const thumb = button('',e => art(line.illustration,label,e.currentTarget),'ip-inline-art');
      thumb.setAttribute('aria-label','查看插画');
      thumb.setAttribute('aria-haspopup','dialog');
      const img = document.createElement('img');
      img.loading = 'lazy';img.alt = label;
      const failed=() => {img.remove();thumb.textContent = '查看插画';};
      if(window.ReaderMediaParity) detachedImages.push(ReaderMediaParity.attach(img,ctx.book,line.illustration,failed));
      else {img.onerror=failed;img.src=line.illustration;}
      thumb.append(img);row.append(thumb);
      });
      artworkChanged=true;
      schedule();
    }
    artwork.set(root,renderIllustrations);
    renderIllustrations(tools.showIllustrations!==false);
    alignTo(ctx.index);
    PGRReadingLayout.remember(transcript);
    showAt(ctx.index);
    locateGuide();
    observer = new ResizeObserver(schedule);
    observer.observe(transcript);
    observer.observe(body);
    schedule();
  }
  function stop(root) {if(root) {cleanups.get(root)?.();cleanups.delete(root);}}
  window.IllustratedParity = {enhance,stop,setIllustrations:(root,on)=>artwork.get(root)?.(on)};
})();
