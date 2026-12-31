// Chapter maps drawn from the client's own prefabs: tile layers, frame, scroll range and the picture behind.
// scripts/stage-map-assets.cjs serves the data. A map it does not hold keeps the page's own drawing.
(() => {
  'use strict';
  const base = '/api/v1/stage-map-assets/';
  let data = null, loading = null;
  const px = n => 'calc(var(--so-u)*'+n+')';
  function load() {
    return loading ||= fetch(base+'maps.json').then(r=>r.status===200?r.json():null).then(value=>{
      data = value?.maps ? value : null;
      for (const [name,file] of Object.entries(data?.fonts||{})) {
        const face = new FontFace('PGR '+name,'url("'+base+file+'")',{display:'swap'});
        document.fonts.add(face); // fetched by the browser once a map uses it
      }
      return data;
    }).catch(()=>null);
  }
  // The map, if every stage the page is about to draw is in it. Ids are used twice between the side stories, prefabs between maps.
  function map(variant) {
    const found = data?.maps[(variant.prefab+'-'+variant.id).toLowerCase()];
    return found && variant.stages.every(s=>found.stages[s.id]) ? found : null;
  }

  // The canvas shows 1920×1080 whole and more of the map on a wider screen. Upright there is no original to
  // follow: the map keeps a readable size instead and is walked through sideways.
  function frame(own,w,h) {
    const scale = w>=h ? Math.min(w/1920,h/1080) : Math.min(h/1080,Math.max(.36,Math.min(.7,w/750)));
    const last = Math.max(...Object.values(own.stages).map(s=>s.at[0]));
    if (own.view==='drag') {
      const [W,H] = own.drag.size, [cx,cy] = own.drag.content;
      // Upright the board ends with its last stage in the middle: the empty rest would fill the whole narrow screen.
      const width = w>=h ? Math.max(w,W*scale) : (cx+last)*scale+w/2, height = Math.max(h,H*scale);
      const x0 = (w>=h?(width-W*scale)/2:0)+cx*scale, y0 = height/2-cy*scale;
      // Opened where the client opens it; a narrow screen starts on the first stage instead of beside it.
      const first = x0+Object.values(own.stages)[0].at[0]*scale;
      return {scale,x:x0,y:y0,width,height,startX:Math.min(-own.drag.open[0]*scale-w/2,first-w/2+(w>=h?w/2:0)),startY:(height-h)/2};
    }
    return {scale,x:0,y:h/2,width:Math.max(w,own.end==='centre'||w<h?last*scale+w/2:own.width*scale),height:h,startX:0,startY:0};
  }

  // Lettering comes line by line, [words] or [words, size]; with the part comes how high a line is and what is left below it.
  // In another language a name goes into one line again, smaller where it is longer than the drawing has room for.
  const wide = text => [...text].reduce((sum,sign)=>sum+(/[\u1100-\uffff]/.test(sign)?1:.55),0);
  function named(part,rows) {
    const text = rows.map(row=>row[0]).join(''), name = siteText(text);
    if (name===text || rows.some(row=>/[<>]/.test(row[0]))) return rows;
    const size = Math.max(...rows.map(row=>row[1]||part.size)), room = Math.max(...rows.map(row=>wide(row[0])*(row[1]||part.size)),part.rect?.[2]*.9||0);
    return [[name,Math.max(size*.55,Math.min(size,room/wide(name)))]];
  }
  function letter(node,part,lines,rows=named(part,lines)) {
    const side = ['flex-start','center','flex-end'], [line,below] = part.line||[1,0];
    node.classList.add('so-text');
    node.style.cssText += ';font-size:'+px(part.size)+';line-height:'+line+';color:'+part.color+';align-items:'+side[part.align%3]+';justify-content:'+side[Math.floor(part.align/3)];
    node.style.fontFamily = '"PGR '+part.font+'","Microsoft YaHei UI",sans-serif';
    node.replaceChildren(...rows.map(([words,size])=>{
      const row = document.createElement('span');row.textContent=words;if (rows!==lines) row.className='so-named';row.style.paddingBottom=below+'em';if (size) row.style.fontSize=px(size);
      return row;
    }));
  }
  // The strip over a tile has room for the few signs of a Chinese name. A longer one stays in one line there: the strip
  // grows with it, and only what would run into the next stage makes it smaller.
  const ruler = document.createElement('canvas').getContext('2d');
  function strip(own,id,skin,title,lines) {
    const bar = skin.find(part=>part.sprite==='Commonbg1' && !part.angle), name = siteText(lines.map(row=>row[0]).join(''));
    if (!bar || /^(zh-CN)?$/.test(document.documentElement.lang) || /[<>]/.test(name)) return null;
    const [x,y] = own.stages[id].at, row = y+title.rect[1], left = title.rect[0]-title.rect[2]/2, start = bar.rect[0]-bar.rect[2]/2;
    const others = [...Object.entries(own.stages).filter(([key,s])=>key!==String(id) && !s.with).map(([,s])=>[s.at,data.tiles[s.tile]?.size||[0,0]]),...(own.extras||[]).map(e=>[e.at,e.size])];
    const room = Math.min(...others.filter(([at,[,h]])=>at[0]>x && at[1]-h/2<row+16 && at[1]+h/2+40>row-16).map(([at,[w]])=>at[0]-w/2-x))-10;
    ruler.font = '100px "Microsoft YaHei UI",sans-serif';
    const long = ruler.measureText(name).width/100, size = Math.max(title.size*.6,Math.min(title.size,(room-left)/long));
    const width = Math.max(bar.rect[2],Math.min(room-start,(left+long*size-start)*1.25)); // its last part fades out
    return {rows:[[name,size]],bar,rect:[start+width/2,bar.rect[1],width,bar.rect[3]]};
  }
  function layer(part) {
    const node = document.createElement(part.image ? 'img' : part.role==='title' || part.rows ? 'span' : 'i');
    node.className = 'so-part'+(part.role ? ' so-'+part.role : '');
    if (part.image) {node.alt='';node.draggable=false;node.src=base+part.image;}
    if (part.fill) node.style.background = part.fill;
    const [x,y,w,h] = part.rect;
    node.style.left='calc(50% + '+px(x)+')';node.style.top='calc(50% - '+px(y)+')';
    node.style.width=px(w);node.style.height=px(h);
    if (part.rows) letter(node,part,part.rows);
    if (part.angle || part.flipY) node.style.transform='translate(-50%,-50%) rotate('+(-part.angle||0)+'deg)'+(part.flipY?' scaleY(-1)':'');
    return node;
  }
  // One stage in its state. `marks` are the achievements printed on it: [type, achieved].
  function tile(button,own,stage,{finished,marks=[]}) {
    const entry = own.stages[stage.id], skin = data.tiles[entry.tile];
    const parts = skin[finished?'clear':'open'], title = parts.find(part=>part.role==='title');
    const lines = title && entry.title.map(([words,size])=>size?[words,size*(skin.zoom||1)]:[words]);
    const long = title && strip(own,stage.id,parts,title,lines);
    button.classList.add('so-tile');
    for (const part of parts) {
      if (part.role==='picture') {
        if (entry.picture) button.append(layer({...part,image:entry.picture}));
        continue;
      }
      const node = layer(part===long?.bar ? {...part,rect:long.rect} : part);
      if (part===title) letter(node,part,lines,long?.rows);
      if (part===title && long) node.classList.add('so-strip');
      button.append(node);
    }
    if (entry.mark) button.prepend(layer(entry.mark)); // lies under the tile, only its ends show
    const [x,y] = skin.medals || [], zoom = skin.zoom || 1;
    marks.forEach(([type,got],i)=>{
      const image = data.medals[type]?.[got?1:0];
      if (image) button.append(layer({image,rect:[x+26*zoom*i,y,data.medals.at[2]*zoom,data.medals.at[3]*zoom]}));
    });
    button.append(Object.assign(document.createElement('i'),{className:'so-chosen'}));
    return skin.size;
  }

  const picture = (own,id) => base+own.stages[id].picture;
  // Something that stands on the map itself; the page puts it in its place.
  function piece(part) {
    const node = layer(part);node.removeAttribute('style');node.classList.remove('so-part');node.classList.add('sd-map-part','so-piece');
    if (part.rows) letter(node,part,part.rows);
    return node;
  }
  // A stage fought once more is a banner beside the line. The client opens its story from there.
  function again(button,extra) {
    button.classList.add('so-tile','so-again');
    button.append(...extra.parts.map(layer),Object.assign(document.createElement('i'),{className:'so-chosen'}));
    return extra.size;
  }
  // What stands on the map, in order, each with the stages behind it: stages on one spot take turns there.
  function entrances(own,stages) {
    const spots = new Map();
    for (const s of stages) {const key=Number(own.stages[s.id].with||s.id);spots.set(key,[...spots.get(key)||[],s]);}
    const rows = [...spots.values()];
    for (const extra of own.extras||[]) {
      const next = rows.findIndex(([s])=>(s.at||own.stages[s.id].at)[0]>extra.at[0]);
      rows.splice(next<0?rows.length:next,0,[{...extra,type:1,nativeExtra:true}]);
    }
    return rows;
  }

  // The banners to the stories next to this one, which the client shows once the map has been cleared.
  function jumps(footer,own,known,open) {
    const list = own.jumps?.list.filter(j=>known(j.to));
    if (!list?.length) return;
    const row = document.createElement('nav'), {right,bottom,size:[w,h],gap} = own.jumps;
    row.className='so-jumps';row.setAttribute('aria-label','相邻剧情');
    row.style.right=px(right);row.style.bottom=px(bottom);
    for (const j of list) {
      const button = document.createElement('button');
      button.type='button';button.className='so-jump';button.dataset.soJump=j.to;button.setAttribute('aria-label',siteText(j.label));
      if (gap && row.childElementCount) button.style.marginLeft=px(gap);
      button.style.width=px(w);button.style.height=px(h);
      button.append(...j.parts.map(layer));button.onclick=()=>open(j.to);
      row.append(button);
    }
    footer.append(row);
  }

  // What the client lays over and under the map, apart from the stages themselves.
  function dress(wrapper,layers,own) {
    undress(wrapper);
    wrapper.classList.add('sd-original');wrapper.dataset.soView=own.view;
    if (own.shade) {
      const shade = layer({image:own.shade.image,rect:[0,0,0,0]});
      shade.className='so-shade';shade.removeAttribute('style');
      shade.style.left=px(own.shade.left);shade.style.width='calc(100% - '+px(own.shade.left+own.shade.right)+')';
      layers.append(shade);
    }
    const bars = document.createElement('div');bars.className='so-bars';bars.setAttribute('aria-hidden','true');
    for (const part of own.bars) {
      const bar = layer(part), up = part.rect[1]>0;
      bar.style.top=up?px(540-part.rect[1]):'calc(100% - '+px(540+part.rect[1])+')';
      bars.append(bar);
    }
    wrapper.append(bars);
  }
  function undress(wrapper) {
    wrapper.classList.remove('sd-original');delete wrapper.dataset.soView;
    for (const node of wrapper.querySelectorAll('.so-bars,.so-shade,.so-jumps')) node.remove();
    wrapper.style.removeProperty('--so-u');
  }

  // A map that is dragged both ways has a picture behind it that follows more slowly. The rates were read from the client.
  function follow(own,picture,scroller,scale) {
    if (!own.backdrop || !picture) return;
    const w = scroller.clientWidth, h = scroller.clientHeight, [bx,by,bw,bh] = own.backdrop.rect;
    const shiftX = -(scroller.scrollLeft+w/2)/scale-own.drag.open[0];
    const shiftY = (scroller.scrollTop+h/2-scroller.scrollHeight/2)/scale;
    const x = bx+shiftX*(shiftX>0?own.backdrop.before:own.backdrop.follow[0]), y = by+shiftY*own.backdrop.follow[1];
    // Wider or taller than the canvas ever was: the picture still covers the screen.
    const cover = Math.max(scale,(w+2*Math.abs(x)*scale)/bw,(h+2*Math.abs(y)*scale)/bh);
    picture.style.cssText += ';inset:auto;object-fit:fill;left:50%;top:50%;width:'+bw*cover+'px;height:'+bh*cover+'px;transform:translate(-50%,-50%) translate('+(x*scale).toFixed(2)+'px,'+(-y*scale).toFixed(2)+'px)';
  }

  // Where a chosen stage goes while its card is open: left of the card, in half a second.
  const pan = Object.freeze({minX:-220,maxX:-220,targetX:-220,duration:.5});
  window.PGRStageOriginal = {load,map,frame,layer,tile,picture,again,piece,entrances,at:(own,s)=>s.at||own.stages[s.id].at,jumps,dress,undress,follow,pan};
  if ('requestIdleCallback' in window) requestIdleCallback(load,{timeout:3000}); else setTimeout(load,1500);
})();
