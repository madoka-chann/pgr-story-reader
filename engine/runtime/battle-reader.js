(() => {
  'use strict';
  const labels = {
    start:{zh:'战斗开始',tw:'戰鬥開始',en:'Battle begins',ja:'戦闘開始',ko:'전투 시작'},
    end:{zh:'战斗结束',tw:'戰鬥結束',en:'Battle ends',ja:'戦闘終了',ko:'전투 종료'}
  };
  const data = () => window.PGRBattleDialogue || {};
  const localized = value => typeof value === 'string' ? {zh:value} : (value || {});
  let activeAudio = null, activeButton = null;
  const playFace = on => window.PGRIconFace?.(on ? 'pause' : 'playing') || (on ? '■' : '▶');
  function stopRecordVoice() {
    if (activeAudio) { activeAudio.pause(); activeAudio.src = ''; activeAudio = null; }
    if (activeButton) { activeButton.replaceChildren(playFace(false)); activeButton.setAttribute('aria-pressed','false'); activeButton = null; }
  }
  function voiceClip(id) {
    const record = window.PGRAudio?.voices?.[id];
    if (!record) return null;
    const lang = window.PGRIntegration?.wantedVoice?.() || 'zh';
    const dub = lang !== 'zh' && record.dubs?.[lang];
    if (dub?.file) return {file:dub.file, ms:dub.ms || 0, lang};
    const base = record.languages?.zh || (record.languages ? null : record);
    return base?.file ? {file:base.file, ms:base.ms || 0} : null;
  }
  async function playRecordVoice(id, btn) {
    const same = activeButton === btn;
    stopRecordVoice();
    if (same) return;
    if (!window.PGRAudio?.voices) await window.PGRLocal?.movieAssets?.();
    const clip = voiceClip(id);
    if (!clip?.file) return;
    const audio = new Audio(window.PGRLocal?.resolve ? window.PGRLocal.resolve(clip.file) : clip.file);
    activeAudio = audio; activeButton = btn;
    btn.replaceChildren(playFace(true)); btn.setAttribute('aria-pressed','true');
    audio.onended = audio.onerror = () => { if (activeAudio === audio) stopRecordVoice(); };
    audio.play().catch(() => { if (activeAudio === audio) stopRecordVoice(); });
  }
  function sequence(movie) {
    if (!movie) return;
    const all = data(), links = all.movies?.[movie] || [];
    const matches = links.map(id => all.stages[id]).filter(stage =>
      stage?.mode === 'sequence' && (stage.readerBefore || stage.before)?.at(-1) === movie);
    // A shared pre-battle script cannot identify which of several battles the reader entered.
    if (matches.length === 1) return matches[0];
  }
  function rowOf(stageId, name, kind, text, extra) {
    const id = 'battle-' + stageId + '-' + name;
    return {id, sourceId:id, battle:kind, battleStage:stageId, text,
      bgm:'', image:'', portrait:'', events:[], audioEvents:[], cast:[], backgrounds:[], overlays:[], inserts:[], ...extra};
  }
  // A film of a battle, as a line of the text. Its title is only written in Chinese, so the others get its number, as the films of the story do.
  function film(stageId, clip) {
    const info = window.PGRVideo.videoIds[clip.id], title = clip.title || info.title || String(clip.id);
    return rowOf(stageId, 'film-'+clip.id, 'video', null, {text:{zh:'战斗影像 · '+title, tw:'戰鬥影像 · '+clip.id, en:'Battle video · '+clip.id,
      ja:'戦闘映像 · '+clip.id, ko:'전투 영상 · '+clip.id},
      videos:[{id:clip.id, title, file:info.file, voices:info.playback?.voices, subtitles:info.playback?.subtitles}]});
  }
  function lines(stage, choices, lang, allBranches = false, openingOnly = false) {
    const base = 'battle-' + stage.stageId + '-';
    const choice = base + 'result';
    const row = (id, kind, text, extra) => rowOf(stage.stageId, id, kind, text, extra);
    function dialogue(entry, group) {
      if (entry.kind === 'video') {
        const info = window.PGRVideo?.videoIds?.[entry.videoId];
        if (!info?.file || (info.referencedBy?.length && !entry.allowAlternateScript)) return null;
        const mapped = window.PGRVideo?.readingStages?.[stage.stageId]?.videos
          .find(clip => clip.id === entry.videoId);
        if (!entry.trigger || mapped?.triggerNode !== entry.trigger.node) return null;
        if (group ? mapped.placement !== 'optional' : !['open', 'mid', 'end'].includes(mapped.placement)) return null;
        const title = localized(entry.text);
        return row((group ? group+'-' : '')+entry.id, 'video', title, {
          battleGroup:group, battleChoice:choice,
          videos:[{id:entry.videoId, title:title[lang] || title.zh || info.title, file:info.file,
            voices:info.playback?.voices, subtitles:info.playback?.subtitles}]
        });
      }
      const speakers = localized(entry.speakers), clip = entry.voiceCueId ? voiceClip(entry.voiceCueId) : null;
      const id = (group ? group+'-' : '') + entry.id;
      return row(id, entry.kind || 'dialogue', localized(entry.text), {
        speakers, speaker:speakers[lang] || speakers.zh || '', battleGroup:group, battleChoice:choice, battleEmphasis:entry.emphasis,
        ...(clip?.file ? {voiceCueId:entry.voiceCueId,voice:clip.file,voiceMs:clip.ms||0,...(clip.lang?{voiceLang:clip.lang}:{}),
          audioEvents:[{kind:'voice',id:String(entry.voiceCueId),file:clip.file,ms:clip.ms||0,event:base+id,...(clip.lang?{dubbed:clip.lang}:{})}]} : {})
      });
    }
    if (openingOnly) return stage.opening.lines.map(entry => dialogue({...entry,id:'opening-'+entry.id},''));
    const sourceVideoIds = new Set([...(stage.intro || []), ...stage.lines, ...(stage.tail || []),
      ...(stage.branches || []).flatMap(branch => branch.lines)].map(entry => entry.videoId).filter(Boolean));
    const eventClips = (window.PGRVideo?.readingStages?.[stage.stageId]?.videos || []).filter(clip =>
      clip.battleEvent?.status === 'event' && clip.battleEvent.label && !clip.optional &&
      !sourceVideoIds.has(clip.id) && window.PGRVideo.storyAnchors?.[clip.id]?.stageId !== stage.stageId)
      .sort((a,b) => (a.readingOrder ?? a.order) - (b.readingOrder ?? b.order));
    function eventRows(placement) {
      return eventClips.filter(clip => clip.placement === placement).flatMap(clip => {
        const event = row('event-'+clip.id,'event',{zh:clip.battleEvent.label},{battleEventId:clip.id});
        const info = window.PGRVideo.videoIds?.[clip.id];
        if (!info?.file) return [event, row('film-'+clip.id,'missing-video',{zh:'本地缺少这段影片。'})];
        const title = clip.title || info.title || String(clip.id);
        return [event, row('film-'+clip.id,'video',{zh:title},{
          videos:[{id:clip.id,title,file:info.file,voices:info.playback?.voices,subtitles:info.playback?.subtitles}]
        })];
      });
    }
    const result = [...(stage.intro || []).map(e => dialogue(e,'')), row('start','start',labels.start),
      ...eventRows('open'), ...stage.lines.map(e => dialogue(e,''))];
    if (stage.branches?.length) {
      const options = stage.branches.map(b => ({id:String(b.id), label:localized(b.label)}));
      result.push(row('result','outcome',{}, {choices:options}));
      const chosen = stage.branches.find(b => String(b.id) === String(choices[choice])) || stage.branches[0];
      for (const branch of allBranches ? stage.branches : [chosen])
        result.push(...branch.lines.map(e => dialogue(e,String(branch.id))));
    }
    result.push(...(stage.tail || []).map(e => dialogue(e,'')), ...eventRows('end'), row('end','end',labels.end));
    return result.filter(Boolean);
  }
  function sequenceVideoIds(stageId) {
    const stage = data().stages?.[stageId], movie = (stage?.readerBefore || stage?.before)?.at(-1);
    if (!stage || sequence(movie) !== stage) return [];
    return [...new Set(lines(stage, {}, 'zh', true).flatMap(line =>
      line.battleEventId != null ? [line.battleEventId] : (line.videos || []).map(v => v.id)))];
  }
  function firstLineId(stageId) {
    const stage = data().stages[stageId];
    return lines(stage, {}, 'zh')[0].id;
  }
  // The films of the battle this script leads into, or comes out of (stage-cinematics.js knows which).
  function append(original, movie, picks, lang, forLookup) {
    const rows = side => (window.PGRStageCinematics?.films(movie) || []).filter(group => group.side === side)
      .flatMap(group => group.clips.map(clip => film(group.stageId, clip)));
    return [...rows('before'), ...withBattle(original, movie, picks, lang, forLookup), ...rows('after')];
  }
  function withBattle(original, movie, picks = {}, lang = 'zh', forLookup = false) {
    const stage = sequence(movie) || (data().movies?.[movie] || []).map(id => data().stages[id])
      .find(s => s.opening?.movie === movie);
    if (!stage) return original;
    const opening = stage.opening;
    if (opening) {
      const anchor = window.PGRVideo?.storyAnchors?.[opening.afterVideo];
      if (anchor?.movie !== movie || anchor.stageId !== stage.stageId || anchor.afterAction == null ||
          !window.PGRVideo?.videoIds?.[opening.afterVideo]?.file) return original;
      // PlaybackScene's search/navigation rows contain production flags but no
      // enriched video metadata; the verified film is the last action on both paths.
      const last = original.at(-1);
      if (forLookup ? !last?.production : !last?.videos?.some(v => Number(v.id) === opening.afterVideo)) return original;
    }
    const rows=lines(stage,picks,lang,forLookup,Boolean(opening));
    const backdrop=forLookup ? '' : original.findLast(line=>line.image)?.image;
    if(backdrop) for(const row of rows) row.battleBackdrop=backdrop;
    return original.concat(rows);
  }
  function frame(frame, line, backgrounds) {
    window.PGRIntegration?.stopVisual();
    frame.classList.add('battle-frame');
    if(backgrounds && line.battleBackdrop) {
      const still=document.createElement('img'); still.alt='';still.src=line.battleBackdrop;
      frame.append(still);
    }
    const stage = data().stages?.[line.battleStage];
    if (stage) {
      const name=document.createElement('span');
      name.className='battle-frame-title'; name.textContent='战斗回顾 · '+siteText(stage.name);
      frame.append(name);
    }
    return frame;
  }
  function writeText(parent, text, emphasis, write) {
    PGRReaderControls.writeRubyText(parent,text,(target,value)=>writeEmphasis(target,value,emphasis,write));
  }
  function writeEmphasis(parent, text, emphasis, write) {
    if (!emphasis?.length) return write(parent,text);
    let offset=0;
    for (const part of emphasis) {
      if (!part.text || !['red','yellow'].includes(part.tone)) continue;
      const start=text.indexOf(part.text,offset);
      if (start < 0) continue;
      if (start>offset) write(parent,text.slice(offset,start));
      const word=document.createElement('strong');
      word.className='battle-emphasis-'+part.tone;
      write(word,part.text);
      parent.append(word);
      offset=start+part.text.length;
    }
    if (offset<text.length) write(parent,text.slice(offset));
  }
  function mark(row,line) {
    if (!line.battle) return;
    row.dataset.battle = line.battle;
    if (line.battleEventId != null) row.dataset.svEvent = line.battleEventId;
    if (line.battle === 'tutorial') row.setAttribute('aria-label','战斗教学');
  }
  function records(host, stage, lang, second, name) {
    const section=PGRUI.details((siteText(name) || '战斗台词')+' · '+stage.lines.length+' 条',null,{cls:'battle-records'});
    section.dataset.battleStage=stage.stageId;
    const body=section.querySelector('[data-slot=collapsible-content]');
    section.addEventListener('toggle',()=>{
      if (!section.open || body.childElementCount) return;
      const intro=document.createElement('p'); intro.textContent='已确认所属关卡，台词按资料条目排列。';body.append(intro);
      for (const entry of stage.lines) {
        const item=document.createElement('article');
        const shown=new Set();
        for (const code of new Set([lang,second].filter(Boolean))) {
          const text=localized(entry.text), actual=text[code] ? code : code===lang ? 'zh' : null;
          if (!actual || !text[actual] || shown.has(actual)) continue;
          shown.add(actual);
          const p=document.createElement('p'); p.lang=actual;
          const speakers=localized(entry.speakers), who=speakers[actual] || speakers.zh;
          if(who){ const strong=document.createElement('strong');strong.textContent=who+'　';p.append(strong); }
          if(actual!==code)p.append('〔简中原文〕');p.append(text[actual]);item.append(p);
        }
        if (entry.voiceCueId) {
          const play=document.createElement('button');
          play.type='button'; play.className='battle-voice-play'; play.append(playFace(false));
          play.setAttribute('aria-label',siteText('听这句')); play.setAttribute('aria-pressed','false');
          play.onclick=()=>playRecordVoice(entry.voiceCueId,play);
          (item.firstElementChild || item).append(play);
        }
        body.append(item);
      }
    });
    host.append(section);
    return section;
  }
  function recordStages() {
    return Object.values(data().stages || {}).filter(stage => stage.mode==='records' && stage.lines.length);
  }
  function archive(ctx) {
    const stages=recordStages(), dialog=window.PGRStageCinematics.dialog('战斗台词');
    dialog.addEventListener('close',stopRecordVoice);
    const maps=new Map(), booksByMovie=new Map(), booksById=new Map(), names=new Map();
    for(const book of ctx.books) {
      booksById.set(book.id,book);
      for(const variant of window.PGRStageDirectoryData?.[book.id]?.variants || [])
        for(const row of variant.stages) maps.set(row.id,book);
      for(const chapter of book.chapters) if(chapter.movie) {
        if(!booksByMovie.has(chapter.movie))booksByMovie.set(chapter.movie,new Set());
        booksByMovie.get(chapter.movie).add(book);
      }
    }
    const sources=new Set();
    for(const stage of stages) {
      names.set(stage.name,(names.get(stage.name)||0)+1);
      for(const line of stage.lines)
        for(const [code,text] of Object.entries(localized(line.text)))if(text)sources.add(code);
    }
    const controls=document.createElement('div'); controls.className='battle-archive-filters';
    const filter=PGRUI.input({type:'search',placeholder:'查找章节、关卡或编号',label:'查找章节、关卡或编号'}); controls.append(filter);
    function language(label,initial,optional) {
      const field=document.createElement('label'); field.append(label);
      const labels={zh:'简体中文',en:'English',tw:'繁體中文',ja:'日本語',ko:'한국어'};
      const choices=[...(optional?[['','无']]:[]),...[...sources].map(code=>[code,labels[code] || code])];
      const value=sources.has(initial)?initial:optional?'':sources.has('zh')?'zh':[...sources][0];
      const select=PGRUI.select(choices,value,null,{label,size:'sm'});
      field.append(select);return select;
    }
    const primary=language('主要语言',ctx.lang,false), secondary=language('对照语言',ctx.secondLang,true);
    const list=document.createElement('div'); list.className='sv-archive battle-archive'; dialog.append(controls,list);
    const groups=new Map();
    for(const stage of stages) {
      const linked=new Set([...(stage.before||[]),...(stage.after||[])].flatMap(movie=>[...(booksByMovie.get(movie)||[])]));
      const book=(stage.bookId && booksById.get(stage.bookId)) || maps.get(stage.stageId) || (linked.size===1 ? [...linked][0] : null);
      const group=book?.regionalNames?.[ctx.lang] || book?.title || stage.groupTitle || '其他已定位关卡';
      if(!groups.has(group))groups.set(group,[]);
      groups.get(group).push(stage);
    }
    const expandedGroups=new Set(), expandedRows=new Set();
    function render() {
      if(secondary.value===primary.value)secondary.value='';
      for(const o of secondary.options)o.disabled=o.value===primary.value;
      const q=filter.value.trim().toLowerCase();list.replaceChildren();
      for(const [name,rows] of groups) {
        const selected=rows.filter(s=>!q || [name,s.name,s.stageId].join(' ').toLowerCase().includes(q));
        if(!selected.length)continue;
        const section=PGRUI.details(name+' · '+selected.length+' 关',null), rowsHost=section.querySelector('[data-slot=collapsible-content]');
        list.append(section);
        section.open=Boolean(q) || expandedGroups.has(name);section.ontoggle=()=>{
          if(!section.isConnected || q)return;
          if(section.open)expandedGroups.add(name);else expandedGroups.delete(name);
        };
        for(const stage of selected) {
          const label=stage.name && names.get(stage.name)===1 ? stage.name : (stage.name||'关卡')+' · '+stage.stageId;
          const row=records(rowsHost,stage,primary.value,secondary.value,label);
          row.open=expandedRows.has(stage.stageId);row.addEventListener('toggle',()=>{
            if(!row.isConnected)return;
            if(row.open)expandedRows.add(stage.stageId);else expandedRows.delete(stage.stageId);
          });
        }
      }
      if(!list.firstChild)list.textContent='没有匹配的关卡。';
    }
    primary.onchange=secondary.onchange=filter.oninput=render;render();
  }
  // 战斗在战前和战后之间，同一关两节都挂着，只放一次：有战前就放在战前的末尾，只有战后的放在战后的开头。
  function recordsForMovie(host, movie, lang, second, place) {
    for (const id of data().movies?.[movie] || []) {
      const stage=data().stages[id];
      if (stage?.mode!=='records') continue;
      const before=stage.before?.at(-1), home=before || stage.after?.[0];
      if (home===movie && place===(before ? 'end' : 'start')) records(host,stage,lang,second);
    }
  }
  function recordsForStage(host,id,lang,second) {
    const stage=data().stages?.[id];
    if (stage?.mode!=='records') return false;
    records(host,stage,lang,second);
    return true;
  }
  function mapEntry(stageId,book) {
    const stage=data().stages?.[stageId];
    if(stage?.mode!=='sequence') return;
    return book.chapters.find(ch=>ch.movie && sequence(ch.movie)===stage);
  }
  window.PGRBattleReader={film,append,sequenceVideoIds,firstLineId,frame,mark,writeText,recordsForMovie,recordsForStage,mapEntry,archive,hasRecords:()=>recordStages().length>0};
})();
