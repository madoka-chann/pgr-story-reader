// 全库搜索，一个框。这里是外框、分类、条件、键盘和跳转；结果分在三个文件里：
// story-find-lines.mjs 台词页，story-find-places.mjs 地点页和出场的画面，story-find-pictures.mjs 看图找。
// 和 story-finder.mjs 同一个文件下载，由 library-search.js 打开。
import { PLACES } from './story-finder-lists.mjs';
import { everyone, momentsOf, mountThread, pictureAt, placesLike, plain, standing, visitedPlaces } from './story-finder.mjs';
import { el, figure, isField, picture, placePicture, recent, titleOf } from './story-find-kit.mjs';
import { mountLines } from './story-find-lines.mjs';
import { mountPlaces } from './story-find-places.mjs';
import { mountPictures } from './story-find-pictures.mjs';
import { mountMarks } from './story-find-marks.mjs';
import { mountPhone } from './story-find-phone.mjs';

const KINDS = [['all', '全部'], ['chapter', '章节'], ['person', '人物'], ['place', '地点'], ['line', '台词']];
const ABOUT = [['line', '台词'], ['scene', '画面'], ['file', '档案'], ['thread', '顺着读']];
const SCOPES = [['all', '全库'], ['chapter', '本节'], ['book', '本章']];
// What a chapter is, in the words the directory uses.
const TYPES = [['main', '主线'], ['side', '支线'], ['role', '角色故事'], ['more', '活动和番外']], ROLE = new Set(['间章旧闻', '本我回廊', '相约纪事']);
const DONE = [['', '读没读都看'], ['unread', '没读'], ['reading', '读到一半'], ['complete', '读完']];
// How many of each kind stand under “全部”, and how many a longer list adds at a time.
const SHORT = { chapter: 3, person: 8, place: 4, line: [5, 2] }, PAGE = { chapter: 30, person: 48, place: 60, scene: 24 };
const spots = new Set(PLACES.map(([name]) => name));
const typeOf = node => node.isMain ? 'main' : ROLE.has(node.sub) ? 'role' : node.kind === '支线' ? 'side' : 'more';
// What one step back brings again.
const STEP = ['q', 'filter', 'who', 'where', 'view', 'scope', 'type', 'done', 'cast', 'force', 'story', 'source', 'more', 'top', 'on', 'lines', 'read', 'marks'];
const fresh = () => ({ more: {}, top: 0, on: null, lines: {}, marks: '' });

/**
 * `core` is what library-search.js shares. `state` is what an earlier search left behind, so that it opens as it was.
 * `reading`: the reader comes from a page of the story. `closed(state)` and `left(to, from)` report back.
 */
