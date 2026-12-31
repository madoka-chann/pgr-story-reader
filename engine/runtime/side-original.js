// Maps of the event, interlude and character stories, drawn from the client's own screens.
// The data lies beside the chapter maps (scripts/stage-map-assets.cjs); one file a map, read when it is opened.
// A map it does not hold keeps the drawing in game-side.js.
(() => {
  'use strict';
  const base = '/api/v1/stage-map-assets/';
  const px = n => 'calc(var(--so-u)*'+n+')';
  const get = name => fetch(base+name).then(r=>r.status===200?r.json():null).catch(()=>null);
  let index = null;
  const maps = new Map();
  function directory() {
    return index ||= get('side.json').then(value=>{
      for (const [name,file] of Object.entries(value?.fonts||{})) // each export carries only the glyphs its own maps print
        document.fonts.add(new FontFace('PGR Side '+name,'url("'+base+file+'")',{display:'swap'}));
      if (!value) index = null;
      return value;
    });
  }
  async function load(variant) {
    const key = variant.screen+'-'+variant.id;
    if (!maps.has(key)) {
      const file = (await directory())?.maps[key];
      const own = file ? await get(file) : null;
      if (!own) return null;
      maps.set(key,own);
    }
    const own = maps.get(key);
    return variant.stages.every(s=>own.stages[s.id]) ? own : null;
  }

  // 1920×1080 is shown whole and more of it on a wider screen. Upright there is no original to follow: see stage-original.js.
  const unit = (w,h) => w>=h ? Math.min(w/1920,h/1080) : Math.min(h/1080,Math.max(.36,Math.min(.7,w/750)));
  // How a part answers to a screen that is not 1920×1080: [x, y, width, height] in shares of what the screen has more.
  const more = (share,size) => share ? ' + '+share+'*(100% - '+px(size)+')' : '';
  function shape(part) {
    const node = window.PGRStageOriginal.layer(part.rows ? {...part,font:'Side '+part.font} : part);
    const [,,w,h] = part.rect, k = part.k||[0,0,0,0];
    node.style.width = 'calc('+px(w)+more(k[2],1920)+')';node.style.height = 'calc('+px(h)+more(k[3],1080)+')';
    if (part.shade) node.style.textShadow = px(part.shade[0])+' '+px(part.shade[1])+' 0 '+part.shade[2];
    if (part.cover) node.classList.add('go-cover');
    return node;
  }
  function onScreen(part) {
    const node = shape(part), [x,y] = part.rect, k = part.k||[0,0];
    if (!part.cover) {
      node.style.left = 'calc(50% + '+px(x)+more(k[0],1920)+')';
      node.style.top = 'calc(50% - ('+px(y)+more(k[1],1080)+'))';
    }
    return node;
  }

  // Where a stage is pressed. The client's area for the hidden story of an interlude reaches over the stage beside it:
  // there the stage keeps to its own picture.
  const size = part => part.rect[2]*part.rect[3];
  function area(own,id) {
    const {at,hit,parts} = own.stages[id], [x,y,w,h] = hit;
    const over = Object.entries(own.stages).some(([other,s])=>other!==String(id) &&
      Math.abs(s.at[0]+s.hit[0]-at[0]-x)<w/2 && Math.abs(s.at[1]+s.hit[1]-at[1]-y)<h/2);
    return over ? parts.filter(p=>p.image&&!p.on).reduce((a,b)=>size(b)>size(a)?b:a).rect : hit;
  }
  // The part of a picture that is not see-through, in shares of its size.
  function solid(img) {
    const n = 96, canvas = new OffscreenCanvas(n,n).getContext('2d',{willReadFrequently:true});
    canvas.drawImage(img,0,0,n,n);
    const seen = canvas.getImageData(0,0,n,n).data, box = [1,1,0,0];
    for (let i=0;i<n*n;i++) if (seen[i*4+3]>128) {
      const x = i%n/n, y = Math.floor(i/n)/n;
      box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x+1/n);box[3]=Math.max(box[3],y+1/n);
    }
    return box;
  }
  // Draws the frame of the marked stage around what can be seen of it, never wider than where it is pressed.
  async function frame(button) {
    const ring = button.querySelector('.go-ring'), images = [...button.querySelectorAll('img')];
    if (ring.style.inset) return;
    await Promise.allSettled(images.map(i=>i.decode()));
    const b = button.getBoundingClientRect(), boxes = [];
    if (!b.width) return;
    for (const img of images.filter(i=>i.naturalWidth)) {
      const r = img.getBoundingClientRect(), s = solid(img);
      const [left,right] = [s[0],s[2]].map(v=>Math.max(0,Math.min(1,(r.left+v*r.width-b.left)/b.width)));
      const [top,bottom] = [s[1],s[3]].map(v=>Math.max(0,Math.min(1,(r.top+v*r.height-b.top)/b.height)));
      if (right>left && bottom>top) boxes.push([top,1-right,1-bottom,left]);
    }
    ring.style.inset = boxes.length ? [0,1,2,3].map(i=>(Math.min(...boxes.map(x=>x[i]))*100).toFixed(2)+'%').join(' ') : '0';
  }

  // read(stage) says whether a stage has been read to its end; open(stage,button) is what pressing it does.
  function mount({section,viewport,board,own,variant,read,open}) {
    const sheet = cls => Object.assign(document.createElement('div'),{className:cls});
    const back = sheet('go-back'), front = sheet('go-front'), buttons = new Map();
    back.setAttribute('aria-hidden','true');front.setAttribute('aria-hidden','true');
    section.classList.add('gs-original');section.dataset.goView = own.view;section.dataset.goTitle = String(own.title);
    if (own.light) section.dataset.goLight = '';
    section.prepend(back);viewport.after(front);
    const strip = own.view==='strip';
    const at = ([x,y],k=[0,0]) => ({
      left: strip ? px(x) : 'calc(50% + '+px(x)+more(k[0],1920)+')',
      top: 'calc(50% - ('+px(y)+more(k[1],1080)+'))',
    });
    const placed = part => {const node=onScreen(part);if(strip)Object.assign(node.style,at(part.rect));return node;};
    for (const [a,b,c,d] of own.lines||[]) { // the finished figure of a bond
      const line = document.createElement('i');line.className='go-link';
      Object.assign(line.style,at([a,b],[.5,0]));line.style.width=px(Math.hypot(c-a,d-b).toFixed(2));
      line.style.transform='translateY(-50%) rotate('+Math.atan2(b-d,c-a)+'rad)';
      back.append(line);
    }
    const backs = own.back.map(onScreen), fronts = own.front.map(onScreen);
    const lines = [...back.children];
    function tile(stage) {
      const entry = own.stages[stage.id], done = read(stage), [hx,hy,w,h] = area(own,stage.id);
      const button = document.createElement('button');
      button.type='button';button.className='go-stage';button.dataset.side='map-stage';
      button.dataset.stage=String(stage.id);button.dataset.slot=String(stage.slot);button.dataset.kind=stage.kind||'';
      button.dataset.read=String(done);
      button.setAttribute('aria-label',siteText(stage.title)+(done?'，已读完':''));
      Object.assign(button.style,at([entry.at[0]+hx,entry.at[1]+hy],entry.k),{width:px(w),height:px(h)});
      let named = Boolean(entry.named); // the picture itself carries the name
      for (const part of entry.parts) {
        if (part.on!==undefined && Boolean(part.on)!==done) continue;
        const k = part.k && [part.k[0]-(entry.k?.[0]||0),part.k[1]-(entry.k?.[1]||0),part.k[2],part.k[3]];
        const node = shape({...part,k});
        node.style.left='calc(50% + '+px(part.rect[0]-hx)+')';node.style.top='calc(50% - '+px(part.rect[1]-hy)+')';
        named ||= part.rows?.map(r=>r[0]).join('').replace(/\s/g,'').includes(stage.title.replace(/\s/g,''));
        button.append(node);
      }
      if (!named) button.append(Object.assign(document.createElement('span'),{className:'go-name',textContent:siteText(stage.title)}));
      button.append(Object.assign(document.createElement('i'),{className:'go-ring'}));
      button.onfocus = () => frame(button);
      button.onclick = () => {if(!moved)open(stage,button);};
      buttons.set(stage.id,button);
      return button;
    }
    const stages = new Map(variant.stages.map(s=>[String(s.id),s])), items = [];
    for (const part of own.board) {
      const stage = part.stage===undefined ? null : stages.get(String(part.stage));
      if (stage) items.push(tile(stage));
      else if (part.rect) items.push(placed(part));
    }
    // In reading order for the keyboard; what lies on top is decided by the order in the client. A row is read from left to
    // right: the client lists the hidden story of an interlude first, though it lies behind the last stage.
    items.forEach((node,i)=>{node.style.zIndex=i+1;});
    const hidden = s => Number(s.kind==='hidden-story');
    const reading = strip ? [...variant.stages].sort((a,b)=>own.stages[a.id].at[0]-own.stages[b.id].at[0]||hidden(a)-hidden(b)) : variant.stages;
    const order = reading.map(s=>buttons.get(s.id)).filter(Boolean);

    let scale = 0, wide = null;
    const centre = button => {
      const box = button.getBoundingClientRect(), port = viewport.getBoundingClientRect();
      return [viewport.scrollLeft+box.left+box.width/2-port.left,viewport.scrollTop+box.top+box.height/2-port.top];
    };
    function show(button) {
      const [x,y] = centre(button);
      viewport.scrollTo({left:x-viewport.clientWidth/2,top:y-viewport.clientHeight/2,behavior:'instant'});
    }
    function fit() {
      const w = section.clientWidth, h = section.clientHeight;
      if (!w || !h) return;
      const keep = scale ? [(viewport.scrollLeft+viewport.clientWidth/2)/scale,(viewport.scrollTop+viewport.clientHeight/2-viewport.scrollHeight/2)/scale] : null;
      const upright = w<h;
      scale = unit(w,h);section.style.setProperty('--so-u',scale+'px');
      // Upright a screen that never scrolled is walked through sideways, with everything that stands on it.
      const loose = upright && own.view==='fixed';
      if (loose!==wide) {
        wide = loose;
        back.replaceChildren(...backs.filter(n=>!loose||n.classList.contains('go-cover')),...(loose?[]:lines));
        front.replaceChildren(...(loose?[]:fronts));
        board.replaceChildren(...(loose?[...backs.filter(n=>!n.classList.contains('go-cover')),...lines]:[]),...items.filter(n=>!order.includes(n)),...order,...(loose?fronts:[]));
      }
      if (strip && !upright) {
        const [x,,pw] = own.port, [kx,,kw] = own.portK;
        viewport.style.left='calc(50% + '+px(x-pw/2)+more(+(kx-kw/2).toFixed(3),1920)+')';viewport.style.width='calc('+px(pw)+more(kw,1920)+')';
      } else {viewport.style.left='0';viewport.style.width='100%';}
      const seen = viewport.clientWidth;
      board.style.width = (own.view==='drag' ? Math.max(w,own.size[0]*scale) : strip ? Math.max(seen,own.width*scale) : Math.max(w,loose?1920*scale:0))+'px';
      board.style.height = (own.view==='drag' ? Math.max(h,own.size[1]*scale) : h)+'px';
      if (keep) viewport.scrollTo({left:keep[0]*scale-viewport.clientWidth/2,top:keep[1]*scale+viewport.scrollHeight/2-viewport.clientHeight/2,behavior:'instant'});
    }

    // A mouse takes hold of the map; a finger does so by itself.
    let hold = null, moved = false;
    const down = e => {if(e.pointerType==='mouse'&&e.button===0){hold=[e.clientX,e.clientY,viewport.scrollLeft,viewport.scrollTop];moved=false;}else moved=false;};
    const drag = e => {
      if (!hold) return;
      const dx=e.clientX-hold[0], dy=e.clientY-hold[1];
      if (!moved && Math.hypot(dx,dy)<6) return;
      moved=true;viewport.classList.add('go-held');viewport.scrollLeft=hold[2]-dx;viewport.scrollTop=hold[3]-dy;
    };
    const up = () => {hold=null;viewport.classList.remove('go-held');};
    const wheel = e => {
      if (own.view==='drag' || e.ctrlKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
      const before = viewport.scrollLeft;viewport.scrollLeft += e.deltaY;
      if (viewport.scrollLeft!==before) e.preventDefault();
    };
    viewport.addEventListener('pointerdown',down);addEventListener('pointermove',drag);addEventListener('pointerup',up);addEventListener('pointercancel',up);
    viewport.addEventListener('wheel',wheel,{passive:false});
    fit();
    const watch = new ResizeObserver(fit);watch.observe(section);
    return {
      buttons,show,
      // Opens where the reader is: on the first stage not yet read, as the client goes to the last one opened.
      begin() {
        const next = reading.findIndex(s=>!read(s)), first = order[Math.max(0,next)];
        if (own.view==='drag' || next>0 && own.view!=='fixed') show(first);
        else viewport.scrollTo({left:0,top:0,behavior:'instant'});
      },
      dispose() {
        watch.disconnect();back.remove();front.remove();board.replaceChildren();
        viewport.removeEventListener('pointerdown',down);removeEventListener('pointermove',drag);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
        viewport.removeEventListener('wheel',wheel);viewport.removeAttribute('style');board.removeAttribute('style');
        section.classList.remove('gs-original');section.style.removeProperty('--so-u');delete section.dataset.goView;delete section.dataset.goTitle;delete section.dataset.goLight;
      },
    };
  }
  window.PGRSideOriginal = {load,mount};
})();
