/* Step dialogue only. Reveal the existing DOM, including lookup links, without
   replacing text nodes or changing wrapping and the height of the dialogue. */
(() => {
  'use strict';
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  let current;
  /* The browser is translating the page. Chrome and Edge both write the language they translate into on <html>. Their words come
     a moment after ours and replace our text nodes, so there is nothing to type: the line waits for them and shows whole. */
  const HOLD=700,translated=()=>!!window.PGRText&&document.documentElement.lang!==PGRText.tags[PGRText.lang];
  function paragraph(el){
    const chars=[],annotations=new Map(),walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      // The annotation belongs to the base word. Do not type it separately.
      if(n.parentElement?.closest('rt'))continue;
      const ruby=n.parentElement?.closest('.pgr-phonetic');
      let offset=0;
      for(const part of segmenter?segmenter.segment(n.data):n.data){
        const end=offset+(segmenter?part.segment:part).length;
        chars.push([n,offset,end,ruby]);offset=end;
      }
      if(ruby && n.length)annotations.set(ruby,chars.length);
    }
    for(const ruby of annotations.keys())ruby.classList.add('pgr-phonetic-pending');
    const range=document.createRange(),original=el.style.clipPath;
    let visible=-1;
    function paint(progress,immediate){
      const count=Math.floor(progress*chars.length)+(immediate?1:0);
      if(count===visible)return;
      visible=count;
      // Keep every annotation in the line layout, revealing it when its base word is complete.
      for(const [ruby,last] of annotations)ruby.classList.toggle('pgr-phonetic-pending',count<last);
      if(!count){el.style.clipPath='inset(100%)';return}
      if(count>=chars.length){el.style.clipPath=original;return}
      const [node,start,end,ruby]=chars[count-1];
      if(!el.contains(node)||end>node.length){el.style.clipPath=original;return}
      range.setStart(node,start);range.setEnd(node,end);
      const rect=range.getBoundingClientRect(),box=el.getBoundingClientRect();
      // Reveal all base graphemes at their normal pace. Only the final grapheme
      // needs the wider bounds of the annotation.
      const annotated=ruby&&annotations.get(ruby)===count;
      const bounds=annotated&&ruby.getBoundingClientRect(),annotation=annotated&&ruby.querySelector('rt')?.getBoundingClientRect();
      const r=bounds&&annotation?{
        right:Math.max(bounds.right,annotation.right),
        top:Math.min(bounds.top,annotation.top),
        bottom:Math.max(bounds.bottom,annotation.bottom),
        height:bounds.height+annotation.height
      }:rect;
      if(!box.width||!box.height||!r.height)return;
      // Percentages also work when the game stage is scaled. Include the
      // previous full rows and the visible part of the current row.
      const x=100*(r.right-box.left)/box.width,y=100*(r.top-box.top)/box.height;
      const bottom=100*(r.bottom-box.top)/box.height;
      el.style.clipPath='polygon(-5% -5%,105% -5%,105% '+y+'%,'+x+'% '+y+'%,'+x+'% '+bottom+'%,-5% '+bottom+'%)';
    }
    const said=el.textContent,words=/\p{L}{2}/u.test(said);
    return {paint,length:chars.length,changed:()=>!words||el.textContent!==said,restore(){
      el.style.clipPath=original;
      for(const ruby of annotations.keys())ruby.classList.remove('pgr-phonetic-pending');
    }};
  }
  function finish(){
    if(!current?.running)return false;
    cancelAnimationFrame(current.frame);
    current.running=false;
    delete current.speech.dataset.typing;
    for(const p of current.paragraphs)p.restore();
    return true;
  }
  function complete(){
    if(current?.running&&current.awaiting){
      if(current.revealAll)return false;
      current.revealAll=true;return true;
    }
    return finish();
  }
  function stop(){finish();current=null}
  function remaining(){return current?.running?current.awaiting?Math.max(1,current.duration):Math.max(0,current.end-(current.heldAt??performance.now())):0}
  function suspend(hold){
    if(!current?.running)return;
    if(hold && current.heldAt==null){
      current.heldAt=performance.now();
      cancelAnimationFrame(current.frame);
    }else if(!hold && current.heldAt!=null){
      const delta=performance.now()-current.heldAt;
      current.start+=delta;current.end+=delta;delete current.heldAt;
      current.frame=requestAnimationFrame(current.tick);
    }
  }
  const pace=()=>window.PGRReaderEngine?.rate||1;
  /** The rate of the story changed: what is left takes `share` times as long, and what is shown stays shown. */
  function repace(share){
    if(!current?.running)return;
    const now=current.heldAt??performance.now();
    current.duration*=share;
    current.start=now+(current.start-now)*share;current.end=now+(current.end-now)*share;
  }
  function mount(root,key,line){
    const speech=root.querySelector('.rs-stage-body > .rs-stage-speech');
    if(!speech||line.choices?.length||line.performance||line.videos?.length||root.querySelector('.rs-stage-art video:not([data-spine-url]):not([muted]),.pgr-film')){
      stop();return;
    }
    const prior=current?.key===key?current:null;
    const done=prior&&!prior.running;
    stop();
    const speed=Number(document.body.dataset.dialogSpeed);
    const synchronized=!!window.PGRReaderEngine?.dialogue;
    if(done||(!synchronized&&speed===0)){current={key,running:false};return}
    const elements=[...speech.querySelectorAll(':scope > .rs-stage-dialogue > :is(.rs-stage-primary,.rs-stage-secondary)')];
    const custom=root.querySelector('.rs-stage-art .pgr-story-captions .rs-stage-primary');
    if(custom)elements.unshift(custom);
    const paragraphs=elements.filter(el=>!el.querySelector('.rs-stage-missing')).map(paragraph).filter(p=>p.length);
    if(!paragraphs.length)return;
    const event=line.storyPanel?.event;
    const seconds=Number(event?.type===304?event.params[3]:event?.type===310?event.params[2]:0);
    const delay=event?window.PGRPerformance?.scheduleLine(line)?.find(t=>t.id===event.id)?.at||0:0;
    const start=prior?.start??(performance.now()+delay/pace());
    const duration=(speed===0?0:seconds>0?seconds*1000:Math.min(9000,Math.max(180,paragraphs[0].length*(Number.isFinite(speed)?speed:elements[0].lang==='en'?20:42))))/pace();
    const end=prior?.end??(start+duration);
    current={speech,key,line,paragraphs,start,end,duration,awaiting:prior?prior.awaiting:synchronized,
      revealAll:prior?.revealAll||duration===0,mounted:performance.now(),running:true,tick};
    speech.dataset.typing='true';
    const foreign=translated();let shown=false;
    function tick(){
      const now=performance.now();
      if(!speech.isConnected){finish();return}
      if(current.awaiting){
        const dialogue=window.PGRReaderEngine?.dialogue, state=dialogue?.inspect();
        const owns=dialogue?.owns(line)||state?.line===line.id;
        const waiting=owns?(state.selectionPending||state.at>0&&state.elapsed<state.at||
          state.source&&['loading','waiting','paused'].includes(state.status)):now-current.mounted<120;
        if(waiting){
          for(const p of paragraphs)p.paint(0,false);
          current.frame=requestAnimationFrame(tick);return;
        }
        current.awaiting=false;
        current.start=now;current.end=now+current.duration;
      }
      if(foreign&&!shown&&!current.revealAll){
        shown=now-current.mounted>HOLD||paragraphs.some(p=>p.changed());
        for(const p of paragraphs)shown?p.restore():p.paint(0,false);
        if(!shown){current.frame=requestAnimationFrame(tick);return}
      }
      if(current.revealAll||now>=current.end){finish();return}
      const progress=Math.max(0,(now-current.start)/(current.end-current.start));
      // Ordinary dialogue starts with a visible grapheme. Keep authored cues timed.
      if(!foreign)for(const p of paragraphs)p.paint(progress,!event);
      current.frame=requestAnimationFrame(tick);
    }
    if(prior?.heldAt!=null)suspend(true);else tick();
  }
  function voiceStateChanged(line){
    if(!line||!current?.running||!current.awaiting||current.heldAt!=null||current.line?.id!==line.id)return;
    cancelAnimationFrame(current.frame);
    current.tick();
  }
  window.PGRTypewriter={mount,remaining,complete,stop,suspend,voiceStateChanged,repace};
})();
