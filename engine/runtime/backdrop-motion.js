/* Background transforms (103, 104, 113, 116). Preserve the independent
   translate/scale properties used for shake and named UI animations. */
(() => {
  'use strict';
  const layers = v => [...(v?.backgrounds || []), ...(v?.overlays || [])];
  const fields = {104:'pos', 113:'rotate', 116:'scale'};
  const defaults = {pos:[0,0,0], rotate:[0,0,0], scale:1};
  function sample(track, ms) {
    const t = Math.max(0, Math.min(1, (ms - track.start) / track.length));
    const f = [t, 1-(1-t)**2, t*t, 1-(1-t)**3, t**3][track.ease] ?? t;
    const mix = (a,b) => a + (b-a)*f;
    return Array.isArray(track.to) ? track.to.map((v,i) => mix(track.from[i] || 0,v)) : mix(track.from,track.to);
  }
  function pose(layer, ms) {
    const value = {...defaults, ...layer.motion};
    for (const [field, track] of Object.entries(layer.tracks)) value[field] = sample(track,ms);
    return value;
  }
  // Slot 1 camera positions are absolute. Action 101 supplies the starting
  // pose for 104, not a second translation to add to every frame.
  const camera = l => l.slot===1 && !l.anchor && Array.isArray(l.position) &&
    (l.position.some(Boolean) || l.motion?.pos);
  function create(container,line,timeline,options={}) {
    const steps = options.static ? [] : [...(line.visualSequence || []), ...(line.visualTail || [])];
    const initial = steps.length ? line.visualBefore : line;
    const active = l => l.motion || camera(l);
    if (!layers(initial).some(active) && !steps.some(s => layers(s).some(active))) return null;
    const times = new Map(timeline([...(line.events || []), ...(line.afterEvents || [])]).map(t => [t.id,t.at]));
    let duration = 0;
    const frames = [];
    function snapshot(state, start, event) {
      const current = new Map(), prev = frames.at(-1)?.current;
      const p = event?.params || {}, type = event?.type;
      for (const layer of layers(state)) {
        const old = prev?.get(layer.slot);
        const tracks = old && (old.path === layer.path || layer.z) && layer.motion ? {...old.tracks} : {};
        const field = fields[type];
        if (field && layer.slot === (Number(p[4]) || 1) && layer.motion?.[field] != null &&
            !(type === 113 && layer.slot === 1)) {
          const length = Number(p[2])*1000;
          if (length > 0) {
            const from = old ? pose(old,start)[field] : defaults[field];
            tracks[field] = {start,length,from,to:layer.motion[field],ease:Number(p[5])};
            duration = Math.max(duration,start+length);
          } else delete tracks[field];
        } else if (type === 103 && layer.slot === (Number(p[3]) || 1)) {
          delete tracks.pos;
          delete tracks.scale;
        }
        const main = !!camera(layer);
        const motion = main ? {pos:layer.position,...layer.motion} : layer.motion;
        current.set(layer.slot, {path:layer.path,motion,tracks,main});
      }
      frames.push({start,current});
    }
    snapshot(initial,0);
    for (const step of steps) snapshot(step,times.get(step.event.id) || 0,step.event);

    const saved = new Map();
    let lastTime = 0;
    function paint(ms) {
      lastTime = ms;
      let i = frames.length-1;
      while (i > 0 && frames[i].start > ms) i--;
      const unit = container.clientHeight / 1080;
      if (!unit) return;
      for (const el of saved.keys()) if (!container.contains(el)) saved.delete(el);
      for (const el of container.querySelectorAll('[data-pgr-bg-slot]')) {
        const layer = frames[i].current.get(Number(el.dataset.pgrBgSlot));
        if (!layer?.motion) {
          if (saved.has(el)) Object.assign(el.style,saved.get(el));
          continue;
        }
        if (!saved.has(el)) saved.set(el,{transform:el.style.transform,transformOrigin:el.style.transformOrigin});
        const {pos,rotate,scale,pivot=[.5,.5]} = pose(layer,ms);
        const [x=0,y=0,z=0] = pos, [rx=0,ry=0,rz=0] = rotate;
        // Keep the full-screen CG covering the viewport when it pans.
        // Respect explicitly scaled shots and independently anchored artwork.
        if (layer.main && scale===1 && z<=0 && z>-1920 && !rx && !ry && !rz && container.clientWidth) {
          const zoom = Math.max(1920/(1920+z),1+2*Math.abs(x*unit)/container.clientWidth,1+2*Math.abs(y)/1080);
          el.style.transformOrigin = 'center';
          el.style.transform = 'translate3d('+x*unit+'px,'+(-y*unit)+'px,0) scale('+zoom+')';
          continue;
        }
        const base = layer.main ? '' : saved.get(el).transform;
        // Unity's positive y points up and positive z points away. The
        // projection distance approximates one reference canvas width.
        const depth = z || rx || ry ? 'perspective('+1920*unit+'px)' : '';
        el.style.transformOrigin = pivot[0]*100+'% '+(1-pivot[1])*100+'%';
        el.style.transform = [
          base === 'none' ? '' : base, depth,
          'translate3d('+x*unit+'px,'+(-y*unit)+'px,'+(-z*unit)+'px)',
          'rotateY('+(-ry)+'deg) rotateX('+rx+'deg) rotateZ('+(-rz)+'deg)',
          'scale('+scale+')'
        ].join(' ').trim();
      }
    }
    // Actors rebuilds the actual image nodes on a viewport resize, including
    // after the stage clock has stopped on a still frame.
    const resize = new ResizeObserver(() => paint(lastTime));
    resize.observe(container);
    function stop() {
      resize.disconnect();
      for (const [el,style] of saved) Object.assign(el.style,style);
      saved.clear();
    }
    return {paint, duration, stop};
  }
  window.PGRBackdropMotion = {create};
})();
