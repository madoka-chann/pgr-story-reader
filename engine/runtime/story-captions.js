/* Custom subtitles in the step theater. Keep the original primary node for
   the current line, including word lookup handlers and localized fallback. */
(() => {
  'use strict';
  const number = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
  const channels = {301:1,304:2,307:3,109:4};
  function annotate(lines,lang) {
    const slots=new Map(), shifts=new Map();
    for (const line of lines) {
      const before=[...slots.values()], changes=[];
      let current,channel;
      for (const event of line.events || []) {
        const p=event.params || {},key=number(p[1]);
        if(event.type===311) shifts.set(key,p);
        if(event.type===312) shifts.delete(key);
        if(!current && channels[event.type]) channel=channels[event.type];
        if(event.type===109) {
          channel=4;
          const text=event.stage?.text?{value:event.stage.text,lang:'zh-CN'}:window.PGRReaderControls.variant(line.text,lang);
          if(!text)continue;
          const slot={key,text,p,x:number(p[3]),y:number(p[4]),angle:number(p[5]),scale:number(p[12],1)};
          if(!current || 'a'+event.id===line.sourceId) current=slot;
          slots.set(key,slot);
        } else if(event.type===110) {
          const ids=Object.values(p).map(x=>number(String(x).split('|')[0])).filter(Boolean);
          if(ids.length)for(const id of ids)slots.delete(id);
          else slots.clear();
        } else if(event.type===112 && slots.has(key)) {
          const old=slots.get(key), [x,y]=String(p[3] || '').split('|');
          slots.set(key,{...old,x:number(x,old.x),y:number(y,old.y),
            angle:number(p[4],old.angle),scale:number(p[5],old.scale)});
        } else continue;
        changes.push({event,slots:[...slots.values()]});
      }
      const captioned=line.events?.some(e=>e.stage?.captioned);
      if(captioned)current=slots.get([...slots.keys()].at(-1));
      if(before.length || changes.length || shifts.has(channel)) {
        line.pgrCaptions={captioned,before,changes,current,shift:shifts.get(channel),customShift:shifts.get(4)};
      }
    }
  }

  function create(container,line,timeline,options={}) {
    const data=line.pgrCaptions;
    const speech=container.parentElement?.querySelector(':scope > .rs-stage-speech');
    if(!data || !speech)return null;
    const primary=speech.querySelector('.rs-stage-dialogue .rs-stage-primary');
    const anchor=primary?.parentNode, after=primary?.nextSibling;
    const original=primary?.style.cssText;
    const links=new Map();
    const host=document.createElement('div');
    host.className='pgr-story-captions';
    Object.assign(host.style,{position:'absolute',inset:'0',overflow:'hidden',pointerEvents:'none',zIndex:'124'});
    container.append(host);
    const times=new Map(timeline(line.events || []).map(t=>[t.id,t.at]));
    let duration=0;
    const changes=data.changes.map(({event,slots})=>{
      const p=event.params, at=options.static?0:times.get(event.id)||0;
      const length=options.static || event.type!==112?0:Math.max(0,number(p[2]))*1000;
      duration=Math.max(duration,at+length);
      return {at,slots,key:number(p[1]),length,ease:number(p[6])};
    });
    // Approximate the chromatic displacement with independent red and cyan edges.
    const shifted='-0.055em 0 rgba(255,40,70,.8), .055em 0 rgba(30,220,255,.8)';
    if(primary && data.shift)primary.style.textShadow=shifted;
    let lastTime=0;
    const nodes=new Map();
    function paint(ms) {
      lastTime=ms;
      let slots=data.before;
      const moves=new Map();
      for(const step of changes){
        if(step.at>ms)break;
        const from=slots.find(s=>s.key===step.key);
        moves.delete(step.key);
        if(from && ms<step.at+step.length)moves.set(step.key,{...step,from});
        slots=step.slots;
      }
      const unit=(container.clientHeight || 1080)/1080;
      for(const [key,node] of nodes)if(!slots.some(s=>s.key===key)){node.remove();nodes.delete(key);}
      for(const s of slots){
        let el=nodes.get(s.key);
        if(!el){
          el=document.createElement('div');el.dataset.captionSlot=String(s.key);
          host.append(el);nodes.set(s.key,el);
        }
        if(s===data.current && primary){
          delete el.dataset.captionText;
          if(primary.parentNode!==el){
            el.replaceChildren(primary);
            Object.assign(primary.style,{margin:'0',font:'inherit',color:'inherit'});
            for(const word of primary.querySelectorAll('button,a,.rs-stage-word,.jp-lookup-text,[data-word]')){
              links.set(word,word.style.pointerEvents);
              word.style.pointerEvents='auto';
            }
          }
        }else if(el.dataset.captionText!==s.text.value){
          el.replaceChildren();
          PGRReaderControls.writeRubyText(el,s.text.value);
          el.dataset.captionText=s.text.value;
        }
        el.lang=s.text.lang;
        const move=moves.get(s.key);
        const t=move?(ms-move.at)/move.length:1;
        const f=move?([t,1-(1-t)**2,t*t,1-(1-t)**3,t**3][move.ease]??t):1;
        const at=k=>move?move.from[k]+(s[k]-move.from[k])*f:s[k];
        const size=number(/<size=(\d+)/i.exec(s.p[2])?.[1],36);
        const color=/<color=#([\da-f]{8}|[\da-f]{6})>/i.exec(s.p[2])?.[1];
        const align=number(s.p[10]);
        Object.assign(el.style,{position:'absolute',whiteSpace:'pre-line',width:'max-content',maxWidth:'96%',
          textAlign:['center','left','right'][align]||'center',overflowWrap:'anywhere',
          zIndex:s===data.current?'2':'1',
          left:'calc(50% + '+at('x')*unit+'px)',top:'calc(50% - '+at('y')*unit+'px)',
          fontSize:Math.max(12,size*unit)+'px',lineHeight:'1.35',color:color?'#'+color:'#fff',
          textShadow:data.customShift?shifted:'0 1px 3px #000',
          transform:'translate('+([ -50,0,-100 ][align]??-50)+'%,-50%) rotate('+(-at('angle'))+'deg) scale('+at('scale')+')'});
      }
    }
    const observer=new ResizeObserver(()=>paint(lastTime));
    observer.observe(container);
    function stop(){
      observer.disconnect();
      if(primary){
        primary.style.cssText=original;
        for(const [word,events] of links)word.style.pointerEvents=events;
        if(primary.parentNode!==anchor){
          anchor.insertBefore(primary,after?.parentNode===anchor?after:null);
        }
      }
      host.remove();
    }
    return {paint,stop,duration};
  }
  window.PGRStoryCaptions={annotate,create};
})();
