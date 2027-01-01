// Who a chapter is about. Playable characters come from the client's own table, the one its prerequisite prompt
// shows as 关联角色: each entry is one frame, with the portrait and the page of that frame. Everyone else comes from
// the reading guide's list, with the portrait the reader uses beside their lines.
const ALIASES = /* 原文 */ { 阿尔法: '露西亚（α）', 灰鸦指挥官: '指挥官' };
// 灰鸦小队 names a group. It only stands in where the client names nobody.
const GROUPS = /* 原文 */ new Set(['灰鸦小队']);

// People are looked up by their Chinese names and shown in the language of the interface.
const shown = text => globalThis.siteText ? globalThis.siteText(text) : text;

let index;
function tables() {
  const plot = window.PGRPlotExhibitionData, profiles = window.PGRProfiles;
  if (index?.plot === plot && index.profiles === profiles) return index;
  const characters = plot?.characters || {}, byBook = new Map(), roleOf = new Map(), roles = new Map(), faces = new Map();
  const join = (book, id) => { if (!book) return; if (!byBook.has(book)) byBook.set(book, new Set()); byBook.get(book).add(id); };
  // The prompt's own order comes first. Stories a character's page lists beyond it are added after.
  for (const card of (window.PGRGameDirectoryData || []).flatMap(module => module.cards)) for (const id of plot?.preCast?.[card.id] || []) join(card.book, id);
  for (const item of Object.values(characters)) for (const story of item.stories || []) for (const book of [story.book, ...(story.locations || []).map(at => at.book)]) join(book, item.id);
  for (const role of plot?.roles || []) {
    for (const id of role.characters) roleOf.set(id, role);
    roles.set(role.name, role);
  }
  // Several drawings can carry one name. The one seen most often is that person's usual face.
  for (const [key, role] of Object.entries(profiles?.roles || {})) {
    const file = key[0] === 'r' && window.PGRAvatars?.[key.slice(1)], seen = role.appear?.length || 0;
    if (file && !(faces.get(role.name)?.seen >= seen)) faces.set(role.name, { file, seen, id: key.slice(1) });
  }
  return index = { plot, profiles, characters, byBook, roleOf, roles, faces };
}

// The pictures of one person: the client's drawing where there is one, otherwise the one beside their lines.
// `role` is the figure on the stage by that name, for somebody without a portrait of their own.
export function faceOf(name, imageUrl) {
  const { characters, roles, faces } = tables(), frame = characters[(roles.get(name) || roles.get(ALIASES[name]))?.characters[0]], { file: face, id: role } = faces.get(name) || {};
  const small = frame?.head ? imageUrl(frame.head) : face ? `art/reader-avatars/${face}` : null;
  return { face: small, portrait: frame?.portrait ? imageUrl(frame.portrait) : null, role };
}

// 客户端给能上场的角色写了阵营，别的人没有。“灰鸦小队·中级”这类等级算同一个；没写明的几种都叫“不明”。
export function forcesOf(name) {
  const { plot, characters, roles } = tables(), role = roles.get(name) || roles.get(ALIASES[name]);
  const ids = new Set((role?.characters || []).flatMap(id => characters[id]?.forces || []));
  return [...new Set((plot?.forces || []).filter(force => ids.has(force.id)).map(force => /^■+$/.test(force.name) ? /* 原文 */ '不明' : force.name.split('·')[0]))];
}

// The one name a person goes by, whatever frame or note stands beside it: 维里耶（黛） is 维里耶.
const FRAMES = Object.fromEntries(Object.entries(ALIASES).map(([name, role]) => [role, name]));
export const personOf = name => FRAMES[name] || name.replace(/[（(].*$/, '').replace(/^[‘'](.*)[’']$/, '$1');
// Everybody in a chapter by that name: the characters the client links to it, and those the reading guide lists.
export const namesIn = node => new Set(peopleOf(node, () => '').map(item => personOf(item.role?.name || item.person || item.name)));

// Returns { name, trade, image, character } for a playable frame and { name, image, person } for anybody else.
export function peopleOf(node, imageUrl) {
  const { characters, byBook, roleOf, roles, faces } = tables();
  const frame = id => { const item = characters[id]; return { name: shown(item.name), trade: shown(item.trade || ''), image: item.head ? imageUrl(item.head) : null, character: item.id, role: roleOf.get(item.id) }; };
  const ids = new Set(node.bookIds.flatMap(book => [...byBook.get(book) || []]));
  if (characters[node.item?.characterId]) ids.add(characters[node.item.characterId].id);
  const cast = [...ids].filter(id => characters[id]).map(frame), told = new Set(cast.map(item => item.role)), others = [], first = [];
  for (const name of node.charList) {
    const known = ALIASES[name] || name, role = roles.get(known);
    if (role) {
      first.push(role);
      if (told.has(role)) continue;
      told.add(role); cast.push({ ...frame(role.characters[0]), name: shown(name), trade: '' });
    } else if (!/施工中/.test(name) && !(GROUPS.has(name) && cast.length)) {
      // 莫里安（里）: the name outside the brackets is the one on the lines.
      const person = known.replace(/[（(].*$/, '');
      others.push({ name: shown(name), image: faces.has(person) ? `art/reader-avatars/${faces.get(person).file}` : null, person });
    }
  }
  // Those the guide names carry the chapter and lead.
  const rank = item => { const at = first.indexOf(item.role); return at < 0 ? first.length : at; };
  return [...cast.sort((a, b) => rank(a) - rank(b)), ...others];
}
