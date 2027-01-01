/* Movie text panels. Keep the live paragraph in speech for lookup, translation,
   selection and keyboard navigation. All state belongs to one chosen route. */
(() => {
  'use strict';
  // ZH/bytes/client/movie/movie3d/Movie3DRole.json (4.9.5)
  const names={1021004:'露西亚',1011003:'里',1021003:'赛利卡',1021005:'光耀',
    1000000:'丽芙',600001:'哈桑',600002:'希波克拉底',600003:'赛利卡'};
  function annotate(lines,lang){
    let place=null, page=[], previous=null, background=null;
    for(const line of lines){
      let panel;
      const before=place;
      for(const event of line.events||[]){
        const p=event.params||{};
        if(event.type===309 && p[2]){
          // Log-only command. Keep the original wording on the preceding cue,
          // without adding a duplicate step or changing localized dialogue.
          const owner=previous||line;
          (owner.storyRecap??=[]).push([p[1],p[2]].filter(Boolean).join('　'));
        }
        if(event.type===108)place=null;
        if(event.line==null&&((event.type===310&&+p[7])||(event.type===304&&+p[9]))){page=[];background=null;}
        if(event.line==null || ![107,304,307,310,708].includes(event.type))continue;
        panel={type:event.type,event};
        if(event.type===107){
          const title=window.PGRReaderControls.variant(line.text,lang);
          place=title&&{...title,alias:event.params?.[3]};
        }
        if(event.type===708 && names[p[1]]){
          line.speakers={zh:names[p[1]],...line.speakers};
          line.speaker=line.speakers[lang]||line.speakers.zh;
        }
        if(event.type===310 || event.type===304){
          const old=event.type===304;
          if(page.at(-1)?.type!==event.type){page=[];background=null;}
          if(old&&p[4])background=p[4];
          panel.background=background;
          panel.page=page;
          const entry={type:event.type,text:line.text,p};
          page=(old?(+p[8]||+p[9]):(+p[6]||+p[7]))?[]:[...page,entry];
        }
      }
      if(panel||before)line.storyPanel={...panel,before};
      previous=line;
      for(const e of line.afterEvents||[])if(e.type===309 && e.params?.[2]){
        (line.storyRecap??=[]).push([e.params[1],e.params[2]].filter(Boolean).join('　'));
      }
    }
  }
  const color=(v,fallback)=>/^[a-f\d]{6}([a-f\d]{2})?$/i.test(v)?'#'+v:fallback;
  function create(container,line,timeline,options={}){
    const panel=line.storyPanel, recap=line.storyRecap;
    if(!panel&&!recap)return null;
    const speech=container.parentElement?.querySelector(':scope > .rs-stage-speech');
    const dialogue=speech?.querySelector(':scope > .rs-stage-dialogue');
    if(!dialogue)return null;
    const {type,event,before}=panel||{}, p=event?.params||{};
    const owned=[], restores=[];
    function node(parent,tag){
      const el=document.createElement(tag);owned.push(el);parent.append(el);return el;
    }
    function style(el,values){
      if(!el)return;
      for(const [key,v] of Object.entries(values)){
        const saved=el.style[key];
        restores.push(()=>el.style[key]=saved);
        el.style[key]=v;
      }
    }
    const media=path=>window.PGRActors?.media(path,window.PGRArt,'art/manifest.js');
    if(recap){
      speech.dataset.storyRecap=recap.join('\n');
      dialogue.title=speech.dataset.storyRecap;
      dialogue.setAttribute('aria-description',dialogue.title);
    }
    const steps=timeline([...(line.events||[]),...(line.afterEvents||[])]);
    const hide=steps.find(t=>t.event.type===108);
    let marker;
    if(before && type!==107 && (!hide || (!options.static && hide.at>0))){
      marker=node(container,'div');
      PGRReaderControls.writeRubyText(marker,before.value);marker.lang=before.lang;
      marker.style.cssText='position:absolute;left:8%;top:18%;white-space:pre-line;color:white;text-shadow:0 1px 4px black;z-index:121;pointer-events:none';
    }
    // PanelPoint uses a 66 by 46 frame with a centered 10-unit dot.
    if(marker || type===107){
      const label=marker||dialogue;
      if(getComputedStyle(label).position==='static')style(label,{position:'relative'});
      style(label,{paddingLeft:'2.05em'});
      // The marker and the dialogue inherit different font sizes. Size the rule from the text.
      const content=marker||dialogue.querySelector('.rs-stage-primary');

      if(marker)style(marker,{lineHeight:'1.65'});
      const alias=marker?before.alias:p[3];
      const title=marker?before.value:content.textContent;
      if(alias && title && !title.split('\n').some(row=>row.trim()===alias.trim())){
        const subtitle=node(label,'span');
        subtitle.dataset.placeAlias='';
        subtitle.textContent=alias;
        subtitle.style.cssText='display:block;font-size:.72em;line-height:1.5;white-space:normal;overflow-wrap:anywhere;color:#fff;text-shadow:0 1px 4px black';
      }
      const point=node(label,'span');
      label.dataset.placeLabel=marker?'held':'initial';
      restores.push(()=>{delete label.dataset.placeLabel});
      point.dataset.placePoint='';
      point.setAttribute('aria-hidden','true');
      point.style.cssText='position:absolute;left:0;transform:translateY(-50%);width:1.65em;height:1.15em;pointer-events:none;filter:drop-shadow(0 1px 2px #0009)';
      const rule=node(label,'span');
      rule.dataset.placeRule='';
      rule.setAttribute('aria-hidden','true');
      rule.style.cssText='position:absolute;left:2.05em;width:min(11.9em,calc(100% - 2.05em));background:white;pointer-events:none';
      rule.style.top='1.6em';
      rule.style.height='max(1px,.05em)';
      point.style.top='.825em';
      if(!marker){
        const font=getComputedStyle(content).fontSize;
        rule.style.fontSize=font;
        point.style.top='calc(.825 * '+font+')';
        rule.style.left='0';
        rule.style.marginLeft=getComputedStyle(label).paddingLeft;
        rule.style.width='min(11.9em,calc(100% - '+rule.style.marginLeft+'))';
      }
      const bar='linear-gradient(white,white)';
      const corners=['left top','right top','left bottom','right bottom'];
      point.style.background=[bar+' center/15.15% 21.74% no-repeat',...corners.flatMap(pos=>[
        bar+' '+pos+'/27.27% 8.7% no-repeat',bar+' '+pos+'/6.06% 39.13% no-repeat'
      ])].join(',');
    }
    let duration=marker&&hide?hide.at:0;
    if(type)speech.dataset.storyPanel=String(type);
    if(type===708 && p[3] && options.portraits!==false){
      const asset=media(p[3]);
      if(asset){
        const portrait=node(speech.querySelector('.rs-stage-credit')||speech,'img');
        portrait.dataset.storyAvatar=p[1];portrait.src=asset.src;portrait.alt='';
        portrait.style.cssText='height:2.4em;width:2.4em;object-fit:contain;order:-1;margin-right:.6em';
      }
    }
    if([107,304,307,310].includes(type)){
      const primary=dialogue.querySelector('.rs-stage-primary');
      const ink=color(type===304?p[2]:type===307?p[4]:null,'#ffffff');
      const dark=parseInt(ink.slice(1,7),16)<0x333333;
      const landscape=container.clientWidth>container.clientHeight && matchMedia('(orientation:landscape)').matches;
      const location=type===107, book=type===310;
      if(landscape){
        style(speech,{alignSelf:'center',minHeight:'0',maxHeight:'84%',overflowY:'auto',
          padding:'1em '+(location?'10%':'14%'),background:'none'});
        const rules=node(speech,'style');
        rules.textContent='#reading .rs-stage-theater .rs-stage-body:has(> .rs-stage-speech[data-story-panel]:not([data-story-panel="708"]))::after{display:none}';
      }
      const credit=speech.querySelector('.rs-stage-credit');
      const centered=!(location||book||(type===304&&!+p[10])||(type===307&&+p[5]===1));
      style(credit,{border:'none',padding:'0',margin:'0',height:'0',overflow:'visible',justifyContent:centered?'center':'flex-start'});
      style(credit?.querySelector('.rs-stage-speaker'),{display:'none'});
      style(credit?.querySelector('.rs-stage-mark'),{position:'absolute',right:'3%',top:'.5em'});
      style(dialogue,{textAlign:centered?'center':'left',whiteSpace:'pre-line',lineHeight:'1.65',
        textShadow:dark?'0 0 4px #fff,0 0 8px #fff':'0 1px 4px #000,0 0 8px #000'});

      if(book)style(dialogue,{padding:'1em 1.3em',background:'rgba(0,0,0,.58)'});
      style(primary,{color:ink});
      if(type===307 && +p[6]!==1)style(dialogue,{background:'rgba(0,0,0,.55)',padding:'.6em'});
      if(type===304 || book){
        const gap=Number(book?-p[5]:p[7])||0;
        style(primary,{paddingTop:Math.max(0,-gap)+'em',paddingBottom:Math.max(0,gap)+'em'});
      }
      style(dialogue.querySelector('.rs-stage-secondary'),{color:dark?'#28323b':'#d3dae0'});
      if(type===307){
        const secondary=dialogue.querySelector('.rs-stage-secondary');
        const size=+p[3]>0 ? 'clamp(16px,'+(+p[3]/10.8)+'vh,10vw)' : '1em';
        if(secondary){
          // A scripted title and its translation share the full line.
          style(dialogue,{display:'flex',flexDirection:'column',gap:'.3em',lineHeight:'1.35',
            fontSize:'min('+size+',1.6em)',boxSizing:'border-box',width:'100%'});
          style(primary,{fontSize:'1em',padding:'0',margin:'0'});
          style(secondary,{fontSize:'.8em',padding:'0',margin:'0',border:'none'});
        }else if(+p[3]>0)style(primary,{fontSize:'min('+size+',2em)'});
      }
      if(type===304 && options.art!==false){
        const bg=media(panel.background);
        if(bg){
          const image=node(container,'img');image.src=bg.src;image.alt='';
          image.style.cssText='position:absolute;inset:0;object-fit:cover;width:100%;height:100%;z-index:99;pointer-events:none';
        }
      }
      if(panel.page?.length){
        const history=node(dialogue,'div');history.dataset.storyPage=String(panel.page.length);
        dialogue.prepend(history);
        for(const {text,p:prior} of panel.page){
          for(const current of dialogue.querySelectorAll('.rs-stage-primary,.rs-stage-secondary')){
            const value=window.PGRReaderControls.variant(text,current.lang);
            if(!value)continue;
            const row=document.createElement('p');
            row.lang=value.lang;PGRReaderControls.writeRubyText(row,value.value);
            row.style.cssText='margin:0 0 .5em;opacity:.78;color:white;font-size:'+getComputedStyle(current).fontSize;
            row.style.color=book?'white':color(prior[2],'#fff');
            const gap=Number(book?-prior[5]:prior[7])||0;
            row.style.paddingTop=Math.max(0,-gap)+'em';
            row.style.paddingBottom=Math.max(0,gap)+'em';
            history.append(row);
          }
        }
        speech.scrollTop=speech.scrollHeight;
      }
    }
    function paint(ms){
      if(marker&&hide)marker.hidden=ms>=hide.at;
    }
    function stop(){
      for(const el of owned)el.remove();
      for(const restore of restores)restore();
      delete speech.dataset.storyPanel;
      if(recap){
        delete speech.dataset.storyRecap;
        dialogue.removeAttribute('title');dialogue.removeAttribute('aria-description');
      }
    }
    return {paint,stop,duration};
  }
  window.PGRStoryPanels={annotate,create};
})();
