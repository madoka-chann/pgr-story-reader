(() => {
  let active = null;
  function element(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function control(text, action) {
    const button = element('button', 'performance-control', text);
    button.type = 'button';
    button.onclick = action;
    return button;
  }
  function attach(run, el, path) {
    if (window.ReaderMediaParity) {
      const detach = window.ReaderMediaParity.attach(el, run.ctx.book, path, () => {
        if (el.tagName === 'IMG') el.alt = '此张分镜图片暂时无法显示';
        run.ctx.onAudioState?.();
      });
      run.resources.set(el, detach);
    } else {
      el.src = path;
      run.resources.set(el, null);
    }
  }
  function release(run, el) {
    if (!el) return;
    run.resources.get(el)?.();
    run.resources.delete(el);
    if (el instanceof HTMLMediaElement) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
  }
  function finish(run, inform = true) {
    clearTimeout(run.timer);
    const wasPlaying = run.playing;
    run.playing = false;
    run.paused = false;
    for (const el of run.resources.keys()) release(run, el);
    run.music = run.video = null;
    run.overlay.hidden = true;
    run.overlay.replaceChildren();
    run.controls.hidden = false;
    if (wasPlaying && inform) run.ctx.onFinish?.();
  }
  function stop() {
    if (!active) return;
    finish(active, false);
    active.root.remove();
    active = null;
  }
  function settings(run) {
    return run.ctx.getAudio?.() || {music:run.ctx.soundEnabled, effects:run.ctx.soundEnabled, volume:run.ctx.volume ?? .35};
  }
  function playMedia(el) {
    if (el.paused && !el.ended) el.play().catch(() => {});
  }
  function syncAudio(run = active) {
    if (!run?.playing) return;
    const {music, effects, volume} = settings(run);
    if (run.scene.bgm && music && !run.silent && !run.paused && !run.music) {
      const track = run.music = new Audio();
      track.loop = true;
      for (const event of ['playing','pause','error']) track.addEventListener(event, () => {
        if (track === run.music && run.playing) run.ctx.onAudioState?.();
      });
      track.addEventListener('canplay', () => {
        if (track === run.music && run.playing && !run.paused && !run.silent && settings(run).music) playMedia(track);
      });
      attach(run, track, run.scene.bgm);
    }
    if (run.music) {
      run.music.volume = volume;
      if (music && !run.silent && !run.paused) playMedia(run.music);
      else run.music.pause();
    }
    for (const el of run.resources.keys()) {
      if (el === run.music || el === run.video || !(el instanceof HTMLAudioElement)) continue;
      el.volume = volume;
      if (!effects || run.silent) release(run, el);
      else if (run.paused) el.pause();
      else playMedia(el);
    }
    if (run.video) {
      run.video.volume = volume;
      run.video.muted = run.silent || !effects;
      if (run.paused) run.video.pause();
      else playMedia(run.video);
    }
    run.ctx.onAudioState?.();
  }
  function audioState() {
    const run = active;
    if (!run?.playing) return null;
    return {playing:!!run.music && !run.music.paused, error:!!run.music?.error, hasMusic:!!run.scene.bgm, performance:true, silent:run.silent, paused:run.paused};
  }
  function schedule(run) {
    run.deadline = performance.now() + run.remaining;
    run.timer = setTimeout(() => frame(run, run.index + 1), run.remaining);
  }
  function pause() {
    const run = active;
    if (!run?.playing || run.paused) return;
    clearTimeout(run.timer);
    run.remaining = Math.max(0, run.deadline - performance.now());
    run.paused = true;
    for (const animation of run.overlay.getAnimations({subtree:true})) animation.pause();
    run.resume.hidden = false;
    syncAudio(run);
  }
  function frame(run, index) {
    if (run !== active || !run.playing) return;
    if (index >= run.frames.length) { finish(run); return; }
    run.index = index;
    const f = run.frames[index];
    for (const img of run.overlay.querySelectorAll('img')) release(run, img);
    release(run, run.video);
    run.video = null;
    if ('bgm' in f && f.bgm !== run.scene.bgm) {
      release(run, run.music);
      run.music = null;
    }
    run.overlay.replaceChildren();
    run.overlay.className = 'performance-overlay effect-' + (f.transition || 'cut');
    run.overlay.style.setProperty('--frame-duration', f.durationMs + 'ms');
    for (const name of ['image','portrait','illustration','video','bgm']) {
      if (name in f) run.scene[name] = f[name];
    }
    for (const name of ['image','portrait','illustration']) {
      if (!run.scene[name]) continue;
      const img = element('img', 'performance-image layer-' + name);
      img.alt = f.caption?.[run.ctx.lang] || ('分镜 ' + (index + 1));
      attach(run, img, run.scene[name]);
      run.overlay.append(img);
    }
    if (run.scene.video) {
      const video = run.video = element('video','performance-image');
      video.playsInline = true;
      video.muted = run.silent || !settings(run).effects;
      attach(run, video, run.scene.video);
      run.overlay.append(video);
    }
    if (f.sound && !run.silent && settings(run).effects) {
      const effect = new Audio();
      effect.addEventListener('ended', () => release(run, effect), {once:true});
      effect.addEventListener('canplay', () => {
        if (run.resources.has(effect) && run.playing && !run.paused && !run.silent && settings(run).effects) playMedia(effect);
      });
      attach(run, effect, f.sound);
    }
    syncAudio(run);
    const captions = typeof f.caption === 'string' ? [f.caption] : [f.caption?.[run.ctx.lang], f.caption?.[run.ctx.secondLang]].filter(Boolean);
    if (captions.length) run.overlay.append(element('div','performance-caption',captions.join('\n')));
    const bar = element('div','performance-bar');
    run.resume = control('继续演出', () => {
      run.paused = false;
      for (const animation of run.overlay.getAnimations({subtree:true})) {
        if (animation.playState === 'paused') animation.play();
      }
      run.resume.hidden = true;
      syncAudio(run);
      schedule(run);
    });
    run.resume.hidden = true;
    bar.append(element('span','performance-counter',(index + 1) + ' / ' + run.frames.length),run.resume,control('跳过演出', () => finish(run)));
    run.overlay.append(bar);
    run.remaining = f.durationMs;
    schedule(run);
  }
  function play(run, mode) {
    finish(run, false);
    run.playing = true;
    run.silent = mode === 'silent';
    run.scene = {};
    run.controls.hidden = true;
    run.overlay.hidden = false;
    run.ctx.onStart?.();
    if (mode === 'sound') run.ctx.onEnableSound?.();
    frame(run, 0);
  }
  function mount(host, ctx) {
    if (!host || !ctx?.line?.performance?.frames?.length) { stop(); return; }
    if (active && active.ctx.line === ctx.line && active.ctx.book === ctx.book) {
      active.ctx = ctx;
      active.watchButton.hidden = ctx.showWatchButton === false;
      if (active.root.parentElement !== host) host.append(active.root);
      if (ctx.requested && !active.playing) play(active);
      return;
    }
    stop();
    const root = element('div','performance'), controls = element('div','performance-controls'), overlay = element('div','performance-overlay');
    overlay.hidden = true;
    root.append(controls, overlay);
    host.append(root);
    const run = active = {ctx, root, controls, overlay, frames:ctx.line.performance.frames, resources:new Map(), playing:false};
    run.watchButton = control('观看演出', () => play(run));
    run.watchButton.hidden = ctx.showWatchButton === false;
    controls.append(run.watchButton,control('有声重播', () => play(run,'sound')),control('静音重播', () => play(run,'silent')));
    if (ctx.requested || ctx.automatic && ctx.line.performance.auto) queueMicrotask(() => {
      if (active === run && !run.playing && !document.querySelector('pgr-dialog[open],dialog[open]')) play(run);
    });
  }
  window.ReaderPerformance = {mount, stop, pause, syncAudio, audioState};
})();
