// 全库搜索里的台词页，原来人物页的功能都在这里：来源、剧情范围、按章节和小节跳、前后文、小说和沉浸式两种打开。
// 选了人没打字，句子来自人物索引，看到哪一节读哪一节；打了字，从全部台词里找。两种都整理成“一节一节的句子”，
// 画成一段段对话。换成“画面”时，同一份结果画成画面卡片。
import { momentsOf, placeOf, plain } from './story-finder.mjs';
import { el, picture } from './story-find-kit.mjs';

// A common word stands in thousands of lines. All of them are counted, this many are kept.
const KEPT = 2000, GROW = 3;
const OF_PERSON = [['', '本人说的'], ['mention', '提到过的都看'], ['others', '别人提到'], ['narration', '旁白提到'], ['choice', '选项里提到'], ['self', '自己提到']];
const OF_WORDS = [['', '全部来源'], ['said', '人物说的'], ['narration', '旁白'], ['choice', '选项']];
const NOVEL = { mode: 'illustrated' }, STAGE = { mode: 'theater' };
const keyOf = row => `l:${row.pair[1].movie || row.pair[1].id}/${row.id}${row.choiceId == null ? '' : `#${row.choiceId}`}`;

export function mountLines(find) {
  const { state, core, positions, lang, body, box, icon, button, item, stand, homeOf, nameOf, sectionName, coverOf, called, mark, faceOf } = find;
  let feed = null, flow = null, index = null, short = null, timer = 0;
  const rowOf = new WeakMap(), indexes = new Map();
  const later = () => { timer ||= setTimeout(() => { timer = 0; if (find.isGone()) return; short?.(); flow?.sync(); }, 140); };

  // --- Which lines count ---
  const sources = who => who ? OF_PERSON : OF_WORDS;
  function fits(row, who) {
    if ((state.read || who && row.there) && stand(row).secret) return false;
    if (!who) return !state.source || (state.source === 'said' ? row.from !== 'narration' && row.from !== 'choice' : row.from === state.source);
    return !state.source ? row.voice : row.mention && (state.source === 'mention' || row.from === state.source);
  }
  // Only the sections with that place, if there is one.
  const sectionsAt = where => where ? new Set(momentsOf('', where, find.about()).hits.map(hit => placeOf(hit).movie)) : null;
  const termOf = who => PGRText.called(who, lang);

  // A feed is a list of sections in reading order: { key, pair, node, order, n }, and `rows` reads the lines of one.
  function secOf(pair) { const { node, order, n } = homeOf(pair); return { key: find.spotOf(pair[0].id, pair[1].id), pair, node, order, n }; }
  const inOrder = list => list.sort((a, b) => a.order - b.order || a.n - b.n);

  // Every line of a person, or every line that names them, from the index of characters.
  function indexFeed({ who, where }) {
    const me = { secs: [], done: false, error: null, list: () => me.secs, count: () => me.secs.reduce((sum, sec) => sum + sec.count, 0), retry: read };
    const there = sectionsAt(where), term = termOf(who); let data;
    async function read() {
      me.error = null;
      try {
        const person = find.personOf(who) || [who, {}, {}];
        if (!indexes.has(who)) indexes.set(who, window.PGRCharacterIndex.query({ person, language: lang, locations: find.locations, custom: find.custom }));
        data = await indexes.get(who);
        const secs = [];
        for (const [id, counts] of data.counts) {
          const count = counts[state.source || 'voice'], pair = count && (!there || there.has(id)) && find.resolve(id);
          // With only the parts that were read, a section nobody opened has nothing to show.
          if (pair && (!(state.read || where) || stand({ pair, id: 'a1' }).opened)) secs.push({ ...secOf(pair), id, count });
        }
        me.secs = inOrder(secs); me.done = true;
      } catch (error) { indexes.delete(who); console.error(error); me.error = error; }
      if (feed === me) later();
    }
    me.rows = async sec => (await data.rows(sec.id)).map(row => ({ pair: sec.pair, id: row.id, choiceId: row.choiceId, text: plain({ [lang]: row.text }, lang), speaker: row.source === 'choice' ? '选项' : row.narration ? '' : row.speaker, face: row.source === 'choice' || row.narration ? '' : row.voice ? who : row.speaker,
      from: row.narration ? 'narration' : row.source, voice: row.voice, mention: row.mention, there: Boolean(where), words: state.source ? term : '' })).filter(row => fits(row, who));
    read();
    return me;
  }

  // --- The lines that hold the words, read part by part ---
  // A search that was cut short goes on where it stopped when it is asked for again.
  const rest = () => { if (state.scan) state.scan.turn = null; };
  function scanFor({ q, who, where }) {
    const base = JSON.stringify([q, who, where, state.scope]), narrow = JSON.stringify([base, state.source, state.read]), some = Boolean(who || state.source || state.read), old = state.scan;
    // Another condition is taken from what is there already. Only when there were too many to keep is everything read again.
    if (!(old && (old.key === narrow || old.key === base && (!some || old.total === old.kept)))) { rest(); state.scan = { key: old?.key === base ? narrow : base, base, secs: new Map(), total: 0, kept: 0, at: 0, part: 0, parts: 0 }; }
    const scan = state.scan;
    if (!scan.done && !scan.turn && !scan.error) readLines(scan, { q, who, where }, scan.key === narrow);
    return scan;
  }
  async function readLines(scan, { q, who, where }, narrowed) {
    const turn = scan.turn = {}, there = sectionsAt(where), term = who && termOf(who);
    scan.error = null;
    if (!scan.at) { scan.secs.clear(); scan.total = scan.kept = 0; }
    try {
      scan.done = await core.scanBody({ custom: find.custom, resolve: id => there && !there.has(id) ? undefined : find.resolve(id), q: core.casefold(q), lang, from: scan.at, alive: () => scan.turn === turn,
        progress: (part, parts) => { Object.assign(scan, { part, parts }); later(); }, done: at => { scan.at = at; },
        hit({ pair, lid, text, speaker, option, narration }) {
          const voice = Boolean(who) && !option && speaker === who, mention = Boolean(who) && text.includes(term);
          if (who && !voice && !mention) return;
          const row = { pair, id: lid, speaker: option ? '选项' : narration ? '' : speaker, face: option || narration ? '' : speaker, from: option ? 'choice' : narration || !speaker ? 'narration' : voice ? 'self' : 'others', voice, mention, there: Boolean(where), words: q };
          if (narrowed && !fits(row, who)) return;
          scan.total++;
          if (scan.kept >= KEPT) return;
          scan.kept++; row.text = plain({ [lang]: text }, lang);
          const key = find.spotOf(pair[0].id, pair[1].id);
          if (!scan.secs.has(key)) scan.secs.set(key, { ...secOf(pair), all: [] });
          scan.secs.get(key).all.push(row);
        } });
    } catch (error) { if (scan.turn === turn) { console.error(error); scan.error = error; } }
    if (scan.turn === turn) { scan.turn = null; later(); }
  }
  function scanFeed(want) {
    const scan = scanFor(want), rowsOf = sec => sec.all.filter(row => fits(row, want.who));
    const list = () => inOrder([...scan.secs.values()].flatMap(sec => { const count = rowsOf(sec).length; return count ? [{ ...sec, count }] : []; }));
    const me = { scan, list, rows: async sec => rowsOf(scan.secs.get(sec.key)), count: () => scan.total > scan.kept ? scan.total : list().reduce((sum, sec) => sum + sec.count, 0),
      get done() { return Boolean(scan.done); }, get error() { return scan.error; }, retry() { scan.error = null; scanFor(want); }, get cut() { return scan.done && scan.total > scan.kept; },
      // Lines that fit may have been left out for others that do not.
      get loose() { return me.cut && scan.key === scan.base && Boolean(want.who || state.source || state.read); } };
    return me;
  }
  // Those who said the lines that were found, the most talkative first. Only people with a face, whom one can tell apart.
  function speakers() {
    const found = new Map();
    for (const sec of state.scan?.secs.values() || []) for (const row of sec.all) if (row.face && faceOf(row.face).face) found.set(row.face, (found.get(row.face) || 0) + 1);
    return [...found].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([name]) => name);
  }

  // --- One line and what can be done with it ---
  const dressed = row => ({ who: row.speaker && el('b', 'sfd-speaker', called(row.speaker)), words: mark(row.text, row.words) });
  const goTo = (row, mode) => find.go(row.pair, row.id, { ...mode, ...row.choiceId == null ? {} : { choiceId: row.choiceId } });
  // In the short list under “全部”. The lines page draws its own, see talk().
  function lineRow(row) {
    const { opened, secret } = stand(row), { who, words } = dressed(row), node = item('sfd-line', keyOf(row), null, who, words, el('small', '', sectionName(row.pair, opened)));
    if (!row.speaker) node.classList.add('sfd-narration');
    if (secret) hide(node, `还没读到的一句，${sectionName(row.pair, opened)}`);
    const host = el('div', 'sfd-row', node); rowOf.set(host, row);
    return host;
  }
  function hide(node, name) { node.classList.add('sfd-secret'); node.setAttribute('aria-label', name); }
  // The same line as a picture of its moment.
  function lineCard(row) {
    const { opened, secret } = stand(row), { who, words } = dressed(row), where = sectionName(row.pair, opened);
    const node = item('sfd-card', keyOf(row), null, el('i', 'sfd-pic'), el('span', 'sfd-words', who, words, el('small', '', `${nameOf(homeOf(row.pair).node)} · ${where}`)));
    if (secret) hide(node, `还没读到的一句，${where}`);
    find.watch(node, target => find.shoot(target, row));
    const host = el('div', 'sfd-row', node); rowOf.set(host, row);
    return host;
  }
  // 一排键只跟着点中的那一句（键盘选中也算），鼠标经过不出现（用户 2026-12-26 决定）。
  // 点台词本身只是选中它，再点几次也不进剧情；只有“小说”“沉浸式”两个键才进（用户 2026-12-24 决定）。
  const nearKey = button('', '', () => toggleNear(tools.previousElementSibling), icon('layers', 17), el('span', '', '前后文'));
  const novelKey = button('', '', () => goTo(rowOf.get(tools.parentElement), NOVEL), icon('book', 17), el('span', '', '小说'));
  const tools = el('div', 'sfd-tools', nearKey, novelKey, button('', '', () => goTo(rowOf.get(tools.parentElement), STAGE), icon('play', 17), el('span', '', '沉浸式')));
  // 把这一章标成读过，或把标过的去掉。句子盖没盖住都在，读者才知道去哪里找；在这里读完的章节去不掉，就不出现。
  const readKey = button('', '', () => readHere?.run(), icon('check', 17), el('span')); let readHere = null;
  tools.append(readKey); tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', '这一句');
  // 气泡旁边放得下就在旁边，放不下就到气泡下面，不撑宽也不伸出去。字换了语言、窗口变了宽窄都会再量一次。
  const fitting = new ResizeObserver(fitTools); let seen = null;
  function fitTools() {
    tools.classList.remove('sfd-under');
    if (!tools.offsetWidth || !tools.closest('.sfd-say')) return;
    const key = tools.getBoundingClientRect(), room = seen.getBoundingClientRect(), left = room.left + seen.clientLeft;
    tools.classList.toggle('sfd-under', key.left < left || key.right > left + seen.clientWidth);
  }
  // From the keyboard: on to the first key that opens the story.
  function enter(node) { dock(node); novelKey.focus({ preventScroll: true }); }
  function dock(node) {
    const host = node?.closest('.sfd-row');
    if (!host) { tools.remove(); return; }
    const main = host.querySelector('.sfd-item');
    if (main.nextElementSibling !== tools) main.after(tools);
    readHere = find.marks()?.here(rowOf.get(host)?.pair); readKey.hidden = !readHere; readKey.lastChild.textContent = readHere?.name || '';
    nearKey.hidden = main.matches('.sfd-card') || Boolean(host.closest('.sfd-group'));
    nearKey.lastChild.textContent = isOpen(rowOf.get(host)) ? '收起' : '前后文'; nearKey.setAttribute('aria-expanded', String(isOpen(rowOf.get(host))));
    const box = host.closest('.sfd-scroll,.sfd-flow');
    if (box && box !== seen) { fitting.disconnect(); seen = box; fitting.observe(tools); fitting.observe(box); }
    if (seen) fitTools();
  }
  const isOpen = row => { const open = state.open[keyOf(row)]; return Boolean(open?.before || open?.after); };

  // --- What is said before and after ---
  const sceneOf = async ([, section]) => section.movie ? PGRLocal.scene(section.movie) : section;
  const around = async row => window.PGRCharacterContext.around(await sceneOf(row.pair), row.id, lang, row.choiceId);
  function nearLine(row, line) {
    const speaker = PGRNarration.isLine(line, line.actionType) ? '' : line.speakers?.[lang] || line.speaker || '';
    const node = el('p', 'sfd-near', speaker && el('b', 'sfd-speaker', called(speaker)), el('span', 'sfd-text', plain(line.text, lang)));
    if (stand({ pair: row.pair, id: line.id }).secret) { node.classList.add('sfd-secret'); node.tabIndex = 0; node.setAttribute('aria-label', '还没读到的一句'); }
    return Object.assign(node, { speaker: line.speakers?.zh || line.speaker || '', told: !speaker });
  }
  function toggleNear(node) {
    const host = node?.closest('.sfd-row'), row = host && rowOf.get(host);
    if (!row || !host.closest('.sfd-talk')) return;
    const key = keyOf(row);
    if (isOpen(row)) delete state.open[key]; else state.open[key] = { before: GROW, after: GROW };
    host.closest('.sfd-sec').redraw(host);
    dock(node);
  }

  // --- A section ---
  // A conversation: whoever was chosen speaks from the right, everybody else from the left. What was said between two
  // lines that were found is one press away, and comes in where it belongs.
  function talk(sec, rows, want, host) {
    let last = '';
    const bubble = (row, content, name, told) => {
      const mine = want.who && name === want.who, same = last === name && !told; last = told ? '' : name;
      const wrap = el('div', `sfd-say${told ? ' sfd-told' : mine ? ' sfd-mine' : ''}${same ? ' sfd-same' : ''}`, !told && picture('sfd-face', [name && faceOf(name).face], called(name)[0] || ''), content);
      return wrap;
    };
    async function redraw(hold) {
      let found;
      try { found = await Promise.all(rows.map(around)); } catch (error) { console.error(error); found = rows.map(() => null); }
      const parts = [], ids = new Set(rows.map(row => String(row.id))); last = '';
      const open = row => state.open[keyOf(row)] || { before: 0, after: 0 }, grow = (row, side) => { const now = state.open[keyOf(row)] ||= { before: 0, after: 0 }; now[side] += GROW; };
      const until = part => { const at = part.rows.findIndex(line => ids.has(String(line.id))); return at < 0 ? part.rows : part.rows.slice(0, at); };
      const said = (row, line) => { const node = nearLine(row, line), { told, speaker } = node; parts.push(bubble(row, node, speaker, told)); };
      const gap = (text, run) => parts.push(button('sfd-gap', '', event => { run(); const all = [...host.children], at = all.indexOf(event.currentTarget), has = node => node.querySelector('.sfd-item'); redraw(all.slice(at).find(has) || all.slice(0, at).findLast(has)); }, text));
      rows.forEach((row, i) => {
        const here = found[i], before = rows[i - 1], prior = found[i - 1];
        const at = prior ? prior.next.rows.findIndex(line => String(line.id) === String(row.id)) : -1;
        if (here && at >= 0) {
          const after = Math.min(open(before).after, at), ahead = Math.min(open(row).before, at - after), between = at - after - ahead;
          prior.next.rows.slice(0, after).forEach(line => said(row, line));
          if (between) gap(`中间还有 ${between} 句`, () => { grow(before, 'after'); grow(row, 'before'); });
          prior.next.rows.slice(at - ahead, at).forEach(line => said(row, line));
        } else if (here) {
          const past = prior ? until(prior.next) : [], after = past.slice(0, before ? open(before).after : 0), all = until(here.previous), ahead = all.slice(0, open(row).before);
          after.forEach(line => said(before, line));
          if (all.length > ahead.length || past.length > after.length) gap(before ? '中间的话' : '前面的话', () => { if (before) grow(before, 'after'); grow(row, 'before'); });
          else if (before) parts.push(el('small', 'sfd-edge', '这里有不同的选择'));
          ahead.toReversed().forEach(line => said(row, line));
        }
        const { opened, secret } = stand(row), told = !row.face, node = item('sfd-line', keyOf(row), null, mark(row.text, row.words));
        const name = row.face || (row.from === 'choice' ? '选项' : ''), same = last === name && name;
        if (name && !(want.who && row.voice) && !same) node.prepend(el('b', 'sfd-speaker', called(row.speaker)));
        if (secret) hide(node, `还没读到的一句，${sectionName(row.pair, opened)}`);
        const wrap = bubble(row, el('div', 'sfd-row', node), name, told && row.from !== 'choice'); if (row.from === 'choice') wrap.classList.add('sfd-chosen');
        rowOf.set(node.parentElement, row); parts.push(wrap);
        if (i === rows.length - 1 && here) {
          const all = until(here.next), after = all.slice(0, open(row).after); after.forEach(line => said(row, line));
          if (all.length > after.length) gap('后面的话', () => grow(row, 'after'));
        }
      });
      const key = hold?.querySelector('.sfd-item')?.dataset.key, active = find.activeNode()?.dataset.key, was = find.activeNode();
      const put = () => { host.replaceChildren(...parts); if (was && !was.isConnected) { const node = [...host.querySelectorAll('.sfd-item')].find(entry => entry.dataset.key === active); if (node) find.setActive(node, was.classList.contains('sfd-auto')); } };
      const stay = key && [...host.querySelectorAll('.sfd-item')].find(entry => entry.dataset.key === key);
      if (!stay) return put();
      const from = stay.getBoundingClientRect().top; put();
      const now = [...host.querySelectorAll('.sfd-item')].find(entry => entry.dataset.key === key);
      if (now) (scroller() || body).scrollTop += now.getBoundingClientRect().top - from;
    }
    return redraw;
  }

  // --- The chapters over the lines ---
  // The name leads to the chapter, the small key beside it opens its sections.
  function tree(list, now, choose) {
    const nav = el('nav', 'sfd-tree'); nav.setAttribute('aria-label', '章节');
    const byNode = new Map(); for (const sec of list) { if (!byNode.has(sec.node.id)) byNode.set(sec.node.id, []); byNode.get(sec.node.id).push(sec); }
    const here = list.find(sec => sec.key === now) || list[0];
    for (const [id, secs] of byNode) {
      const own = id === here.node.id, total = secs.reduce((sum, sec) => sum + sec.count, 0), row = el('div', 'sfd-chap', button('', '', () => choose(secs[0].key), picture('sfd-pic', coverOf(secs[0].node)), el('span', '', nameOf(secs[0].node)), el('small', '', `${total} 句`)));
      if (own) row.dataset.now = '';
      nav.append(row);
      if (secs.length < 2) continue;
      const list_ = el('div', 'sfd-chap-secs'), fold = button('sfd-fold', `${nameOf(secs[0].node)}的小节`, () => open(list_.hidden), icon('down', 14));
      const open = on => {
        if (on && !list_.childElementCount) list_.append(...secs.map(sec => { const node = button('', '', () => choose(sec.key), el('span', '', sectionName(sec.pair, stand({ pair: sec.pair, id: 'a1' }).opened)), el('small', '', String(sec.count))); node.dataset.key = sec.key; if (sec.key === here.key) node.setAttribute('aria-current', 'true'); return node; }));
        list_.hidden = !on; fold.setAttribute('aria-expanded', String(on));
      };
      row.append(fold); nav.append(list_); open(own);
    }
    return nav;
  }
  function openIndex() {
    if (index) return closeIndex();
    const by = document.activeElement;
    index = el('div', 'sfd-index', el('header', '', el('b', '', '选章节'), button('sfd-close', '收起', () => closeIndex(), icon('close', 18))), tree(feed.list(), flow.now(), key => { closeIndex(false); flow.jump(key); }));
    index.by = by; box.append(index);
    index.addEventListener('pointerdown', event => event.stopPropagation());
    const at = index.querySelector('[aria-current]') || index.querySelector('[data-now] button') || index.querySelector('.sfd-chap button'); at?.scrollIntoView({ block: 'center' }); at?.focus({ preventScroll: true });
  }
  function closeIndex(back = true) { if (!index) return false; const { by } = index; index.remove(); index = null; if (back) (by?.isConnected ? by : null)?.focus?.({ preventScroll: true }); if (!back || !by?.isConnected) find.focusInput(); return true; }
  // 点单子外面只是收起它，不会同时点开下面那一句。
  let aside = false;
  box.addEventListener('pointerdown', event => { aside = Boolean(index && !index.contains(event.target)); if (aside) closeIndex(false); });
  box.addEventListener('click', event => { if (aside && event.detail) { event.preventDefault(); event.stopPropagation(); } aside = false; }, true);
  // In a list of chapters the arrows go through the chapters.
  function keyInIndex(event, take) {
    const nav = event.target.closest?.('.sfd-tree');
    if (!nav || !['ArrowUp', 'ArrowDown'].includes(event.key)) return Boolean(nav && event.key === 'Enter');
    const all = [...nav.querySelectorAll('button:not(.sfd-fold)')].filter(node => node.offsetParent), next = all[all.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1)];
    take(); next?.focus(); next?.scrollIntoView({ block: 'nearest' }); return true;
  }

  // --- The page ---
  const scroller = () => flow?.host;
  // The sections from `start` to `end` stand on the page. More come as the reader scrolls, so thousands of lines cost nothing.
  function show(want) {
    const cards = find.cards(), at = state.lines;
    const mine = feed = want.q ? scanFeed(want) : indexFeed(want);
    if (!want.q) rest();
    const host = body, list = el('div', `sfd-flow ${cards ? 'sfd-flow-cards' : 'sfd-talk'}`), meter = el('i', 'sfd-meter', el('i')), note = el('p', 'sfd-count'), foot = el('div', 'sfd-end');
    const up = button('sfd-key sfd-up', '', () => goUp(), icon('down', 16), '看前面的');
    up.hidden = true;
    body.replaceChildren(note, meter, up, list, foot);
    const blocks = new Map(), leaves = new Map(); let busy = false, again = false, dead = false, first = true;
    const all = mine.list;
    const now = () => { const edge = host.getBoundingClientRect().top + 90; let key = at.start; for (const block of list.querySelectorAll('.sfd-sec')) if (block.getBoundingClientRect().top <= edge) key = block.dataset.sec; return key; };
    function leafOf(sec) {
      if (!leaves.has(sec.node.id)) {
        const title = el('h4', '', button('sfd-jump', '', () => openIndex(), picture('sfd-pic', coverOf(sec.node)), el('span', '', nameOf(sec.node)), icon('down', 14)));
        title.firstChild.title = '选章节';
        leaves.set(sec.node.id, el('section', 'sfd-leaf', title));
      }
      return leaves.get(sec.node.id);
    }
    async function build(sec) {
      const opened = stand({ pair: sec.pair, id: 'a1' }).opened, holder = el('div', 'sfd-rows'), node = el('div', 'sfd-sec', el('p', 'sfd-sec-name', sectionName(sec.pair, opened), !opened && el('small', '', '未读')), holder);
      node.dataset.sec = sec.key; blocks.set(sec.key, { node, holder, drawn: 0 });
      await fill(sec);
    }
    async function fill(sec) {
      const block = blocks.get(sec.key); let rows;
      try { rows = await mine.rows(sec); } catch (error) { console.error(error); block.holder.replaceChildren(el('p', 'sfd-note', '这一节没能读出来。'), button('sfd-key', '', () => fill(sec), '再试一次')); return; }
      if (dead || rows.length === block.drawn) { block.node.hidden = !rows.length; return; }
      block.node.hidden = !rows.length; const old = block.drawn; block.drawn = rows.length;
      if (cards) block.holder.append(...rows.slice(old).map(lineCard)); else { block.node.redraw = talk(sec, rows, want, block.holder); await block.node.redraw(); }
    }
    // Puts what is drawn into reading order, also when an earlier section was only found now.
    function order(secs) {
      const seen = [];
      for (const sec of secs) { const block = blocks.get(sec.key), leaf = leafOf(sec); if (!block) continue; if (!seen.includes(leaf)) { if (list.children[seen.length] !== leaf) list.insertBefore(leaf, list.children[seen.length] || null); seen.push(leaf); leaf.at = 1; } if (leaf.children[leaf.at] !== block.node) leaf.insertBefore(block.node, leaf.children[leaf.at] || null); leaf.at++; }
    }
    async function pump() {
      if (busy) { again = true; return; }
      busy = true;
      for (;;) {
        again = false;
        const secs = all(), from = Math.max(0, secs.findIndex(sec => sec.key === at.start)); let to = Math.max(from, secs.findIndex(sec => sec.key === at.end));
        if (!secs.length || dead) break;
        for (const sec of secs.slice(from, to + 1)) { if (!blocks.has(sec.key)) await build(sec); else if (mine.scan) await fill(sec); if (dead) return; order(secs.slice(from, to + 1)); }
        up.hidden = !from;
        if (first) { first = false; find.changed(); }
        find.resume();
        if (to + 1 < secs.length && list.getBoundingClientRect().bottom < host.getBoundingClientRect().bottom + 700) { at.start ||= secs[from].key; at.end = secs[to + 1].key; continue; }
        if (!again) break;
      }
      busy = false; if (!dead) tell();
    }
    function tell() {
      if (mine.loose) { queueMicrotask(() => { if (!dead) find.draw(); }); return; }
      const { done, error } = mine, secs = mine.list(), count = mine.count();
      meter.hidden = Boolean(done || error || !mine.scan); meter.firstChild.style.width = `${mine.scan?.parts ? mine.scan.part / mine.scan.parts * 100 : 2}%`;
      note.textContent = !want.q ? '' : done ? count ? `找到 ${count} 句` : '' : error ? '' : count ? `已找到 ${count} 句，还在读` : '正在读台词…';
      if (!want.q && !done && !error) note.textContent = '正在读这个人的台词…';
      note.hidden = !note.textContent;
      if (done) find.changed();
      foot.replaceChildren(...[
        error && el('p', '', '没能读完台词，请检查网络。'), error && button('sfd-key', '', () => { mine.retry(); tell(); }, '接着读'),
        done && !secs.length && nothing(want),
        done && mine.cut && el('p', '', `只列出前 ${KEPT} 句。多打几个字，或选一个人，会更快找到。`),
        want.who && want.where && done && el('p', '', '还没读到的部分不列在这里。'),
      ].filter(Boolean));
    }
    function nothing({ who, where, q }) {
      const some = state.read || state.source || state.scope !== 'all';
      if (some) return el('p', '', '这些条件下没有台词。');
      if (who && !q) return el('div', 'sfd-actions', el('p', '', `没有收录${called(who)}说的话。`), button('sfd-key', '', () => { find.choose('who', ''); Object.assign(state, { q: who, filter: 'line' }); box.querySelector('.sfd-input').value = who; find.draw(); }, icon('search', 16), '看别人怎么说'));
      return el('p', '', who || where ? `这个范围里没有台词写着“${q}”。` : `没有台词写着“${q}”。换个短一点的词试试。`);
    }
    async function goUp() {
      const secs = all(), from = secs.findIndex(sec => sec.key === at.start); if (from <= 0) return;
      // To the head of this chapter, or of the one before, but not more than a few sections at once.
      let to = from - 1; const { id } = secs[to].node; while (to > 0 && from - to < 6 && secs[to - 1].node.id === id) to--;
      const mark_ = list.querySelector('.sfd-sec'), y = mark_.getBoundingClientRect().top; at.end ||= at.start; at.start = secs[to].key;
      await pump(); host.scrollTop += mark_.getBoundingClientRect().top - y;
    }
    function jump(key) {
      Object.assign(at, { start: key, end: key }); state.on = null; dock(null);
      blocks.clear(); leaves.clear(); list.replaceChildren(); host.scrollTop = 0; busy = false; again = true;
      pump().then(() => { if (!dead) { const node = list.querySelector('.sfd-item'); if (node && !find.activeNode()?.isConnected) find.setActive(node, true); } });
    }
    const onScroll = () => { pump(); };
    host.addEventListener('scroll', onScroll, { passive: true });
    flow = { host, jump, now, sync: () => { if (!dead) { pump(); tell(); } }, stop() { dead = true; host.removeEventListener('scroll', onScroll); } };
    tell(); pump();
  }

  // --- Under “全部” there is only a taste of the lines ---
  function shortPart(want, many, each) {
    const mine = scanFeed(want), note = el('small', ''), all = find.allOf('line', '全部台词'), meter = el('i', 'sfd-meter', el('i')), list = el('div', 'sfd-lines'), end = el('div', 'sfd-end'), groups = new Map();
    const node = find.section('line', '台词', '', null, meter, list, end); node.firstChild.append(note, all);
    const draw = () => {
      const secs = mine.list(), byNode = new Map(); for (const sec of secs) { if (!byNode.has(sec.node.id)) byNode.set(sec.node.id, []); byNode.get(sec.node.id).push(sec); }
      [...byNode.values()].slice(0, many).forEach((own, i) => {
        const id = own[0].node.id, total = own.reduce((sum, sec) => sum + sec.count, 0);
        if (!groups.has(id)) groups.set(id, { node: el('div', 'sfd-group', el('h4', '', picture('sfd-pic', coverOf(own[0].node)), el('span', '', nameOf(own[0].node)))), shown: 0 });
        const group = groups.get(id), rows = own.flatMap(sec => mine.scan.secs.get(sec.key).all.filter(row => fits(row, want.who))).slice(0, each);
        group.more?.remove(); group.node.append(...rows.slice(group.shown).map(row => find.cards() ? lineCard(row) : lineRow(row))); group.shown = rows.length;
        if (total > rows.length) group.node.append(group.more = item('sfd-more', `g:${id}`, () => find.openAll('line', own[0].key), `这一章的 ${total} 句`));
        if (list.children[i] !== group.node) list.insertBefore(group.node, list.children[i] || null);
      });
      while (list.children.length > many) list.lastChild.remove();
      const { done, error } = mine, count = mine.count();
      meter.hidden = Boolean(done || error); meter.firstChild.style.width = `${mine.scan.parts ? mine.scan.part / mine.scan.parts * 100 : 2}%`;
      note.textContent = done || error ? '' : '还在读…'; all.hidden = !count;
      end.replaceChildren(...[error && el('p', '', '没能读完台词，请检查网络。'), error && button('sfd-key', '', () => { mine.retry(); draw(); }, '接着读'), done && !count && el('p', '', state.read ? `读过的部分里没有台词写着“${want.q}”。` : `没有台词写着“${want.q}”。换个短一点的词试试。`)].filter(Boolean));
      if (node.isConnected) find.resume();
    };
    short = () => { if (node.isConnected) draw(); };
    draw();
    return node;
  }

  return { show, short: shortPart, sources, speakers, rest, dock, enter, toggleNear, closeIndex, keyInIndex, scroller,
    stop() { flow?.stop(); flow = null; feed = null; short = null; closeIndex(false); fitting.disconnect(); seen = null; tools.remove(); clearTimeout(timer); timer = 0; },
    // Before the page is drawn another way: the section the reader is in comes first in the new one.
    keepSection(node) { const key = flow && (node?.closest('.sfd-sec')?.dataset.sec || flow.now()); if (key) state.lines = { start: key, end: key }; } };
}
