(() => {
  'use strict';
  const art = new URL('game-directory-art/chapter-gallery/',document.currentScript.src);
  function pose(node,rect) {
    const [x,y,w,h] = rect;
    Object.assign(node.style,{position:'absolute',left:x+'%',top:y+'%',width:w+'%',height:h+'%',transform:'translate(-50%, -50%)'});
  }
  function attach({variant,scroller,layers}) {
    const g=window.PGRChapterGalleryData?.variants[variant.id];
    if (!g) return null;
    const pane=document.createElement('div'), track=document.createElement('div');
    pane.dataset.chapterGallery=variant.id;
    pane.setAttribute('aria-hidden','true');
    Object.assign(pane.style,{position:'absolute',left:'0',right:'0',top:'50%',overflow:'hidden',transform:'translateY(-50%)',pointerEvents:'none'});
    Object.assign(track.style,{position:'absolute',top:'0',bottom:'0',left:'0'});
    pane.append(track);layers.append(pane);
    const size=g.gridSize,[w,h]=size;
    const all=[];
    function graphic(parent,spec,path) {
      const im=document.createElement('img');im.src=new URL(path || spec.art,art).href;im.alt='';
      im.draggable=false;pose(im,spec.rect);parent.append(im);return im;
    }
    const r=g.layers;
    // Both the mask and its image are originally serialized in the grid coordinate system.
    const inMask = spec => ({...spec,rect:[50+100*(spec.rect[0]-r.mask.rect[0])/r.mask.rect[2],
      50+100*(spec.rect[1]-r.mask.rect[1])/r.mask.rect[3],100*spec.rect[2]/r.mask.rect[2],100*spec.rect[3]/r.mask.rect[3]]});
    // The client lights a picture once its stage is won. Here every map counts as unlocked, so all of them are lit.
    g.pictures.forEach((file,i)=>{
      const node=document.createElement('div');
      node.dataset.photoIndex=i;
      node.style.position='absolute';
      graphic(node,r.base);
      if(i===0)graphic(node,r.start);
      const normal=document.createElement('div');
      normal.style.cssText='position:absolute;inset:0';
      graphic(normal,r.normal);
      const mask=document.createElement('div');pose(mask,r.mask.rect);mask.style.overflow='hidden';normal.append(mask);
      graphic(mask,inMask(r.photo),file);
      graphic(normal,r.rim);node.append(normal);track.append(node);
      all.push(node);
    });
    function sync() {
      // On a map drawn like the client's the film keeps the size and the width of the stages' own layer: both move as one.
      const own=scroller.closest('.sd-original');
      const scale=own?parseFloat(own.style.getPropertyValue('--so-u')):Math.min(layers.clientWidth/1920,layers.clientHeight/1080);
      if(!(scale>0))return;
      const width=(g.pad[0]+(w+g.spacing)*all.length-g.spacing)*scale;
      pane.style.height=g.viewport[1]*scale+'px';track.style.width=width+'px';
      for(const [i,node] of all.entries()) Object.assign(node.style,{left:(g.pad[0]+i*(w+g.spacing))*scale+'px',
        top:g.pad[1]*scale+'px',width:w*scale+'px',height:h*scale+'px'});
      const max=scroller.scrollWidth-scroller.clientWidth;
      const long=own?scroller.scrollWidth:width;
      track.style.left=-(max>0?scroller.scrollLeft/max:0)*Math.max(0,long-layers.clientWidth)+'px';
    }
    sync();const sizeWatch=new ResizeObserver(sync);sizeWatch.observe(layers);
    scroller.addEventListener('scroll',sync,{passive:true});
    return ()=>{sizeWatch.disconnect();scroller.removeEventListener('scroll',sync);pane.remove();};
  }
  window.PGRChapterGallery={attach};
})();
