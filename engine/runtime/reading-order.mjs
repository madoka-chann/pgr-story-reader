// Continuous reading along the directory's order. The release's reader moves between the sections of one book and,
// at its edge, to the next book of the same category. Here the first and last section lead to the neighbouring
// chapter of the reading order instead. Books outside that order keep the original behaviour.
import { buildLifeTreeModel } from './life-tree-data.mjs';
import { castOf, placesOf } from './chapter-ending.mjs';
import { echoFinder, recapTeller } from './story-memory.mjs';

const unread = () => ({ read: 0, ended: 0, confirmed: false, complete: false, total: 0, percent: 0 });

// Book ids in reading order. Chapters this library does not hold are skipped.
export function readingBooks(books) {
  const has = new Set(books.filter(book => book.chapters.length).map(book => book.id));
  return [...new Set(buildLifeTreeModel(books, unread).allNodes.flatMap(node => node.bookIds))].filter(id => has.has(id));
}

// The prologue is held in two books: its text in the story archive, the films of its stages in 关卡补录. This is the order
// of the client's stages: a script is numbered after its stage (ZX00003 is 0-3), and the film of 0-3 lies between the
// meeting and the lost fight. 新危机 is a digest of chapters 1 to 8 and stays outside.
const PROLOGUE = [
  ['pgr-1000', '100001-ZX00000BA'], ['stg-229', '10010001-MC00000BA'], ['pgr-1000', '100002-ZX00001BA'],
  ['pgr-1000', '100003-ZX00002BA'],
  ['pgr-1000', '100004-ZX00003BA'], ['stg-229', '10010003-ZX00003CG'], ['pgr-1000', '100004-ZX00003EA'],
];
const placeIn = (book, section) => PROLOGUE.findIndex(([owner, id]) => owner === book && id === section);
export const inStoryOrder = sections => [...sections].sort((a, b) => placeIn(...a) - placeIn(...b));

// The neighbour inside the prologue. undefined: not in it, at its edge, or the library lacks the neighbour.
export function sectionInPrologue(books, book, section, delta) {
  const at = placeIn(book.id, section.id), next = at < 0 ? null : PROLOGUE[at + delta];
  return next && books.find(item => item.id === next[0])?.chapters.some(item => item.id === next[1]) ? next : undefined;
}

// A story opened from a chapter (隐藏剧情, 旧版序章) with nothing after it leads on to what follows that chapter.
export function sectionAfterAttached(books, order, book) {
  const node = buildLifeTreeModel(books, unread).allNodes.find(item => item.attached.some(part => part.book.id === book.id));
  const next = node && books.find(item => item.id === order[order.indexOf(node.bookIds.at(-1)) + 1]);
  return next ? [next.id, next.chapters[0].id] : undefined;
}

// undefined: not at the edge of an ordered chapter. null: the order ends here. Otherwise [book, section].
export function sectionAcross(books, order, book, section, delta) {
  const at = order.indexOf(book.id);
  if (at < 0 || section.id !== book.chapters.at(delta > 0 ? -1 : 0)?.id) return undefined;
  const next = books.find(item => item.id === order[at + delta]);
  return next ? [next.id, next.chapters.at(delta > 0 ? 0 : -1).id] : null;
}

// Where the release's own step leads: the client's placement list, else the next section, else the next book of the
// category. The release keeps this to itself, and the reader wants to say the name before it goes there.
export function sectionAfter(books, book, section) {
  const near = book.chapters[book.chapters.indexOf(section) + 1];
  if (near && (section.battleMovieStage || near.battleMovieStage)) return [book.id, near.id];
  const spot = window.PGRLocal?.placement(section.movie);
  if (spot) {
    const { entries } = spot.view, target = entries[spot.index + 1];
    return entries[spot.index].order != null && target?.order != null ? [target.book, target.chapter] : null;
  }
  if (near) return [book.id, near.id];
  const other = book.pgr && books[books.indexOf(book) + 1];
  return other && other.category === book.category ? [other.id, other.chapters[0].id] : null;
}

// The chapters after which time turns back: 33, where the story does it, and the last one before the second cycle.
// From their last page the reader goes on through the directory, in either way of reading. Listening runs on.
export function passageBooks(books) {
  const { allNodes } = buildLifeTreeModel(books, unread), first = allNodes.filter(node => node.cycle === 1);
  return new Set([first.find(node => node.code === '33'), first.at(-1)].flatMap(node => node?.bookIds.at(-1) || []));
}

