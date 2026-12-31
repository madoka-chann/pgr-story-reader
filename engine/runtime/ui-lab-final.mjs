// 样片小窗口里的“定稿”：把现在这一套和调过的数值留一份，由样片服务存进 Git（scripts/ui-lab-finals.cjs），以后能退回。
// 定稿只是留底，网站正式的样子不变。退回只把数值放回工作台，能撤销，也不删别的定稿。
import { SETS } from './ui-lab-tokens.mjs';
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const key = (name, run, cls = '') => { const node = el('button', cls, name); node.type = 'button'; node.onclick = run; return node; };
const plain = v => String(v ?? '').replaceAll(' ', ''), apart = (a, b) => Object.keys({ ...a, ...b }).filter(id => plain(a[id]) !== plain(b[id]));
const when = one => one.at.slice(5, 16), what = one => one.from ? `从${one.from}换过来` : `${one.first ? '调过' : '改了'} ${one.changes.length} 处`;

/** lab 是 ui-lab.mjs 给的那份；said 是说结果的那一行；changed 在差几处变了以后叫一声。 */
export function openFinal({ lab, said, changed }) {
  let list = null, mark = null, busy = false, drawn = '';
  const post = task => fetch('/__lab/final', { method: 'POST', body: JSON.stringify(task) }).then(r => r.ok ? r.json() : null, () => null);
  const note = el('input'), give = key('定稿', () => keep()), rows = el('ol', 'ub-finals'), late = el('div', 'ub-late'), node = el('div', 'ub-final', el('div', 'ub-keep', note, give)), past = el('div', 'ub-final', late, rows);
  note.type = 'text'; note.maxLength = 200; note.placeholder = '备注，可以不填'; note.ariaLabel = '定稿的备注'; note.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); keep(); } };
  give.title = '把现在这一套和调过的数值留一份，以后能退回。网站正式的样子不变'; node.hidden = past.hidden = true; rows.ariaLabel = '以前的定稿';
  const say = (...parts) => said.replaceChildren(...parts);

  /** 现在的样子和最近一份比。没有定稿功能、没选哪一套时是空。 */
  function gap() {
    if (!list) return ''; const [last] = list; if (!last) return '还没定稿';
    if (last.sys !== lab.chosen) return `最近定稿是${SETS[last.sys]}`; const many = apart(last.values, lab.own).length; return many ? `和定稿差 ${many} 处` : '和定稿一样';
  }
  function got(answer) { if (answer?.list) { list = answer.list; draw(); changed(); } return answer; }
  async function keep() {
    if (busy) return; busy = true; draw(); say('正在存…');
    const [last] = list ?? [], own = lab.own, old = last?.sys === lab.chosen ? last.values : {};
    const shown = Object.fromEntries(apart(old, own).map(id => [id, [lab.shown(id, old), lab.shown(id, own)]]));
    const answer = await post({ op: 'keep', sys: lab.chosen, values: own, shown, note: note.value }); busy = false; got(answer); draw();
    if (!answer) { say('没存下，样片服务没有收。数值还在这里，再点一次试试。'); return; }
    if (answer.same) { say('和最近一份定稿一样，没有变化，不用再存。'); return; }
    const one = list.find(one => one.id === answer.kept); note.value = '';
    say(`${answer.why ? '存好了，还没进 Git' : '已定稿'}，${what(one)}。${answer.why ? answer.why + '，过会儿点“补上”。' : '网站正式的样子不变。'}`);
  }
  async function push() { if (busy) return; busy = true; draw(); say('正在补…'); const answer = await post({ op: 'push' }); busy = false; got(answer); draw(); say(!answer ? '没补上，样片服务没有收。' : answer.why ? `还没补上，${answer.why}。文件都在。` : '补上了，都进了 Git。'); }
  function wear(one, lead) {
    const before = lab.save(), all = { ...before[1], [one.sys]: { ...one.values } }; if (!Object.keys(one.values).length) delete all[one.sys]; lab.load([one.sys, all]);
    say(lead + (one.lost ? `有 ${one.lost} 样现在已经没有了，没放回来。` : ''), key('撤销', () => { lab.load(before); say(''); }));
  }
  function draw() {
    node.hidden = past.hidden = !list; if (!list) return; const [last] = list, waiting = list.filter(one => !one.git).length, alike = one => one.sys === lab.chosen && !apart(one.values, lab.own).length;
    give.disabled = busy; const now = JSON.stringify([busy, list.map(one => [one.id, one.git, alike(one)])]); if (now === drawn) return; drawn = now;
    late.hidden = !waiting; if (waiting) { const b = key('补上', push); b.disabled = busy; late.replaceChildren(`有 ${waiting} 份存好了，还没进 Git。`, b); }
    rows.replaceChildren(...list.map(one => { const same = alike(one), b = key(same ? '就是现在' : '退回', () => wear(one, `已退回 ${when(one)} 的定稿。`)); b.disabled = same; if (!same) b.ariaLabel = `退回 ${when(one)} 的定稿`;
      const row = el('li', '', el('time', '', when(one)), el('span', '', SETS[one.sys] + '，' + what(one) + (one === last ? '，最近' : '')), b, ...one.note ? [el('small', '', one.note)] : []); row.title = one.changes.join('\n'); return row; }));
    rows.hidden = !list.length;
  }
  /** 听到服务说定稿变过，就重取一遍。这个浏览器里什么都没有时，把最近一份放回来；有数值的不动。 */
  async function hear(now) {
    if (now === null || now === undefined || now === mark) return; mark = now; const empty = () => { const { set } = lab.news ?? {}; return lab.blank && !Object.keys(lab.save()[1]).length && !set?.text; };
    const first = !list; got(await post({ op: 'list' })); if (first && list?.length && empty()) wear(list[0], `这个浏览器里没有存过数值，放回了 ${when(list[0])} 的定稿。`);
  }
  return { node, past, gap, draw, hear };
}
