// What the closing page of a chapter tells: the chapter's name and cover as the directory shows them, and who was in it.
import { attachGameCovers, buildLifeTreeModel } from './life-tree-data.mjs';

const unread = () => ({ read: 0, ended: 0, confirmed: false, complete: false, total: 0, percent: 0 });

// `of(book)` names a book, `same(a, b)` tells whether two books are parts of one chapter.
export function placesOf(books, artUrl) {
  const { allNodes, extras } = buildLifeTreeModel(books, unread), nodes = [...allNodes, ...extras];
  attachGameCovers(nodes, artUrl);
  const byBook = new Map(nodes.flatMap(node => node.bookIds.map(id => [id, node])));
  return {
    same: (a, b) => a === b || byBook.has(a) && byBook.get(a) === byBook.get(b),
    leads: book => byBook.get(book.id)?.charList || [],
    of(book) {
      const node = byBook.get(book.id);
      if (!node) return { id: book.id, code: '', name: book.title, note: book.category || '', cover: null };
      // 露西亚·红莲：往何处逃离 is told as 往何处逃离, with whose story it is beside it.
      const whose = node.title.endsWith(node.shortTitle) ? node.title.slice(0, -node.shortTitle.length).replace(/[：:]$/, '') : '';
      return { id: book.id, code: node.code || '', name: node.shortTitle, note: [node.subLabel || node.sub, whose].filter(Boolean).join(' · '), cover: node.coverUrl };
    },
  };
}

// The client's drawings carry working names such as 里三阶 or 渡边前传. This finds whose drawing it is: by its dossier, or
// by a known name followed by a description, after 小 or 人类 for someone's earlier days. Drawings that name nobody are
// left out.
const LOOK = /^(?:[一二三]阶|前传|构造体|战损|泳装|终焉|希声|灼惘|誓焰|赤樗椿|歌剧皮|空手|持刀|抱玩偶|受伤|断手|[（(·]|[ABS](?![a-z]))/;
// Blacked-out drawings would look like a picture that failed. Two of them do not say so: 露西亚三阶·黑 and 珂赛特.
const shadow = (key, role) => role.name.includes('压黑') || key === 'r500066' || key === 'r500415';
let known;
function nameOf(role) {
  if (!known) {
    const { roles = [] } = window.PGRPlotExhibitionData || {}, records = window.PGRProfiles.records || {};
    const title = name => name === '露西亚（α）' ? '阿尔法' : name, byFrame = new Map(roles.flatMap(item => item.characters.map(id => ['c' + id, title(item.name)])));
    known = { of: new Map(Object.entries(records).map(([id, record]) => [id, byFrame.get(id) || record.name.split('·')[0]])) };
    known.names = [...new Set([...known.of.values(), ...byFrame.values()])].sort((a, b) => b.length - a.length);
  }
  const drawn = role.name.replace(/^(?:小|人类|少年)/, '');
  return known.of.get(role.profile) || known.names.find(name => drawn === name || drawn.startsWith(name) && LOOK.test(drawn.slice(name.length)));
}

// Who was in the chapter, from the client's own list of who speaks where. `leads` are the names the reading order gives
// the chapter, and they come first, then those in most of its sections. One name can have several drawings, and the one
// used most here is the face. The newest chapters are not in the list yet: for them `whole` is false and it is who
// speaks in the section at hand, with an empty image for those the client has not drawn.
const NOBODY = /[？?&【]|[A-Z]$|(?:头目|老板|士兵|护士|患者|学生|工人|副官|孕妇|[男女]孩|母亲|父亲|人员|成员|伤员|调度员|幸存者|众人|声音|系统|感染体|旁白)$/;
// With `movie` it is about that one section, and `book` is not looked at.
let told = {};
export function castOf(book, leads, lines, movie) {
  const about = movie ?? book;
  if (told.about === about) return told.cast;
  const movies = new Set(movie ? [movie] : book.chapters.map(chapter => chapter.movie).filter(Boolean)), speakers = new Set(lines.map(line => line.speaker));
  const first = leads.map(name => name.replace(/[（(].*$/, '')), rank = name => first.includes(name) ? first.indexOf(name) : first.length;
  const gather = test => {
    const people = new Map();
    for (const [key, role] of Object.entries(window.PGRProfiles?.roles || {})) {
      const file = key[0] === 'r' && window.PGRAvatars?.[key.slice(1)], name = file && role.name && !shadow(key, role) && (first.includes(role.name) ? role.name : nameOf(role));
      const at = name ? (role.appear || []).filter(([movie]) => test(name, movie)) : [];
      if (!at.length) continue;
      if (!people.has(name)) people.set(name, { name, image: '', most: 0, at: new Set() });
      const person = people.get(name);
      for (const [movie] of at) person.at.add(movie);
      if (at.length > person.most) { person.most = at.length; person.image = 'art/reader-avatars/' + file; }
    }
    return [...people.values()].sort((a, b) => rank(a.name) - rank(b.name) || b.at.size - a.at.size).map(({ name, image }) => ({ name, image }));
  };
  const everyone = gather((name, movie) => movies.has(movie));
  if (everyone.length) told = { about, cast: { whole: true, people: everyone } };
  else {
    const drawn = gather(name => speakers.has(name)), others = [...speakers].filter(name => name && !NOBODY.test(name) && !drawn.some(person => person.name === name));
    told = { about, cast: { whole: false, people: [...drawn, ...others.map(name => ({ name, image: '' }))] } };
  }
  return told.cast;
}
