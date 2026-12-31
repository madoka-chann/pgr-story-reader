(() => {
  'use strict';
  const folder = new URL('./', document.currentScript.src);
  const data = new Map();
  const pending = new Map();
  // Languages whose file has arrived or failed; a synchronous reader may decide once they are here.
  const settled = new Set();

  function register(lang, pages, stages) {
    data.set(lang, {pages, stages});
  }

  function load(lang) {
    if (data.has(lang)) return Promise.resolve(data.get(lang));
    if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{1,8})*$/.test(lang)) return Promise.resolve(null);
    if (pending.has(lang)) return pending.get(lang);
    const result = new Promise(resolve => {
      const script = document.createElement('script');
      script.src = new URL('archive-descriptions-' + lang + '.js', folder).href;
      const finish = () => {
        pending.delete(lang);
        settled.add(lang);
        script.remove();
        resolve(data.get(lang) || null);
      };
      script.onload = finish;
      script.onerror = finish;
      document.head.append(script);
    });
    pending.set(lang, result);
    return result;
  }

  async function getMany(book, sections, lang = 'zh') {
    const result = sections.map(() => null);
    if (!book?.id?.startsWith('pgr-') || !sections.length) return result;
    for (const code of new Set([lang, 'zh'])) {
      const pages = (await load(code))?.pages[book.id];
      if (pages) {
        sections.forEach((section, i) => {
          const text = pages[section?.id];
          if (!result[i] && typeof text === 'string' && text) result[i] = {text, lang:code};
        });
      }
      if (result.every(Boolean)) break;
    }
    return result;
  }

  async function get(book, section, lang) {
    return (await getMany(book, [section], lang))[0];
  }

  // The same answer as get(), without waiting: undefined while a needed language is still on its way.
  // `exact` reads that language only, for a second line that must not repeat the Chinese one.
  function peek(book, section, lang = 'zh', exact = false) {
    if (!book?.id?.startsWith('pgr-') || !section?.id) return null;
    for (const code of exact ? [lang] : new Set([lang, 'zh'])) {
      if (!data.has(code)) {
        if (settled.has(code)) continue;
        return undefined;
      }
      const text = data.get(code).pages?.[book.id]?.[section.id];
      if (typeof text === 'string' && text) return {text, lang: code};
    }
    return null;
  }

  function ready(languages) {
    return Promise.all(Array.from(new Set([...languages, 'zh']), load));
  }

  async function stage(item, lang = 'zh') {
    if (!item) return null;
    if (lang !== 'zh') {
      const text = (await load(lang))?.stages?.[item.id];
      if (typeof text === 'string' && text) return {text, lang};
    }
    return item.desc ? {text:item.desc, lang:'zh'} : null;
  }

  window.PGRArchiveDescriptions = {register, get, getMany, stage, peek, ready};
})();

