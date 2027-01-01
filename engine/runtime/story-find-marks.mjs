// “设置阅读进度”。读者告诉网站哪些章节在别处读过，这些就不再盖住。
// 设置只有一页，从四处进：目录右上“更多”里直接打开，这时关掉就回目录；搜索条下面的键；结果上面的一条提示，关掉或标过以后不再出现；点一句话时，旁边的“设为已读”，标过的是“设为未读”。
// 标了什么由全站的提示条（Notices.tsx）说，过一会儿消失，在那之前可以撤销。写进去的就是目录里“标记整章已读”的那一条记录，读到的位置、书签和选择都不动。只算主线的几个键不替读者标支线。
import { el, picture, titleOf } from './story-find-kit.mjs';

const ANSWERED = 'pgr-find-reads';
const answered = { get() { try { return localStorage.getItem(ANSWERED) === '1'; } catch { return false; } }, set() { try { localStorage.setItem(ANSWERED, '1'); } catch { /* offered again next time */ } } };

export function mountMarks(find) {
  const { ctx, state, positions, lang, icon, button, nameOf, coverOf } = find;
  const markOf = id => positions[JSON.stringify([id])]?.readConfirmed === true;
  let changed = false;

  // --- What can be marked ---
  // Some short stories share one book, and the site keeps the mark by the book, so they are one row here as well.
  function rows() {
    const list = [], shared = new Map(), own = new Set();
    for (const node of find.nodes()) {
      const books = node.entries?.length ? [...new Set(node.entries.map(at => at.book))] : node.bookIds;
      if (!books.length) continue;
      books.forEach(id => own.add(id));
      const key = books.join(), row = shared.get(key);
      if (row) { row.names.push(node.title); row.read &&= node.status === 'complete'; continue; }
      const made = { key, books, main: node.isMain, names: [node.title], name: nameOf(node), cover: coverOf(node), group: node.isMain ? /* 原文 */ '主线' : node.sub || node.kind, read: node.status === 'complete' };
      shared.set(key, made); list.push(made);
    }
    // The hidden stories stand in no chapter of the directory, but the search finds their lines.
    for (const book of ctx.books) if (!own.has(book.id)) list.push({ key: book.id, books: [book.id], names: [titleOf(book, lang)], name: titleOf(book, lang), group: String(book.category || '其他').split(' · ')[0], read: markOf(book.id) });
    for (const row of list) { row.marked = row.books.every(markOf); if (row.names.length > 1) row.name = `${row.names[0]} 等 ${row.names.length} 篇`; }
    return list;
  }
  const can = () => Boolean(ctx.setReadConfirmed);
  // Whoever has marked something or read a section to its end is known already and is not asked.
  const known = () => Object.values(positions).some(at => at?.readConfirmed || at?.readToEnd);

  // --- Marking ---
  /** `now`: a map from a row to whether it was read. Returns the way back. */
  function set(now) {
    const before = [];
    for (const [row, value] of now) for (const id of row.books) if (markOf(id) !== value) { before.push([id, !value]); ctx.setReadConfirmed({ id }, value); }
    if (before.length) { changed = true; find.learn(); }
    // The notice may outlast the search. Then the directory behind is told.
    return () => { for (const [id, value] of before) ctx.setReadConfirmed({ id }, value); find.learn(); if (find.isGone()) document.dispatchEvent(new CustomEvent('pgr-read-marks')); };
  }
  const through = last => { const main = rows().filter(row => row.main), at = main.findIndex(row => row.key === last); return set(main.map((row, i) => [row, i <= at])); };
  const everything = () => set(rows().map(row => [row, true]));
  const nothing = () => set(rows().map(row => [row, false]));
  /** `more`: one further key, as [name, run]. */
  const tell = (text, undo, more) => PGRNotice.show(text, { undo: () => { undo(); find.keepTop(); }, more });

  // --- The page ---
  function open(kind = 'list') { answered.set(); find.turnPage({ marks: kind }); }
  const heading = (name, note) => { const h = el('h2', '', name); h.tabIndex = -1; return el('header', 'sfd-marks-head', button('sfd-key sfd-quiet sfd-marks-back', '', find.leavePage, icon('back', 18), state.past.length ? '回到搜索' : '返回目录'), h, el('p', 'sfd-note', note)); };
  const badge = () => el('i', 'sfd-tick', icon('check', 15));
  function tile(row, run) {
    const node = button('sfd-tile', '', () => run(row, node), picture('sfd-pic', row.cover || []), el('b', '', row.name), badge());
    node.dataset.key = row.key;
    return node;
  }
  const chip = (row, run) => { const node = button('sfd-word sfd-mark', '', () => run(row, node), badge(), el('span', '', row.name)); node.dataset.key = row.key; return node; };
  // What was read here to the end stays read. There is no mark to take off.
  const sync = (node, row) => { const done = row.marked || row.read; node.setAttribute('aria-pressed', String(done)); node.disabled = row.read && !row.marked; node.title = node.disabled ? '在这里读完的' : row.names.length > 1 ? row.names.join('、') : ''; };

  function pickLast() {
    const main = rows().filter(row => row.main), grid = el('div', 'sfd-tiles');
    grid.append(...main.map(row => tile(row, last => { const undo = through(last.key); tell(`记好了，读到《${last.name}》。支线和活动没有算进去，读过的在下面点亮。`, undo); find.swapPage({ marks: 'list' }); })));
    return [heading('读完的最后一章是哪一章？', '点一下，它和前面的主线都算读过。'), grid];
  }
  function whole() {
    const list = rows(), nodes = new Map(), parts = [], groups = new Map();
    const redo = () => { const now = new Map(rows().map(row => [row.key, row])); for (const [key, [node, row]] of nodes) sync(node, Object.assign(row, now.get(key))); for (const run of parts) run(); };
    const main = list.filter(row => row.main);
    function toggle(row) {
      const value = !row.marked, undo = set([[row, value]]), at = main.indexOf(row), earlier = at > 0 && value ? main.slice(0, at).filter(item => !item.marked && !item.read) : [];
      tell(value ? `《${row.name}》记为读过。` : `《${row.name}》不再算读过。`, undo, earlier.length && ['前面的主线也读过', () => { const back = set(earlier.map(item => [item, true])); tell(`记好了，读到《${row.name}》。`, () => { back(); undo(); }); redo(); }]);
      redo();
    }
    const bulk = (text, run) => { tell(text, run()); redo(); };
    for (const row of list) { if (!groups.has(row.group)) groups.set(row.group, []); groups.get(row.group).push(row); }
    const sections = [...groups].map(([name, own]) => {
      const all = button('sfd-all', '', () => { const value = own.some(row => !row.marked && !row.read); bulk(value ? `“${siteText(name)}”都记为读过。` : `“${siteText(name)}”不再算读过。`, () => set(own.map(row => [row, value]))); });
      parts.push(() => { all.textContent = own.some(row => !row.marked && !row.read) ? '这些都读过' : '都不算'; all.hidden = own.every(row => row.read && !row.marked); all.setAttribute('aria-label', `${siteText(name)}：${all.textContent}`); });
      const made = own.map(row => { const node = (row.main ? tile : chip)(row, toggle); nodes.set(row.key, [node, row]); sync(node, row); return node; });
      return find.section(`mark-${name}`, siteText(name), '', all, el('div', name === '主线' ? 'sfd-tiles' : 'sfd-recents', ...made));
    });
    for (const run of parts) run();
    const clear = button('sfd-key sfd-quiet', '', () => bulk('手动标的都清掉了，在这里读完的还在。', nothing), '清掉我标的');
    parts.push(() => { clear.hidden = !rows().some(row => row.marked); }); parts.at(-1)();
    return [heading('设置阅读进度', '点亮读过的章节，搜索里就不再盖住它们，目录里也算读完。读到的位置和书签都不会变。'),
      el('div', 'sfd-actions', button('sfd-key', '', () => find.swapPage({ marks: 'upto' }), '主线读到某一章'), button('sfd-key', '', () => bulk('所有章节都记为读过。', everything), '全部读完了'), clear),
      ...sections];
  }

  // --- What leads there ---
  function strip(text, ask) {
    return el('div', 'sfd-strip-ask', icon('hide', 18), el('span', '', text, el('em', '', ask)), button('sfd-key', '', () => open(), '标出读过的'), button('sfd-close', '不再提示', () => { answered.set(); find.draw(); }, icon('close', 15)));
  }
  /** Above the results, until the reader has marked something or put it away. */
  const lead = at => can() && !answered.get() && !known() && ['idle', 'results', 'line'].includes(at) ? strip('没读到的内容会先盖住。', '在游戏里读过？') : null;
  /** The key beside a line, for the chapter it is from. */
  function here(pair) {
    const row = pair && can() && rows().find(item => item.books.includes(pair[0].id));
    if (!row || row.read && !row.marked) return null;
    const value = !row.marked;
    return { name: value ? '设为已读' : '设为未读', run() {
      const undo = set([[row, value]]); find.keepPlace();
      tell(value ? `《${row.name}》记为读过，这一章不再盖住。` : `《${row.name}》不再算读过，没读到的会盖住。`, () => { if (!find.isGone()) find.keepPlace(); undo(); }, value && ['标更多章节', () => { if (!find.isGone()) open(); }]);
      find.draw();
    } };
  }
  const empty = () => can() ? el('div', 'sfd-actions', button('sfd-key', '', () => open(), icon('check', 18), '在游戏里读过？标出来')) : null;

  return { can, open, seen: answered.set, lead, here, empty, page: () => state.marks === 'upto' ? pickLast() : whole(), markOf, changed: () => changed };
}