export function mountFind({ ctx, core, positions, state, start = {}, reading, closed, left }) {
  const { icon, faceOf, forcesOf, findChapters, chapters } = PGRGameDirectory.find, lang = ctx.lang || 'zh', fine = matchMedia('(pointer: fine)').matches;
  const locations = core.locate(ctx.books), custom = core.customOf(ctx.books);
  for (const [key, value] of Object.entries({ q: '', filter: 'all', scope: 'all', who: '', where: '', view: 'line', type: '', done: '', sort: 'lines', cast: '', force: '', story: '', source: '', look: 'list', read: false, past: [], open: {}, ...fresh() })) state[key] ??= value;
  if (!reading && ['chapter', 'book'].includes(state.scope)) state.scope = 'all';
  let gone = false, persons = null, ranked = null, active = null, timer = 0, busy = false, laid = null, aim = null;
  // Whoever is in the index of scenes. (The two modules import each other, so it is read here, not above.)
  const seen = new Set(everyone.map(([name]) => name)), runs = new WeakMap(), before = document.activeElement;

  // --- What there is to find ---
  let nodes = [], homes = new Map(), sectionIds = new Map();
  const spotOf = (book, section) => JSON.stringify([book, section]);
  // The chapters as the directory names them, and the place of every section in them.
  function learn() {
    nodes = chapters({ books: ctx.books, positions }); homes = new Map();
    nodes.forEach((node, order) => {
      const sections = node.entries?.length ? node.entries.map(at => [at.book, at.section]) : node.bookIds.flatMap(id => (ctx.books.find(book => book.id === id)?.chapters || []).map(section => [id, section.id]));
      sections.forEach(([book, section], i) => { const key = spotOf(book, section); if (!homes.has(key)) homes.set(key, { node, order, n: i + 1 }); });
    });
    sectionIds = new Map([...locations.keys()].map(id => [id.toLowerCase(), id]));
  }
  function homeOf([book, section]) {
    const key = spotOf(book.id, section.id);
    if (!homes.has(key)) homes.set(key, { node: { id: `book-${book.id}`, title: titleOf(book, lang) }, order: nodes.length + ctx.books.indexOf(book), n: book.chapters.indexOf(section) + 1 });
    return homes.get(key);
  }
  // A kind of story is a condition of the lines and the scenes. This section and this chapter count everywhere.
  const scopeNow = () => !state.scope.startsWith('t:') || ['line', 'place', 'scene'].includes(page()) ? state.scope : 'all';
  function inScope(pair) {
    const scope = scopeNow(), [book, section] = pair;
    if (scope === 'all') return true;
    if (scope.startsWith('t:')) { const { node } = homeOf(pair), kind = scope.slice(2); return typeOf(node) === kind || node.sub === kind; }
    return book.id === ctx.book?.id && (scope === 'book' || section.id === ctx.chapter?.id);
  }
  const resolve = id => locations.get(id)?.find(inScope);
  const about = () => ({ resolve, positions });
  // Opened here, or marked as read together with its chapter.
  const wasRead = ([book, section]) => Boolean(positions[spotOf(book.id, section.id)]) || marks.markOf(book.id);
  const nameOf = node => node.code ? `${node.code} ${node.title}` : node.title;
  // A section that was not opened yet is named by its number only, as in 找一幕.
  const sectionName = (pair, opened) => opened || !pair[1].movie ? titleOf(pair[1], lang) : `第 ${homeOf(pair).n} 节`;
  const stand = ({ pair, id }) => pair[1].movie ? standing(pair, parseInt(String(id).slice(1)), positions) : { opened: true, secret: false };
  const coverOf = node => Object.assign([node.coverUrl, node.plainCover], { portrait: node.isPortraitCover });
  // Names can hold the game's word for the commander, as in “露西亚&【kuroname】”.
  const called = name => plain({ [lang]: PGRText.called(name, lang) }, lang);
  const alias = person => called(person[0]);
  // Everybody by the number of their lines. Nameless voices have no face and are left out of the suggestions.
  function everybody() {
    if (!persons) return [];
    if (ranked?.scope !== scopeNow()) ranked = { scope: scopeNow(), list: core.rankPeople(persons, '', resolve).sort((a, b) => b[2] - a[2]).map(([person]) => person).filter(([name]) => faceOf(name).face) };
    return ranked.list;
  }
  const met = person => Object.entries(person[2]).some(([id, [, line]]) => { const pair = resolve(id); return pair && !stand({ pair, id: line }).secret; });
  // 一个人在哪几章说过话，按阅读顺序。人物的筛选和排序都从这里来。
  const chaptersOf = person => { const found = new Map(); for (const id of Object.keys(person[2])) { const pair = resolve(id), home = pair && homeOf(pair); if (home) found.set(home.node.id, home); } return [...found.values()].sort((a, b) => a.order - b.order); };
  const fitsPerson = person => (!state.cast || (state.cast === 'play') === forcesOf(person[0]).length > 0) && (!state.force || forcesOf(person[0]).includes(state.force)) && (!state.story || chaptersOf(person).some(({ node }) => typeOf(node) === state.story));
  function sorted(people) {
    if (state.sort === 'name') return people.toSorted(byName);
    if (state.sort === 'lines') return people;
    const rank = new Map(people.map(person => { const list = chaptersOf(person); return [person, state.sort === 'first' ? list[0]?.order ?? Infinity : -list.length]; }));
    return people.toSorted((a, b) => rank.get(a) - rank.get(b));
  }
  // What the reader asks for: the chosen person and place, or those named in the box beside other words, and the rest.
  function wanted() {
    const words = state.q.trim().split(/\s+/).filter(Boolean); let { who, where } = state;
    if (words.length > 1) {
      const take = known => { const i = words.findIndex(known); return i < 0 ? '' : words.splice(i, 1)[0]; };
      who ||= take(word => seen.has(word) || persons?.some(([name]) => name === word));
      where ||= take(word => spots.has(word));
    }
    return { who, where, q: words.join(' ') };
  }
  // The page that answers it.
  function page({ who, where, q } = wanted()) {
    if (state.marks) return 'marks';
    if (who) return state.view === 'file' || state.view === 'thread' ? state.view : state.view === 'scene' && !q ? where ? 'place' : 'scene' : 'line';
    return where && !q ? 'place' : q && state.filter === 'line' ? 'line' : q ? 'results' : 'idle';
  }

  // --- Going there ---
  async function go(pair, line, reading_) {
    if (busy) return;
    const [book, section] = pair, here = ctx.book && ctx.chapter && [ctx.book.id, ctx.chapter.id];
    const from = reading && here ? { book: here[0], chapter: here[1], line: positions[spotOf(...here)]?.line, mode: PGRHome.settings.mode } : null;
    recent.add(state.q.trim()); keep();
    busy = true; root.setAttribute('aria-busy', 'true');
    try { await ctx.onJump(book.id, section.id, line, reading_ || {}); } finally { busy = false; root.removeAttribute('aria-busy'); }
    // The story could not be read. The page has said so, and the search stays.
    if (gone || positions[JSON.stringify([book.id])]?.chapter !== section.id) return;
    left({ book: book.id, chapter: section.id }, from); close(false);
  }
  // On the directory a chapter is found there. Anywhere else it opens where the reader left it.
  const treeNow = () => [...document.querySelectorAll('.lt-root')].find(item => item.checkVisibility());
  function goChapter(node) {
    const tree = treeNow();
    recent.add(state.q.trim());
    // Closing may draw the directory anew, so it is looked up again.
    if (tree && !node.id.startsWith('book-')) { close(false); treeNow()?.dispatchEvent(new CustomEvent('pgr-chapter', { detail: node.id })); return; }
    const [at] = node.entries || [], book = ctx.books.find(item => item.id === (at?.book || node.bookIds[0]));
    const last = positions[JSON.stringify([book?.id])]?.chapter, section = book?.chapters.find(item => item.id === (at?.section || last)) || book?.chapters[0];
    if (section) go([book, section]);
  }
  const step = () => { keep(); state.past.push(Object.fromEntries(STEP.map(key => [key, structuredClone(state[key])]))); };
  // A person or a place becomes a tag in the box. Words that only led to this name have done their work.
  function choose(key, name) {
    recent.add(state.q.trim()); step();
    const both = key === 'who' ? state.where : state.who;
    Object.assign(state, { [key]: name, q: '', source: '', read: false, ...fresh(), view: both ? 'scene' : 'line' }); input.value = '';
    draw(); focusInput();
  }
  function drop(key) {
    // Taking the tag off leads back to where it was picked, unless something else was typed since.
    if (!input.value && state.past.length && !state.past.at(-1)[key]) return back();
    Object.assign(state, { [key]: '', past: [], ...fresh() }); turnTo();
  }
  function back() { Object.assign(state, state.past.pop()); input.value = state.q; laid = state.top; draw(); focusInput(); }
  // The whole list of one kind.
  function openAll(id, at) { step(); Object.assign(state, { filter: id, ...fresh() }); if (at) state.lines = { start: at, end: at }; draw(); focusInput(); }

  // --- The frame ---
  const root = el('div', 'sfd'), box = el('div', 'sfd-box'), input = el('input', 'sfd-input');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '搜索'); root.dataset.storyFind = '';
  const button = (cls, name, run, ...content) => { const node = el('button', cls, ...content); node.type = 'button'; node.dataset.slot = 'story-find'; if (name) { node.setAttribute('aria-label', name); node.title = name; } node.onclick = run; return node; };
  input.dataset.slot = 'story-find';
  Object.assign(input, { type: 'text', value: state.q, maxLength: 80, autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  for (const [name, value] of Object.entries({ role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'sfd-results', 'aria-autocomplete': 'list', 'aria-label': '搜索章节、人物、地点或台词' })) input.setAttribute(name, value);
  const chips = el('span', 'sfd-chips'), clear = button('sfd-clear', '清空', () => { type(''); focusInput(true); }, icon('close', 16));
  const shut = button('sfd-close', '关闭搜索', () => close(), icon('close', 22)), top = el('header', 'sfd-top', el('div', 'sfd-field', icon('search', 24), chips, input, clear), shut);
  const group = (cls, name) => { const node = el('div', cls); node.setAttribute('role', 'group'); node.setAttribute('aria-label', name); return node; };
  const tabs = group('sfd-tabs', '只看一类'), conds = group('sfd-conds', '条件'), looks = group('sfd-looks', '列表或画面');
  const readKey = button('sfd-read', '', () => { state.read = !state.read; turnTo(); }, icon('history', 18), el('i'), el('span'));
  // 读者在别处读过的章节，见 story-find-marks.mjs。
  const marksKey = button('sfd-marks-key', '', () => marks.open(), icon('book', 18), el('span', '', '设置阅读进度'));
  const side = el('div', 'sfd-side', readKey, marksKey, looks), bar = el('div', 'sfd-bar', tabs, conds, side), body = el('div', 'sfd-scroll'), hint = el('span', ''), live = el('p', 'sfd-live');
  body.id = 'sfd-results'; live.setAttribute('role', 'status');
  const keyHint = (sign, name) => el('span', '', el('kbd', '', sign), name);
  const keys = el('footer', 'sfd-keys', keyHint('↑ ↓', '选'), keyHint('Enter', '打开'), hint, keyHint('Esc', '返回'));
  // The strip stands outside the results, which are drawn again and again.
  const guide = el('div', 'sfd-guide');
  box.append(top, bar, guide, body, keys, live); root.append(box);
  const phone = mountPhone({ root, box, body, top, bar, tabs, conds, side, button, icon, changed: () => { if (!gone) drawBar(wanted(), page()); } });

  const focusInput = always => { if (fine || always) input.focus({ preventScroll: true }); };
  function type(words) { input.value = words; typed(); }
  function typed() {
    Object.assign(state, { q: input.value, ...fresh() });
    if (state.q && ['file', 'thread', 'scene'].includes(state.view)) state.view = 'line';
    clearTimeout(timer); timer = setTimeout(draw, state.q ? 90 : 0);
  }
  function turnTo() { Object.assign(state, fresh()); draw(); focusInput(); }
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; clearTimeout(timer); });
  input.addEventListener('compositionend', () => { composing = false; typed(); });
  input.addEventListener('input', event => { if (!composing && !event.isComposing) typed(); });

  // --- The row above the results: which kind, under which conditions ---
  const pressable = (options, value, run, sign) => options.map(([id, label]) => { const node = button('', '', () => run(id), sign?.[id] && icon(sign[id], 18), el('span', '', label)); node.setAttribute('aria-pressed', String(value === id)); node.dataset.id = id; return node; });
  let condKey = '', waitingBar = 0;
  // A menu that was closed stays on the page, hidden.
  const menuOpen = () => Boolean(document.querySelector('[data-slot=select-content][data-open]'));
  function drawBar(want, at) {
    const { who, where, q } = want;
    // A person has their own four pages, as far as there is something on them.
    const pages = who ? ABOUT.filter(([id]) => id === 'line' || id === 'scene' && seen.has(who) || id === 'file' && !where && PGRPersonProfile.hasArchives(who) || id === 'thread' && !where && core.follows(who)) : at === 'place' ? [] : KINDS;
    tabs.hidden = !pages.length || at === 'marks';
    tabs.replaceChildren(...pressable(pages, who ? at === 'place' ? 'scene' : at : state.filter, id => { if (who) state.view = id; else state.filter = id; state.source = ''; turnTo(); }));
    const kind = at === 'idle' || at === 'results' ? state.filter : '', set = key => value => { state[key] = value; turnTo(); }, list = [];
    if (at === 'line') {
      if (!who) list.push({ key: 'who', name: '谁说的', none: '', options: [['', '谁说的都看'], ...lines.speakers().map(name => [name, called(name)])], run: name => name && chooseSpeaker(name) });
      list.push({ key: 'source', name: '来源', none: '', options: lines.sources(who), run: set('source') });
    }
    if (at === 'marks') { /* no conditions */ } else if (['line', 'place', 'scene'].includes(at)) {
      const subs = [...new Set(nodes.map(node => node.sub).filter(Boolean))];
      list.push({ key: 'scope', name: '剧情范围', none: 'all', options: [['all', '全部剧情'], ...reading ? SCOPES.slice(1) : [], ...TYPES.map(([id, label]) => [`t:${id}`, label]), ...subs.map(sub => [`t:${sub}`, siteText(sub)])], run: set('scope') });
    } else if (reading && !['file', 'thread'].includes(at)) list.push({ key: 'scope', name: '找的范围', none: 'all', options: SCOPES, run: set('scope'), value: scopeNow() });
    if (kind === 'chapter') list.push({ key: 'type', name: '哪类章节', none: '', options: [['', '全部章节'], ...TYPES], run: set('type') }, { key: 'done', name: '读到哪里', none: '', options: DONE, run: set('done') });
    if (kind === 'person') {
      const forces = [...new Set(everybody().flatMap(([name]) => forcesOf(name)))].sort((a, b) => (a === '不明') - (b === '不明'));
      list.push({ key: 'sort', name: '怎么排', none: null, options: [['lines', '说话多的在前'], ['chapters', '出场多的在前'], ['first', '先出场的在前'], ['name', '按名字排']], run: set('sort') },
        { key: 'cast', name: '哪类人物', none: '', options: [['', '全部人物'], ['play', '可操作角色'], ['story', '剧情人物']], run: set('cast') },
        { key: 'force', name: '阵营', none: '', options: [['', '全部阵营'], ...forces.map(name => [name, siteText(name)])], run: set('force') },
        { key: 'story', name: '在哪出场', none: '', options: [['', '出场不限'], ...TYPES], run: set('story') });
    }
    const value = item => item.value ?? state[item.key], used = list.filter(item => item.none !== null && value(item) !== item.none), count = at === 'marks' ? 0 : used.length + Number(state.read);
    // The menus stay the same nodes while nothing about them changes, so an open one is not pulled away.
    const key = JSON.stringify([list.map(item => [item.key, value(item), item.options]), count]);
    if (key !== condKey && menuOpen()) { cancelAnimationFrame(waitingBar); waitingBar = requestAnimationFrame(() => { if (!gone) drawBar(wanted(), page()); }); } else if (key !== condKey) {
      condKey = key;
      // The menu gave the focus back to its key. The next arrow is meant for the results.
      const held = conds.contains(document.activeElement) || document.activeElement.closest('[data-slot=select-content]');
      conds.replaceChildren(...list.map(item => {
        const menu = PGRUI.select(item.options, value(item), item.run, { label: item.name, size: 'sm' }), node = el('span', 'sfd-cond', menu);
        node.dataset.key = item.key; node.dataset.name = item.name; node.toggleAttribute('data-used', used.includes(item)); return node;
      }), ...count ? [button('sfd-reset', '', () => { for (const item of used) state[item.key] = item.none; state.read = false; turnTo(); }, icon('close', 14), `清掉 ${count} 个条件`)] : []);
      if (held) focusInput();
    }
    conds.hidden = !conds.childElementCount;
    // One key in one place. It says what it means for this kind.
    readKey.lastChild.textContent = kind === 'person' ? '遇到过的' : kind === 'place' ? '去过的' : '读过的';
    readKey.lastChild.dataset.whole = kind === 'person' ? '只看遇到过的' : kind === 'place' ? '只看去过的' : '只看读过的';
    readKey.setAttribute('aria-pressed', String(state.read)); readKey.hidden = ['file', 'thread', 'marks'].includes(at); marksKey.hidden = readKey.hidden || !marks.can();
    looks.hidden = ['file', 'thread', 'place', 'marks'].includes(at);
    looks.replaceChildren(...pressable([['list', '列表'], ['cards', '画面']], state.look, id => { keepPlace(); state.look = id; draw(); focusInput(); }, { list: 'list', cards: 'film' }));
    for (const node of looks.children) node.setAttribute('aria-label', `${node.textContent}显示`);
    phone.sync(count);
    bar.hidden = [...bar.children].every(node => node.hidden || node.className === 'sfd-side' && [...node.children].every(item => item.hidden));
    hint.replaceChildren(...at === 'line' && !cards() ? [el('kbd', '', '→'), '前后文'] : []);
    // The box itself.
    root.dataset.page = at; root.dataset.idle = String(at === 'idle'); root.dataset.look = cards() && at !== 'place' ? 'cards' : 'list';
    clear.hidden = !input.value;
    const tagged = [['who', 'users'], ['where', 'place']].filter(([key]) => state[key]);
    chips.replaceChildren(...tagged.map(([key, sign]) => button('sfd-chip', `去掉${called(state[key])}`, () => drop(key), key === 'who' && faceOf(state.who).face ? picture('sfd-face', [faceOf(state.who).face], state.who[0]) : icon(sign, 16), el('span', '', called(state[key])), icon('close', 13))));
    const small = matchMedia('(max-width: 480px)').matches;
    input.placeholder = phone.narrow() ? '搜索' : state.who || state.where ? small ? '再打几个字' : state.where ? '再打几个字，找这里的台词' : '再打几个字，找这个人的话' : small ? '一句话、人、地点或章节' : '一句话、一个人、一个地点、一章';
    live.textContent = '';
  }
  // Whoever said one of the lines that were found. The words stay.
  function chooseSpeaker(name) { step(); Object.assign(state, { who: name, view: 'line', source: '', ...fresh() }); draw(); focusInput(); }
  const cards = () => state.look === 'cards';

  // --- One thing that can be chosen. Without `run` it is a line, whose own keys lead on ---
  let serial = 0;
  function item(cls, key, run, ...content) {
    const node = button(`sfd-item ${cls}`, '', null, ...content);
    node.onclick = null; node.id = `sfd-${++serial}`; node.dataset.key = key; node.tabIndex = -1; node.setAttribute('role', 'option');
    if (run) runs.set(node, run);
    return node;
  }
  body.addEventListener('click', event => {
    const node = event.target.closest('.sfd-item');
    if (!node) return;
    const run = runs.get(node);
    // A line only gets uncovered and shows what can be done with it, however often it is pressed.
    if (run) run(event); else { setActive(node); node.classList.add('sfd-shown'); }
  });
  // `auto`: the search itself points at the first result, which must not uncover it.
  function setActive(node, auto = false) {
    if (active !== node) active?.classList.remove('sfd-on', 'sfd-auto');
    active?.removeAttribute('aria-selected');
    active = node || null; state.on = auto ? state.on : active?.dataset.key || null;
    if (active) { active.classList.add('sfd-on'); active.classList.toggle('sfd-auto', auto); active.setAttribute('aria-selected', 'true'); input.setAttribute('aria-activedescendant', active.id); if (!auto) active.scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
    if (!auto) lines.dock(active);
  }
  function mark(text, words) {
    const q = core.casefold(words), span = el('span', 'sfd-text'), at = []; let small = '', from = 0, done = 0;
    if (!q) { span.textContent = text; return span; }
    // Folding may change the length of a text (“…” becomes three dots), so every folded letter remembers where it came from.
    for (const letter of text) { const folded = core.casefold(letter); small += folded; for (let i = 0; i < folded.length; i++) at.push([from, from + letter.length]); from += letter.length; }
    for (let i = small.indexOf(q); i >= 0; i = small.indexOf(q, i + q.length)) { const [start] = at[i], [, end] = at[i + q.length - 1]; span.append(text.slice(done, start), el('mark', '', text.slice(start, end))); done = end; }
    span.append(text.slice(done));
    return span;
  }

  // --- Chapters, people and places ---
  function section(id, name, note, all, ...content) {
    const node = el('section', 'sfd-part', el('header', 'sfd-head', el('h3', '', name), note && el('small', '', note), all), ...content);
    node.dataset.part = id; node.setAttribute('aria-label', name);
    return node;
  }
  const allOf = (id, label) => button('sfd-all', '', () => openAll(id), label, icon('next', 14));
  function chapterItem(node) {
    const read = { complete: '读完', reading: '读到一半' }[node.status];
    return item('sfd-chapter', `n:${node.id}`, () => goChapter(node), picture('sfd-pic', coverOf(node)),
      el('span', 'sfd-words', el('b', '', nameOf(node)), el('small', '', [node.cycleLabel, node.regionName, read].filter(Boolean).join(' · '))));
  }
  function sectionItem(pair) {
    const { node } = homeOf(pair), opened = wasRead(pair);
    return item('sfd-chapter', `c:${spotOf(pair[0].id, pair[1].id)}`, () => go(pair), picture('sfd-pic', coverOf(node)),
      el('span', 'sfd-words', el('b', '', titleOf(pair[1], lang)), el('small', '', [nameOf(node), opened && '读过'].filter(Boolean).join(' · '))));
  }
  // Without a face there is only a name, which is a word among words.
  function personItem(name, label = called(name), run = () => choose('who', name)) {
    const { face, portrait, role } = faceOf(name);
    if (!face) return item('sfd-word', `p:${name}`, run, icon('users', 16), label);
    const node = item('sfd-person', `p:${name}`, run, cards() && !portrait ? figure('sfd-face', role, face, label[0]) : picture('sfd-face', cards() ? [portrait, face] : [face], label[0]), el('b', '', label));
    // 立绘载入失败会换成小头像，小头像本来就是方的。
    const img = cards() && portrait && node.querySelector('img'); if (img) { img.classList.add('sfd-portrait'); img.addEventListener('error', () => img.classList.remove('sfd-portrait'), { once: true }); }
    return node;
  }
  function peopleList(people) {
    const known = people.filter(([name]) => faceOf(name).face), others = people.filter(person => !known.includes(person)), show = person => personItem(person[0], alias(person));
    return [known.length && el('div', 'sfd-persons', ...known.map(show)), others.length && el('div', 'sfd-recents', ...others.map(show))].filter(Boolean);
  }
  // 地点在列表里是一行一条，在画面里是一张图。人物两边都是卡片：列表是大头像，画面是立绘，要一眼认得出是谁。
  const boxOf = id => id === 'place' && !cards() ? 'sfd-chapters sfd-rows-place' : `sfd-${id}s`;
  const placeItem = name => !cards() ? item('sfd-chapter', `w:${name}`, () => choose('where', name), placePicture(pictureAt(name)), el('span', 'sfd-words', el('b', '', siteText(name)), el('small', '', `${momentsOf('', name, about()).hits.length} 处画面`))) : item('sfd-place', `w:${name}`, () => choose('where', name), placePicture(pictureAt(name)), el('b', '', siteText(name)));
  // Longer lists come a page at a time.
  function pageOf(id, list, create, each = PAGE[id]) {
    const grid = el('div', boxOf(id)), shown = list.slice(0, each * (state.more[id] || 1));
    grid.append(...shown.map(create));
    if (shown.length < list.length) {
      const more = item('sfd-more', `m:${id}`, () => { state.more[id] = (state.more[id] || 1) + 1; const next = list.slice(shown.length, shown.length + each).map(create); more.replaceWith(...next); if (shown.length + each < list.length) next.at(-1).after(more); shown.push(...next); setActive(next[0]); watchAll(); }, '再显示一些');
      grid.append(more);
    }
    return grid;
  }
  const fitsChapter = node => (!state.read || node.status !== 'unread') && (state.filter !== 'chapter' || (!state.type || typeOf(node) === state.type) && (!state.done || node.status === state.done)) && (scopeNow() === 'all' || node.bookIds.includes(ctx.book?.id));

  function chapterPart(q, short) {
    const found = findChapters(nodes, q).filter(([, node]) => fitsChapter(node)), folded = core.casefold(q), sections = [];
    // Sections are neither of a kind nor read to the end, so those conditions leave them out.
    if (state.filter !== 'chapter' || !state.type && !state.done) for (const id of locations.keys()) { const pair = resolve(id); if (pair && (!state.read || wasRead(pair)) && (core.casefold(titleOf(pair[1], lang)).includes(folded) || core.casefold(pair[1].movie) === folded)) sections.push(pair); }
    // A chapter that is only named after its people comes after the sections whose own title fits.
    const list = [...found.filter(([rank]) => rank < 3).map(([, node]) => node), ...sections, ...found.filter(([rank]) => rank >= 3).map(([, node]) => node)];
    if (!list.length) return null;
    const create = entry => Array.isArray(entry) ? sectionItem(entry) : chapterItem(entry), more = short && list.length > short;
    return { near: found.some(([rank]) => rank < 3) || sections.length ? 2 : 0, node: section('chapter', '章节', '', more && allOf('chapter', '全部章节'), short ? el('div', 'sfd-chapters', ...list.slice(0, short).map(create)) : pageOf('chapter', list, create)) };
  }
  const byName = (a, b) => alias(a).localeCompare(alias(b), PGRText.locale);
  function personPart(q, short) {
    if (!persons) return null;
    let list = core.rankPeople(persons, core.casefold(q), resolve).filter(([person, places]) => places && (!state.read || met(person)));
    if (!list.length) return null;
    // A face says more than a name alone, so among equal matches those with one come first.
    const sure = list.filter(([p, , , rank]) => !rank || faceOf(p[0]).face), near = !list[0][3] ? 3 : list[0][3] < 2 && faceOf((sure[0] || list[0])[0][0]).face ? 2 : 0;
    let people = [...sure, ...list.filter(entry => !sure.includes(entry))].map(([person]) => person);
    if (!short) people = sorted(people.filter(fitsPerson));
    if (!people.length) return null;
    const count = short || PAGE.person * (state.more.person || 1), more = short && people.length > short;
    return { near, node: section('person', '人物', '', more && allOf('person', '全部人物'), ...peopleList(people.slice(0, count)), !short && people.length > count && item('sfd-more', 'm:person', () => { state.more.person = (state.more.person || 1) + 1; keep(); laid = state.top; draw(); }, '再显示一些')) };
  }
  function placePart(q, short) {
    const been = state.read && visitedPlaces(about()), list = placesLike(q).filter(name => !been || been.has(name));
    if (!list.length) return null;
    return { near: list[0] === q.trim() ? 3 : 1, node: section('place', '地点', '', short && list.length > short && allOf('place', '全部地点'), short ? el('div', boxOf('place'), ...list.slice(0, short).map(placeItem)) : pageOf('place', list, placeItem)) };
  }

  // --- What the reader read last ---
  // The reader keeps the last sixty sections with a line of each. Older ones are only known by their place.
  function readSections() {
    let marks = []; const found = new Map();
    try { marks = JSON.parse(localStorage.getItem('pgr:story:v1:history')) || []; } catch { /* no records */ }
    for (const mark of Array.isArray(marks) ? marks : []) { const pair = resolve(sectionIds.get(String(mark?.scene).toLowerCase())); if (pair && !found.has(pair[1])) found.set(pair[1], [pair, mark.quote]); }
    for (const key of Object.keys(positions).reverse()) {
      let at; try { at = JSON.parse(key); } catch { continue; }
      if (!Array.isArray(at) || at.length !== 2) continue;
      const book = ctx.books.find(entry => entry.id === at[0]), entry = book?.chapters.find(part => part.id === at[1]);
      if (entry && !found.has(entry) && inScope([book, entry])) found.set(entry, [[book, entry], '']);
    }
    return [...found.values()];
  }
  function lastItem([pair, quote]) {
    const { node } = homeOf(pair), done = positions[spotOf(pair[0].id, pair[1].id)]?.readToEnd;
    return item('sfd-chapter sfd-last', `c:${spotOf(pair[0].id, pair[1].id)}`, () => go(pair), picture('sfd-pic', coverOf(node)),
      el('span', 'sfd-words', el('b', '', titleOf(pair[1], lang)), quote && el('span', 'sfd-text', plain({ [lang]: quote }, lang)), el('small', '', `${nameOf(node)} · ${done ? '读完了' : '读到一半'}`)));
  }
  function lastPart(many) {
    const list = readSections();
    return list.length ? section('last', '最近读过', '', many && list.length > many && button('sfd-all', '', () => { state.read = true; turnTo(); }, '全部读过的', icon('next', 14)), many ? el('div', 'sfd-chapters', ...list.slice(0, many).map(lastItem)) : pageOf('chapter', list, lastItem)) : null;
  }
  function recentPart() {
    const words = recent.get();
    return words.length ? section('recent', '最近搜过', '', button('sfd-all', '', () => { recent.set([]); draw(); focusInput(); }, '清除'), el('div', 'sfd-recents', ...words.map(word => item('sfd-word', `r:${word}`, () => { type(word); focusInput(); }, icon('history', 16), word)))) : null;
  }
  function followPart() {
    const name = core.following();
    return name ? el('div', 'sfd-actions', button('sfd-key', '', () => { choose('who', name); state.view = 'thread'; draw(); }, icon('book', 18), `接着读${called(name)}的故事`), button('sfd-key sfd-quiet', '', () => { core.follow(''); draw(); }, '不再跟读')) : null;
  }

  // --- Nothing typed yet ---
  function idlePart() {
    const { filter, read } = state;
    if (filter === 'line') return [el('p', 'sfd-note', '打出那句话里的几个字就行，记不全也没关系。也可以先选一个人，再看这个人说过的话。'), lastPart(5)];
    if (filter === 'chapter') { const list = nodes.filter(fitsChapter); return [list.length ? section('chapter', '按阅读顺序', '', null, pageOf('chapter', list, chapterItem)) : el('p', 'sfd-note', '没有这样的章节。')]; }
    if (filter === 'person') {
      if (!persons) return [el('p', 'sfd-note', '正在读取人物…')];
      const list = sorted(everybody().filter(person => (!read || met(person)) && fitsPerson(person)));
      return [list.length ? pageOf('person', list, person => personItem(person[0], alias(person))) : el('p', 'sfd-note', state.cast || state.force || state.story ? '没有这样的人物。' : '还没有遇到过谁。读几节再来看。'), !list.length && read && marks.empty()];
    }
    const been = read && visitedPlaces(about()), places = PLACES.map(([name]) => name).filter(name => !been || been.has(name));
    if (filter === 'place') return [places.length ? pageOf('place', places, placeItem) : el('p', 'sfd-note', '还没有去过这里的地点。读几节再来看。'), !places.length && marks.empty()];
    if (read) {
      const last = lastPart(), marked = nodes.filter(node => node.bookIds.some(marks.markOf) && (scopeNow() === 'all' || node.bookIds.includes(ctx.book?.id)));
      return [last, marked.length && section('chapter', '标成读过的章节', '', null, pageOf('chapter', marked, chapterItem)), !last && !marked.length && el('p', 'sfd-note', '还没有读过的小节。'), !last && !marked.length && marks.empty()];
    }
    return pictures.idle({ people: everybody(), places, ready: Boolean(persons) });
  }
  function resultPart(want) {
    const { q, where } = want, only = state.filter, short = only === 'all' && SHORT, parts = [];
    const add = (id, make) => { if (only === 'all' || only === id) { const part = make(); if (part) parts.push(part); } };
    if (!where) add('chapter', () => chapterPart(q, short?.chapter));
    add('person', () => personPart(q, short?.person));
    if (!where) add('place', () => placePart(q, short?.place));
    // Whoever types a name wants that person before the chapters they appear in.
    const list = parts.sort((a, b) => b.near - a.near).map(part => part.node);
    if (only === 'all') list.push(lines.short(want, ...SHORT.line));
    if (!list.length) list.push(el('p', 'sfd-note', !persons && only === 'person' ? '正在读取人物…' : state.read ? `读过的部分里没有找到“${q}”。` : only === 'place' ? `没有叫“${q}”的地点。这里只有 ${PLACES.length} 个常见地点，别处的场面请搜台词。` : `没有找到“${q}”。`));
    return list;
  }
  function filePart(name) {
    const file = PGRPersonProfile.archives(name), host = el('div', 'sfd-detail');
    if (!file) return [el('p', 'sfd-note', `没有收录${called(name)}的档案。`)];
    host.append(file);
    return [host];
  }
  function threadPart(name) {
    const host = el('div', 'sfd-detail');
    mountThread({ container: host, name, state, books: ctx.books, resolve: id => locations.get(id)?.[0], section: ctx.chapter, positions, lang, back: el('span'),
      onJump: (id, chapter, mode) => { core.follow(name); const book = ctx.books.find(entry => entry.id === id); return go([book, book.chapters.find(entry => entry.id === chapter)], undefined, mode); } });
    return [host];
  }

  // --- Pictures of the very moment ---
  // They come from the story itself, so each one is drawn only when it is about to be seen, two at a time.
  const waiting = new WeakMap(), eye = new IntersectionObserver(entries => { for (const { isIntersecting, target } of entries) if (isIntersecting) { eye.unobserve(target); waiting.get(target)?.(target); } }, { root: body, rootMargin: '240px' });
  const unwatched = new Set();
  function watch(node, run) { waiting.set(node, run); unwatched.add(node); }
  function watchAll() { for (const node of unwatched) if (node.isConnected) { unwatched.delete(node); eye.observe(node); } }
  const painted = new Set(), films = new WeakMap(), queue = []; let drawing = 0;
  const wipe = keepers => { for (const node of painted) if (!keepers || !node.isConnected) { PGRActors.stop(node); painted.delete(node); } };
  async function filmOf([, section_]) {
    if (!section_.movie) return section_.lines || [];
    const [scene] = await Promise.all([PGRLocal.scene(section_.movie), PGRLocal.movieAssets()]);
    if (!films.has(scene)) films.set(scene, PGRIntegration.enrich(scene, {}, lang, PGRHome.settings.commanderGender));
    return films.get(scene);
  }
  function shoot(card, row) { queue.push([card, row]); nextShot(); }
  async function nextShot() {
    if (drawing >= 2 || !queue.length) return;
    const [card, row] = queue.shift(); drawing++;
    try {
      const line = !gone && card.isConnected && (await filmOf(row.pair)).find(entry => entry.id === row.id), stage = card.querySelector('.sfd-pic');
      if (line && !gone && card.isConnected) { PGRActors.paint(stage, line, PGRArt, { base: 'art/manifest.js', replay: false, portraits: true, backgrounds: true, art: true, externalClock: true }); painted.add(stage); }
    } catch (error) { console.error(error); }
    drawing--; nextShot();
  }

  // --- The parts of the page ---
  const find = { state, core, custom, positions, lang, reading, locations, body, box, cards, icon, faceOf, button, item, section, pageOf, mark, called, stand, homeOf, nameOf, sectionName, coverOf, spotOf, resolve, about, met, seen, page,
    personOf: name => persons?.find(([key]) => key === name), personItem, placeItem, peopleList, boxOf, lastPart, recentPart, followPart, allOf, openAll, choose, chooseSpeaker, drop, turnTo, focusInput, go, draw, setActive, watch, watchAll, shoot, resume, alias, everybody, ctx, learn, keepPlace, nodes: () => nodes, marks: () => marks,
    // The page of what was read: turned to like any other, one step back leaves it.
    turnPage(to) { step(); Object.assign(state, { ...fresh(), ...to }); input.value = state.q = ''; draw(); body.querySelector('h2')?.focus({ preventScroll: true }); },
    swapPage(to) { Object.assign(state, to); draw(); body.querySelector('h2')?.focus({ preventScroll: true }); }, leavePage, keepTop() { if (gone) return; laid = scroller().scrollTop; draw(); },
    activeNode: () => active, isGone: () => gone, changed: () => drawBar(wanted(), page()), say: text => { live.textContent = text; } };
  const marks = mountMarks(find), lines = mountLines(find), places = mountPlaces(find), pictures = mountPictures(find);
  const scroller = () => lines.scroller() || body;

  // --- Drawing ---
  function draw() {
    if (gone) return;
    clearTimeout(timer);
    active = null; unwatched.clear(); queue.length = 0; eye.disconnect(); lines.stop();
    const want = wanted(), at = page(want);
    drawBar(want, at);
    if (['file', 'thread', 'marks'].includes(at)) body.removeAttribute('role'); else body.setAttribute('role', 'listbox');
    if (at !== 'line' && !(at === 'results' && state.filter === 'all')) lines.rest();
    body.className = `sfd-scroll sfd-at-${at}`;
    guide.replaceChildren(...[marks.lead(at)].filter(Boolean));
    const parts = at === 'marks' ? marks.page() : at === 'line' ? null : at === 'results' ? resultPart(want) : at === 'place' ? places.place(want) : at === 'scene' ? places.scenes(want) : at === 'file' ? filePart(want.who) : at === 'thread' ? threadPart(want.who) : idlePart();
    if (parts) { body.replaceChildren(...parts.filter(Boolean)); body.scrollTop = 0; } else lines.show(want);
    wipe(true); resume(); settle(); watchAll();
  }
  // Points at what was chosen before, or else at the first result.
  function resume() {
    if (aim) {
      const node = [...body.querySelectorAll('.sfd-item')].find(entry => entry.dataset.key === aim.key);
      if (node) { if (aim.on) setActive(node); node.scrollIntoView({ block: 'center' }); aim = null; }
    }
    const node = state.on && !(active && active.isConnected && active.dataset.key === state.on) && [...body.querySelectorAll('.sfd-item')].find(entry => entry.dataset.key === state.on);
    if (node) setActive(node);
    // Lines of an earlier chapter may arrive later. As long as the reader has not moved, the first result is the one.
    else if ((!active?.isConnected || active.classList.contains('sfd-auto')) && !state.on) {
      const first = wanted().q && body.querySelector('.sfd-item');
      if (first && first !== active) setActive(first, true);
    }
    watchAll();
  }
  // Back in an earlier search the list is as long as before only after a moment. A reader who has moved is left alone.
  let settling = 0;
  function settle() {
    clearInterval(settling);
    const to = laid; laid = null;
    if (!to) return;
    const until = Date.now() + 6000; let calm = 0;
    const try_ = () => { const host = scroller(); host.scrollTop = to; calm = Math.abs(host.scrollTop - to) < 3 ? calm + 1 : 0; if (calm > 4 || Date.now() > until) clearInterval(settling); };
    settling = setInterval(try_, 60); try_();
  }
  for (const type_ of ['wheel', 'pointerdown', 'keydown']) root.addEventListener(type_, () => { clearInterval(settling); aim = null; }, { passive: true, capture: true });
  // Another drawing of the same results keeps the reader at the same one.
  function keepPlace() {
    const host = scroller(), edge = host.getBoundingClientRect().top + 4, shown = active?.isConnected && !active.classList.contains('sfd-auto') ? active : [...host.querySelectorAll('.sfd-item')].find(node => node.getBoundingClientRect().top >= edge);
    lines.keepSection(shown); aim = shown && host.scrollTop > 4 || shown === active && shown ? { key: shown.dataset.key, on: shown === active && !shown.classList.contains('sfd-auto') } : null;
  }

  // Opened from the menu of the directory, the page of what was read has no search behind it.
  function leavePage() { if (state.past.length) back(); else close(); }

  // --- Keys ---
  function stepBack() {
    if (phone.close() || lines.closeIndex()) return;
    if (state.marks && !input.value) leavePage();
    else if (state.direct && state.who === state.direct && !state.where && !input.value) close();
    // Words typed since the last step go first, then the step itself.
    else if (state.past.length && ['', state.past.at(-1).q].includes(input.value)) back();
    else if (input.value) { type(''); focusInput(); }
    else if (state.where || state.who) drop(state.where ? 'where' : 'who');
    else if (state.filter !== 'all' || state.read) { state.filter = 'all'; state.read = false; turnTo(); }
    else close();
  }
  // The nearest result in that direction. Lists go up and down, pictures and faces also sideways.
  function move(dx, dy) {
    const items = [...body.querySelectorAll('.sfd-item')].filter(node => node.offsetParent);
    if (!active?.isConnected) { if (dy > 0 && items.length) setActive(items[0]); return dy > 0; }
    const from = active.getBoundingClientRect(); let best = null, least = Infinity;
    for (const node of items) {
      if (node === active) continue;
      const to = node.getBoundingClientRect(), level = Math.abs(to.top - from.top) < from.height / 2;
      const away = dy > 0 ? to.top - from.bottom : dy < 0 ? from.top - to.bottom : dx > 0 ? to.left - from.right : from.left - to.right;
      if (away < -3 || dx && !level) continue;
      const score = dx ? away : away * 6 + Math.abs(to.left + to.width / 2 - from.left - from.width / 2);
      if (score < least) { least = score; best = node; }
    }
    if (best) setActive(best); else if (dy < 0) { setActive(null); scroller().scrollTop = 0; } else if (dy > 0) scroller().scrollTop += 200;
    return Boolean(best) || dy !== 0;
  }
  function key(event) {
    if (event.isComposing || composing) return;
    const own = event.target.closest?.('.sfd'), take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (menuOpen()) return;
    if (event.key === 'Escape') { take(); if (!event.repeat) stepBack(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' || event.key === '/' && !isField(event.target)) { take(); input.focus(); input.select(); return; }
    if (event.key === 'Tab') {
      const stops = [...root.querySelectorAll('button:not([tabindex="-1"]),input,select,summary,a[href],[tabindex="0"]')].filter(node => node.checkVisibility() && !node.disabled), edge = event.shiftKey ? stops[0] : stops.at(-1), notice = PGRNotice.buttons();
      // The notice at the foot of the page comes after everything here.
      const told = notice.indexOf(document.activeElement), next = told >= 0 ? notice[told + (event.shiftKey ? -1 : 1)] || (event.shiftKey ? stops.at(-1) : stops[0]) : document.activeElement === edge && (event.shiftKey ? notice.at(-1) : notice[0]);
      if (next) { take(); next.focus(); return; }
      if (!own || document.activeElement === edge) { take(); (event.shiftKey ? stops.at(-1) : stops[0])?.focus(); }
      return;
    }
    // Enter on the notice presses its own key.
    if (event.target.closest?.('.pgr-notices')) return;
    if (event.ctrlKey || event.metaKey || event.altKey || lines.keyInIndex(event, take)) return;
    const on = page();
    if (['file', 'thread', 'marks'].includes(on) || isField(event.target) && event.target !== input || event.target.closest?.('[data-slot^=select]')) return;
    const way = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[event.key];
    if (way) {
      if (way[0] && on === 'line' && !cards()) { if (way[0] > 0 && active && !active.classList.contains('sfd-auto') && (event.target !== input || input.selectionStart === input.value.length)) { take(); lines.toggleNear(active); } return; }
      if ((way[1] || !event.shiftKey) && move(...way)) take(); return;
    }
    if (event.key === 'Enter' && (event.target === input || !own)) {
      take(); clearTimeout(timer);
      if (state.q !== input.value || timer && !body.childElementCount) typed();
      const node = active?.isConnected ? active : body.querySelector('.sfd-item');
      if (!node) return;
      // What is still covered is uncovered first. From a line the next press is on its key “小说”.
      if (node.classList.contains('sfd-secret') && node.classList.contains('sfd-auto')) setActive(node); else if (runs.has(node)) runs.get(node)(); else { setActive(node); lines.enter(node); }
    } else if (event.key === 'Backspace' && event.target === input && !input.value && (state.who || state.where)) { take(); drop(state.where ? 'where' : 'who'); }
  }
  root.addEventListener('keydown', event => event.stopPropagation());
  root.addEventListener('pointerdown', event => { if (event.target === root) close(); });
  // The page behind stands still.
  root.addEventListener('wheel', event => { if (!event.target.closest('.sfd-scroll,.sfd-index')) event.preventDefault(); }, { passive: false });
  const hold = event => { if (!root.contains(event.target) && !event.target.closest?.('.pgr-notices,[data-slot^=select],[role=listbox]')) (fine ? input : shut).focus({ preventScroll: true }); };
  const away = () => close(false);

  function keep() { state.top = scroller().scrollTop; }
  function close(back_ = true) {
    if (gone) return;
    if (!busy) keep();
    gone = true; phone.stop(); lines.rest(); lines.stop(); clearTimeout(timer); clearInterval(settling); eye.disconnect(); wipe();
    document.removeEventListener('focusin', hold); PGRScreen.page.removeEventListener('popstate', away);
    // Off first: the reading page watches this attribute to know when it may go on.
    root.removeAttribute('open'); root.remove(); telling.disconnect(); for (const name of TOLD) delete document.body.dataset[name];
    if (back_ && before?.isConnected) before.focus({ preventScroll: true });
    // The directory behind shows what was marked, and keeps the focus on the same key.
    if (marks.changed()) document.dispatchEvent(new CustomEvent('pgr-read-marks'));
    closed(state);
  }

  // What stands outside this panel (the notices, the lists of the conditions) reads its state from <body>. In the styles
  // `body:has(>.sfd …) something` would say it without a script, but Chromium then works out a large part of the page's
  // styles again after every single change anywhere in it.
  const TOLD = ['find', 'findPhone', 'findBar', 'findTools'];
  function tell() {
    const on = { find: '', findPhone: root.dataset.phone, findBar: bar.isConnected && !bar.hidden ? '' : undefined, findTools: root.querySelector('.sfd-tools') ? '' : undefined }, { dataset } = document.body;
    for (const name of TOLD) if (on[name] === undefined) delete dataset[name]; else if (dataset[name] !== on[name]) dataset[name] = on[name];
  }
  const telling = new MutationObserver(tell); telling.observe(root, { childList: true, subtree: true, attributeFilter: ['hidden', 'data-phone'] });

  // --- Start ---
  // From a name anywhere on the site: that person is chosen, and one step back is where the reader came from.
  function enter({ person, thread, marks: page_ }) {
    if (page_) { marks.seen(); Object.assign(state, { who: '', where: '', q: '', past: [], direct: '', ...fresh(), marks: 'list' }); input.value = ''; return; }
    const name = person || thread; Object.assign(state, { who: name, where: '', q: '', source: '', past: [], direct: name, ...fresh(), view: thread ? 'thread' : 'line' }); input.value = '';
  }
  const focusPage = () => body.querySelector('h2')?.focus({ preventScroll: true });
  if (start.person || start.thread || start.marks) enter(start);
  document.body.append(root); root.setAttribute('open', ''); tell();
  document.addEventListener('focusin', hold); PGRScreen.page.addEventListener('popstate', away);
  learn(); laid = state.top; draw();
  if (state.marks) focusPage(); else if (fine && !state.direct) { input.focus({ preventScroll: true }); input.select(); } else { root.tabIndex = -1; root.focus({ preventScroll: true }); }
  // Faces, covers and the names of side stories come with the directory's data. The list of people is read once.
  Promise.allSettled([PGRLocal.directoryData().then(learn), core.peopleOf(custom).then(list => { persons = list; })]).then(done => {
    for (const { reason } of done) if (reason) console.error(reason);
    persons ||= []; ranked = null;
    if (gone) return;
    // Some people never speak themselves. What others say about them is still worth finding.
    if (state.direct && state.who === state.direct && !persons.some(([name]) => name === state.who) && !seen.has(state.who)) { Object.assign(state, { q: state.who, who: '', direct: '', filter: 'line' }); input.value = state.q; }
    const held = body.querySelector('h2') === document.activeElement;
    laid = scroller().scrollTop || state.top; draw(); if (state.marks && held) focusPage();
  });

  return { ctx, state, key, close,
    show(to) { if (to.person || to.thread || to.marks) { enter(to); draw(); if (state.marks) focusPage(); } else focusInput(); } };
}