export function followReadingOrder(stage = window.ReaderStage) {
  const render = stage.render, art = new URL('game-directory-art/', document.currentScript.src);
  let known, order, turns, places, recap, echo;
  stage.render = (host, value) => {
    if (value?.book && value.chapter && value.books?.length && value.go) {
      if (known !== value.books) {
        known = value.books; order = readingBooks(known); turns = passageBooks(known);
        places = placesOf(known, name => new URL(name, art).href);
        recap = recapTeller(known); echo = echoFinder(known);
      }
      const { book, chapter } = value;
      const inside = sectionInPrologue(known, book, chapter, 1), edge = inside || sectionAcross(known, order, book, chapter, 1);
      const across = edge === undefined && !sectionAfter(known, book, chapter) ? sectionAfterAttached(known, order, book) : edge;
      const previous = sectionInPrologue(known, book, chapter, -1) || sectionAcross(known, order, book, chapter, -1);
      value = { ...value };
      // `finished`: the step comes from the closing page, and the directory shows the way. `announce`: the reader names
      // the chapter itself, wherever the directory does not.
      const step = (start, announce, finished) => {
        // The original step marks a finished section before it leaves.
        if (value.index === value.lines.length - 1) value.onVisibleEnding();
        if (!start && turns.has(book.id) && window.PGRHome?.passage?.()) return undefined;
        const go = () => value.go(...across, undefined, { start: start || PGRHome.overAgain(...across) });
        if (finished && window.PGRHome?.crossChapter) return window.PGRHome.crossChapter({ from: book.id, to: across[0], done: go, announce });
        announce?.(); return go();
      };
      if (across !== undefined) {
        value.onNextChapter = across && (() => step(false));
        // Listening goes from text to text, past the films of the prologue.
        if (!inside || !value.listenNext) value.listenNext = across && (() => step(true));
      }
      if (previous !== undefined) value.previous = previous && (() => value.go(...previous));

      const next = across === undefined ? sectionAfter(known, book, chapter) : across;
      // A finished section would open at its last sentence, and the step after that would leave it again.
      if (across === undefined && next && value.onNextChapter && PGRHome.overAgain(...next)) value.onNextChapter = () => {
        if (value.index === value.lines.length - 1) value.onVisibleEnding();
        return value.go(...next, undefined, { start: true });
      };
      value.place = places.of(book);
      value.recap = recap(chapter.movie, value.index === value.lines.length - 1, PGRHome.finished);
      // From the earlier sentence the way leads back to where the reader was, and no further.
      const here = { book: book.id, chapter: chapter.id }, from = PGRHome.lookedFrom(here);
      value.back = from && (() => value.go(from.book, from.chapter, from.line));
      value.echoes = from ? [] : echo(chapter.movie, PGRHome.finished)
        .map(({ line, hint, to }) => ({ line, hint, code: places.of(known.find(item => item.id === to.book)).code, go: () => PGRHome.lookBack({ ...here, line }, to) }));
      const following = next && known.find(item => item.id === next[0])?.chapters.find(item => item.id === next[1]);
      value.nextTitle = following?.title; value.nextMovie = following?.movie;
      // The books of one chapter follow each other as its sections do.
      const last = book.pgr && chapter === book.chapters.at(-1) && !inside && !(next && places.same(book.id, next[0]));
      if (!last && value.mode !== 'theater' && chapter.movie) value.cast = castOf(book, places.leads(book), value.lines, chapter.movie).people;
      if (last) {
        const go = value.onNextChapter;
        value.ending = { cast: castOf(book, places.leads(book), value.lines), next: go && next ? { ...places.of(known.find(item => item.id === next[0])),
          go: (announce, finished) => { if (across) return step(false, announce, finished); announce(); return go(); },
          directory: turns.has(book.id) } : null };
        // On the stage the last sentence leads to the closing page. That page then takes the step itself.
        if (value.mode === 'theater') value.onNextChapter = () => { if (!window.PGRReader?.ending?.()) return go?.(); };
      }
    }
    return render(host, value);
  };
}
