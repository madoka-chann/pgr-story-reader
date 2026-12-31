/* Scene counts live in small character shards. Text and branch ids come from the original scene. */
(() => {
  'use strict';
  // Another language has an index of its own in the language package, with its own numbers for people and scenes.
  const load = (key, language) => language === 'zh' ? PGRLocal.load('ci/' + key, 'library-search/characters/' + key + '.js')
    : PGRText.part(language, 'cast/' + key);
  const manifests = new Map();

  async function manifest(language) {
    if (!manifests.has(language)) {
      manifests.set(language, load('index', language).then(data => ({
        ...data,
        actorIds: new Map(data.actors.map((name, id) => [name, id]))
      })).catch(error => { manifests.delete(language); throw error; }));
    }
    return manifests.get(language);
  }

  const lowerAscii = value => value.replace(/[A-Z]/g, letter => letter.toLowerCase());
  const wordChar = char => !!char && /[a-zA-Z0-9_]/.test(char);

  function literalRanges(text, term, language) {
    if (!text || !term) return [];
    const english = language === 'en';
    const body = english ? lowerAscii(text) : text;
    const name = english ? lowerAscii(term) : term;
    const ranges = [];
    let start = body.indexOf(name);
    while (start !== -1) {
      const end = start + name.length;
      const embedded = english && (
        (wordChar(name[0]) && wordChar(body[start - 1])) ||
        (wordChar(name.at(-1)) && wordChar(body[end]))
      );
      if (!embedded) ranges.push([start, end]);
      start = body.indexOf(name, start + (embedded ? 1 : name.length));
    }
    return ranges;
  }

  function matches(lines, actor, term, language) {
    const found = [];
    for (const line of lines) {
      const voice = line.speaker === actor;
      const from = voice ? 'self' : line.speaker ? 'others' : 'narration';
      const speaker = line.speakers?.zh || line.speaker || '';
      function record(value, choice) {
        // Without a translation the line stands in Chinese, and so does the name in it.
        const own = value?.[language], text = own || value?.zh;
        if (!text) return;
        const ranges = own ? literalRanges(text, term, language) : literalRanges(text, actor, 'zh');
        const spoken = !choice && voice;
        if (!spoken && !ranges.length) return;
        found.push({
          id: line.id, choiceId: choice?.id, text,
          speaker: choice ? '分支选项' : speaker, source: choice ? 'choice' : from,
          narration: !choice && PGRNarration.isLine(line,line.actionType),
          voice: spoken, mention: ranges.length > 0, terms: ranges.length ? [term] : [], ranges
        });
      }
      record(line.text);
      for (const choice of line.choices || []) record(choice.label, choice);
    }
    return found;
  }

  function sumRows(rows) {
    const counts = {voice: 0, mention: 0, self: 0, others: 0, narration: 0, choice: 0};
    for (const row of rows) {
      if (row.voice) counts.voice++;
      if (row.mention) { counts.mention++; counts[row.source]++; }
    }
    return counts;
  }

  async function query({person, language, locations, custom = new Map(), signal}) {
    signal?.throwIfAborted();
    const canonical = person[0], counts = new Map(), customHits = new Map();
    let term = language === 'zh' ? canonical : PGRText.called(canonical, language), known = false;
    // Sections that nobody translated are only in the Chinese index.
    for (const source of language === 'zh' ? ['zh'] : [language, 'zh']) {
      const data = await manifest(source), actorId = data.actorIds.get(canonical);
      signal?.throwIfAborted();
      if (actorId === undefined || !data.shards[source]) continue;
      known = true;
      const key = data.shards[source][Math.floor(actorId / data.size)];
      const bucket = await load(key, source);
      if (source === 'zh') PGRLocal.evict?.('ci/' + key);
      signal?.throwIfAborted();
      const [primary, entries] = bucket[actorId % data.size];
      if (source === language) term = primary;
      for (const [scene, voice, self, others, narration, choice] of entries) {
        const id = data.scenes[scene];
        if (locations.has(id) && PGRText.translated(id, language) === (source === language)) counts.set(id, {voice, self, others, narration, choice, mention: self + others + narration + choice});
      }
    }
    // Ordinary imported books use a single speaker field when they have no regional labels.
    const customTerm = term || (known ? '' : canonical);
    for (const [id, chapter] of custom) {
      if (!locations.has(id)) continue;
      const hits = matches(chapter.lines || [], canonical, customTerm, language);
      if (hits.length) { counts.set(id, sumRows(hits)); customHits.set(id, hits); }
    }
    return {
      counts,
      async rows(id) {
        signal?.throwIfAborted();
        if (!counts.has(id)) return [];
        if (custom.has(id)) return customHits.get(id) || [];
        const scene = await PGRLocal.scene(id);
        signal?.throwIfAborted();
        return matches(scene.lines || [], canonical, term, language);
      }
    };
  }

  window.PGRCharacterIndex = {query};
})();
