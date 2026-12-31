/* The reading interface consumes the same book format as the JSON importer. */
(function () {
  'use strict';

  const languages = Object.freeze({
    zh: '简体中文', tw: '繁體中文', en: 'English', ja: '日本語', ko: '한국어'
  });
  const mimePatterns = {
    image: /^image\/(png|jpeg|webp|gif|avif)$/,
    audio: /^audio\/(mpeg|mp3|mp4|ogg|opus|wav|wave|x-wav|flac|aac|webm)$/,
    video: /^video\/(mp4|webm|ogg)$/
  };
  const mediaFields = {
    image: 'image', portrait: 'image', illustration: 'image',
    bgm: 'audio', sound: 'audio', video: 'video'
  };

  function object(value, label) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(label + '应为一个对象。');
    }
    return value;
  }

  function string(value, label, canBeEmpty = false) {
    if (typeof value !== 'string' || (!canBeEmpty && !value.trim())) {
      throw new Error(label + (canBeEmpty ? '应为文字。' : '需要非空文字。'));
    }
    return value.trim();
  }

  function id(value, label) {
    const result = string(value, label);
    if (/[\u0000-\u001f\u007f]/.test(result) ||
        ['__proto__', 'constructor', 'prototype'].includes(result)) {
      throw new Error(label + '含有无法使用的标识字符或保留名称。');
    }
    return result;
  }

  function many(value, label) {
    if (!Array.isArray(value) || !value.length) throw new Error(label + '至少需要一项。');
    return value;
  }

  function unique(value, seen, label) {
    if (seen.has(value)) throw new Error(label + '重复了「' + value + '」。');
    seen.add(value);
    return value;
  }

  function language(value, label) {
    const code = string(value, label);
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(code)) {
      throw new Error(label + '应使用语言代码，例如 zh、en 或 fr。');
    }
    return code;
  }

  function translation(value, declared, label) {
    object(value, label);
    const result = Object.create(null);
    for (const [lang, text] of Object.entries(value)) {
      if (!declared.has(lang)) throw new Error(label + '使用了未在书中声明的语言「' + lang + '」。');
      result[lang] = string(text, label + '的 ' + lang + ' 文字', true);
    }
    return result;
  }

  function media(value, kind, label) {
    const address = string(value, label, true);
    if (!address) return '';
    const reject = () => { throw new Error(label + '需填写 http(s) 地址、相对路径或相符格式的 Base64 媒体。'); };
    if (/[\\\u0000-\u001f\u007f]/.test(address) || address.startsWith('//')) reject();
    if (/^data:/i.test(address)) {
      const comma = address.indexOf(',');
      if (comma < 0) reject();
      const match = /^data:([\w+./-]+);base64$/i.exec(address.slice(0, comma));
      const payload = address.slice(comma + 1);
      if (!match || !mimePatterns[kind].test(match[1].toLowerCase()) ||
          !payload || !/^[a-z\d+/]+={0,2}$/i.test(payload)) reject();
    } else {
      let resolved;
      try { resolved = new URL(address, 'https://example.invalid/books/'); }
      catch { reject(); }
      if (!['https:', 'http:'].includes(resolved.protocol)) reject();
    }
    return address;
  }

  function validate(raw) {
    let book = raw;
    if (typeof raw === 'string') {
      try { book = JSON.parse(raw.replace(/^\uFEFF/, '')); }
      catch { throw new Error('JSON 格式有误，请检查引号、逗号和括号。'); }
    }
    object(book, '作品');
    const declared = new Set();
    const result = {
      id: id(book.id, '作品 id'),
      title: string(book.title, '书名'),
      languages: many(book.languages, '作品的 languages').map((lang) =>
        unique(language(lang, '作品语言'), declared, '作品语言')),
      chapters: []
    };
    for (const key of ['author', 'category', 'published', 'storyDate']) {
      if (book[key] != null) result[key] = string(book[key], key, true);
    }
    if (book.characters) {
      result.characters = Object.create(null);
      for (const [name, rawPerson] of Object.entries(object(book.characters, '人物资料'))) {
        const person = object(rawPerson, name), checked = {};
        const localized=(v,label)=>typeof v==='string'?string(v,label,true):translation(v,declared,label);
        if (person.bio != null) checked.bio = localized(person.bio, name+'的介绍');
        if (person.portrait) checked.portrait = media(person.portrait, 'image', name+'的立绘');
        if (person.aliases != null) {
          if (!Array.isArray(person.aliases)) throw Error(name+'的 aliases 应为数组。');
          checked.aliases = person.aliases.map(a => string(a,'人物别名'));
        }
        if (person.sections != null) {
          if (!Array.isArray(person.sections)) throw Error(name+'的 sections 应为数组。');
          checked.sections=person.sections.map(s=>({title:localized(s?.title,'资料小标题'),text:localized(s?.text,'资料正文'),kind:s?.kind==='extra'?'extra':'profile'}));
        }
        result.characters[id(name,'人物名')]=checked;
      }
    }
    if (book.glossary != null) {
      result.glossary = Object.create(null);
      const seenWords = new Set();
      for (const [term, meaning] of Object.entries(object(book.glossary, '词条表'))) {
        const word = string(term, '词条名称').toLowerCase().replace(/’/g, "'");
        unique(word, seenWords, '词条表');
        result.glossary[word] = string(meaning, '词条「' + word + '」的释义');
      }
    }

    const chapters = new Set();
    for (const [chapterIndex, rawChapter] of many(book.chapters, '章节').entries()) {
      const chapterLabel = '第 ' + (chapterIndex + 1) + ' 章';
      const chapter = object(rawChapter, chapterLabel);
      const checkedChapter = {
        id: unique(id(chapter.id, chapterLabel + ' id'), chapters, '章节 id'),
        title: string(chapter.title, chapterLabel + '标题'),
        lines: []
      };
      const lineIds = new Set();
      const previousChoices = new Map();
      for (const [lineIndex, rawLine] of many(chapter.lines, chapterLabel + '的正文').entries()) {
        const label = '《' + checkedChapter.title + '》第 ' + (lineIndex + 1) + ' 行';
        const line = object(rawLine, label);
        const checked = {
          id: unique(id(line.id, label + ' id'), lineIds, chapterLabel + '的行 id'),
          text: translation(line.text ?? {}, declared, label + '的 text')
        };
        if (line.speaker != null) checked.speaker = string(line.speaker, label + '的 speaker', true);
        if (line.caption != null) checked.caption = typeof line.caption === 'string'
          ? string(line.caption, label + '的 caption', true)
          : translation(line.caption, declared, label + '的场景说明');
        for (const [key, kind] of Object.entries(mediaFields)) {
          if (line[key] != null) checked[key] = media(line[key], kind, label + '的 ' + key);
        }
        if(line.performance!=null){
          const show=object(line.performance,label+'的演出');
          checked.performance={auto:show.auto===true,frames:many(show.frames,label+'的分镜').map((source,i)=>{
            const frame=object(source,label+'分镜 '+(i+1)),duration=frame.durationMs;
            if(!Number.isFinite(duration)||duration<1||duration>3600000)throw Error(label+'每个分镜的 durationMs 需在 1 至 3600000 毫秒之间。');
            const part={durationMs:duration};
            for(const [k,kind] of Object.entries(mediaFields))if(frame[k]!=null)part[k]=media(frame[k],kind,label+'分镜 '+k);
            if(frame.caption!=null)part.caption=typeof frame.caption==='string'?frame.caption:translation(frame.caption,declared,label+'分镜字幕');
            if(frame.transition!=null){if(!['cut','fade','pan','shake'].includes(frame.transition))throw Error(label+'的转场应使用 cut、fade、pan 或 shake。');part.transition=frame.transition;}
            return part;
          })};
        }
        if (line.imageFocus != null) {
          if (typeof line.imageFocus !== 'number' || !Number.isFinite(line.imageFocus) || line.imageFocus < 0 || line.imageFocus > 100) throw new Error(label+'的 imageFocus 需要是 0 至 100 的数字。');
          checked.imageFocus = line.imageFocus;
        }
        if (line.when != null) {
          const condition = object(line.when, label + '的 when');
          const choiceLine = id(condition.line, label + '引用的行 id');
          const option = id(condition.option, label + '引用的选项 id');
          if (!previousChoices.get(choiceLine)?.has(option)) {
            throw new Error(label + '的 when 应指向同章较早选择行中的有效选项。');
          }
          checked.when = { line: choiceLine, option };
        }
        if (line.choices != null) {
          const options = new Set();
          checked.choices = many(line.choices, label + '的选项').map((item, optionIndex) => {
            const optionLabel = label + '的选项 ' + (optionIndex + 1);
            object(item, optionLabel);
            const optionId = unique(id(item.id, optionLabel + ' id'), options, label + '的选项 id');
            const text = translation(item.label, declared, optionLabel + '的 label');
            if (!Object.values(text).some(Boolean)) throw new Error(optionLabel + '至少需要一种语言的文字。');
            return { id: optionId, label: text };
          });
          previousChoices.set(checked.id, options);
        }
        if (!Object.values(checked.text).some(Boolean) && !checked.choices && !checked.performance &&
            !Object.keys(mediaFields).some((key) => Object.hasOwn(checked, key))) {
          throw new Error(label + '需要正文、选择或媒体。');
        }
        checkedChapter.lines.push(checked);
      }
      result.chapters.push(checkedChapter);
    }
    const sources=new Map(mediaSlots(result).map(({obj,key,kind})=>[obj[key],kind]));
    if(book.mediaFallbacks!=null){
      result.mediaFallbacks=Object.create(null);
      for(const [primary,fallback] of Object.entries(object(book.mediaFallbacks,'备用线路'))){
        const kind=sources.get(primary);
        if(kind && fallback)result.mediaFallbacks[primary]=media(fallback,kind,'备用媒体');
      }
    }
    if(book.mediaIntegrity!=null){
      result.mediaIntegrity=Object.create(null);
      for(const [primary,entry] of Object.entries(object(book.mediaIntegrity,'素材校验表'))){
        if(!sources.has(primary))continue;
        if(!entry || !/^[0-9a-f]{64}$/i.test(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<0)throw Error('媒体校验需要 SHA-256 十六进制值与非负字节数。');
        result.mediaIntegrity[primary]={sha256:entry.sha256.toLowerCase(),bytes:entry.bytes};
      }
    }
    return result;
  }
  function mediaSlots(book){
    const slots=[];
    function add(obj){for(const [key,kind] of Object.entries(mediaFields))if(obj[key])slots.push({obj,key,kind});}
    for(const c of book.chapters)for(const l of c.lines){add(l);for(const f of l.performance?.frames||[])add(f);}
    for(const p of Object.values(book.characters||{}))if(p.portrait)slots.push({obj:p,key:'portrait',kind:'image'});
    return slots;
  }
  function remapMedia(book,map){
    const remap=path=>map.get(path)||path;
    for(const {obj,key} of mediaSlots(book))obj[key]=remap(obj[key]);
    if(book.mediaFallbacks)book.mediaFallbacks=Object.fromEntries(Object.entries(book.mediaFallbacks).map(([p,f])=>[remap(p),remap(f)]));
    if(book.mediaIntegrity)book.mediaIntegrity=Object.fromEntries(Object.entries(book.mediaIntegrity).map(([p,d])=>[remap(p),d]));
    return book;
  }

  function textId(title, langs, body) {
    let hash = 2166136261;
    const identity = [title, ...langs, body].join('\u0000');
    for (let i = 0; i < identity.length; i++) {
      hash ^= identity.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'txt-' + (hash >>> 0).toString(36);
  }

  function fromText(raw, options = {}) {
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('导入文本需要非空文字。');
    const body = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const title = options.title?.trim() || '未命名作品';
    const primary = language(options.lang || 'zh', '主语言');
    const secondary = options.secondLang ? language(options.secondLang, '对照语言') : '';
    if (primary === secondary) throw new Error('主语言和对照语言应不同。');
    const langs = secondary ? [primary, secondary] : [primary];
    const book = { id: textId(title, langs, body), title, languages: langs, chapters: [] };
    let chapter;
    function nextChapter(name) {
      chapter = { id: 'ch-' + (book.chapters.length + 1), title: name, lines: [] };
      book.chapters.push(chapter);
    }
    for (const row of body.split('\n')) {
      if (!row.trim()) continue;
      const heading = /^#{1,6}[ \t]*(.+)$/.exec(row.trim());
      if (heading) {
        nextChapter(heading[1].trim());
        continue;
      }
      if (!chapter) nextChapter('正文');
      const split = secondary ? /\t|\|\|/.exec(row) : null;
      const text = { [primary]: (split ? row.slice(0, split.index) : row).trim() };
      if (split) text[secondary] = row.slice(split.index + split[0].length).trim();
      chapter.lines.push({ id: 'line-' + (chapter.lines.length + 1), text });
    }
    return validate(book);
  }

  const sample = validate({
    id: 'harbor-lamplighter', title: '雾港灯录', author: '示例文库', category: '短篇小说', published: '2026-11-12', storyDate: '1931-10',
    languages: ['zh', 'en'],
    characters:{
      '林栖': {aliases:['Lin','灯塔守灯人'], portrait:'assets/keeper.webp',
        bio:{zh:'雾港的守灯人。每次潮水漫上石阶，她都要重新清点外港亮着的灯。',en:'The keeper of the harbor light. At each tide, she counts the lamps still burning beyond the breakwater.'},
        sections:[{title:{zh:'值夜笔记',en:'Night watch'},text:{zh:'她把船按抵港顺序记在窗台上的账簿里，空着的一栏也会留下日期。',en:'Boats are entered in order of arrival. Even an empty column gets a date.'}},{kind:'extra',title:{zh:'备用灯',en:'The spare lantern'},text:{zh:'黄铜提灯放在鱼市一侧的门边，罩内留着一截新灯芯。',en:'A brass lantern waits by the market door, a fresh wick inside.'}}]},
      '阿衡': {aliases:['the ferryman’s son'],bio:'常随母亲往返内外港，熟悉红浮标一带的暗礁。'}
    },
    glossary: {
      ledger: '名词。分类记账的簿册，也指长期保存的记录本。',
      tide: '名词。潮汐。此处指港口随海水涨落而改变的水位。',
      lantern: '名词。便于提携、四面有罩的灯。',
      wick: '名词。吸取灯油并燃烧发光的灯芯。',
      sounding: '名词。用测深锤或仪器测得的水深。'
    },
    chapters: [
      { id: 'fog-horn', title: '雾里来信', lines: [
        { id: 'dusk', text: { zh: '傍晚，潮水漫过第三级石阶。守灯人把账簿摊在窗台上。', en: 'At dusk the tide covered the third stone step. The keeper laid her ledger on the sill.' }, image: 'assets/harbor.jpg', imageFocus: 79, bgm: 'assets/tide.wav', caption: {zh:'傍晚的旧港',en:'The old harbor at dusk'} },
        { id: 'notice', speaker: '林栖', portrait:'assets/keeper.webp',text: { zh: '昨夜进港四条船，可我只记得三盏灯。', en: 'Four boats came in last night. I remember only three lights.' } },
        { id: 'knock', text: { zh: '墙后的旧雾钟响了一下。一个少年浑身湿透，手里捏着张渡船票。', en: 'The old fog bell rang once. A boy stood dripping at the door with a ferry ticket in his hand.' }, sound: 'assets/bell.wav',portrait:'',performance:{auto:false,frames:[
          {durationMs:1250,image:'assets/harbor.jpg',sound:'assets/bell.wav',transition:'fade',caption:{zh:'钟声越过堤岸。',en:'The bell rings across the breakwater.'}},
          {durationMs:2100,portrait:'assets/keeper.webp',transition:'pan',caption:{zh:'林栖把灯举到窗前。',en:'Lin raises the lantern to the window.'}},
          {durationMs:1400,portrait:'',transition:'fade',caption:{zh:'雾里传来两声叩门。',en:'Two knocks come out of the fog.'}}
        ]} },
        { id: 'visitor', speaker: '阿衡', text: { zh: '我母亲把船留在外港了。灯坏了，她叫我先来。', en: 'My mother left the boat in the outer harbor. Her lantern went out. She sent me ahead.' } },
        { id: 'question', speaker: '林栖', text: { zh: '林栖合上账簿。她该先问哪一句？', en: 'Lin closed her ledger. Which question should she ask first?' }, choices: [
          { id: 'place', label: { zh: '船停在哪里？', en: 'Where is the boat?' } },
          { id: 'light', label: { zh: '那盏灯怎么了？', en: 'What happened to the lantern?' } }
        ] },
        { id: 'shoal', when: { line: 'question', option: 'place' }, speaker: '阿衡', text: { zh: '红浮标西面。退潮时，石头会从船底露出来。', en: 'West of the red buoy. When the tide goes out, the rocks show under the hull.' } },
        { id: 'wick', when: { line: 'question', option: 'light' }, speaker: '阿衡', text: { zh: '灯芯还在，只是灯罩裂了。母亲用手替它挡了好久。', en: 'The wick is fine, but the glass cracked. Mother shielded it with her hands for a long time.' } },
        { id: 'crossing', text: { zh: '林栖拿起备用灯。他们穿过鱼市，沿湿滑的石阶下到水边。', en: 'Lin took a spare lantern. They crossed the fish market and went down the slick steps to the water.' } }
      ] },
      { id: 'morning-watch', title: '潮痕', lines: [
        { id: 'dawn', text: { zh: '天快亮时，灯塔的光刮过雾层。浮标旁有块颜色很浅的船帆。', en: 'Near dawn the lighthouse beam grazed the fog. A pale sail stood beside the buoy.' }, image: 'assets/harbor.jpg', illustration:'assets/harbor.jpg',imageFocus: 79, caption: {zh:'破晓之前的港湾',en:'The harbor before dawn'} },
        { id: 'depth', speaker: '林栖', text: { zh: '再测一次水深。等水涨半尺，我们就靠过去。', en: 'Take another sounding. We can go alongside when the water rises half a foot.' } },
        { id: 'answer', speaker: '阿衡', text: { zh: '不用喊。你看，她看见灯了。', en: 'No need to call. Look, she has seen the lantern.' } },
        { id: 'arrival', illustration:'',video:'assets/harbor-film.webm', text: { zh: '小船上有人举起一只空玻璃罩，在晨光里轻轻晃了两下。', en: 'Someone on the boat lifted an empty glass shade and rocked it twice in the morning light.' } },
        { id: 'entry',video:'', text: { zh: '回去后，林栖在第四栏补写了一行。船未迟到，只是灯灭过。', en: 'Back at the tower, Lin filled the fourth space in her ledger. The boat had been on time. Only its light had gone out.' } }
      ] }
    ]
  });

  window.ReaderContent = Object.freeze({ sample, validate, fromText, languages, mediaSlots, remapMedia });
})();
