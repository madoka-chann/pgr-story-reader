/* Type 513. CS00226BA:38–74 exercises motion, radial and Gaussian blur.
   This approximates the Unity shader with browser filters. The sample spacing,
   blur radius and radial falloff are estimates, not extracted shader constants. */
(() => {
  'use strict';
  const clamp = n => Math.max(0, Math.min(1, n));
  const ms = v => Math.max(0, Number(v) || 0) * 1000;
  const svg = (name, attrs, parent) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.append(el);
    return el;
  };
  let serial = 0;
  // Make a vector field pointing from the chosen centre towards each pixel.
  // The browser stretches this small texture to the target's bounding box.
  function radialMap(raw) {
    const [x=.5,y=.5] = raw ? raw.split('|').map(Number) : [];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d'), data = ctx.createImageData(128,128);
    for (let i=0; i<128*128; i++) {
      data.data[i*4] = 128 + 127 * ((i%128)/127 - clamp(x));
      data.data[i*4+1] = 128 + 127 * (Math.floor(i/128)/127 - (1-clamp(y)));
      data.data[i*4+3] = 255;
    }
    ctx.putImageData(data,0,0);
    return c.toDataURL();
  }
  function sampledFilter(defs, mode, arg) {
    const id = 'pgr-blur-' + (++serial);
    const f = svg('filter',{id,x:'0%',y:'0%',width:'100%',height:'100%','color-interpolation-filters':'sRGB'},defs);
    const angle = (Number(arg)||0)*Math.PI/180;
    const radial = mode===2;
    if (radial) svg('feImage',{href:radialMap(arg),x:'0%',y:'0%',width:'100%',height:'100%',preserveAspectRatio:'none',result:'field'},f);
    const taps = [];
    svg('feGaussianBlur',{in:'SourceGraphic',stdDeviation:.45,result:'base'},f);
    let prev = 'base';
    for (const k of [-1,1,-2,2]) {
      const result = 'tap'+taps.length;
      const el = radial ? svg('feDisplacementMap',{in:'base',in2:'field',xChannelSelector:'R',yChannelSelector:'G',result},f)
                        : svg('feOffset',{in:'base',result},f);
      taps.push({el,k});
      const n=taps.length+1;
      svg('feComposite',{operator:'arithmetic',in:prev,in2:result,k2:(n-1)/n,k3:1/n,result:'mix'+n},f);
      prev='mix'+n;
    }
    let last;
    return radius => {
      if (radius!==last) {
        for (const {el,k} of taps) {
          if (radial) el.setAttribute('scale',k*radius*4);
          else {
            el.setAttribute('dx',k*radius*Math.cos(angle));
            el.setAttribute('dy',-k*radius*Math.sin(angle));
          }
        }
        last=radius;
      }
      return 'url(#'+id+')';
    };
  }

  function create(container, line, timeline, options={}) {
    const events = [...(line.events||[]),...(line.afterEvents||[])];
    if (!line.filtersBefore?.length && !line.filters?.length && !events.some(e=>e.type===513)) return null;
    const all = timeline(events).filter(t=>t.event.type===513);
    const duration = Math.max(0,...all.map(({at,event:{params:p}})=>at+Math.max(ms(p[3]),ms(p[12]))));
    const targets = p => [4,5,6,7,8,9].map(i=>+p[i]).filter(Boolean);
    const changes = all.map(({at,event})=>({at,event,slots:targets(event.params)}));
    const originals = new Map(), shaders = new Map(), uses = new Map();
    let host,defs;
    function clear() {
      for (const [el,{original,applied}] of originals) {
        if (el.style.filter===applied) el.style.filter=original;
      }
      originals.clear();
    }
    function stop() {
      clear();
      host?.remove();
      shaders.clear();
    }
    function style(el, p, amount, gray, scale) {
      let filter='';
      if (amount>0 && +p[1]) {
        const radius=Math.min(24,amount*5)*scale;
        if (+p[1]===3) filter='blur('+radius+'px)';
        else {
          if (!host) {
            host = svg('svg',{width:0,height:0,'aria-hidden':'true'},container);
            host.style.cssText='position:absolute;pointer-events:none;overflow:hidden;width:0;height:0';
            defs = svg('defs',{},host);
          }
          const kind=p[1]+'/'+(p[10]||'');
          const index=uses.get(kind)||0;
          uses.set(kind,index+1);
          const key=kind+'/'+index;
          if (!shaders.has(key)) shaders.set(key,sampledFilter(defs,+p[1],p[10]));
          filter=shaders.get(key)(radius);
        }
      }
      if (gray>0) filter+=' grayscale('+clamp(gray)+')';
      if (!filter) return;
      const original=el.style.filter;
      el.style.filter=((original && original!=='none'?original+' ':'')+filter).trim();
      originals.set(el,{original,applied:el.style.filter});
    }
    function paint(time) {
      clear();
      uses.clear();
      const scale=container.clientHeight/1080 || 1;
      for (const el of container.querySelectorAll('[data-pgr-bg-slot],[data-pgr-actor][data-slot]')) {
        const slot=el.dataset.pgrBgSlot ? 1000+Number(el.dataset.pgrBgSlot) :
          +el.dataset.slot+(el.dataset.spine==='1'?100:0);
        const match = s => s===slot || (s===999 && slot===1003);
        const before = options.static && !line.afterEvents?.length ? line.filters : line.filtersBefore;
        let p=(before?.find(x=>match(x.slot))||before?.find(x=>!x.slot))?.event.params || {};
        let amount=+p[1]?clamp(Number(p[2]??0)):0, gray=+p[11]||0;
        if (!options.static || line.afterEvents?.length) {
          for (const {at,event,slots} of changes) {
            if ((!options.static && time<at) || (slots.length && !slots.some(match))) continue;
            const next = event.params;
            const ease = d => d && !options.static ? clamp((time-at)/d) : 1;
            const target = +next[1]?clamp(Number(next[2]??0)):0;
            amount+=(target-amount)*ease(ms(next[3]));
            gray+=((+next[11]||0)-gray)*ease(ms(next[12]));
            if (+next[1]) p=next;
          }
        }
        style(el,p,amount,gray,scale);
      }
    }
    return {paint,duration,stop,clear};
  }
  window.PGRSceneFilters={create};
})();
