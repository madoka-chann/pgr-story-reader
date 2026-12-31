// Which of a person's chapters the reader is in, which comes next, and where in it they go on. The search
// (story-finder.mjs) and the samples of “顺着一个人读” (person-thread.mjs) follow the same rules.
import { passed } from './section-state.mjs';

export const at = (positions, ...ids) => positions[JSON.stringify(ids)];
const ended = (positions, [book, section]) => at(positions, book.id, section.id)?.readToEnd === true;

export function progress(sections, positions) {
  return {
    started: sections.some(([book, section]) => at(positions, book.id, section.id)),
    complete: sections.every(([book]) => at(positions, book.id)?.readConfirmed === true) || (sections.length > 0 && sections.every(([book, section]) => passed(section, at(positions, book.id, section.id)))),
  };
}

// `all`: the chapters in reading order, each { sections: [[book, section]…], main, started, complete }. `section`: the one
// that is open. `enter` opens a chapter.
export function threadRules(all, { section: reading, positions, onJump }) {
  const main = all.filter(item => item.main);
  // Where the reader is: the chapter that is open, or else the last one read to its end.
  const current = all.find(item => item.started && item.sections.some(pair => pair[1] === reading)), from = current || main.findLast(item => item.complete);
  const open = main.filter(item => !item.complete && item !== current), later = open.find(item => all.indexOf(item) > all.indexOf(from));
  // Away from this person's chapters, one that was left halfway comes before a new one.
  const left = !current && main.findLast(item => item.started || item.complete), next = left && !left.complete ? left : later || open[0];

  // A finished chapter starts over, one in progress goes on where the reader left it.
  function enter({ sections, started, complete }, restart = complete) {
    const left = sections.findLastIndex(([book, section]) => at(positions, book.id)?.chapter === section.id), unread = pair => !ended(positions, pair);
    const [book, section] = restart || !started ? sections[0] : sections.slice(Math.max(0, left)).find(unread) || sections.find(unread);
    return onJump(book.id, section.id, restart ? { start: true } : undefined);
  }
  return { all, main, current, next, after: Boolean(later), enter };
}
