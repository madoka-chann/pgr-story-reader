(() => {
  'use strict';
  let pending = null;
  let frame = 0;
  // A ResizeObserver runs after reflow. Keep the last pre-reflow position per pane.
  const saved = new WeakMap();
  // A route rebuild creates a new transcript. Reuse the stage's row array on
  // every scroll, but measure visibility afresh after choices and reflow.
  const rowsByPane = new WeakMap();

  function readingArea() {
    const paper = document.getElementById('reading');
    if (!paper?.dataset.readingChapter) return null;
    const transcript = paper.querySelector('.rs-stage-illustrated .rs-stage-transcript');
    if (!transcript && paper.classList.contains('stage-host')) return null;
    return {paper, transcript, area: transcript || paper, chapter: paper.dataset.readingChapter};
  }

  function capture(current) {
    if (!current) return null;
    const {paper, transcript, area, chapter} = current;
    const rows = rowsByPane.get(area) || area.querySelectorAll('[data-reading-line]');
    if (!rows.length) return null;
    const top = transcript ? transcript.getBoundingClientRect().top + transcript.clientTop : 0;
    const height = transcript ? transcript.clientHeight : document.documentElement.clientHeight;
    const fraction = transcript ? Number(transcript.dataset.readingGuide) : 0.3;
    const position = top + height * fraction;
    let first = 0, last = rows.length - 1;
    while (first < last) {
      const mid = (first + last) >> 1;
      if (rows[mid].getBoundingClientRect().bottom < position) first = mid + 1;
      else last = mid;
    }
    const row = rows[first];
    const rect = row.getBoundingClientRect();
    // Preserve headings or the end of the page when the reader is outside the text.
    if (!rect.height || position < rect.top - 1 || position > rect.bottom + 1) return null;
    return {paper, chapter, illustrated: Boolean(transcript), id: row.dataset.readingLine,
      fraction, rowFraction: Math.min(1, Math.max(0, (position - rect.top) / rect.height))};
  }

  function sameArea(anchor, current) {
    return anchor && current && anchor.paper === current.paper && anchor.chapter === current.chapter &&
      anchor.illustrated === Boolean(current.transcript);
  }

  function restore(anchor) {
    const current = readingArea();
    if (!sameArea(anchor, current)) return;
    const row = current.area.querySelector('[data-reading-line="' + CSS.escape(anchor.id) + '"]');
    if (!row) return;
    const rect = row.getBoundingClientRect(), pane = current.transcript;
    const top = pane ? pane.getBoundingClientRect().top + pane.clientTop : 0;
    const height = pane ? pane.clientHeight : document.documentElement.clientHeight;
    const guide = pane?.dataset.readingGuide;
    const fraction = guide ? Number(guide) : anchor.fraction;
    const shift = rect.top + rect.height * anchor.rowFraction - top - height * fraction;
    if (Math.abs(shift) < 0.75) return;
    if (pane) pane.scrollTop += shift;
    else window.scrollBy({top: shift, behavior: 'instant'});
  }

  function remember(pane) {
    const current = readingArea();
    if (current?.transcript !== pane) return;
    // A line the page could not yet bring up is not a position to return to; the next resize aligns again.
    if (short) { saved.delete(pane); return; }
    if (sameArea(pending,current)) saved.set(pane,pending);
    else {
      // The anchor is taken at the reading line itself, not at the line lowered for the end of a page.
      const held = slide;
      slide = 0;
      try { saved.set(pane,capture(current)); } finally { slide = held; }
    }
  }

  function resize(pane, sizeSpaces, initialAlignment) {
    const current = readingArea();
    const anchor = sameArea(pending,current) ? pending : saved.get(pane);
    if (sameArea(anchor,current)) {
      sizeSpaces();
      restore(anchor);
      saved.set(pane,anchor);
    } else {
      initialAlignment();
      remember(pane);
    }
  }

  function cancel() {
    cancelAnimationFrame(frame);
    pending = null;
  }

  function preserve(callback) {
    const current = readingArea();
    const anchor = sameArea(pending, current) ? pending : capture(current);
    if (!anchor) return callback();
    cancel();
    pending = anchor;
    let result;
    try {
      result = callback();
      restore(anchor);
    } finally {
      // Layout observers can resize a new transcript one frame after its replacement.
      frame = requestAnimationFrame(() => {
        restore(anchor);
        frame = requestAnimationFrame(() => {restore(anchor); pending = null;});
      });
    }
    return result;
  }

  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    document.addEventListener(type, event => {
      if (event.target.closest?.('#dialog')) return;
      if (pending) cancel();
      aim = null;
    }, {capture:true, passive:true});
  }

  // Page scrolling. The illustrated text lies on the page and the page scrolls it: the heading scrolls away,
  // the toolbar sticks above the text and the line navigation below it, and a phone browser retracts its own
  // bars as on any page. The code that positions and follows the text (stage.js, illustrated-parity.js and
  // the functions above) addresses the transcript as a scrolling pane: its scrollTop, clientHeight, bounding
  // box and scroll events. adopt() keeps that contract on the transcript element: the pane is the part of the
  // window between the stuck toolbar and the line navigation, and its scroll position is the page's.
  // localStorage 'pgr-page-scroll' = 'off' returns to the text scrolling in its own box.
  let paged = true;
  try { paged = localStorage.getItem('pgr-page-scroll') !== 'off'; } catch {}
  const page = document.documentElement;
  if (paged) page.dataset.pgrScroll = 'page';
  const boxOf = Element.prototype.getBoundingClientRect;
  const stages = new WeakMap();
  // pane    the adopted transcript
  // wanted  a page position the stage asked for during the current pass
  // own     where the last scroll made here went; its scroll event is not the reader scrolling
  // aim     the line the stage brought to the reading line, held there until the reader scrolls
  // short   the page was not long enough to bring that line up
  // slide   how far the reading line is lowered at the end of the page, while a scroll is passed on
  let pane = null, wanted = null, own = null, aim = null, short = false, slide = 0, watch = null, guideWatch = null;

  function port(text) {
    const stage = stages.get(text), box = boxOf.call(text);
    const bar = stage.querySelector(':scope > .ss-bar'), nav = stage.querySelector(':scope > .rs-stage-nav');
    const top = bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight : 0;
    const foot = nav && getComputedStyle(nav).position === 'sticky' ? nav.offsetHeight : 0;
    return {box, top, height: Math.max(120, window.innerHeight - top - foot)};
  }
  const readingLine = (text, p) => p.top + p.height * (Number(text.dataset.readingGuide) || 0);
  // Lines that are laid out; those after an unanswered choice are not.
  function shown(text) {
    const rows = rowsByPane.get(text) || text.querySelectorAll(':scope > [data-stage-row]');
    let count = rows.length;
    while (count && !rows[count - 1].getClientRects().length) count--;
    return {rows, count};
  }
  function go(y) {
    if (Math.abs(window.scrollY - y) <= .5) return;
    own = y;
    window.scrollTo({top: y, behavior: 'instant'});
  }
  function scrollPage(y, keep) {
    const max = Math.max(0, page.scrollHeight - window.innerHeight);
    short = y > max + 1;
    y = Math.max(0, Math.min(max, y));
    go(y);
    wanted = keep ? y : null;
    // The reader returns the page to its top when it opens a section, after the stage has put the line
    // being read in place; that line stays where the stage put it.
    if (keep) queueMicrotask(() => {
      if (wanted !== y) return;
      wanted = null;
      go(y);
    });
  }
  // The line that a scroll by `delta` brings to the reading line, and where in that line it falls.
  function aimed(text, p, delta) {
    const {rows, count} = shown(text), at = readingLine(text, p) + delta;
    let low = 0, high = count - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (boxOf.call(rows[mid]).bottom < at) low = mid + 1;
      else high = mid;
    }
    return count ? {row: rows[low], offset: at - boxOf.call(rows[low]).top} : null;
  }
  function place(text, value) {
    const p = port(text), start = window.scrollY + p.box.top - p.top;
    if (value === 0) {
      // From its first line a section is read from above its text: a page still above it stays there.
      const labels = text.previousElementSibling;
      const lead = start - (labels?.matches('.pgr-dialogue-languages') ? labels.offsetHeight : 0);
      aim = wanted = null;
      short = false;
      if (window.scrollY > lead) go(Math.max(0, lead));
    } else if (Number.isFinite(value)) {
      const y = start + value;
      aim = aimed(text, p, y - window.scrollY);
      scrollPage(y, true);
    }
  }
  // Pictures above the aimed line load after it was placed and push it down, and a page that was too short
  // grows; bring the line back until the reader takes over.
  function hold() {
    if (!aim || !pane?.isConnected || !aim.row.isConnected) return;
    const p = port(pane), off = boxOf.call(aim.row).top + aim.offset - readingLine(pane, p);
    if (Math.abs(off) > .75) scrollPage(window.scrollY + off, false);
    else short = false;
    if (!short) remember(pane);
  }
  // The width of the page's scrollbar, for the padding that stands in for it behind a dialog
  // (reading-layout.css). Read only while the scrollbar is there: an open dialog takes it away.
  let bar = -1;
  function gutter() {
    if (document.querySelector('pgr-dialog[open],dialog[open]')) return;
    const width = Math.max(0, window.innerWidth - page.clientWidth);
    if (width !== bar) page.style.setProperty('--pgr-scrollbar', (bar = width) + 'px');
  }
  function measure() {
    gutter();
    if (!pane?.isConnected) return;
    const p = port(pane);
    page.style.setProperty('--pgr-port-top', p.top + 'px');
    // The reading line of the floating scene keeps its place in the window while the page moves under it.
    page.style.setProperty('--pgr-guide-top', p.top + p.height * (Number(pane.dataset.readingGuide) || .5) + 'px');
    page.style.setProperty('--pgr-guide-left', p.box.left + 'px');
  }
  // At the very end of the page the last lines can no longer travel up to the reading line. There the pane
  // reports its top lowered onto the last line, so that reaching the end of the page reads as reaching it.
  function ended(text) {
    if (page.scrollHeight - window.innerHeight - window.scrollY > 1) return 0;
    const {rows, count} = shown(text), p = port(text);
    return count ? Math.max(0, boxOf.call(rows[count - 1]).top + 2 - readingLine(text, p)) : 0;
  }
  // Trace only the immediate, unambiguous part of a reply. Stop at another
  // decision or a shared node, even if the join is a non-speaking action.
  function markReplies(rows, ctx) {
    let nodes;
    const path = start => {
      const ids = new Set();
      for (let n = nodes.get(start); n && !ids.has(n.id); n = nodes.get(n.next)) {
        if ([302,303,305,308].includes(n.type)) break;
        ids.add(n.id);
      }
      return ids;
    };
    rows.forEach((row, i) => {
      const line = ctx.lines[i], options = line.choices;
      if (line.battle || !(options?.length > 1)) return;
      const title = row.querySelector('.pgr-choices-title');
      if (!title) return;
      row.classList.add('pgr-replies');
      const selected = options.findIndex(o => o.id === ctx.choices?.[line.id]);
      if (selected < 0) return;
      const label = document.createElement('span');
      label.className = 'pgr-reply-label';
      label.textContent = '当前分支 ' + String(selected + 1).padStart(2, '0');
      title.append(label);
      const scene = ctx.chapter._scene;
      if (!scene || options.some(o => o.target == null)) return;
      nodes ??= new Map(scene.nodes.map(n => [n.id,n]));
      const choice = line.events?.at(-1);
      if (choice?.type !== 302 || Number(choice.delayKey)) return;
      const alternatives = options.filter((_, k) => k !== selected).map(o => path(o.target));
      const unique = new Set();
      for (const id of path(options[selected].target)) {
        if (alternatives.some(ids => ids.has(id))) break;
        unique.add(id);
      }
      let last;
      for (let j = i + 1; j < rows.length; j++) {
        const next = ctx.lines[j];
        if (!unique.has(next.events?.at(-1)?.id) || next.choices?.length) break;
        last = rows[j];
        last.dataset.replyFrom = line.id;
      }
      if (last) last.classList.add('pgr-reply-end');
    });
  }

  function adopt(text, stage, rows, ctx) {
    if (rows && ctx) markReplies(rows, ctx);
    if (text && rows) rowsByPane.set(text, rows);
    if (!paged || !text || !stage || stages.has(text)) return;
    stages.set(text, stage);
    pane = text;
    aim = null;
    short = false;
    Object.defineProperties(text, {
      scrollTop: {configurable: true, get() { const p = port(text); return p.top - p.box.top; }, set(value) { place(text, Number(value)); }},
      clientHeight: {configurable: true, get() { return port(text).height; }},
      getBoundingClientRect: {configurable: true, value() { const p = port(text); return new DOMRect(p.box.left, p.top + slide, p.box.width, p.height); }}
    });
    guideWatch?.disconnect();
    guideWatch = new MutationObserver(measure);
    guideWatch.observe(text, {attributes: true, attributeFilter: ['data-reading-guide']});
    watch?.disconnect();
    // The text growing (images arriving) is also what gives the page its scrollbar.
    watch = new ResizeObserver(() => { gutter(); hold(); });
    watch.observe(text);
    measure();
  }
  if (paged) {
    window.addEventListener('scroll', () => {
      if (!pane?.isConnected) return;
      // A scroll the stage made is not passed on: the line it placed stays the current one.
      const mine = own !== null && Math.abs(window.scrollY - own) < 1.5;
      own = null;
      // Nor is a page that moves behind an open dialog: reading is paused there (the page is also kept from
      // scrolling then, reading-layout.css).
      if (mine || document.querySelector('pgr-dialog[open],dialog[open]')) return;
      aim = null;
      short = false;
      slide = ended(pane);
      try { pane.dispatchEvent(new Event('scroll')); } finally { slide = 0; }
    }, {passive: true});
    window.addEventListener('resize', () => { measure(); hold(); }, {passive: true});
  }

  // Use the same cover as the game directory. Only the opening backdrop is a
  // safe fallback, as later scenes could reveal an unchosen route.
  let covers;
  function coverFor(book) {
    if (!book || !window.PGRGameDirectoryData) return;
    if (!covers) {
      covers = new Map();
      for (const group of PGRGameDirectoryData) {
        for (const card of group.cards || []) {
          if (card.book && card.art) covers.set(card.book,card.art);
        }
      }
    }
    const file=covers.get(book);
    if (file) return new URL('pgr/game-directory-art/'+encodeURIComponent(file),document.baseURI).href;
  }
  function chapterArt(ctx,show){
    const head=document.querySelector('main .chapter-head');
    if(!head)return;
    const opening=show && ctx.chapter.movie && ctx.lines[0];
    const path=opening && (opening.backgrounds?.[0]?.path || opening.sceneImage);
    const cover=opening && coverFor(ctx.book?.id);
    const image=!cover && path && !/\bBgStory0\.png$/i.test(path) &&
      window.PGRActors?.media(path,window.PGRArt,'art/manifest.js');
    const source=cover || (image && image.w>=image.h && image.src);
    const url=source ? 'url("'+source+'")' : '';
    if(head.style.getPropertyValue('--chapter-art')!==url)head.style.setProperty('--chapter-art',url);
  }
  window.PGRReadingLayout = {
    chapterArt, preserve, remember, resize, adopt,
    stacked: paper => paper.clientWidth < 640
  };
})();
