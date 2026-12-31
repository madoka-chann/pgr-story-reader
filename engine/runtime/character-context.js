(() => {
  'use strict';
  const cache = new WeakMap();
  const branchAhead = '接下来是剧情分支';
  const branchBehind = '前面是剧情分支';
  const mergeBehind = '此处有多条前序路线';
  const atStart = '本片段开头';
  const atEnd = '本片段结尾';

  function makeGraph(scene) {
    const lines = scene.lines || [];
    const byLine = new Map();
    const nodes = new Map();
    function add(id, line) {
      const item = {id, line, next: [], previous: []};
      nodes.set(id, item);
      if (line) byLine.set(String(line.id), item);
      return item;
    }
    function connect(from, id) {
      const to = nodes.get(id);
      if (!to || from.next.includes(to)) return;
      from.next.push(to);
      to.previous.push(from);
    }
    if (Array.isArray(scene.nodes) && scene.nodes.length) {
      // Deferred choices resolve at the matching 303 action, not at the question.
      const delayed = new Map();
      for (const n of scene.nodes) {
        const row = add(n.id, lines[n.line]);
        if (row.line?.choices?.length && Number(n.delayKey)) {
          const key = String(n.delayKey);
          if (!delayed.has(key)) delayed.set(key, new Set());
          for (const option of row.line.choices) delayed.get(key).add(option.target);
        }
      }
      for (const n of scene.nodes) {
        const row = nodes.get(n.id);
        if (n.isEnd) continue;
        const options = row.line?.choices;
        let targets = [n.next];
        if (options?.length && !Number(n.delayKey)) {
          targets = options.map(o => o.target ?? n.next);
          row.options = new Map(options.map(o => [String(o.id), nodes.get(o.target ?? n.next)]));
        } else if (n.type === 303 && delayed.has(String(n.delayKey))) {
          targets.push(...delayed.get(String(n.delayKey)));
        } else if (n.type === 305 && n.resumeTargets?.length) {
          targets = n.resumeTargets.map(id => id ?? n.next);
        } else if (n.type === 308 && n.autoTargets) {
          const g = n.autoTargets;
          targets = g.always != null ? [g.always] : [...Object.values(g), g.male ?? n.next];
        }
        for (const id of targets) connect(row, id);
      }
    } else {
      // Imported books store conditional lines in display order. Only link lines
      // within the same condition; sibling options may sit side by side in the file.
      const list = lines.map(line => add(line.id, line));
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1], next = list[i];
        const a = prev.line.when, b = next.line.when;
        if (a?.line === b?.line && a?.option === b?.option) connect(prev, next.id);
        else {
          prev.endNote = branchAhead;
          next.startNote = branchBehind;
        }
      }
      for (const item of list) {
        const when = item.line.when;
        const question = when && byLine.get(String(when.line));
        if (!question?.line.choices?.length) continue;
        question.options ||= new Map();
        if (!question.options.has(String(when.option))) question.options.set(String(when.option), item);
      }
    }
    return byLine;
  }

  function localized(value, language) {
    return typeof value === 'string' ? value : value?.[language] || value?.zh || '';
  }

  function neighbors(origin, direction, language, choiceId) {
    const forward = direction === 'next';
    const visited = new Set([origin]);
    const rows = [];
    let current = origin;
    while (true) {
      let edges = current[direction];
      if (forward && current.line?.choices?.length) {
        if (current !== origin || choiceId == null) return {rows, note: branchAhead};
        const target = current.options?.get(String(choiceId));
        if (target) edges = [target];
        else if (edges.length !== 1) return {rows, note: branchAhead};
      }
      if (!edges.length) return {rows, note: forward ? current.endNote || atEnd : current.startNote || atStart};
      if (edges.length > 1) return {rows, note: forward ? branchAhead : mergeBehind};
      current = edges[0];
      if (visited.has(current)) return {rows, note: '此处返回已读过的剧情'};
      visited.add(current);
      if (current.line?.choices?.length) return {rows, note: forward ? branchAhead : branchBehind};
      if (current.line && localized(current.line.text, language)) rows.push(current.line);
    }
  }

  // The line itself with what is said before and after it on the same route, the nearest first, and why it ends there.
  function around(scene, lineId, language, choiceId) {
    if (!cache.has(scene)) cache.set(scene, makeGraph(scene));
    const row = cache.get(scene).get(String(lineId));
    if (!row) return null;
    const option = row.line.choices?.find(c => choiceId != null && String(c.id) === String(choiceId));
    return {line: row.line, option, previous: neighbors(row, 'previous', language, option?.id), next: neighbors(row, 'next', language, option?.id)};
  }

  function render(container, scene, lineId, language, options = {}) {
    const row = around(scene, lineId, language, options.choiceId);
    container.classList.add('ls-context');
    container.replaceChildren();
    if (!row) {
      container.textContent = '未找到这句剧情的上下文。';
      return;
    }
    const {option, previous, next} = row;
    const size = x => Number.isSafeInteger(x) && x >= 2 ? x : 2;
    let before = size(options.before), after = size(options.after);
    const make = (tag, cls, text) => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    function sentence(line, current = false) {
      const p = make('p', 'ls-context-line' + (current ? ' ls-context-current' : ''));
      p.dataset.lineId = line.id;
      const choice = current && option;
      const who = choice ? '分支选项' : localized(line.speakers, language) || line.speaker;
      const name = make('strong', 'ls-context-speaker', who);
      const narration = !choice && PGRNarration.isLine(line,line.actionType);
      if (narration) PGRNarration.label(name,PGRNarration.name(language));
      const text = make('span', 'ls-context-text', localized(choice ? choice.label : line.text, language));
      text.lang = ({zh: 'zh-Hans', tw: 'zh-Hant'})[language] || language;
      if (who || narration) p.append(name, document.createTextNode('　'));
      p.append(text);
      return p;
    }
    function edge(group, amount, forward) {
      const remaining = group.rows.length - amount;
      if (remaining <= 0) return make('small', 'ls-context-boundary', group.note);
      const step = Math.min(3, remaining);
      const b = make('button', 'ls-context-grow', (forward ? '向后再看 ' : '向前再看 ') + step + ' 句');
      b.type = 'button';
      b.dataset.side = forward ? 'after' : 'before';
      b.onclick = () => {
        if (forward) after += step;
        else before += step;
        draw();
        const focus = container.querySelector('[data-side="' + b.dataset.side + '"]') || container.querySelector('.ls-context-current');
        focus.focus({preventScroll:true});
        options.onChange?.({before, after});
      };
      return b;
    }
    function draw() {
      const hit = sentence(row.line, true);
      hit.tabIndex = -1;
      const preceding = previous.rows.slice(0, before).reverse().map(line => sentence(line));
      const following = next.rows.slice(0, after).map(line => sentence(line));
      container.replaceChildren(edge(previous, before, false), ...preceding, hit, ...following, edge(next, after, true));
    }
    draw();
  }

  window.PGRCharacterContext = {render, around};
})();
