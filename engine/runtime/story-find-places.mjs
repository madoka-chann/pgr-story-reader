// 全库搜索里的地点页和“出场的画面”。同一个地点每处都是同一张图，所以图只在最上面出现一次，下面是一条线，按章节往下走。
// 谁在场取自“谁在哪一节的哪一行出现在哪里”的索引，只写读者已经读到的；还没读到的地方，只说有几处。
import { castOf, momentsOf, pictureAt, placeOf, quoteOf } from './story-finder.mjs';
import { el, picture, placePicture } from './story-find-kit.mjs';

const STAGE = { mode: 'theater' };

export function mountPlaces(find) {
  const { state, lang, icon, button, item, section, stand, homeOf, nameOf, sectionName, coverOf, called, faceOf } = find;
  const pairOf = hit => find.resolve(placeOf(hit).movie), idOf = hit => `a${hit.line}`;
  // Who was there, as far as the reader has come. Those one can recognise stand first.
  function present(hit) {
    const pair = pairOf(hit), here = castOf(hit).filter(([, line]) => !stand({ pair, id: `a${line}` }).secret).map(([name]) => name);
    return [...here.filter(name => faceOf(name).face), ...here.filter(name => !faceOf(name).face)];
  }
  const openAt = hit => () => find.go(pairOf(hit), idOf(hit), STAGE);
  const keyOf = hit => `s:${placeOf(hit).movie}/${idOf(hit)}`;
  // The first words of a moment that was read. They come from the story itself, when the row is about to be seen.
  function quote(node, hit) {
    const text = el('span', 'sfd-text');
    find.watch(node, () => quoteOf(placeOf(hit).movie, idOf(hit), lang).then(words => { text.textContent = words || sectionName(pairOf(hit), true); }, console.error));
    return text;
  }
  const face = name => picture('sfd-face', [faceOf(name).face], called(name)[0]);
  const chapters = hits => { const groups = new Map(); for (const hit of hits) { const { node } = homeOf(pairOf(hit)); if (!groups.has(node.id)) groups.set(node.id, { node, hits: [] }); groups.get(node.id).hits.push(hit); } return [...groups.values()]; };
  // An unread section, by its number only.
  const unreadKey = hit => { const pair = pairOf(hit), node = item('sfd-word sfd-unread', keyOf(hit), openAt(hit), sectionName(pair, hit.opened)); return node; };
  // Those who were met there. Pressing one leaves only the moments with that person.
  function cast(hits, want, many = 7) {
    const count = new Map(); for (const hit of hits) for (const name of present(hit)) if (faceOf(name).face) count.set(name, (count.get(name) || 0) + 1);
    if (want.who && !count.has(want.who)) count.set(want.who, 1);
    const names = [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name), shown = state.more.cast ? names : names.slice(0, many);
    if (!names.length) return null;
    if (want.who && !shown.includes(want.who)) shown.splice(-1, 1, want.who);
    const row = el('div', 'sfd-cast', ...shown.map(name => {
      const on = name === want.who, node = button('sfd-who', on ? `不只看${called(name)}` : `只看有${called(name)}的`, () => on ? find.drop('who') : find.choose('who', name), face(name), el('b', '', called(name)));
      node.setAttribute('aria-pressed', String(on)); return node;
    }), names.length > shown.length && button('sfd-who sfd-others', '看全部的人', () => { state.more.cast = true; find.draw(); }, el('i', 'sfd-face', `+${names.length - shown.length}`), el('b', '', '更多')));
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', '在这里遇到过的人');
    return row;
  }

  // --- One line through the chapters. What was read has its words, everything between is one row ---
  function road({ read, unread }, want, people) {
    const all = [...read, ...state.read ? [] : unread].sort((x, y) => x.movie - y.movie || x.line - y.line), stops = [];
    for (const hit of all) {
      const { node } = homeOf(pairOf(hit)), last = stops.at(-1);
      if (hit.secret) { if (last?.unread) last.hits.push(hit); else stops.push({ unread: true, hits: [hit] }); } else if (last && !last.unread && last.node.id === node.id) last.hits.push(hit); else stops.push({ node, hits: [hit] });
    }
    const list = find.pageOf('scene', stops, stop => {
      if (!stop.unread) return el('div', 'sfd-stop', el('h4', '', nameOf(stop.node)), ...stop.hits.map(hit => { const node = item('sfd-moment', keyOf(hit), openAt(hit)); node.append(quote(node, hit), el('small', '', sectionName(pairOf(hit), true))); return node; }));
      const id = `u:${keyOf(stop.hits[0])}`, host = el('div', 'sfd-stop sfd-ahead'), key_ = item('sfd-skip', id, () => { state.more[id] = !state.more[id]; fill(); }, '');
      const more = el('div', 'sfd-skipped');
      const fill = () => { key_.replaceChildren(`还有 ${stop.hits.length} 处没读到`, icon('down', 14)); key_.setAttribute('aria-expanded', String(Boolean(state.more[id]))); more.replaceChildren(...state.more[id] ? chapters(stop.hits).map(group => el('div', 'sfd-recents', el('small', '', nameOf(group.node)), ...group.hits.map(unreadKey))) : []); };
      fill(); host.append(key_, more); return host;
    }, 30);
    list.classList.add('sfd-road');
    return [el('div', 'sfd-strip', placePicture(pictureAt(want.where), true), el('h2', '', siteText(want.where)), people), list];
  }
  function place(want) {
    const everything = momentsOf('', want.where, find.about()).hits, hits = want.who ? momentsOf(want.who, want.where, find.about()).hits : everything, read = hits.filter(hit => !hit.secret);
    // Whether this person comes here later in the story is not for the search to tell.
    const found = { read, unread: want.who ? [] : hits.filter(hit => hit.secret) }, people = cast(everything.filter(hit => !hit.secret), want);
    const parts = road(found, want, people);
    // What these rows are: moments by their picture. The words in a row only tell the moments apart.
    if (hits.length) parts.splice(-1, 0, el('p', 'sfd-note sfd-about', want.who ? `${called(want.who)}在这里出场的画面。每条写的是那一刻的一句话，不一定是${called(want.who)}说的；要找说过的话，点上面的“台词”。` : `背景在${siteText(want.where)}的画面，按剧情先后排。每条写的是那一幕开头的一句话${people ? '；点头像，只看有这个人的画面' : ''}。`));
    if (want.who) parts.push(el('p', 'sfd-note', read.length ? '这里只写已经读到的部分。' : `读过的部分里，没有${called(want.who)}在${siteText(want.where)}的画面。`));
    else if (!hits.length) parts.push(el('p', 'sfd-note', '这个范围里没有这里的画面。'));
    else if (!read.length && state.read) parts.push(el('p', 'sfd-note', '还没有读到过这里。'));
    return parts;
  }

  // --- A person's moments, each at another place. The picture comes again only when the place changes ---
  function scenes(want) {
    const { hits, met } = momentsOf(want.who, '', find.about()), list = hits.filter(hit => !state.read || !hit.secret), parts = [];
    if (met.length) parts.push(section('place', `在哪里见过${called(want.who)}`, '', met.length > 4 && !state.more.met && find.button('sfd-all', '', () => { state.more.met = true; find.draw(); }, '全部去过的地方', icon('next', 14)), el('div', find.boxOf('place'), ...(state.more.met ? met : met.slice(0, 4)).map(find.placeItem))));
    let last = '';
    parts.push(list.length ? section('scene', '出场的章节', '', null, find.pageOf('scene', list, hit => {
      const pair = pairOf(hit), { node } = homeOf(pair), spot = placeOf(hit), same = !hit.secret && spot.name === last && !find.cards(); last = hit.secret ? '' : spot.name;
      // An unread section does not say where it plays.
      const row = item('sfd-scene', keyOf(hit), openAt(hit), hit.secret ? picture('sfd-pic sfd-veiled', coverOf(node)) : same ? el('i', 'sfd-pic sfd-again') : placePicture(spot.image));
      row.append(el('span', 'sfd-words', !hit.secret && quote(row, hit), el('b', '', nameOf(node)), el('small', '', [sectionName(pair, hit.opened), hit.secret ? '还没读到' : siteText(spot.name)].join(' · '))));
      if (hit.secret) row.classList.add('sfd-unread');
      return row;
    })) : el('p', 'sfd-note', state.read ? `读过的部分里还没有见过${called(want.who)}。` : '这个范围里没有画面。'));
    return parts;
  }
  return { place, scenes };
}
