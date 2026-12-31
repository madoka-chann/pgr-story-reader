(() => {
  'use strict';
  const base = new URL('game-directory-art/chapter-spine/',document.currentScript.src);
  const data = () => window.PGRChapterSpineData;
  const movieUrl = key => new URL(key+'.webm',base).href;
  function video(key,cls) {
    const v = document.createElement('video');
    v.className = cls;
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('aria-hidden','true');
    v.style.pointerEvents = 'none';
    if (key) {v.dataset.spineAnimation = key; v.src = movieUrl(key);}
    return v;
  }
  function release(v) {
    v.onloadeddata = v.onloadedmetadata = v.onended = null;
    v.pause();v.removeAttribute('src');v.load();v.remove();
  }
  // Never replace the source under a visible frame. A cold decoder can leave
  // the map's unrelated prefab artwork exposed for several paints.
  function switcher(layers,scene,beforeSwitch) {
    let active, pending, request;
    let live = scene && window.PGRMapSpineLive?.create(layers,scene,()=>{
      live = null;
      if (request) playVideo(...request);
    },null,beforeSwitch);
    function discard() {
      if (!pending) return;
      const {clip,frame} = pending;
      pending = null;
      if (frame != null) clip.cancelVideoFrameCallback(frame);
      clip.onerror = null;
      release(clip);
    }
    function play(url, dataset, loop = false, onEnd) {
      request = [url,dataset,loop,onEnd];
      if (live) live.play(dataset.animation ?? dataset.spineAnimation.slice('book-'.length),dataset,loop,onEnd);
      else playVideo(...request);
    }
    function playVideo(url, dataset, loop, onEnd) {
      if (pending?.clip.src === url) return;
      discard();
      if (active) {
        active.onended = null;
        // Reversing before the next clip arrives can keep the original loop.
        if (loop && active.src === url && !active.error) return;
      }
      const clip = video(null,'cm-spine');
      const request = pending = {clip};
      Object.assign(clip.dataset,dataset);
      clip.loop = loop;
      function reveal() {
        if (pending !== request) return;
        // The compositor may signal frame 0 before the media element has
        // advanced past HAVE_METADATA. Don't lose that one-shot callback.
        if (clip.readyState < clip.HAVE_CURRENT_DATA) {
          clip.onloadeddata = reveal;
          return;
        }
        pending = null;
        clip.onerror = clip.onloadeddata = null;
        clip.classList.add('cm-ready');
        if (active?.loop && loop && active.readyState >= active.HAVE_CURRENT_DATA) beforeSwitch?.(active);
        if (active) release(active);
        active = clip;
        if (onEnd) clip.onended = onEnd;
      }
      clip.onerror = () => {
        if (pending !== request) return;
        discard();
        // A missing one-shot must not strand the map on its previous loop.
        onEnd?.();
      };
      layers.append(clip);
      clip.src = url;
      if (clip.requestVideoFrameCallback) request.frame = clip.requestVideoFrameCallback(reveal);
      else clip.onloadeddata = reveal;
      // If autoplay is blocked, still present the first decoded image.
      clip.play().catch(reveal);
    }
    return {play, dispose() {
      live?.dispose();
      request = null;
      discard();
      if (active) release(active);
      active = null;
    }};
  }
  function homeLayer(mode,layer,poster) {
    const clip = mode+'-idle';
    if (!data()?.clips[clip] || !/^Main13_Spine_(?:Luna|Luciya)\.webp$/i.test(layer.image)) return poster;
    function fallback() {
      const v = video(clip,'');
      v.poster = poster.src; v.loop = true;
      v.style.objectFit = 'fill';
      v.play().catch(()=>{});
      return v;
    }
    const host = document.createElement('span');
    host.style.pointerEvents = 'none';
    let movie;
    const live = window.PGRMapSpineLive?.create(host,mode,()=>{
      movie = fallback();
      movie.style.width = movie.style.height = '100%';
      host.replaceChildren(movie);
    },()=>poster.remove());
    if (!live) return fallback();
    poster.style.width = poster.style.height = '100%';
    host.prepend(poster);
    live.canvas.style.objectFit = 'fill';
    live.play('idle',{spineAnimation:clip},true);
    // Chapter 13 replaces its entire home plane on mode changes, without a
    // stage-directory mount/dispose pair. Also cancel mid-decode exits.
    const observer = new MutationObserver(()=>{
      if (host.isConnected) return;
      observer.disconnect();
      live.dispose();
      if (movie) release(movie);
    });
    observer.observe(document.body,{childList:true,subtree:true});
    return host;
  }
  function attach({variant,layers,board,scroller,currentStage}) {
    const config = data();
    if (!config || ![2016,1040].includes(variant.id)) return null;
    const players = [];
    let frame = 0;
    function layer(key) {
      const v = video(key,'cm-spine');
      v.onloadeddata = () => v.classList.add('cm-ready');
      v.onerror = () => v.classList.remove('cm-ready');
      layers.append(v);players.push(v);return v;
    }
    let refresh, pages, live;
    if (variant.id === 2016) {
      const book = config.book;
      pages = switcher(layers,'book');
      let last;
      const play = name => {
        if (!name) return;
        const key = 'book-'+name;
        pages.play(movieUrl(key),{spineAnimation:key});
      };
      refresh = () => {
        const index = currentStage()+1;
        if (last === undefined) play(book.enter[book.ends.findIndex(end=>index<=end)]);
        else for (let i=0;i<book.bounds.length;i++) {
          const boundary = book.bounds[i];
          if (last<=boundary && index>boundary) play(book.forward[i]);
          else if (last>boundary && index<=boundary) play(book.back[i]);
        }
        last = index;
      };
    } else {
      const {gold} = config;
      let bg,tree;
      function fallback() {
        live = null;
        bg = layer('gold-bg-Enable');
        tree = layer('gold-tree-Enable');
        bg.onloadedmetadata=tree.onloadedmetadata=()=>refresh();
      }
      live = window.PGRMapSpineLive?.create(layers,'gold',fallback);
      if (live) live.play('Enable',{spineAnimation:'gold-Enable'});
      else fallback();
      // Each channel gets its own stage-to-progress curve in GenStagePosXToProgress.
      const nodes = [...board.querySelectorAll('[data-sd-stage]')];
      const progress = (stages,values) => {
        const anchor = scroller.clientWidth*(Number(scroller.dataset.sdFocus)||.3);
        const maxScroll = Math.max(0,scroller.scrollWidth-scroller.clientWidth);
        // Offline stage selection opens all authored entrances; Unity caps motion at the final open entrance.
        const nodeX = node => parseFloat(node.style.left) - anchor;
        const limit = nodes.at(-1);
        const x = Math.max(0,Math.min(scroller.scrollLeft,limit ? nodeX(limit) : maxScroll));
        const points = [[0,0],...stages.map((slot,i)=>[nodeX(nodes[slot-1]),values[i]/10000]),[maxScroll,1]];
        for (let i=1;i<points.length;i++) {
          const [x1,y1] = points[i], [x0,y0] = points[i-1];
          if (x<=x1) return x1>x0 ? y0+(y1-y0)*Math.max(0,(x-x0)/(x1-x0)) : y1;
        }
        return 1;
      };
      function seek(v,value) {
        if (!(v.duration>0) || !Number.isFinite(value)) return;
        const frames = config.clips[v.dataset.spineAnimation].frames;
        const t = Math.round(Math.max(0,Math.min(1,value))*(frames-1)) / 12;
        if (Math.abs(v.currentTime-t)>.001) v.currentTime=t;
      }
      refresh = () => {
        const background = progress(gold.bgStage,gold.bgProgress);
        const foreground = progress(gold.stage,gold.progress);
        if (live) live.seek(background,foreground);
        else {
          seek(bg,background);
          seek(tree,foreground);
        }
      };
    }
    const onScroll = () => {
      if (!frame) frame=requestAnimationFrame(()=>{frame=0;refresh();});
    };
    scroller.addEventListener('scroll',onScroll,{passive:true});
    const size = new ResizeObserver(onScroll); size.observe(scroller);
    refresh();
    return () => {
      cancelAnimationFrame(frame);size.disconnect();scroller.removeEventListener('scroll',onScroll);
      live?.dispose();
      pages?.dispose();
      players.forEach(release);
    };
  }
  window.PGRChapterSpine = {homeLayer,attach,switcher};
})();
