/* The original UiDrama Wave particle program follows actual dialogue audio playback. */
(() => {
  'use strict';
  const name = 'uidrama-native-voice-wave';
  const idleSource = new URL('fx-particles-art/uidrama-native-voice-idle.png', document.currentScript?.src || document.baseURI).href;
  function start() {
    const dialogue = window.PGRReaderEngine?.dialogue;
    const particles = window.PGRParticleFX;
    const program = particles?.get(name);
    if (!dialogue || !program) return;

    const canvas = document.createElement('canvas');
    canvas.width = 232;
    canvas.height = 84;
    canvas.dataset.nativeVoiceWave = '';
    canvas.setAttribute('aria-hidden', 'true');
    const context = canvas.getContext('2d');
    let raf = 0, mountFrame = 0, lastTime = -1, playbackLine = null, playbackSource = '', ready = false;
    const idle = new Image();

    // The wave is part of the byline row, after the name. Layout keeps it clear of the
    // dialogue (gray-raven.css); nothing has to be measured again when the panel moves.
    function mount() {
      const speech = document.querySelector('.rs-stage-theater .rs-stage-speech');
      const credit = speech?.querySelector('.rs-stage-credit');
      const primary = speech?.querySelector('.rs-stage-primary');
      if (!credit?.getClientRects().length || !primary?.textContent.trim() ||
          dialogue.line?.choices?.length || dialogue.line?.videos?.length) {
        canvas.remove();
        return false;
      }
      if (canvas.parentElement !== credit) {
        const speaker = credit.querySelector('.rs-stage-speaker');
        if (speaker) speaker.after(canvas);
        else credit.prepend(canvas);
      }
      return true;
    }

    function clear() {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    }

    function paintIdle() {
      if (!mount() || !idle.complete || !idle.naturalWidth) return;
      if (canvas.dataset.waveMode !== 'idle') {
        clear();
        // The 116×21 sprite is the actual Wave Image in UiDrama; center it in
        // the same taller surface used for the animated particles.
        context.save();
        context.imageSmoothingEnabled = false;
        context.drawImage(idle, 0, 21, 232, 42);
        context.restore();
        canvas.dataset.waveMode = 'idle';
        delete canvas.dataset.elapsed;
      }
      canvas.dataset.voiceStatus = dialogue.state();
    }

    function frame() {
      raf = 0;
      if (dialogue.state() !== 'playing') return;
      const elapsed = dialogue.request?.audio?.currentTime;
      if (Number.isFinite(elapsed) && (elapsed !== lastTime || canvas.dataset.waveMode !== 'playing') && mount()) {
        clear();
        // The runtime uses a 1920×1080 coordinate system. Crop its centre to the
        // original 116-unit RectTransform with vertical room for the emitters.
        context.setTransform(2, 0, 0, 2, 116 - 1920, 42 - 1080);
        // Start with the first authored emission already present, so the
        // indicator appears on the same frame as the voice and first glyph.
        particles.draw(context, program, elapsed + 0.06, 1920, 1080, {container: canvas});
        canvas.dataset.waveMode = 'playing';
        canvas.dataset.elapsed = String(elapsed);
        lastTime = elapsed;
      }
      raf = requestAnimationFrame(frame);
    }

    function sync() {
      const status = dialogue.state();
      const details = dialogue.inspect();
      if (dialogue.line !== playbackLine || details.source !== playbackSource) {
        playbackLine = dialogue.line;
        playbackSource = details.source;
        lastTime = -1;
        delete canvas.dataset.waveMode;
      }
      canvas.dataset.voiceStatus = status;
      if (status === 'playing' && ready) {
        if (!raf) frame();
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
        paintIdle();
      }
    }

    // Consecutive silent lines do not produce a new audio status notification.
    // Put the icon back when the reader mounts a new dialogue.
    function remount() {
      if (mountFrame) return;
      mountFrame = requestAnimationFrame(() => {
        mountFrame = 0;
        if (dialogue.state() === 'playing' && ready) mount();
        else paintIdle();
      });
    }
    new MutationObserver(remount).observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-reading-line', 'data-mode', 'hidden']
    });
    idle.onload = sync;
    idle.src = idleSource;
    dialogue.subscribe(sync);
    particles.preload(program, undefined, canvas).then(loaded => {
      ready = loaded;
      sync();
    });
    sync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();



