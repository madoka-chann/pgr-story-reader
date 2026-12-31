/* The map controller owns the chosen motion, its switch points and sounds.
   This renderer owns one WebGL context and only the current scene's atlases. */
(() => {
  'use strict';
  const dir = new URL('map-spine-live-art/',document.currentScript.src);
  const pending = new Map();
  let index;

  function accept(key,packet) {
    const request = pending.get(key);
    if (request) request.packet = packet;
  }
  function load(key) {
    if (pending.has(key)) return pending.get(key).promise;
    const request = {};
    pending.set(key,request);
    request.promise = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.onload = script.onerror = () => {
        script.remove();
        pending.delete(key);
        if (request.packet) resolve(request.packet);
        else reject(Error('Missing map Spine packet '+key));
      };
      script.src = new URL(key+'.js',dir);
      document.head.append(script);
    });
    return request.promise;
  }
  function binaryBytes(base64) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
    // Uint8Array.from(string, fn) first materializes millions of individual
    // characters for the lighthouse's 4.6 MB binary skeleton.
    const bytes = atob(base64), data = new Uint8Array(bytes.length);
    for (let i=0;i<bytes.length;i++) data[i] = bytes.charCodeAt(i);
    return data;
  }

  function create(host,scene,fallback,ready,beforeSwitch) {
    if (!window.PGRStorySpine?.runtime) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'cm-spine';
    canvas.dataset.mapSpine = scene;
    canvas.setAttribute('aria-hidden','true');
    // Keep a 16:9 drawing buffer. CSS cover/fill must crop the same way as
    // the corresponding full-screen movie, including on a portrait display.
    canvas.width = 1920;
    canvas.height = 1080;
    let gl;
    try { gl = canvas.getContext('webgl2',{alpha:true,antialias:true}); }
    catch { return null; }
    if (!gl) return null;
    host.append(canvas);

    const loaded = new Map();
    let spine, renderer, specs, requested, current, actors, position;
    let closed = false, busy = false, frame = 0, elapsed = 0, duration = 0, lastTime;

    function dispose() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',visibility);
      canvas.removeEventListener('webglcontextlost',fail);
      canvas.remove();
      renderer?.dispose();
      for (const layer of loaded.values()) layer.atlas.dispose();
      loaded.clear();
      actors = renderer = current = requested = null;
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    function fail(error) {
      if (closed) return;
      dispose();
      console.warn('Map Spine '+scene+' using video fallback',error);
      fallback();
    }
    async function decode(spec) {
      const packet = await load(spec.name);
      if (closed) return;
      const atlas = new spine.TextureAtlas(packet.atlas);
      try {
        for (const page of atlas.pages) {
          const image = new Image();
          image.src = 'data:image/png;base64,'+packet.pages[page.name];
          await image.decode();
          if (closed) return;
          page.setTexture(new spine.GLTexture(gl,image,!!page.pma));
        }
        const loader = new spine.AtlasAttachmentLoader(atlas);
        const data = packet.binary
          ? new spine.SkeletonBinary(loader).readSkeletonData(binaryBytes(packet.binary))
          : new spine.SkeletonJson(loader).readSkeletonData(packet.raw);
        loaded.set(spec,{atlas,data});
      } finally {
        if (!loaded.has(spec)) atlas.dispose();
      }
    }

    function draw(delta) {
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      renderer.begin();
      for (const {spec,state,skeleton,entry} of actors) {
        if (spec.channel) {
          // Chapter 40 has two independent curves. Address the original
          // floating-point track, including backwards scroll, without a seek.
          const t = position[spec.channel] * entry.animation.duration;
          entry.trackTime = t;
          canvas.dataset[spec.channel+'Time'] = String(t);
        } else state.update(delta);
        state.apply(skeleton);
        skeleton.update(delta);
        skeleton.updateWorldTransform(spine.Physics.update);
        renderer.drawSkeleton(skeleton);
      }
      renderer.end();
    }
    function tick(now) {
      frame = 0;
      if (!canvas.isConnected) { dispose(); return; }
      try {
        const dt = lastTime == null ? 0 : Math.max(0,(now-lastTime)/1000);
        lastTime = now;
        elapsed += dt;
        draw(dt);
        if (current.loop || elapsed < duration) frame = requestAnimationFrame(tick);
        else current.onEnd?.();
      } catch (error) { fail(error); }
    }
    function visibility() {
      cancelAnimationFrame(frame);
      lastTime = null;
      if (!document.hidden && current && current === requested && !position && (current.loop || elapsed < duration))
        frame = requestAnimationFrame(tick);
    }
    async function select() {
      if (closed || busy || !renderer) return;
      busy = true;
      try {
        while (!closed && requested && requested !== current) {
          const next = requested;
          const visible = specs.filter(spec=>!spec.hidden?.includes(next.name));
          if (current && next.loop && current.loop && beforeSwitch) {
            // WebGL discards the drawing buffer after compositing. Redraw
            // at the same time only when a snapshot is actually needed.
            beforeSwitch(canvas, () => draw(0));
          }
          // A replaced layer's last pixels remain composited until the next
          // successful draw. Decode at most one new atlas at a time.
          for (const [spec,layer] of loaded) if (!visible.includes(spec)) {
            layer.atlas.dispose();
            loaded.delete(spec);
          }
          for (const spec of visible) {
            if (!loaded.has(spec)) await decode(spec);
            if (closed || requested !== next) break;
          }
          if (closed || requested !== next) continue;
          duration = 0;
          actors = visible.map(spec=>{
            const {data} = loaded.get(spec);
            const skeleton = new spine.Skeleton(data);
            [skeleton.x,skeleton.y] = spec.xy;
            [skeleton.scaleX,skeleton.scaleY] = spec.scale;
            const state = new spine.AnimationState(new spine.AnimationStateData(data));
            const motion = data.findAnimation(next.name);
            // 42 also has setup-pose layers without the selected animation.
            const entry = motion && state.setAnimation(0,motion,next.loop);
            if (motion) duration = Math.max(duration,motion.duration);
            return {spec,state,skeleton,entry};
          });
          if (!actors.some(actor=>actor.entry)) throw Error('No map motion '+next.name);
          current = next;
          elapsed = 0;
          draw(0);
          if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Map WebGL draw failed');
          Object.assign(canvas.dataset,next.dataset);
          if (!canvas.classList.contains('cm-ready')) {
            canvas.classList.add('cm-ready');
            ready?.();
          }
          visibility();
        }
      } catch (error) { fail(error); }
      finally { busy = false; }
    }
    async function init() {
      index ??= load('index').catch(error=>{index=null;throw error;});
      const [runtime,scenes] = await Promise.all([window.PGRStorySpine.runtime(),index]);
      if (closed) return;
      spine = runtime;
      specs = scenes[scene];
      renderer = new spine.SceneRenderer(canvas,gl,true);
      renderer.camera.position.set(0,0,0);
      renderer.camera.setViewport(1920,1080);
      gl.viewport(0,0,canvas.width,canvas.height);
      await select();
    }
    canvas.addEventListener('webglcontextlost',fail);
    document.addEventListener('visibilitychange',visibility);
    init().catch(fail);
    return {
      canvas,dispose,
      play(name,dataset,loop=false,onEnd) {
        cancelAnimationFrame(frame);
        requested = {name,dataset,loop,onEnd};
        select();
      },
      seek(bg,tree) {
        position = {bg,tree};
        if (!current) return;
        try { draw(0); } catch (error) { fail(error); }
      }
    };
  }
  window.PGRMapSpineLive = {accept,create};
})();
