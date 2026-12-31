// What the world timeline may say to this reader, and the pieces that all of its styles are made of.
import { ERAS, EVENTS } from './life-tree-timeline.mjs';
import { eventOnMap } from './world-map.mjs';
import { namesIn, personOf } from './life-tree-people.mjs';

const OPEN = 'pgr-timeline-open';
// Everything is shown, read or not. The reader's own choice.
export const everythingShown = () => { try { return localStorage.getItem(OPEN) === '1'; } catch { return false; } };
export const namesOf = node => [node.code, node.own.shortTitle, node.bookId].filter(Boolean);
export const byId = new Map(EVENTS.map(event => [event.id, event]));
export const eraOf = event => ERAS.find(era => era.id === event.era);
export const branchOf = event => eraOf(event).branch || 0;
export const yearOf = event => event.year;

export function factsOf({ nodes, coverOf, state, el, icon, button, go, enter }) {
  const find = new Map(nodes.flatMap(node => namesOf(node).reverse().map(name => [name, node])));
  const chapters = list => list.map(ref => find.get(ref)).filter(Boolean), done = node => node.stats.complete;
  const nameOf = node => [node.code, node.shortTitle].filter(Boolean).join(' ');
  const placeOf = node => node.code === '00' ? '序章' : /^\d+$/.test(node.code || '') ? `第 ${node.code} 章` : `《${node.shortTitle}》`;
  const asked = state.asked ||= new Set(), casts = new Map(), castIn = node => { if (!casts.has(node)) casts.set(node, namesIn(node)); return casts.get(node); };
  let open = everythingShown(), pointed = null;
  // An event has its time and title once one of its chapters has been read to the end, or when the reader asks. What
  // happened draws on all of its chapters, so it waits for the last of them.
  const sources = event => [...chapters(event.now), ...chapters(event.from)], unread = event => sources(event).filter(node => !done(node));
  const shown = event => open || asked.has(event.id), told = event => shown(event) || unread(event).length < sources(event).length, whole = event => shown(event) || !unread(event).length;
  // The page also holds an unread event that the reader was led to, still closed.
  const seen = event => told(event) || event.id === pointed;
  const order = nodes.filter(node => !node.extra), lastRead = order.findLast(done);
  const best = list => list.find(node => node === lastRead) || list.find(node => node.isMain) || list[0] || null;
  // The event of the last chapter in the reading order that has been read.
  function latest() {
    for (const node of order.filter(done).reverse()) { const event = EVENTS.find(entry => chapters(entry.now).includes(node)); if (event) return event; }
    return EVENTS.find(told) || null;
  }
  // The date in the pieces it may be broken into. A number stays with its unit.
  const dated = event => event.when.replace(/(\d) (?=[年月日天])/g, '$1\u00a0').split(/(?<=[，,、])|(?<=—)( )/).filter(Boolean).map(part => part === ' ' ? part : el('span', 'lt-era-phrase', part));
  function picture(node, lazy) {
    const img = el('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false; if (lazy) img.loading = 'lazy';
    const src = coverOf(node, img); if (src) img.src = src;
    // The usual shape of its kind, as on the directory's cards, so the page does not move when the picture arrives.
    img.style.aspectRatio = `auto ${node.isMain ? 2.02 : /\/cover-/.test(src) ? 1.78 : 2.28}`;
    return img;
  }
  // The chapters an event is told in: to the directory, or straight into the text.
  function chapterList(event, limit, label) {
    const now = chapters(event.now), row = (node, word) => el('li', '', button('lt-era-chapter', '', () => go(node), word && el('small', '', word), el('span', '', nameOf(node))),
      node.available && button('lt-era-play', `读${nameOf(node)}`, () => enter(node), icon('play', 14)));
    const list = el('ul', 'lt-era-chapters', ...now.map(node => row(node, label)), ...chapters(event.from).map(node => row(node, now.length ? '也提到' : '出自'))), rows = [...list.children];
    if (rows.length <= limit + 1) return list;
    rows.slice(limit).forEach(item => { item.hidden = true; });
    const more = button('lt-era-more', '', () => { rows.forEach(item => { item.hidden = false; }); more.parentNode.remove(); rows[limit].querySelector('button').focus(); }, `再看 ${rows.length - limit} 篇`);
    list.append(el('li', '', more));
    return list;
  }
  // The map tells the whole of an event, so the way there waits until it is told in full here.
  function mapLink(event) {
    const href = whole(event) && eventOnMap(event.id); if (!href) return null;
    const link = el('a', 'lt-era-map', icon('compass', 16), '在世界地图上看'); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; return link;
  }
  return {
    get open() { return open; }, get pointed() { return pointed; },
    showEverything(on) { open = on; try { localStorage.setItem(OPEN, on ? '1' : '0'); } catch { /* the choice lasts for this visit */ } },
    point(id) { pointed = id && !told(byId.get(id)) ? id : null; },
    ask(event) { asked.add(event.id); },
    chapters, done, nameOf, placeOf, sources, unread, shown, told, whole, seen, order, latest, dated, picture, chapterList, mapLink,
    // Who is there, as far as this reader may know: from the chapters read, or the event's own list once it is told in full.
    castOf: event => new Set([...chapters(event.now).filter(node => open || done(node)).flatMap(node => [...castIn(node)]), ...whole(event) ? (event.who || []).map(personOf) : []]),
    // The chapter whose picture stands for an event, and the one the reader has it from.
    chapterOf: event => best(chapters(event.now).filter(node => shown(event) || done(node))),
    readIn: event => best(sources(event).filter(done)),
    // What stands in place of the words of an event that is not told in full.
    waiting: event => told(event) ? `还有 ${unread(event).length} 章没读完，经过先收起。` : '显示后会看到时间、标题和经过。',
    aloud: event => told(event) ? `${event.when}，${event.title}` : '还没读到的一刻',
    // Before anything has been read there is one line and the way in.
    beginning: words => el('div', 'lt-era-empty', el('p', '', ...words.split(/(?<=，)/).map(part => el('span', 'lt-era-phrase', part))), order[0]?.available && button('lt-era-go', '', () => enter(order[0]), icon('play', 20), el('span', '', '从序章读起'))),
  };
}
