// Helps a reader who comes back pick the story up again. Whether something was read is the directory's own mark: the
// section was read to its end, or its whole chapter was marked as read.
import { buildLifeTreeModel } from './life-tree-data.mjs';
import { echoes, recaps } from './story-memory-data.mjs';

const unread = () => ({ read: 0, ended: 0, confirmed: false, complete: false, total: 0, percent: 0 });

// The sections of the main chapters in reading order.
export function mainSections(books) {
  return buildLifeTreeModel(books, unread).allNodes.filter(node => node.isMain && node.book)
    .flatMap(node => node.book.chapters.map(section => ({ book: node.bookId, id: section.id, movie: section.movie })));
}

// `finished(book, section)` tells whether a section was read. The recap nearest before the reader is the only candidate,
// and everything up to it must have been read, so a reader who skips ahead is told nothing. Beyond the last recap the
// story moves on: it stays useful for as many sections as the longest stretch between two recaps.
export function recapTeller(books) {
  const sections = mainSections(books), place = new Map(sections.map((section, index) => [section.movie, index]));
  const stops = recaps.map(({ after, lines }) => ({ at: place.get(after), lines })).filter(stop => stop.at !== undefined);
  const reach = Math.max(...stops.map((stop, index) => stop.at - (stops[index - 1]?.at ?? -1)));
  return (movie, ended, finished) => {
    const here = place.get(movie), stop = stops.findLast(({ at }) => at < here || ended && at === here);
    if (!stop || here - stop.at > reach) return undefined;
    return sections.slice(0, stop.at + 1).every(section => finished(section.book, section.id)) ? stop.lines : undefined;
  };
}

// The sentences of a section that echo an earlier one. An earlier section that was not read is left out.
export function echoFinder(books) {
  const place = new Map(mainSections(books).map(section => [section.movie, section]));
  return (movie, finished) => echoes.filter(({ from }) => from.movie === movie).flatMap(({ from, to, hint }) => {
    const section = place.get(to.movie);
    return section && finished(section.book, section.id) ? [{ line: from.line, hint, to: { book: section.book, chapter: section.id, line: to.line } }] : [];
  });
}
