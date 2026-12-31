(() => {
  'use strict';
  const stages = window.PGRVideo?.stages || {};
  const readingStages = window.PGRVideo?.readingStages || stages;
  const timedPlacements = new Set(['open', 'mid', 'end', 'optional']);
  const byMovie = new Map(), byStage = new Map(), standalone = new Map(), films = new Map();
  const media = id => window.PGRVideo?.videoIds?.[id];
  const auditOf = clip => clip.dialogueAnchor || clip.eventAnchor || clip.afterMovie || clip.sequence || clip.storyBoundary
    ? null : clip.battleEvent;
  const eventOf = clip => auditOf(clip)?.status === 'event' && clip.battleEvent.label ? clip.battleEvent : null;
  const phaseNames = {open:'战斗开场',mid:'战斗中',end:'战斗收尾',optional:'条件触发'};
  const sectionId = id => 'stage-video-' + id;
  function node(tag, cls, label) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (label) el.textContent = siteText(label);
    return el;
  }
  function button(label, click, cls) {
    const el = node('button', cls, label);
    el.type = 'button'; el.onclick = click;
    return el;
  }
  function associate(movie, stage) {
    if (!movie) return;
    if (!byMovie.has(movie)) byMovie.set(movie, new Set());
    byMovie.get(movie).add(stage);
  }
  function attach(books) {
    window.PGRStageDirectory?.link(books);
    byMovie.clear(); byStage.clear(); standalone.clear(); films.clear();
    const scriptBooks = new Map();
    for (const book of books) for (const ch of book.chapters) {
      if (!ch.movie) continue;
      if (!scriptBooks.has(ch.movie)) scriptBooks.set(ch.movie, new Set());
      scriptBooks.get(ch.movie).add(book);
    }
    for (const stage of Object.values(readingStages)) {
      for (const movie of [...stage.before, ...stage.after]) associate(movie, stage);
    }
    const locations = new Map();
    for (const book of books) {
      const variants = window.PGRStageDirectoryData?.[book.id]?.variants || [];
      for (const variant of variants) for (const [index, row] of variant.stages.entries()) {
        const stage = readingStages[row.id] || stages[row.id];
        if (!stage) continue;
        const prefix = book.title.match(/^(?:ER|EX|H)?\d+/)?.[0];
        const code = prefix && row.number != null ? prefix.replace(/^0(?=\d)/, '') + '-' + row.number : '';
        const title = [code, stage.name].filter(Boolean).join('　') || String(row.id);
        byStage.set(stage.stageId, {book, title});
        locations.set(stage.stageId, {book, row, variant, index});
        for (const peer of variant.stages) {
          if (peer !== row && (row.slot == null || peer.slot !== row.slot)) continue;
          for (const id of peer.sections) associate(book.chapters.find(ch => ch.id === id)?.movie, stage);
        }
      }
    }
    for (const stage of Object.values(stages)) {
      if (byStage.has(stage.stageId)) continue;
      const owners = new Set([...stage.before, ...stage.after].flatMap(movie => [...(scriptBooks.get(movie) || [])]));
      if (owners.size === 1) byStage.set(stage.stageId, {book:[...owners][0], title:stage.name});
    }
    const inserts = new Map();
    for (const stage of Object.values(readingStages)) {
      const location = locations.get(stage.stageId);
      const scripts = [...stage.before, ...stage.after];
      const owners = new Set(scripts.flatMap(movie => [...(scriptBooks.get(movie) || [])]));
      const archiveBook = location?.book || (owners.size === 1 ? [...owners][0] : null);
      if (!location) byStage.set(stage.stageId, {book:archiveBook, title:stage.name || String(stage.stageId)});
      // External map tiles can point to a script in a different archive book.
      const book = location?.row.externalSections?.length && owners.size === 1 ? [...owners][0] : archiveBook;
      if (!book) continue;
      const embedded = new Set(window.PGRBattleReader?.sequenceVideoIds(stage.stageId) || []);
      const clips = stage.videos.filter(clip => {
        const story = window.PGRVideo?.storyAnchors?.[clip.id];
        const original = media(clip.id)?.referencedBy?.length, audit = auditOf(clip);
        return !embedded.has(clip.id) && !(story && (!audit || story.stageId === stage.stageId))
          && (audit || (!original && media(clip.id)?.file));
      });
      if (!clips.length && stage.videos.some(clip => eventOf(clip) && embedded.has(clip.id))) {
        const source = window.PGRBattleReader?.mapEntry(stage.stageId, book);
        if (source) standalone.set(stage.stageId, {book:book.id, chapter:source.id, line:window.PGRBattleReader.firstLineId(stage.stageId)});
      }
      const battleAnchors = Object.values(window.PGRVideo?.storyAnchors || {}).filter(
        entry => entry.battleMovie && entry.stageId === stage.stageId);
      if (!clips.length && !battleAnchors.length) continue;
      const slots = movies => movies.map(movie => book.chapters.findIndex(ch => ch.movie === movie));
      const before = slots(stage.before), after = slots(stage.after);
      if ([...before,...after].includes(-1)) continue;
      let battleAt = before.length ? Math.max(...before)+1 : Math.min(...after);
      let recapAt = after.length ? Math.max(...after)+1 : battleAt;
      if (after.length && battleAt > Math.min(...after)) continue;
      const timed = clip => timedPlacements.has(clip.placement);
      const phases = clips.filter(timed).sort((a,b) => (a.readingOrder ?? a.order) - (b.readingOrder ?? b.order));
      const recaps = clips.filter(clip => !timed(clip));
      if (scripts.length === 0) {
        // No script to stand in: the films are a section of their own, in the order of the map.
        if (!location || location.row.sections.length || location.row.externalSections?.length) continue;
        const next = location.variant.stages.slice(location.index+1).flatMap(row => row.sections)
          .find(id => book.chapters.some(ch => ch.id === id));
        const shown = [...phases, ...recaps].filter(clip => media(clip.id)?.file);
        if (!shown.length) continue;
        const chapter = {id:sectionId(stage.stageId), title:/* 原文 */ [byStage.get(stage.stageId).title, '战斗影像'].join(' · '),
          stageMediaOnly:true, lines:shown.map(clip => window.PGRBattleReader.film(stage.stageId, clip)), languages:book.languages};
        if (!inserts.has(book)) inserts.set(book, []);
        inserts.get(book).push({at:next ? book.chapters.findIndex(ch => ch.id === next) : book.chapters.length, order:location.index, chapter});
        standalone.set(stage.stageId, {book:book.id, chapter:chapter.id, mediaOnly:true});
        continue;
      }
      for (const entry of battleAnchors) {
        const source = [...(scriptBooks.get(entry.movie) || [])]
          .flatMap(owner => owner.chapters).find(ch => ch.movie === entry.movie);
        if (!source || book.chapters.some(ch => ch.movie === entry.movie)) continue;
        const id = 'stage-story-' + stage.stageId + '-' + entry.movie;
        const chapter = {...source, id, title:/* 原文 */ [byStage.get(stage.stageId).title, '战中剧情'].join(' · '),
          regionalNames:{}, battleMovieStage:stage.stageId};
        if (!inserts.has(book)) inserts.set(book, []);
        inserts.get(book).push({at:battleAt, order:location?.index ?? stage.order, chapter});
        if (!standalone.has(stage.stageId)) standalone.set(stage.stageId, {book:book.id, chapter:id});
        associate(entry.movie, stage);
      }
      // The battle lies between the script before it and the one after it. Its films close the first or, without one, open the second.
      const last = [battleAt-1, 'after'], first = [battleAt, 'before'];
      place(before.length ? last : first, phases);
      place(after.length ? [recapAt-1, 'after'] : last, recaps);
      function place([at, side], group) {
        const shown = group.filter(clip => media(clip.id)?.file), host = book.chapters[at];
        if (!shown.length) return;
        if (!films.has(host.movie)) films.set(host.movie, []);
        films.get(host.movie).push({stageId:stage.stageId, side, clips:shown});
        if (!standalone.has(stage.stageId)) standalone.set(stage.stageId,
          {book:book.id, chapter:host.id, line:window.PGRBattleReader.film(stage.stageId, shown[0]).id});
      }
    }
    const together = books.map(book => {
      const rows = inserts.get(book);
      if (!rows) return book;
      const chapters = book.chapters.slice();
      // Reverse insertion preserves game map order when two stages share a text boundary.
      rows.sort((a,b) => a.at-b.at || a.order-b.order);
      for (const row of rows.reverse()) chapters.splice(row.at,0,row.chapter);
      return {...book, chapters};
    });
    window.PGRText?.name({books:together});
    return together;
  }
  function label(clip) {
    const phase = auditOf(clip)?.status === 'phase' ? phaseNames[clip.placement] : clip.phase;
    return [phase, clip.title || clip.configTitle || String(clip.id)].filter(Boolean).map(name => siteText(name)).join(' · ');
  }
  function title(stage) {
    return byStage.get(stage.stageId)?.title || stage.name || String(stage.stageId);
  }
  function playlist(host, stage, lang, {initialId, autoplay} = {}) {
    const section = node('section', 'sv-playlist'), list = node('div', 'sv-clips'), area = node('div', 'sv-media');
    section.dataset.svStage = stage.stageId;
    list.setAttribute('role','group'); list.setAttribute('aria-label','选择过场');
    section.append(list, area); host.append(section);
    const items = new Map();
    function select(clip, start) {
      const info = media(clip.id);
      area.querySelector('video')?.pause();
      area.replaceChildren();
      for (const [id, el] of items) el.setAttribute('aria-pressed', String(id === clip.id));
      const frame = node('div', 'sv-frame'), player = node('video');
      player.playsInline = true; player.preload = 'metadata';
      player.src = info.file; player.dataset.svVideo = clip.id;
      player.setAttribute('aria-label', label(clip));
      player.addEventListener('error', () => {
        const msg = node('p', 'sv-error', '本地视频未能播放：' + label(clip));
        msg.setAttribute('role', 'status'); frame.append(msg);
        player.addEventListener('loadedmetadata',()=>msg.remove(),{once:true});
      }, {once:true});
      PGRReaderVideo.mount(player,frame,info.playback,lang);
      area.append(frame);
      if (start) PGRReaderVideo.play(player);
    }
    for (const clip of stage.videos) {
      const available = Boolean(media(clip.id)?.file);
      const el = button(label(clip) + (available ? '' : ' · 本地缺片'), () => select(clip, true));
      el.dataset.svClip = clip.id; el.disabled = !available;
      items.set(clip.id, el); list.append(el);
    }
    const ready = stage.videos.filter(clip => media(clip.id)?.file);
    const initial = ready.find(clip => String(clip.id) === String(initialId)) || ready[0];
    if (initial) select(initial, autoplay);
    else area.append(node('p', 'sv-error', '这段剧情暂无可播放的本地影像。'));
  }
  function modal(name,host=document.body,origin=document.activeElement) {
    const d = node('dialog','sv-dialog'), head = node('header','sv-head');
    const heading = node('h2','',name), dismiss = button('关闭', () => d.close());
    d.setAttribute('aria-label',name); head.append(heading,dismiss); d.append(head);
    host.append(d);
    window.ReaderStage?.pauseForDialog?.();
    const dispose = () => {
      d.querySelector('video')?.pause(); d.remove();
      window.removeEventListener('hashchange', close);
      if (origin?.isConnected) origin.focus({preventScroll:true});
    };
    const close = () => { if (d.open) d.close(); };
    d.addEventListener('close',dispose,{once:true});
    window.addEventListener('hashchange',close);
    d.showModal(); return d;
  }
  function open(stage, lang, clipId) {
    const dialog = modal(title(stage) + ' · 关卡影像');
    playlist(dialog, stage, lang, {initialId:clipId, autoplay:clipId != null});
  }
  function readerLinks(host, movie, lang) {
    host.querySelector('.sv-reading-links')?.remove();
    const targets = byMovie.get(movie);
    if (!targets?.size) return;
    const wrap = node('span','sv-reading-links');
    for (const stage of targets) {
      const text = targets.size > 1 ? title(stage) + ' · 关卡影像' : '关卡影像';
      const el = button(text, () => open(stage, lang));
      el.dataset.svOpenStage = stage.stageId; wrap.append(el);
    }
    host.append(wrap);
  }
  function archive(lang) {
    const d = modal('影像回顾');
    const updates = node('a', '', '查看更新影片');
    updates.href = 'video-updates/index.html';
    updates.target = '_blank';
    updates.rel = 'noopener';
    d.append(updates);
    const groups = new Map();
    for (const stage of Object.values(stages)) {
      const location = byStage.get(stage.stageId);
      const group = location?.book?.regionalNames?.[lang] || location?.book?.title || '其他已定位关卡';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(stage);
    }
    const list = node('div', 'sv-archive'); d.append(list);
    for (const [name, entries] of groups) {
      const group = node('details');
      group.append(node('summary','',name));
      for (const stage of entries) {
        const entry = button(title(stage) + ' · ' + stage.videos.length + ' 段', () => open(stage, lang));
        entry.dataset.svOpenStage = stage.stageId; group.append(entry);
      }
      list.append(group);
    }
  }
  // Sections and stage links of the time when battle films stood apart from the text. They lead to the film in it.
  function formerSection(id) {
    const stageId = /^stage-(?:video|recap)-(\d+)$/.exec(id || '')?.[1];
    return stageId ? standalone.get(Number(stageId)) : undefined;
  }
  window.PGRStageCinematics = {attach, archive, readerLinks, dialog:modal, formerSection, films:movie => films.get(movie) || [],
    // The release's stage calls this. Films in the text are paused by reader-video.js.
    pause() {},
    hasStages:() => Object.keys(stages).length > 0, entry:id => standalone.get(Number(id))};
})();
