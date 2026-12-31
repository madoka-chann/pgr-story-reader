// 搜索要用的出场索引，和“顺着一个人读”。用到时才下载，见 assemble.cjs 的 STORY_FINDER。
import { MOVIES, SEEN, STORIES, TITLES } from './story-finder-index.mjs';
import { IMAGE_ROOT, PLACES, THREADS } from './story-finder-lists.mjs';
import { at, progress, threadRules } from './person-thread-rules.mjs';
export { mountFind } from './story-find.mjs';

const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const button = (text, run, options) => PGRUI.button(text, run, { size: 'sm', ...options });
const title = (entry, lang) => entry.regionalNames?.[lang] || entry.title;

// A chapter as the directory names it. Most are one book; `sections` are its [book, section] pairs.
function chapterOf(id, { books, resolve, lang }) {
  const story = STORIES[id], book = books.find(item => item.id === id);
  const sections = story ? story.slice(1).map(resolve).filter(Boolean) : (book?.chapters || []).map(section => [book, section]);
  return sections.length ? { id, name: book && PGRText.lang !== 'zh' ? title(book, PGRText.lang) : siteText(story?.[0] || TITLES[id] || book.title), sections } : null;
}

// Every picture of a place, numbered as the index numbers them: [image, place].
const PICTURES = PLACES.flatMap(([, , images], place) => images.map(image => [image, place]));
const people = new Map(SEEN.map(([name, ...groups]) => [name, groups]));

// [{ movie, line, picture, place }] in reading order. Without a name, the first moment of each section at that place.
function scenes(name, places) {
  const hits = new Map();
  for (const groups of name ? [people.get(name)] : people.values()) for (const [picture, ...pairs] of groups) {
    const place = PICTURES[picture][1];
    if (places && !places.has(place)) continue;
    for (let i = 0, movie = 0; i < pairs.length; i += 2) {
      movie += pairs[i];
      const key = `${movie}/${place}`, line = pairs[i + 1];
      if (!(hits.get(key)?.line <= line)) hits.set(key, { movie, line, picture, place });
    }
  }
  return [...hits.values()].sort((a, b) => a.movie - b.movie || a.line - b.line);
}

// The exact name wins. Otherwise everything that contains the words, also under its other names.
function matching(entries, words) {
  const exact = entries.filter(([name]) => name === words || siteText(name) === words), low = words.toLowerCase();
  return exact.length ? exact : entries.filter(names => names.some(name => name.toLowerCase().includes(low)));
}
export const everyone = SEEN.map(([name]) => [name]);
const everywhere = PLACES.map(([name, also]) => [...new Set([name, ...also, siteText(name), ...also.map(word => siteText(word))])]);
const placeIndex = new Map(PLACES.map(([name], i) => [name, i]));

// Small pictures come from the private assets. Without them the row uses the story's own background.
export const thumbnail = image => `cover-place-${image.replace(/^.*\/|\.\w+$/g, '').replaceAll('_', '-')}.webp`;
export function pictureOf(image) {
  const img = el('img', 'sf-picture');
  img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.width = 128; img.height = 72;
  img.addEventListener('error', () => {
    PGRLocal.movieAssets().then(() => { img.src = PGRActors.media(IMAGE_ROOT + image, PGRArt, 'art/manifest.js')?.src || ''; }).catch(() => {});
  }, { once: true });
  img.src = `/api/v1/lifetree-assets/${thumbnail(image)}`;
  return img;
}

// Lines are numbered in reading order.
const reached = (place, line) => Boolean(place?.readToEnd) || parseInt(place?.line?.slice(1)) >= line;

// `opened`: the reader has been in the section. `secret`: they have not come to this line yet.
export function standing([book, section], line, positions) {
  const place = at(positions, book.id, section.id), all = at(positions, book.id)?.readConfirmed;
  return { opened: Boolean(place || all), secret: !all && !reached(place, line) };
}
// The first moments of a person, of places, or of both, in the sections `resolve` knows.
export const moments = (name, places, { resolve, positions }) => scenes(name, places).flatMap(hit => {
  const pair = resolve(MOVIES[hit.movie]);
  return pair ? [{ ...hit, ...standing(pair, hit.line, positions) }] : [];
});
const placesOf = hits => [...new Set(hits.map(hit => hit.place))].sort((a, b) => a - b).map(place => PLACES[place][0]);
// A person's moments to show: without a place, an unread section needs only one row. `met`: the places seen so far.
export function momentsOf(name, place, about) {
  const all = name ? moments(name, null, about) : [], met = placesOf(all.filter(hit => !hit.secret));
  return { met, unmet: placesOf(all).length - met.length,
    hits: place ? moments(name, new Set([placeIndex.get(place)]), about) : all.filter((hit, i) => !hit.secret || all[i - 1]?.movie !== hit.movie) };
}
export const placesLike = words => matching(everywhere, words).map(([name]) => name);
export const placeOf = hit => ({ movie: MOVIES[hit.movie], name: PLACES[hit.place][0], image: PICTURES[hit.picture][0] });
export const pictureAt = name => PLACES[placeIndex.get(name)][2][0];
// The picture in full, for a place that stands large on its own page.
export function largePictureOf(image) {
  const img = el('img', '');
  img.alt = ''; img.decoding = 'async';
  PGRLocal.movieAssets().then(() => { img.src = PGRActors.media(IMAGE_ROOT + image, PGRArt, 'art/manifest.js')?.src || ''; }).catch(() => {});
  return img;
}
// Who is seen at a place in a section, by the line they first stand there: [[name, line]]. The caller leaves out what was not read yet.
let casts;
export function castOf({ movie, place }) {
  if (!casts) {
    casts = new Map();
    for (const [name, groups] of people) for (const [picture, ...pairs] of groups) for (let i = 0, at = 0; i < pairs.length; i += 2) {
      at += pairs[i];
      const key = `${at}/${PICTURES[picture][1]}`, cast = casts.get(key) || casts.set(key, new Map()).get(key);
      if (!(cast.get(name) <= pairs[i + 1])) cast.set(name, pairs[i + 1]);
    }
  }
  return [...casts.get(`${movie}/${place}`) || []].sort((a, b) => a[1] - b[1]);
}
// The places the reader has come to.
export const visitedPlaces = about => new Set(placesOf(moments('', null, about).filter(hit => !hit.secret)));

