(() => {
  'use strict';
  const blocked = '.pgr-film,button,a,input,select,textarea,summary,pgr-select,pgr-switch,pgr-checkbox,pgr-slider,[role=switch],[role=combobox],[role=slider],[role=listbox],[contenteditable=true],[role=button],[role=dialog],.rs-stage-word,.jp-lookup-text,[data-word],.performance-overlay';

  // Focus rings in the reading area are for moving about with the keyboard. A tap or click moves focus by
  // script as well (to the stage, a portrait, a looked-up line, or back from a closed dialog), and WebKit
  // draws that as keyboard focus. reader-interactions.css reads this attribute.
  const page = document.documentElement;
  const input = kind => { if (page.dataset.input !== kind) page.dataset.input = kind; };
  for (const type of ['pointerdown', 'touchstart'])
    addEventListener(type, () => input('pointer'), {capture: true, passive: true});
  addEventListener('keydown', event => { if (event.key === 'Tab') input('keyboard'); }, true);

  // The line's bookmark toggle shows the Lucide bookmark (filled while pressed, reader-interactions.css).
  function bookmarkIcon(button) {
    button.replaceChildren(PGRUI.icon('bookmark'));button.classList.add('pgr-bookmark');
    return button;
  }

  function bindStage(stage, settings, advance) {
    let down,completedSpeech;
    function next(){
      const speech=stage.querySelector('.rs-stage-speech');
      completedSpeech=advance()===true?speech:null;
    }
    // Native multi-click selection starts on mousedown, before the click advances the line.
    stage.addEventListener('mousedown',e=>{
      if(e.button!==0 || e.detail<2 || !stage.classList.contains('rs-stage-theater'))return;
      const target=e.target;
      if(!target.closest('.rs-stage-art,.rs-stage-speech'))return;
      if(target.closest('a,button,input,select,textarea,summary,pgr-select,pgr-switch,pgr-checkbox,pgr-slider,video[controls],audio[controls],[contenteditable=true],figcaption,.rs-stage-load-note,.jp-lookup-text,.rs-stage-word,[data-word]'))return;
      e.preventDefault();
    });
    stage.addEventListener('pointerdown',e=>{
      down=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    });
    stage.addEventListener('pointercancel',()=>{down=null;});
    function allowed() {
      return stage.isConnected && stage.querySelector('.rs-stage-speech') &&
        !document.querySelector('pgr-dialog[open],dialog[open]') && !window.getSelection()?.toString();
    }
    stage.addEventListener('pgr:stage-background',e=>{
      if(settings()?.tapScene && e.target.matches('.rs-stage-body > .rs-stage-art') && allowed())next();
    });
    stage.addEventListener('click',e=>{
      if(e.defaultPrevented||e.button!==0||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!allowed())return;
      // A quick second click may intentionally advance the line just revealed.
      if(e.detail>1 && !(e.detail===2 && completedSpeech?.isConnected))return;
      if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;
      const target=e.target;
      // A portrait mask can resolve and advance in the capture phase. The same
      // native click can still bubble from its now detached, emptied old frame.
      if(!stage.contains(target)||target.closest(blocked)||target.closest('video,audio'))return;
      // In the portrait layout the dialogue sits under the scene; the empty area below it advances too.
      if(target.closest('.rs-stage-speech')||target.matches('.rs-stage-body')){
        // An explicit next-line tap must stop a playing clip before advancing.
        // Reuse the skip action, leaving native video controls and autoplay guards alone.
        const skip=stage.querySelector('.rs-stage-body > .rs-stage-art .pgr-film-next');
        if(skip)skip.click();
        else next();
        return;
      }
      const frame=target.closest('.rs-stage-body > .rs-stage-art');
      if(settings()?.tapScene && frame && !frame.querySelector('.pgr-scene-layers'))next();
    });
  }

  const nextArrow=new URL('reader-ui-art/story-dialog-next.png',document.currentScript.src).href;
  // The dialogue box is the click target; the arrow is decorative.
  function hint() {
    const arrow=document.createElement('img');
    arrow.className='pgr-next-arrow';arrow.src=nextArrow;arrow.alt='';arrow.width=58;arrow.height=54;arrow.draggable=false;
    arrow.setAttribute('aria-hidden','true');
    return arrow;
  }
  // The original reader invokes this hook when rendering choices.
  function hintChoices(){}
  window.PGRReaderInteractions={bookmarkIcon,bindStage,hint,hintChoices};
})();
