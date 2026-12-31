/* CS00221BA 4–13: cyclic picture sequence with per-slot stop. Use soft
   crossfades, never hard strobing. HG15601BA 219 and RG01106BA 44 show
   507/508 bracketing text or new actors: keep the plate behind both. */
(() => {
  'use strict';
  const relevant = e => [114,507,508].includes(e.type);
  const key = e => e.type===114 ? 'sequence-'+(e.params[1]||1) : 'plate';
  const remove = e => e.type===508 || (e.type===114 && +e.params[2]===1);
  function annotate(lines) {
    const active = new Map();
    for (const line of lines) {
      if (active.size) line.flashBefore = [...active.values()];
      for (const event of line.events || []) {
        if (!relevant(event)) continue;
        if (remove(event)) active.delete(key(event));
        else active.set(key(event), event);
      }
    }
  }

  function create(container, line, timeline, options={}) {
    const events = [...(line.events||[]),...(line.afterEvents||[])];
    if (!line.flashBefore?.length && !events.some(relevant)) return null;
    const still = options.static;
    const clips = [], active = new Map();
    let duration = 0;
    function add(event, at) {
      const slot=key(event), old=active.get(slot);
      if (old) old.until=Math.min(old.until,at);
      active.delete(slot);
      duration=Math.max(duration,at);
      if (remove(event)) return;
      const p=event.params, sequence=event.type===114;
      const paths=sequence ? Object.keys(p).filter(k=>+k>=7).map(k=>p[k]) : [p[1]];
      const files=paths.map(path=>window.PGRActors?.media(path,window.PGRArt,'art/manifest.js')).filter(Boolean);
      if (!files.length) return;
      const layer=document.createElement('div');
      layer.dataset.storyFlash=slot;
      layer.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:'+(sequence?110:15);
      const images=files.map(file=>{
        const img=document.createElement('img');
        img.alt='';img.src=file.src;
        img.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0';
        layer.append(img);
        return img;
      });
      const fade=Math.max(250, +p[4]*1000 || 0);
      const interval=Math.max(500,fade,+p[5]*1000||0);
      const until=sequence && +p[3]>0 ? at+1000*Number(p[3]) : Infinity;
      const clip={at,until,images,layer,fade,interval};
      clips.push(clip);
      active.set(slot,clip);
    }
    for (const e of line.flashBefore||[]) add(e,0);
    for (const {event,at} of timeline(events)) if (relevant(event)) add(event,at);
    if (!clips.length) return null;
    for (const c of clips) if (Number.isFinite(c.until)) duration=Math.max(duration,c.until);
    const loop=!still && clips.some(c=>c.images.length>1 && !Number.isFinite(c.until));
    function paint(ms) {
      const root=container.querySelector('.pgr-scene-layers')||container;
      for (const {at,until,layer,images,interval,fade} of clips) {
        if ((still?duration:ms)<at || (still?duration:ms)>=until) {
          layer.remove();
          continue;
        }
        if (layer.parentNode!==root) root.append(layer);
        const t=still?0:ms-at, current=Math.floor(t/interval)%images.length;
        const mix=Math.max(0,(t%interval-interval+fade)/fade);
        images.forEach((img,i)=>{
          const next=i===(current+1)%images.length;
          img.style.zIndex=i===current?'0':'1';
          img.style.opacity=i===current?'1':next?String(mix):'0';
        });
      }
    }
    function stop(){for (const c of clips) c.layer.remove();}
    return {paint,duration,stop,loop};
  }
  window.PGRStoryFlash={annotate,create};
})();
