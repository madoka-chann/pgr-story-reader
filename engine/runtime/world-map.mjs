// The way to and from the world map, a site of its own that shows where each chapter takes place.
//   from there  /book/<id>?view=cover&map=<page of the map>   stops at the chapter's cover and offers the way back
//   to there    <map>map/#book-<id>                           follows the chapter's route
//               <map>map/#<place>, #who-<name>, #e-<event>    a place, a person's way, an event
// What both sites have is listed in world-map-places.json (scripts/update-map-links.mjs). What is not listed gets no link.
import both from './world-map-places.json' with { type: 'json' };
export const HOME = 'https://gray-raven-fan-club.github.io/pgr-story-map/';
const KEY = 'pgr-from-world-map';

// Only pages of the map itself are taken from an address: anything else would make the button lead wherever a link says.
function pageOf(value) {
  try { const url = new URL(value, HOME); return url.href.startsWith(HOME) ? url.href : HOME; } catch { return HOME; }
}
// `value` is what the address said, if it named the map. It holds for this tab, through reading and a refresh.
export function cameFromMap(value) {
  try {
    if (value != null) sessionStorage.setItem(KEY, pageOf(value));
    const kept = sessionStorage.getItem(KEY);
    return kept && pageOf(kept);
  } catch { return value == null ? null : pageOf(value); }
}
// The map stands in the tab this one was opened from, just as the reader left it. Closing this tab shows it again.
// Where there is no such tab, or the browser keeps this one open, the link itself leads there.
export function backToMap(event, href) {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { page } = window.PGRScreen, map = page.opener;
  if (!map || map.closed) return;
  event.preventDefault();
  page.close();
  setTimeout(() => { if (!page.closed) page.location.href = href; }, 400);
}
// The map has a route for each main chapter only.
export const onMap = book => book?.category === '主线剧情' ? `${HOME}map/#book-${book.id}` : null;
const at = page => `${HOME}map/#${encodeURIComponent(page)}`;
// The places a section names, as the map has them: [{ id, name, href }].
export const placesIn = section => (both.sections[section?.movie?.toUpperCase()] || []).map(([id, name]) => ({ id, name, href: at(id) }));
export const personOnMap = name => Object.hasOwn(both.people, name) ? at(`who-${both.people[name]}`) : null;
export const eventOnMap = id => both.events.includes(id) ? at(`e-${id}`) : null;
