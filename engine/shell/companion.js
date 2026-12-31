(() => {
  const el=(tag,cl,text)=>{const e=document.createElement(tag);if(cl)e.className=cl;if(text!=null)e.textContent=text;return e;};
  const btn=(text,fn,cl,opts)=>PGRUI.button(text,fn,{variant:'outline',size:'sm',cls:cl,...opts});
  // A result row (chapter + line) is content: a quiet full-width button that wraps.
  const resultRow=fn=>PGRUI.button(null,fn,{variant:'ghost',wrap:true,cls:'entry'});
  const arr=o=>Object.values(o||{}).filter(Boolean);
  function containsName(text,name){const at=text.toLowerCase(),term=name.toLowerCase();if(!/^[a-z]/.test(term))return at.includes(term);let offset=at.indexOf(term);while(offset>=0){if(!/[a-z]/.test(at[offset-1]||'')&&!/[a-z]/.test(at[offset+term.length]||''))return true;offset=at.indexOf(term,offset+term.length);}return false;}
  function picture(ctx,src,caption,back){const body=ctx.openDialog(caption||'查看图片');const img=el('img','companion-picture');img.alt=caption||'剧情图片';if(window.ReaderMediaParity?.attach)window.ReaderMediaParity.attach(img,ctx.book,src,()=>img.alt='图片加载失败');else img.src=src;body.append(img);if(back)body.append(btn('返回人物资料',back,'',{icon:'arrow-left'}));}
  function people(ctx,name,line,initialTab='profile'){const chars=ctx.book.characters||{},canonical=Object.keys(chars).find(n=>n===name||chars[n].aliases?.includes(name))||name,person=Object.hasOwn(chars,canonical)?chars[canonical]:{};
    let tab=initialTab,lang=ctx.lang;const loc=s=>typeof s==='string'?s:s?.[lang]||arr(s)[0]||'';
    const names=new Set([canonical,...person.aliases||[]]);const render=()=>{const b=ctx.openDialog(canonical),card=el('div','companion-card');b.append(card);if(person.aliases?.length)card.append(el('p','help',person.aliases.join(' · ')));
      const tabs=el('div','actions');for(const [id,label] of [['profile','人物档案'],['extra','补充资料'],['appearances','相关剧情']])tabs.append(PGRUI.button(label,()=>{tab=id;render();},{variant:'ghost',size:'sm',pressed:tab===id}));card.append(tabs);
      if(tab!=='appearances'){const row=el('label','inline','资料语言');const select=PGRUI.select(ctx.book.languages.map(s=>[s,window.ReaderContent.languages[s]||s]),lang,v=>{lang=v;render();},{label:'资料语言',size:'sm'});row.append(select);card.append(row);}
      if(tab==='profile'&&person.bio)card.append(el('p','',loc(person.bio)));const path=person.portrait||line?.portrait;
      if(path){const art=btn('查看立绘',()=>picture(ctx,path,canonical+' · 立绘',render),'',{icon:'image'});card.append(art);}
      if(tab!=='appearances'){const sections=(person.sections||[]).filter(s=>(s.kind||'profile')===tab);for(const s of sections)card.append(PGRUI.details(loc(s.title),el('p','',loc(s.text))));if(!sections.length&&(tab==='extra'||!person.bio))card.append(el('p','help','这部作品尚未添加此类人物资料。'));return;}
      for(const [title,test] of [['说话的台词',l=>names.has(l.speaker)],['正文中提及',l=>arr(l.text).some(t=>[...names].some(n=>containsName(t,n)))]]){const results=[];
        for(const ch of ctx.book.chapters)for(const l of ch.lines)if(test(l)){const row=resultRow(()=>ctx.go(ctx.book.id,ch.id,l.id));row.append(el('small','',ch.title),el('span','',l.text[ctx.lang]||arr(l.text)[0]||'选项'));results.push(row);}
        card.append(PGRUI.details(title+'（'+results.length+'）',results));}
    };render();
  }
  function speak(word){if(!window.speechSynthesis)return;const u=new SpeechSynthesisUtterance(word);u.lang='en-US';speechSynthesis.cancel();speechSynthesis.speak(u);}
  function word(ctx,word,line,anchor,full=false){let active=true;const body=ctx.openDialog(full?'完整词条':'查词'),dialog=body.closest('#dialog,dialog');
    if(!full&&anchor?.isConnected){const r=anchor.getBoundingClientRect();dialog.classList.add('quick-word');dialog.style.setProperty('--quick-x',Math.max(8,Math.min(innerWidth-348,r.left))+'px');dialog.style.setProperty('--quick-y',Math.max(8,Math.min(innerHeight-330,r.bottom+6))+'px');}
    const card=el('div','companion-card'),heading=el('h3','',word),phonetic=el('div','help'),meaning=el('p'),extra=el('div','taglist'),buttons=el('div','actions');
    const normalized=word.toLowerCase().replaceAll('’',"'"),author=ctx.book.glossary?.[normalized];meaning.textContent=author||'正在查词…';card.append(heading,phonetic,meaning,extra,buttons);body.append(card);
    const saveWord=btn('',()=>{ctx.toggleWord(word,meaning.textContent,line);update();}),saveSentence=btn('',()=>{ctx.bookmark(line);update();});
    function update(){saveWord.textContent=ctx.isWord(word,line)?'取消收藏单词':'收藏单词';saveSentence.textContent=ctx.bookmarked(line)?'取消收藏整句':'收藏整句';}
    async function copy(){const value=[word,phonetic.textContent,meaning.textContent].filter(Boolean).join('\n');try{await navigator.clipboard.writeText(value);ctx.notify('已复制词条');}catch{const t=PGRUI.textarea({value,label:'复制词条文本'});body.append(t);t.select();ctx.notify('可用系统复制命令复制选中文字');}}
    buttons.append(saveWord,saveSentence,btn('复制',copy));update();
    if(full){if(window.speechSynthesis)buttons.append(btn('朗读英文',()=>speak(word),'',{icon:'volume-2'}));const original=el('div');original.append(el('h3','','原句'),el('p','',arr(line.text).join('\n')));card.append(original);
      const rows=el('div'),examples=PGRUI.details('查看其他语境',rows);let populated=false;
      examples.ontoggle=async()=>{if(!examples.open||populated)return;populated=true;const entry=await window.ReaderDictionary.find(word).catch(()=>null);if(!examples.isConnected)return;const terms=new Set([normalized,entry?.lemma].filter(Boolean));for(const ch of ctx.book.chapters)for(const l of ch.lines){if(l===line)continue;const en=l.text.en||'';if(!en.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)*/g)?.some(t=>terms.has(t)))continue;const r=resultRow(()=>ctx.go(ctx.book.id,ch.id,l.id));r.append(el('small','',ch.title),el('span','',en));rows.append(r);}if(!rows.childNodes.length)rows.append(el('p','help','本书中没有其他匹配。'));};card.append(examples);
      const source=el('a','help','ECDICT 词典来源');source.href='https://github.com/skywind3000/ECDICT';source.target='_blank';source.rel='noreferrer';card.append(source);
    }else buttons.append(btn('完整词条',()=>{active=false;window.ReaderCompanion.word(ctx,word,line,null,true);},'',{iconEnd:'chevron-right'}));
    window.ReaderDictionary.find(word).then(entry=>{if(!active||!card.isConnected)return;meaning.textContent=author||(entry?.definition||'词库中暂无此词。');if(entry){phonetic.textContent=[entry.phonetic?'/'+entry.phonetic+'/':'',entry.lemma?'原形 '+entry.lemma:''].filter(Boolean).join('　');if(author&&full&&entry.definition!==author)card.insertBefore(PGRUI.details('通用词义',el('p','',entry.definition)),buttons);card.dataset.lemma=entry.lemma||'';for(const s of entry.tags)extra.append(el('span','tag',s));}}).catch(()=>{if(card.isConnected&&!author)meaning.textContent='通用词库暂时无法读取。';});
  }
  window.ReaderCompanion={word,people,picture};
})();