// The words of a line as the reader sees them: with their own form of address and without the game's marks.
// A line without a translation is shown as it was written.
const own = (text, lang) => text?.[lang] || text?.zh || '';
export const plain = (text, lang) => own(PGRIntegration.addressed(text, PGRHome.settings.commanderGender), lang)
  .replace(/<phonetic=[^<>]+>([\s\S]*?)<\/phonetic>/gi, '$1').replace(/<[^<>]+>/g, '').replace(/\s+/g, ' ').trim();
// What is said at a line, for a reader who has been there.
export async function quoteOf(movie, id, lang) {
  const line = (await PGRLocal.scene(movie)).lines.find(line => line.id === id), text = plain(line?.text, lang);
  const speaker = line?.speakers?.[lang] || line?.speaker;
  return text && speaker && !PGRNarration.isLabel(speaker) ? siteText('{0}：{1}', speaker, text) : text;
}

// The chapters a person appears in, the one the reader is in and the main one to read next. `enter` opens a chapter.
export function threadOf(name, { books, resolve, section, positions, lang, onJump }) {
  const all = THREADS[name].flatMap(([id, main]) => { const chapter = chapterOf(id, { books, resolve, lang }); return chapter ? [{ ...chapter, main, ...progress(chapter.sections, positions) }] : []; });
  return threadRules(all, { section, positions, onJump });
}

// `state.passing` also shows the chapters where the person only passes by.
export function mountThread({ container, name, state, back, ...reader }) {
  const { all, main, current, next, after, enter } = threadOf(name, reader), passing = all.length - main.length;
  const heading = el('h3', '', `${siteText(name)}的故事`), lead = el('div', 'sf-lead'), list = el('ol', 'sf-chapters');
  // The first button is the filled one.
  const step = (label, item, restart) => lead.append(button(`${label}《${item.name}》`, () => enter(item, restart), { variant: !lead.children.length ? 'default' : restart ? 'link' : 'outline', size: 'default', wrap: true }));
  const fresh = !main.some(item => item.complete), first = main[0], untouched = fresh && !main.some(item => item.started) && !current;
  if (current && !current.complete) step('继续当前这章', current);
  if (next && !untouched) step(next.started && !current ? '继续读到一半的' : after ? '下一章' : '补读前面的', next);
  if (fresh && first !== current && (untouched || first !== next)) step('从头开始', first, true);
  if (!lead.children.length) lead.append(el('p', '', `${siteText(name)}的主要章节都读完了。`));
  const toggle = passing && button('', () => { state.passing = !state.passing; draw(); }, { variant: 'outline' });

  function draw() {
    list.replaceChildren(...all.filter(item => item.main || state.passing || item === current).map(item => {
      const { started, complete } = item, status = complete ? '读过' : started ? '读到一半' : '未读';
      const row = el('button', 'ls-result sf-chapter', el('span', '', item.name),
        el('small', '', [item === current && '当前这章', status, !item.main && '路过'].filter(Boolean).join(' · ')), el('small', 'sf-go', complete ? '再读一遍' : started ? '接着读' : '从这里开始读'));
      row.type = 'button'; row.dataset.chapter = item.id; row.dataset.state = complete ? 'read' : started ? 'reading' : 'unread'; row.onclick = () => enter(item);
      if (item === current) row.setAttribute('aria-current', 'true');
      return el('li', '', row);
    }));
    if (toggle) { toggle.textContent = state.passing ? '收起路过的章节' : `也显示路过的 ${passing} 章`; toggle.setAttribute('aria-expanded', String(!!state.passing)); }
  }
  draw();
  container.replaceChildren(el('section', 'sf-thread', back, heading,
    el('p', 'ls-status', `主要 ${main.length} 章，读完 ${main.filter(item => item.complete).length} 章。按阅读顺序排列。${passing ? '“路过”是只露面或说得不多的章节。' : ''}`), lead, ...(toggle ? [toggle] : []), list));
  (lead.querySelector('button') || back).focus({ preventScroll: true });
  // The explanation comes first, also when the results before it were scrolled down. The dialog's popup is what scrolls.
  container.closest('#dialogBody')?.parentElement.scrollTo(0, 0);
}
