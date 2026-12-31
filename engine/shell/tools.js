(() => {
  'use strict';

  const languageLabels = {
    zh: '简体中文', 'zh-CN': '简体中文', tw: '繁體中文', 'zh-TW': '繁體中文',
    en: 'English', ja: '日本語', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español'
  };
  const favoriteLabels = { sentence: '句子', word: '单词', phrase: '短语' };
  const dialogLabels = { directory: '文库目录', search: '搜索文库', favorites: '我的收藏', download: '下载本书' };
  const label = key => languageLabels[key] || key;
  const localText = (value, lang) => typeof value === 'string' ? value : (value?.[lang] || '');
  const titleOf = (value, lang) => localText(value, lang) || Object.values(value || {})[0] || '';
  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined && value !== null) element.textContent = value;
    return element;
  }
  // Controls are shadcn/ui components from the reader's component layer (ui.js, window.PGRUI).
  function button(text, action, className = 'rt-button', options = {}) {
    const variant = options.variant || (/\brt-primary\b/.test(className) ? 'default' : 'outline');
    return PGRUI.button(text, action, {...options, variant, cls: className});
  }
  function field(title, input) {
    const wrap = node('label', 'rt-field');
    if (input.localName === 'pgr-select' && !input.hasAttribute('aria-label')) input.setAttribute('aria-label', title);
    wrap.append(node('span', '', title), input);
    return wrap;
  }
  function select(options, selected, changed) {
    const initial = options.some(([value]) => value === selected) ? selected : options[0]?.[0];
    return PGRUI.select(options, initial, changed ? value => changed(value) : null, {cls: 'rt-input', size: 'default'});
  }
  function queryInput(placeholder, changed) {
    return PGRUI.input({type: 'search', placeholder, label: placeholder, cls: 'rt-input', onInput: value => changed(value)});
  }
  // A segmented filter row: quiet buttons, the chosen one pressed.
  function switches(items, initial, changed) {
    const wrap = node('div', 'rt-switch');
    wrap.setAttribute('role', 'group');
    const buttons = items.map(([id, name]) => {
      const item = PGRUI.button(name, () => {
        for (const [key, child] of buttons) PGRUI.setPressed(child, key === id);
        changed(id);
      }, {variant: 'ghost', size: 'sm', pressed: id === initial});
      wrap.append(item);
      return [id, item];
    });
    return wrap;
  }
  function hint(text) { return node('p', 'rt-hint', text); }
  // A result is content: a native row button laid out by .rt-result.
  function result(title, description, action, preview = '') {
    const row = node('button', 'rt-result');
    row.type = 'button';
    row.addEventListener('click', action);
    const detail = node('span', 'rt-result-detail');
    detail.append(node('strong', '', title));
    if (preview) detail.append(node('span', 'rt-excerpt', preview));
    if (description) detail.append(node('small', '', description));
    const arrow = PGRUI.icon('chevron-right');
    arrow.classList.add('rt-arrow');
    row.append(detail, arrow);
    return row;
  }
  const normalize = x => String(x || '').normalize('NFKC').trim().toLocaleLowerCase();
  const groupsOf = books => [...new Set(books.map(b => titleOf(b.category, 'zh') || '未分类'))];
  const countName = (n, unit) => n + ' ' + unit;
  function jump(ctx, book, chapter, line) {
    if (!chapter) return;
    ctx.closeDialog();
    ctx.onJump(book.id, chapter.id, line?.id);
  }
  const dirState={mode:'shelf',category:'',query:'',time:'published',scroll:0};
  let dirExpanded=new Map();
  try {dirExpanded=new Map(JSON.parse(localStorage.getItem('folio-directory-open-v1')||'[]'));} catch {}
  function directory(container, ctx) {
    let {mode,category,query,time}=dirState;
    if(!groupsOf(ctx.books).includes(category))category='';
    function capture() {Object.assign(dirState,{mode,category,query,time,scroll:container.closest('#dialog,dialog')?.scrollTop||0});}
    function selectChapter(book,ch){capture();jump(ctx,book,ch);}
    const controls = node('div', 'rt-controls');
    const list = node('div', 'rt-list');
    const modes = switches([['shelf','分类目录'], ['timeline','时间线']], mode, id => {
      mode = id; buildControls(); render();
    });
    function buildControls() {
      controls.replaceChildren();
      const q = queryInput('筛选书名或章节', value => { query = value; render(); });
      q.value = query;
      controls.append(q, field('分类', select([['','全部分类'], ...groupsOf(ctx.books).map(x => [x,x])], category,
        value => { category = value; render(); })));
      if (mode === 'timeline') controls.append(field('时间顺序', select([['published','发布日期'], ['storyDate','故事内时间']], time,
        value => { time = value; render(); })));
    }
    function render() {
      Object.assign(dirState,{mode,category,query,time});
      list.replaceChildren();
      const term = normalize(query);
      const matching = ctx.books.filter(b => !category || (titleOf(b.category, 'zh') || '未分类') === category)
        .map(b => {
          const full = normalize(titleOf(b.title, ctx.lang)).includes(term);
          return [b,b.chapters.filter(ch => full || normalize(titleOf(ch.title, ctx.lang)).includes(term))];
        }).filter(([, chapters]) => chapters.length);
      if (mode === 'timeline') {
        matching.sort(([a],[b]) => String(a[time] || '\uffff').localeCompare(String(b[time] || '\uffff'), 'zh', {numeric: true}));
        let lastYear = '';
        for (const [book, chapters] of matching) {
          const date = String(book[time] || '');
          const group = date.match(/^\d{1,4}(?=$|[-/.年])/)?.[0] || (date ? '其他日期' : '日期未定');
          if (group !== lastYear) {
            list.append(node('h3', 'rt-group-title', /^\d+$/.test(group) ? group + ' 年' : group));
            lastYear = group;
          }
          list.append(result(titleOf(book.title, ctx.lang), [date, titleOf(book.category,'zh'), countName(chapters.length, '章')].filter(Boolean).join(' · '),
            () => selectChapter(book,chapters[0])));
        }
      } else {
        for (const [book, chapters] of matching) {
          const group = node('details', 'rt-book');
          group.open = Boolean(query) || (dirExpanded.get(book.id) ?? (book.id===ctx.book.id || matching.length===1));
          group.ontoggle=()=>{
            if(query||!group.isConnected||group.open===dirExpanded.get(book.id))return;
            dirExpanded.set(book.id,group.open);
            try {localStorage.setItem('folio-directory-open-v1',JSON.stringify([...dirExpanded]));} catch {}
          };
          const summary = node('summary');
          summary.append(node('strong','',titleOf(book.title, ctx.lang)), node('small','',[titleOf(book.category,'zh'), countName(chapters.length,'章')].filter(Boolean).join(' · ')));
          group.append(summary);
          for (const ch of chapters) {
            const isCurrent = book.id === ctx.book.id && ch.id === ctx.chapter.id;
            const row = result(titleOf(ch.title, ctx.lang), countName(ch.lines.length, '条') + (isCurrent ? ' · 正在阅读' : ''), () => selectChapter(book,ch));
            if (isCurrent) row.setAttribute('aria-current','page');
            group.append(row);
          }
          list.append(group);
        }
      }
      if (!matching.length) list.append(hint('没有找到符合条件的书或章节。'));
    }
    const footer = node('div', 'rt-actions');
    footer.append(button('继续当前阅读', () => {capture();ctx.closeDialog();}), button('导入作品', () => {capture();ctx.onImport();}));
    if(ctx.onSettings)footer.append(button('阅读设置',()=>{capture();ctx.onSettings();}));
    container.append(modes, controls, list, footer); buildControls(); render();
    const dialog=container.closest('#dialog,dialog');
    if(dialog){dialog.scrollTop=dirState.scroll;const onScroll=()=>{if(container.isConnected)capture();else dialog.removeEventListener('scroll',onScroll);};dialog.addEventListener('scroll',onScroll,{passive:true});}
  }
  let lastSearch = null;
  function search(container, ctx) {
    let {mode='text',fieldType='titles',language='',category='',query='',person='',basis='speech',limit=50,scrollTop=0} = lastSearch || {};
    const languages = [...new Set(ctx.books.flatMap(book => book.languages))];
    if (language && !languages.includes(language)) language = '';
    if (category && !groupsOf(ctx.books).includes(category)) category = '';
    const controls = node('div','rt-controls');
    const list = node('div','rt-list');
    const modes = switches([['text','文本'],['people','人物']], mode, value => {
      mode = value; person = ''; query = ''; limit = 50; buildControls(); render();
    });
    const count = node('p','rt-count');
    count.setAttribute('role','status');
    function remember() {
      lastSearch = {mode,fieldType,language,category,query,person,basis,limit,scrollTop};
    }
    function jumpToHit(book,ch,line) {
      scrollTop = container.closest('#dialog,dialog')?.scrollTop || 0;
      remember(); jump(ctx,book,ch,line);
    }
    function reset() { limit = 50; scrollTop = 0; render(); }
    function buildControls() {
      controls.replaceChildren();
      const q = queryInput(mode === 'people' ? '输入人物姓名' : fieldType === 'titles' ? '输入书名或章节名' : '输入正文关键词', value => {
        query = value; person = ''; reset();
      });
      q.value = query;
      if (mode === 'text') controls.append(switches([['titles','搜标题'], ['body','搜正文']], fieldType, value => {
        fieldType = value; limit = 50; buildControls(); render();
      }));
      controls.append(q);
      if (mode === 'people' || fieldType === 'body') controls.append(field('语言', select([['','全部语言'], ...languages.map(x => [x,label(x)])], language, value => {
        language = value; reset();
      })));
      controls.append(field('范围', select([['','全库'], ...groupsOf(ctx.books).map(x => [x,x])], category, value => {
        category = value; reset();
      })));
    }
    function nameParts(line) {
      const value = line.speaker;
      return [...new Set((typeof value === 'string' ? [value] : Object.values(value || {})).filter(Boolean))];
    }
    function snippet(value, needle) {
      const startAt = normalize(value).indexOf(needle);
      const start = Math.max(0, startAt - 28);
      return (start ? '…' : '') + value.slice(start, start + 130) + (value.length > start + 130 ? '…' : '');
    }
    function render() {
      remember();
      list.replaceChildren(); count.textContent = '';
      const queryTerm = normalize(query), rows = [];
      const books = ctx.books.filter(b => !category || (titleOf(b.category,'zh') || '未分类') === category);
      if (mode === 'people' && !person) {
        const people=[];
        for(const book of books) {
          const namesToPerson=new Map(), peopleByName=new Map();
          for(const [name,data] of Object.entries(book.characters||{})){
            const entry={bookId:book.id,name,names:[name,...data.aliases||[]],n:0}; peopleByName.set(name,entry);
            for(const alias of entry.names)namesToPerson.set(normalize(alias),entry);
          }
          for(const ch of book.chapters)for(const line of ch.lines){
            const names=nameParts(line);if(!names.length)continue;
            let person=namesToPerson.get(normalize(names[0]));
            if(!person){person={bookId:book.id,name:names[0],names,n:0};peopleByName.set(person.name,person);for(const alias of names)namesToPerson.set(normalize(alias),person);}
            if(!language || line.text?.[language] || line.choices?.some(c=>c.label?.[language]))person.n++;
          }
          for(const person of peopleByName.values())if(person.names.some(n=>normalize(n).includes(queryTerm)))people.push({...person,bookTitle:titleOf(book.title,ctx.lang)});
        }
        for (const data of people.sort((a,b) => b.n - a.n || a.name.localeCompare(b.name))) {
          rows.push(() => result(data.name, data.bookTitle+' · '+countName(data.n,'句台词'), () => {
            person = { name:data.name, names:data.names,bookId:data.bookId }; basis = 'speech'; reset();
          }));
        }
      } else {
        if (mode === 'people') {
          const panel = node('div','rt-person');
          panel.append(button('返回人物列表', () => { person = ''; reset(); }, 'rt-button', {variant:'ghost', icon:'arrow-left'}),node('h3','rt-group-title',person.name),
            switches([['speech','人物说的话'],['mentions','正文提及']], basis, id => { basis = id; reset(); }));
          const personBook=ctx.books.find(b=>b.id===person.bookId);
          if(personBook && window.ReaderCompanion) {
            panel.append(button('打开人物档案',()=>{
              const openDialog=title=>{
                const dialog=ctx.openDialog(title);
                dialog.append(button('返回人物搜索',()=>window.ReaderTools.open('search',ctx),'rt-button',{variant:'ghost',icon:'arrow-left'}));
                return dialog;
              };
              window.ReaderCompanion.people({book:personBook,lang:language||ctx.lang,openDialog,go:(b,c,l)=>{ctx.closeDialog();ctx.onJump(b,c,l);}},person.name,null);
            }));
          }
          list.append(panel);
        } else if (!queryTerm) {
          list.append(hint(fieldType === 'titles' ? '输入书名或章节名后开始搜索。' : '输入关键词后，搜索所有已导入的章节和分支。')); return;
        }
        for (const book of books.filter(b=>mode!=='people'||!person?.bookId||person.bookId===b.id)) for (const ch of book.chapters) {
          const bookTitle = titleOf(book.title,ctx.lang), chapterTitle = titleOf(ch.title,ctx.lang);
          if (mode === 'text' && fieldType === 'titles') {
            const names = [book.title,ch.title,book.id,ch.id].flatMap(value => typeof value === 'string' ? [value] : Object.values(value || {}));
            if (names.some(n => normalize(n).includes(queryTerm))) rows.push(() => result(chapterTitle,bookTitle, () => jumpToHit(book,ch)));
            continue;
          }
          for (const [index,line] of ch.lines.entries()) {
            const speaker = titleOf(line.speaker,language || ctx.lang);
            const entries = [line.text, ...(line.choices || []).map(c => c.label)];
            const texts = entries.flatMap(values => Object.entries(values || {})).filter(([key,value]) => (!language || key === language) && typeof value === 'string' && value);
            if (mode === 'people' && basis === 'speech') {
              if (!texts.length || !nameParts(line).some(n => person.names.some(alias=>normalize(alias)===normalize(n)))) continue;
              const pref = texts.find(([key]) => key === (language || ctx.lang)) || texts[0];
              rows.push(() => result(chapterTitle, [bookTitle,speaker,label(pref[0]),'第 '+(index+1)+' 句',line.when?'分支':''].filter(Boolean).join(' · '), () => jumpToHit(book,ch,line), snippet(pref[1],'')));
            } else {
              const terms = (mode === 'people' ? person.names.map(normalize) : [queryTerm]).filter(Boolean);
              for (const [key,value] of texts) {
                const needle = terms.find(t => normalize(value).includes(t));
                if (needle) rows.push(() => result(chapterTitle, [bookTitle,speaker,label(key),'第 '+(index+1)+' 句',line.when?'分支':''].filter(Boolean).join(' · '), () => jumpToHit(book,ch,line), snippet(value,needle)));
              }
            }
          }
        }
      }
      count.textContent = rows.length ? '共 ' + rows.length + (mode === 'people' && !person ? ' 位人物' : ' 条结果') : '没有找到匹配结果。';
      for (const row of rows.slice(0,limit)) list.append(row());
      if (limit < rows.length) list.append(button('显示更多结果', () => { limit += 50; render(); }));
    }
    container.append(modes, controls, count, list); buildControls(); render();
    const dialog = container.closest('#dialog,dialog');
    if (scrollTop && dialog) dialog.scrollTop = scrollTop;
  }
  function favorites(container, ctx) {
    let type = 'all', saved = [...ctx.favorites], query = '';
    const list = node('div','rt-list');
    const modes = switches([['all','全部'], ...Object.entries(favoriteLabels)], type, value => { type = value; render(); });
    const q = queryInput('筛选收藏的文字', value => { query = value; render(); });
    function render() {
      list.replaceChildren();
      const key = normalize(query);
      for (const favorite of saved.filter(f => (type === 'all' || f.kind === type) && normalize([f.text,f.note,f.speaker].map(v => titleOf(v,ctx.lang)).join(' ')).includes(key))) {
        const book = ctx.books.find(b => b.id === favorite.bookId);
        const ch = book?.chapters.find(c => c.id === favorite.chapterId);
        const line = ch?.lines.find(l => l.id === favorite.lineId);
        const card = node('div','rt-favorite');
        card.append(node('small','rt-meta',[favoriteLabels[favorite.kind],titleOf(book?.title || '',ctx.lang),titleOf(ch?.title || '',ctx.lang)].filter(Boolean).join(' · ')),
          node('p','rt-favorite-text',titleOf(favorite.text,ctx.lang)));
        if (favorite.note) card.append(node('p','rt-excerpt',titleOf(favorite.note,ctx.lang)));
        const actions = node('div','rt-actions');
        if (book && ch && line) actions.append(button('回到原文', () => jump(ctx,book,ch,line), 'rt-button', {size:'sm', icon:'corner-down-left'}));
        else actions.append(hint('原文目前未收录在本机。'));
        actions.append(button('取消收藏', () => { ctx.onUnfavorite(favorite.id); saved = saved.filter(f => f.id !== favorite.id); render(); }, 'rt-button', {variant:'ghost', size:'sm', icon:'star-off'}));
        card.append(actions); list.append(card);
      }
      if (!list.childElementCount) list.append(hint(saved.length ? '当前条件下没有收藏。' : '在正文中点击书签可收藏句子，选中文字可收藏单词或短语。'));
    }
    const favoriteInput=node('input');favoriteInput.type='file';favoriteInput.accept='.json,application/json';favoriteInput.hidden=true;
    function record(row) {
      const required=['bookId','chapterId','lineId','text'];
      if(!row||!Object.hasOwn(favoriteLabels,row.kind)||required.some(k=>typeof row[k]!=='string'||!row[k].length))throw Error('收藏记录缺少作品、章节、原句或文字。');
      const id=JSON.stringify([row.bookId,row.chapterId,row.lineId,row.kind,row.kind==='sentence'?'':row.text]);
      return {id,kind:row.kind,bookId:row.bookId,chapterId:row.chapterId,lineId:row.lineId,text:row.text,note:typeof row.note==='string'?row.note:'',speaker:typeof row.speaker==='string'?row.speaker:''};
    }
    favoriteInput.onchange=async()=>{
      const file=favoriteInput.files?.[0];favoriteInput.value='';if(!file)return;
      try{
        const data=JSON.parse(await file.text());
        if(data.format!=='folio-favorites-1'||!Array.isArray(data.favorites))throw Error('请选择“仅导出收藏”生成的 JSON。');
        const items=data.favorites.map(record);
        const added=await ctx.onMergeFavorites(items);
        const merged=new Map(saved.map(x=>[x.id,x]));for(const item of items)if(!merged.has(item.id))merged.set(item.id,item);
        saved=[...merged.values()];render();ctx.notify('已合并收藏，新增 '+added+' 条。');
      }catch(error){ctx.notify(error.message||'收藏文件无法读取。');}
    };
    const favoritesActions = node('div','rt-actions');
    favoritesActions.append(button('仅导出收藏',()=>{
      try{const payload={format:'folio-favorites-1',favorites:saved.map(record)};downloadBlob(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'双页文库-收藏.json');}
      catch(error){ctx.notify(error.message||'收藏导出失败。');}
    },'rt-button',{icon:'download'}));
    if(ctx.onMergeFavorites)favoritesActions.append(button('导入收藏文件',()=>favoriteInput.click(),'rt-button',{icon:'upload'}),favoriteInput);
    const transfers=PGRUI.details('转移收藏',[hint('保存句子、单词和短语及其所在位置。另一台设备导入同一作品后可直接跳回原文。'),favoritesActions],{cls:'rt-transfer'});
    const input = node('input'); input.type = 'file'; input.accept = '.json,application/json'; input.hidden = true;
    input.addEventListener('change', () => { const file = input.files[0]; input.value = ''; if (file) ctx.onImportBackup(file); });
    const actions = node('div','rt-actions');
    actions.append(button('导出备份', () => ctx.onExportBackup(), 'rt-button', {icon:'download'}), button('从备份恢复', () => input.click(), 'rt-button', {icon:'upload'}), input);
    const backups = PGRUI.details('本机数据备份',[hint('完整备份包含作品、收藏、阅读位置和设置。'),actions],{cls:'rt-backup'});
    container.append(modes,q,list,transfers,backups);window.ReaderFavoriteSync?.panel(container);render();
  }

  const printStyles = 'body{color:#202826;background:#fff;font:12pt/1.65 Georgia,"Noto Serif CJK SC",serif;max-width:45em;margin:2em auto;padding:0 1em} h1,h2{line-height:1.25} h1{font-size:24pt} h2{margin:1.1em 0} h3{font:600 11pt/1.5 sans-serif;margin:.8em 0 .2em} nav a{color:inherit} section{break-before:page} .row{break-inside:avoid;margin:1em 0} .row p{margin:.2em 0;white-space:pre-wrap;overflow-wrap:anywhere} .alt,small{color:#56635a} ol{padding-left:1.4em}@page{size:A4;margin:19mm} @media print{body{max-width:none;padding:0;margin:0}}';
  const enc = new TextEncoder();
  function xml(value) {
    return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  }
  const validTag = lang => ({tw:'zh-Hant',zh:'zh-Hans'}[lang] || lang || 'und');
  function exportSections(book, langs) {
    return book.chapters.map(ch => {
      const linesById = new Map(ch.lines.map(line => [line.id,line]));
      return {
        title:titleOf(ch.title,langs[0]), rows:ch.lines.map(line => {
          const parent = line.when && linesById.get(line.when.line);
          const choice = parent?.choices?.find(c => c.id === line.when.option);
          return {
            speaker: titleOf(line.speaker || '', langs[0]),
            branch: line.when ? (choice ? titleOf(choice.label,langs[0]) : String(line.when.option || '')) : '',
            texts: langs.map(lang => localText(line.text, lang)),
            options:(line.choices || []).map(c => langs.map(lang => localText(c.label,lang)))
          };
        })
      };
    });
  }
  function sectionHTML(section, langs) {
    function paragraphs(values) {
      return values.map((text,i) => text ? '<p lang="' + xml(validTag(langs[i])) + '"' + (i ? ' class="alt"' : '') + '>' + xml(text) + '</p>' : '').join('');
    }
    return '<h2>' + xml(section.title) + '</h2>' + section.rows.map(row =>
      '<div class="row">' + (row.branch ? '<small>分支 · ' + xml(row.branch) + '</small>' : '') +
      (row.speaker ? '<h3>' + xml(row.speaker) + '</h3>' : '') + paragraphs(row.texts) +
      (row.options.length ? '<ol>' + row.options.map(parts => '<li>' + paragraphs(parts) + '</li>').join('') + '</ol>' : '') + '</div>'
    ).join('');
  }
  function bookText(title, sections) {
    const parts = [title,'', '目录', ...sections.map((s,i) => (i+1) + '. ' + s.title), ''];
    for (const section of sections) {
      parts.push('',section.title,'');
      for (const row of section.rows) {
        if (row.branch) parts.push('〔分支 · ' + row.branch + '〕');
        if (row.speaker) parts.push('【' + row.speaker + '】');
        parts.push(...row.texts.filter(Boolean));
        for (const [i, option] of row.options.entries()) parts.push(String(i + 1) + '. ' + option.filter(Boolean).join(' / '));
        parts.push('');
      }
    }
    return parts.join('\r\n');
  }
  const crcTable = Uint32Array.from({length:256}, (_,i) => {
    let value = i;
    for (let j = 0; j < 8; j++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  // EPUB requires its mimetype as the first, uncompressed ZIP member.
  function zipStore(files) {
    const local = [], central = [];
    let offset = 0, centralSize = 0;
    if (files.length > 65535) throw Error('章节数量超过 EPUB 封装上限。');
    for (const [path,content] of files) {
      const name = enc.encode(path), data = enc.encode(content), crc = crc32(data);
      if (offset + data.length + name.length + 30 >= 0xffffffff) throw Error('作品超过 EPUB 封装大小上限。');
      const head = new Uint8Array(30), h = new DataView(head.buffer);
      h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(12,33,true);
      h.setUint32(14,crc,true); h.setUint32(18,data.length,true); h.setUint32(22,data.length,true); h.setUint16(26,name.length,true);
      local.push(head,name,data);
      const dir = new Uint8Array(46), d = new DataView(dir.buffer);
      d.setUint32(0,0x02014b50,true); d.setUint16(4,20,true); d.setUint16(6,20,true); d.setUint16(8,0x0800,true); d.setUint16(14,33,true);
      d.setUint32(16,crc,true); d.setUint32(20,data.length,true); d.setUint32(24,data.length,true); d.setUint16(28,name.length,true); d.setUint32(42,offset,true);
      central.push(dir,name); centralSize += 46 + name.length; offset += 30 + name.length + data.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true);
    e.setUint32(12,centralSize,true); e.setUint32(16,offset,true);
    return new Blob([...local,...central,end],{type:'application/epub+zip'});
  }
  function bookEpub(book, sections, langs) {
    const lang = xml(validTag(langs[0])), title = xml(titleOf(book.title,langs[0]));
    const xhtml = (pageTitle, content) => '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="' + lang + '" xml:lang="' + lang + '"><head><title>' + pageTitle + '</title><link href="book.css" rel="stylesheet" type="text/css"/></head><body>' + content + '</body></html>';
    const items = sections.map((s,i) => '<item id="c' + i + '" href="c' + i + '.xhtml" media-type="application/xhtml+xml"/>').join('');
    const spine = sections.map((s,i) => '<itemref idref="c' + i + '"/>').join('');
    const navigation = sections.map((s,i) => '<li><a href="c' + i + '.xhtml">' + xml(s.title) + '</a></li>').join('');
    const manifest = '<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">' + xml(book.id) + '</dc:identifier><dc:title>' + title + '</dc:title>' + langs.map(l => '<dc:language>' + xml(validTag(l)) + '</dc:language>').join('') + '<meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d{3}Z$/,'Z') + '</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="book.css" media-type="text/css"/>' + items + '</manifest><spine><itemref idref="nav"/>' + spine + '</spine></package>';
    return zipStore([
      ['mimetype','application/epub+zip'],
      ['META-INF/container.xml','<?xml version="1.0" encoding="UTF-8"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
      ['EPUB/package.opf',manifest], ['EPUB/book.css',printStyles],
      ['EPUB/nav.xhtml',xhtml(title,'<h1>' + title + '</h1><nav epub:type="toc"><h2>目录</h2><ol>' + navigation + '</ol></nav>')],
      ...sections.map((s,i) => ['EPUB/c' + i + '.xhtml',xhtml(xml(s.title),sectionHTML(s,langs))])
    ]);
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = node('a');
    anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  function printBook(title, sections, langs, book) {
    const tab = window.open('','_blank');
    if (!tab) throw Error('浏览器阻止了打印窗口。允许本站弹窗后再试。');
    tab.opener = null;
    tab.document.title = title;
    tab.document.documentElement.lang = validTag(langs[0]);
    const style = tab.document.createElement('style'); style.textContent = printStyles; tab.document.head.append(style);
    const cover=tab.document.createElement('header');cover.className='printed-cover';
    cover.innerHTML='<h1>'+xml(title)+'</h1>'+(!book.pgr && book.author?'<p>'+xml(book.author)+'</p>':'')+'<small>'+xml(langs.map(label).join(' / '))+'</small>';
    style.textContent+=' .printed-cover{min-height:45vh;display:grid;align-content:center;text-align:center;gap:1em}.printed-cover h1,.printed-cover p{margin:0}nav{break-before:page}';
    tab.document.body.append(cover);
    const nav = tab.document.createElement('nav');
    nav.innerHTML = '<h2>目录</h2><ol>' + sections.map((s,i) => '<li><a href="#chapter-' + i + '">' + xml(s.title) + '</a></li>').join('') + '</ol>';
    tab.document.body.append(nav);
    for (const [i, section] of sections.entries()) {
      const page = tab.document.createElement('section'); page.id = 'chapter-' + i;
      page.innerHTML = sectionHTML(section,langs);
      tab.document.body.append(page);
    }
    tab.focus(); tab.print();
  }
  function download(container, ctx) {
    const book = ctx.book, languages = book.languages;
    let first = languages.includes(ctx.lang) ? ctx.lang : languages[0];
    let second = ctx.secondLang && ctx.secondLang !== first && languages.includes(ctx.secondLang) ? ctx.secondLang : '';
    let format = 'txt', previewPage='cover', previewChapter=book.chapters[0]?.id;
    const options = node('div','rt-controls'), preview = node('div','rt-preview'), footer = node('div','rt-actions');
    const action = button('', () => {
      const langs = [first,second].filter(Boolean), title = titleOf(book.title, first);
      const filename = String(title || '文库').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100) + '-' + langs.join('-').replace(/[^a-zA-Z0-9_-]/g,'');
      try {
        const sections = exportSections(book,langs);
        if (format === 'pdf') printBook(title,sections,langs,book);
        else {
          const blob = format === 'epub' ? bookEpub(book,sections,langs) : new Blob(['\ufeff',bookText(title,sections)],{type:'text/plain;charset=utf-8'});
          downloadBlob(blob,filename + '.' + format);
        }
      } catch (error) { ctx.notify(error.message || '导出失败，请重试。'); }
    },'rt-button rt-primary');
    const actionLabel = node('span');
    action.append(actionLabel);
    const pageKinds=[['cover','封面'],['toc','目录'],['body','正文']];
    function publicationPage(large=false) {
      const langs=[first,second].filter(Boolean),page=node('article','rt-sheet rt-sheet-'+previewPage);
      if(previewPage==='cover') {
        page.append(node('h3','',titleOf(book.title,first)));
        if(!book.pgr && book.author)page.append(node('p','',book.author));
        page.append(node('small','rt-meta',langs.map(label).join(' / ')));
      }else if(previewPage==='toc'){
        page.append(node('h3','','目录'));
        const ordered=node('ol');
        const chapters=large?book.chapters:book.chapters.slice(0,8);
        for(const chapter of chapters)ordered.append(node('li','',titleOf(chapter.title,first)));
        page.append(ordered);
        if(chapters.length<book.chapters.length)page.append(hint('另有 '+(book.chapters.length-chapters.length)+' 章'));
      }else{
        const chapter=book.chapters.find(ch=>ch.id===previewChapter)||book.chapters[0];
        if(!chapter)return page;
        page.append(node('h3','',titleOf(chapter.title,first)));
        for(const line of chapter.lines.slice(0,large?12:3)) {
          const row=node('div','rt-sample');
          if(line.speaker)row.append(node('small','rt-meta',titleOf(line.speaker,first)));
          const entries=[line.text,...(line.choices||[]).map(c=>c.label)];
          for(const [idx,entry] of entries.entries())for(const [n,key] of langs.entries()){
            const value=localText(entry,key);if(!value)continue;
            const para=node('p',n?'rt-sample-second':'',(idx?idx+'. ':'')+value);para.lang=validTag(key);row.append(para);
          }
          page.append(row);
        }
      }
      return page;
    }
    function enlarge() {
      const dialog=node('dialog','rt-zoom');dialog.setAttribute('aria-label','放大出版预览');
      const tabs=switches(pageKinds,previewPage,id=>{previewPage=id;show();});
      const body=node('div','rt-zoom-body');
      const close=PGRUI.iconButton('x','关闭放大预览',()=>dialog.close(),{cls:'rt-zoom-close'});
      function show(){body.replaceChildren(publicationPage(true));}
      // Escape closes only this preview, not the shared dialog underneath.
      dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();}});
      dialog.append(close,tabs,body);dialog.addEventListener('close',()=>{dialog.remove();render();preview.querySelector('.rt-enlarge')?.focus({preventScroll:true});});
      // Inside the shared dialog's popup, which is in the top layer, so it opens above it.
      (container.closest('[data-slot=dialog-content]')||document.body).append(dialog);show();dialog.showModal();close.focus();
    }
    function render() {
      options.replaceChildren();
      const choices = languages.map(x => [x,label(x)]);
      options.append(field('主语言（上）',select(choices,first,value => {
        if (value === second) second = first;
        first = value; render();
      })),field('对照语言（下）',select([['','单语'], ...choices.filter(([k]) => k !== first)],second,value => {
        second = value; render();
      })));
      if (second) options.append(button('交换语言顺序', () => { [first,second] = [second,first]; render(); }, 'rt-button', {icon:'arrow-left-right'}));
      preview.replaceChildren();
      preview.append(node('small','rt-meta','出版样页 · A4 纵向'),switches(pageKinds,previewPage,id=>{previewPage=id;render();}));
      if(previewPage==='body'&&book.chapters.length>1)preview.append(field('预览章节',select(book.chapters.map(ch=>[ch.id,titleOf(ch.title,first)]),previewChapter,id=>{previewChapter=id;render();})));
      preview.append(publicationPage(),button('放大预览',enlarge,'rt-button rt-enlarge',{size:'sm',icon:'zoom-in'}));
      actionLabel.textContent = format === 'pdf' ? '打印 / 存为 PDF' : '下载 ' + format.toUpperCase();
      action.querySelector('svg')?.remove();
      action.prepend(PGRUI.icon(format === 'pdf' ? 'file-text' : 'download'));
    }
    container.append(node('h3','rt-group-title',titleOf(book.title,first)), options,
      switches([['txt','TXT'],['epub','EPUB'],['pdf','PDF']],format,value => {format = value; render();}),preview,
      hint('导出整本作品，包括选项与分支正文。PDF 使用浏览器打印功能。'),footer);
    footer.append(action);
    // The site publisher only handles books imported by their author.
    if (book.pgr) {render(); return;}
    const publish = node('div','rt-publish');
    publish.append(button('导出作品网站（HTML）', () => ctx.onPublishBook(), 'rt-button', {icon:'file-down'}),
      hint('双击导出的 HTML 即可阅读。改名为 index.html 后，可上传到静态网站空间。'));
    container.append(publish); render();
  }
  const panels = {directory,search,favorites,download};
  window.ReaderTools = {
    hasSearchReturn() { return Boolean(lastSearch && (lastSearch.query || lastSearch.person)); },
    open(kind, ctx) {
      if (!panels[kind]) throw Error('未知文库面板');
      const root = ctx.openDialog(dialogLabels[kind]);
      const content = node('div','rt-panel');
      root.append(content);
      panels[kind](content,ctx);
    }
  };
})();
