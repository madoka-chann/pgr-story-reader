(() => {
  'use strict';
  let modal=null;
  function closeScene(){
    if(!modal)return;
    const old=modal;modal=null;
    if(old.open)old.close();old.remove();
  }
  // Scene previews and films use the same stage viewer above the fullscreen layer.
  function mediaViewer(className,label){
    const dialog=document.createElement('dialog');
    dialog.className=className+' pgr-stage-surface';
    dialog.setAttribute('aria-label',label);
    return dialog;
  }
  function showScene(frame, options={}) {
    closeScene();
    if(!frame && !options.url)return;
    const dialog=mediaViewer('rs-theater-viewer',options.url?'查看插画':'放大场景');
    modal=dialog;
    const close=PGRUI.button('关闭',()=>dialog.close(),{variant:'secondary',size:'sm',iconEnd:'x',label:'关闭预览'});
    const area=document.createElement('div');area.className='rs-theater-preview';
    if(options.url){
      const img=new Image();img.alt='本句插画';
      if(window.ReaderMediaParity?.attach)window.ReaderMediaParity.attach(img,options.book,options.url,()=>{area.textContent='插画暂时无法加载';});
      else {img.onerror=()=>{area.textContent='插画暂时无法加载';};img.src=options.url;}
      area.append(img);
    } else {
      const copy=frame.cloneNode(true);
      copy.querySelectorAll('button,.rs-stage-performance').forEach(el=>el.remove());
      const playing=frame.querySelector('video'),video=copy.querySelector('video');
      if(playing&&video){video.muted=true;video.autoplay=false;video.currentTime=playing.currentTime||0;}
      area.append(copy);window.PGRActorInfo?.attachCopy(frame,copy);
    }
    dialog.append(close,area);document.body.append(dialog);
    dialog.addEventListener('close',()=>{if(modal===dialog)modal=null;dialog.remove();});
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
    dialog.showModal();close.focus();
  }
  function fontControl(value, autoSize, setValue) {
    const box=document.createElement('div');box.className='rs-theater-font';box.setAttribute('role','group');box.setAttribute('aria-label','剧场台词字号');
    const label=document.createElement('span');label.textContent='台词字号';
    const presets=[[0,'自动'],[16,'小'],[19,'中'],[22,'大'],[24,'特大']];
    const selected=value ? presets.slice(1).reduce((a,b)=>Math.abs(b[0]-value)<Math.abs(a[0]-value)?b:a)[0] : 0;
    box.append(label);
    for(const [size,text] of presets){
      box.append(PGRUI.button(text,()=>setValue(size),{variant:'ghost',size:'sm',
        label:text+'台词字号',pressed:selected===size}));
    }
    return box;
  }
  function trackTools(panel,view,manual,stepWheel) {
    const slider=PGRUI.slider(0,100,0.1,0,null,null,{cls:'rs-theater-seek',label:'本节阅读进度',attrs:{orientation:'vertical',inverted:true}});
    const sync=()=>{const distance=Math.max(0,view.scrollHeight-view.clientHeight);
      const percent=distance?Math.min(100,Math.max(0,100*view.scrollTop/distance)):0;
      const value=Math.round(percent*10)/10,label=Math.round(percent)+'%';
      if(slider.valueAsNumber!==value)slider.valueAsNumber=value;
      if(slider.getAttribute('aria-valuetext')!==label)slider.setAttribute('aria-valuetext',label);
    };
    slider.oninput=()=>{manual();view.scrollTop=(view.scrollHeight-view.clientHeight)*Number(slider.value)/100;sync();};
    slider.addEventListener('pointerdown',manual);
    view.addEventListener('scroll',sync,{passive:true});
    view.addEventListener('wheel',event=>{
      if(!stepWheel || !event.deltaY || event.ctrlKey||event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
      event.preventDefault();
      if(performance.now()<wheelCooldown)return;
      wheelCooldown=performance.now()+120;stepWheel(event.deltaY>0?1:-1);
    },{passive:false});
    let drag=null,wheelCooldown=0;
    view.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='mouse'||e.button!==0||e.shiftKey||e.target.closest('button,input,select,video,a,[contenteditable]'))return;
      manual();drag={y:e.clientY,top:view.scrollTop,id:e.pointerId,active:false};view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove',e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const delta=e.clientY-drag.y;
      if(!drag.active && Math.abs(delta)<5)return;
      drag.active=true;e.preventDefault();view.classList.add('is-dragging');window.getSelection()?.removeAllRanges();view.scrollTop=drag.top-delta;
    });
    const released=()=>{drag=null;view.classList.remove('is-dragging');};
    view.addEventListener('lostpointercapture',released); view.addEventListener('pointercancel',released);
    panel.append(slider);requestAnimationFrame(()=>{if(view.isConnected)sync();});
  }
  window.ReaderTheaterParity={mediaViewer,showScene,closeScene,fontControl,trackTools};
})();
