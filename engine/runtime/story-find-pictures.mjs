// 全库搜索里的“看图找”，并在同一个框里，不用先选模式：空框时是常说话的人和常见的地点，任何结果都能在列表和画面之间换（开关在 story-find.mjs）。
import { el } from './story-find-kit.mjs';

export function mountPictures(find) {
  // --- What stands there before anything is typed ---
  function idle({ people, places, ready }) {
    const faces = ready ? el('div', 'sfd-persons', ...people.slice(0, 10).map(person => find.personItem(person[0], find.alias(person)))) : el('div', 'sfd-persons sfd-wait');
    return [find.followPart(), find.recentPart(), find.section('person', '说话最多的人', '', find.allOf('person', '全部人物'), faces),
      find.section('place', '常见的地点', '', find.allOf('place', '全部地点'), el('div', find.boxOf('place'), ...places.slice(0, 8).map(find.placeItem))), find.lastPart(3)];
  }
  return { idle };
}
