(() => {
  'use strict';
  const {ui,opening,emitters,chapterEffects,theme}=/*PROGRAM*/{};
  const assetBase=new URL('performance-assets/',document.currentScript?.src||document.baseURI);
  const runs=new Map(),images=new Map();
  // How fast story time runs, set while the story plays by itself. Everything the scene clock drives follows,
  // and the dialogue keeps its pitch. Music, films and sound effects stay at their own speed.
  let rate=1;
  function paced(audio){
    audio.preservesPitch=audio.webkitPreservesPitch=true;
    // A new source falls back to the default rate.
    audio.defaultPlaybackRate=audio.playbackRate=rate;
  }
  const bounded=(n,l=0,h=1)=>Math.min(h,Math.max(l,n));
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const fields=v=>v==null||v===''?[]:String(v).split('|');
  const fades=new Set(['AniZhuanchangBegin','AniZhuanchangEnd','UiMaskEnable','UiMaskDisable']);
  const solids=new Set(['fxuistorywhitenew','fxuizhuanchangbeginhei','fxuizhuanchangbaiend','fxuizhuanchangbaibegin']);
  function image(file) {
    if(!images.has(file)){const el=new Image();el.src=new URL(file,assetBase).href;images.set(file,el);}
    return images.get(file);
  }
  // BEGIN READER CORE
  // Generated from work/frontend/src/reader by build-reader.cjs.
  const movieActions = {
      101: 'background', 102: 'title', 103: 'cameraPose', 104: 'cameraMove', 105: 'spine', 106: 'spinePlay',
      107: 'location', 108: 'locationEnd', 109: 'text', 110: 'textEnd', 111: 'material', 112: 'captionMove', 114: 'flashSequence', 113: 'rotate',
      115: 'shake', 116: 'zoom', 201: 'actor', 202: 'exit', 203: 'move', 204: 'face', 205: 'opacity',
      206: 'scale', 211: 'spineActor', 212: 'spineExit', 213: 'spineMove', 214: 'expression', 215: 'actorClip',
      216: 'body', 217: 'spineExpression', 218: 'item', 219: 'moveItem', 220: 'hideItem', 221: 'spineAlpha',
      301: 'dialog', 302: 'choice', 303: 'branch', 304: 'narration', 305: 'resume', 306: 'mask',
      307: 'center', 308: 'autoBranch', 309: 'review', 310: 'paragraph', 311: 'captionOffset', 312: 'resetCaptionOffset', 401: 'sound', 402: 'stopSound',
      403: 'voice', 501: 'effect', 502: 'animation', 503: 'video', 504: 'grayscale', 505: 'unload',
      506: 'prefab', 507: 'plate', 508: 'hidePlate', 509: 'insert', 510: 'hideInsert', 511: 'moveEffect', 512: 'video',
      513: 'filter', 601: 'credits', 701: 'stage', 702: 'camera', 703: 'cut', 704: 'position',
      707: 'motion', 708: 'stageDialog', 711: 'stageVoice', 712: 'blend', 713: 'stageBackground', 230: 'actorChange', 231: 'musicVolume'
  };
  const revealTargets = new Set([101, 102, 105, 106, 107, 109, 111, 211, 212, 301, 302, 304, 307, 310, 601, 708]);
  const motionSeconds = { 104: 2, 112: 2, 113: 2, 116: 2, 203: 2, 205: 5, 206: 3, 213: 2, 218: 6, 219: 2, 220: 2, 221: 4, 230: 2, 504: 8, 511: 2 };
  function positiveMs(value) {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
  }
  function decodeAction(event, duration) {
      const { type, params } = event;
      const clip = type === 502 ? params?.[1] : undefined;
      const block = event.isBlock === 1 || event.isBlock === true;
      const loop = !!clip && /Loop$/.test(clip);
      const parallel = !!clip && (!!event.stage?.parallel || /^(?:Dialog|PanelActor\d+|RImgBg\d+)(?:Shake\d*|BlowUp|Narrow)$/.test(clip));
      const seconds = positiveMs(params?.[motionSeconds[type]]);
      const motion = clip ? (loop ? 0 : duration(clip)) : seconds * 1000;
      return { kind: movieActions[type] ?? 'raw', clip, loop, block, motion,
          wait: block || (clip && !parallel) ? motion : 0 };
  }
  function makeTimeline(duration) {
      return function schedule(events) {
          let cursor = 0;
          return events.map((event, order) => {
              const action = decodeAction(event, duration);
              const begin = cursor;
              const intro = duration(event.beginAnim);
              const delay = positiveMs(event.beginDelay);
              const lead = intro + delay;
              // Never advance through an explicit delay or move a swap ahead of a black-out.
              const land = intro && revealTargets.has(event.type) && !action.block &&
                  event.beginAnim !== 'AniZhuanchangBegin' ? delay : lead;
              const at = begin + land;
              const endStart = Math.max(begin + lead, at + action.wait);
              const end = endStart + duration(event.endAnim) + positiveMs(event.endDelay);
              cursor = end;
              return { event, id: event.id, order, action, begin, lead, land, at, endStart, end, span: end - begin,
                  visualEnd: Math.max(end, at + action.motion) };
          });
      };
  }
  function lineSchedule(schedule) {
      const cache = new WeakMap();
      return (line) => {
          const prior = cache.get(line);
          if (prior && prior.events === line.events && prior.tail === line.afterEvents)
              return prior.rows;
          const rows = schedule([...(line.events || []), ...(line.afterEvents || [])]);
          cache.set(line, { events: line.events, tail: line.afterEvents, rows });
          return rows;
      };
  }
  function indexLoops(lines) {
      const active = new Set();
      for (const line of lines) {
          if (active.size)
              line.loopBefore = [...active];
          else
              delete line.loopBefore;
          for (const e of line.events || []) {
              for (const name of [e.beginAnim, e.type === 502 ? e.params?.[1] : undefined, e.endAnim]) {
                  if (!name)
                      continue;
                  if (/Shake\d*Loop$/.test(name))
                      active.add(name);
                  if (/Shake\d*(?:Loop)?Disable$/.test(name))
                      active.delete(name.replace(/(?:Loop)?Disable$/, 'Loop'));
              }
              if (e.type === 505 && e.params?.[1])
                  active.delete(e.params[1]);
          }
      }
  }
  function stageTransition(sameScope, step, previous, index, requested, changed) {
      const backward = step && sameScope && index === previous - 1;
      const moving = requested || changed;
      const seek = !requested && !backward && previous >= 0 && index !== previous + 1 && index !== previous;
      return { moving, seek, carry: sameScope && !backward && !seek && moving && !requested };
  }
  // Where the visible speakers stand. Narration, off-stage voices and the
  // dialogue avatar (slot 18) have no place on stage and stay centred.
  function speakerX(line, position = cast => num(cast.x)) {
      if (!line.speaker || line.speaker === '旁白')
          return 0;
      const places = (line.cast || []).filter(c => num(c.alpha, 1) > 0 && !c.hidden && (c.spine || num(c.slot) !== 18) &&
          line.talkingSlots?.includes(num(c.slot) + (c.spine ? 100 : 0))).map(position);
      return places.length ? places.reduce((sum, x) => sum + x, 0) / places.length : 0;
  }
  class MovieDialogue {
      line;
      scope = '';
      at = 0;
      until = Infinity;
      elapsed = -1;
      frozen = false;
      source;
      selectionPending = false;
      loader;
      gain = 1;
      request;
      originalPreloads = new Map();
      status = 'silent';
      listeners = new Set();
      watchdog;
      wake;
      fallbackStart;
      still = false;
      output;
      x = 0;
      subscribe = (notify) => {
          this.listeners.add(notify);
          return () => { this.listeners.delete(notify); };
      };
      state = () => this.status;
      publish(value) {
          if (this.status === value)
              return;
          this.status = value;
          for (const notify of this.listeners)
              notify();
          window.PGRTypewriter?.voiceStateChanged?.(this.line);
      }
      inspect() {
          return { line: this.line?.id, at: this.at, until: Number.isFinite(this.until) ? this.until : null,
              elapsed: this.elapsed, source: this.source, status: this.status, held: this.frozen, static: this.still,
              preloaded: this.request?.preloaded || false, preloadCount: this.originalPreloads.size,
              selectionPending: this.selectionPending };
      }
      prepareOriginal(lines, index) {
          const keep = new Set();
          if (lines?.[index] && !lines[index].choices?.length && !lines[index].videos?.length) {
              for (let i = index + 1; i < lines.length && i <= index + 8 && keep.size < 3; i++) {
                  const line = lines[i];
                  if (line.choices?.length || line.videos?.length || line.video)
                      break;
                  if (line.voice)
                      keep.add(new URL(line.voice, document.baseURI).href);
              }
          }
          for (const [url, audio] of this.originalPreloads) {
              if (keep.has(url)) continue;
              this.originalPreloads.delete(url);
              audio.onerror = null;
              audio.removeAttribute('src');
              audio.load();
              PGRSoundPrompt.giveBack(audio);
          }
          for (const url of keep) {
              if (this.originalPreloads.has(url) || this.request?.audio.src === url) continue;
              const audio = PGRSoundPrompt.speaker();
              audio.preload = 'auto';
              audio.onerror = () => {
                  if (this.originalPreloads.get(url) === audio)
                      this.originalPreloads.delete(url);
                  audio.onerror = null;
              };
              this.originalPreloads.set(url, audio);
              audio.src = url;
              audio.load();
          }
      }
      takeOriginal(source) {
          const url = new URL(source, document.baseURI).href;
          const audio = this.originalPreloads.get(url);
          if (!audio) return null;
          this.originalPreloads.delete(url);
          audio.onerror = null;
          // Fetched before the reader first tapped: an iPhone would refuse to play it, and an opened one is at hand.
          return PGRSoundPrompt.canSpeak(audio) ? audio : null;
      }
      enter(line, rows, scope) {
          if (this.line === line && this.scope === scope)
              return;
          this.leave();
          this.line = line;
          this.scope = scope;
          this.selectionPending = true;
          this.x = speakerX(line);
          const id = Number((line.sourceId || line.id)?.slice(1));
          const cue = rows.find(r => r.id === id);
          this.at = cue?.at ?? 0;
          // A stop preceding the line may belong to a previous occurrence of this cue.
          if (cue && line.voiceCueId) {
              const key = String(line.voiceCueId);
              this.until = rows.find(r => r.order > cue.order && r.event.type === 402 &&
                  (String(r.event.params?.[2]) === key || String(r.event.params?.[1]) === key))?.at ?? Infinity;
          }
      }
      owns(line) { return this.line === line; }
      leave() {
          this.freezeTimer();
          this.line = undefined;
          this.scope = '';
          this.source = undefined;
          this.selectionPending = false;
          this.loader = undefined;
          this.at = 0;
          this.until = Infinity;
          this.elapsed = -1;
          this.frozen = this.still = false;
          this.finish('silent');
      }
      volume(n) {
          this.gain = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
          if (this.request)
              PGRSoundPrompt.setVolume(this.request.audio, this.gain);
      }
      // Reader option: the voice comes from the speaker's side of the stage.
      // Without an output no audio graph exists and the element plays directly.
      stereo(output) {
          if (this.output)
              this.output.onchange = undefined;
          this.output = output;
          if (output)
              output.onchange = () => this.route();
          this.route();
      }
      aim(line, x) {
          if (!this.owns(line))
              return;
          this.x = x;
          this.request?.seat?.move(x, this.status === 'playing');
      }
      route() {
          const req = this.request;
          if (!req?.url)
              return;
          const ready = !!this.output?.ready();
          if (ready && !req.seat)
              req.seat = this.output.attach(req.audio, this.x);
          else if (!ready && req.seat)
              this.unroute(req);
      }
      // A captured element can never play directly again. Continue the same
      // recording from the same moment in a plain one.
      unroute(req) {
          const running = !req.audio.paused, at = req.audio.currentTime;
          req.attempt++;
          this.discard(req);
          this.adopt(req, PGRSoundPrompt.speaker());
          req.audio.src = req.url;
          req.audio.currentTime = at;
          if (running) {
              this.publish('loading');
              this.advance();
          }
      }
      adopt(req, audio) {
          req.audio = audio;
          audio.preload = 'auto';
          PGRSoundPrompt.setVolume(audio, this.gain);
          paced(audio);
          audio.onended = () => { if (this.request === req && audio.ended)
              this.finish('ended'); };
          audio.onerror = () => { if (this.request === req && audio.error)
              this.finish('error'); };
      }
      discard(req) {
          const audio = req.audio, privateSeat = !!req.seat && !req.seat.shared;
          req.seat?.leave();
          req.seat = undefined;
          audio.onended = audio.onerror = null;
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
          if (!privateSeat)
              PGRSoundPrompt.giveBack(audio);
      }
      select(line, source, loader) {
          if (!this.owns(line))
              return;
          this.selectionPending = false;
          this.source = source;
          this.loader = loader;
          this.start();
      }
      defer(line) {
          if (!this.owns(line)) return;
          this.selectionPending = true;
          this.publish('waiting');
      }
      retry = () => {
          if (this.status === 'blocked' || this.status === 'error')
              this.start();
      };
      start() {
          this.release();
          if (!this.line || !this.source) {
              this.publish('silent');
              return;
          }
          if (this.elapsed >= this.until) {
              this.publish('ended');
              return;
          }
          const prepared = this.source === 'original' && this.line.voice ? this.takeOriginal(this.line.voice) : null;
          const audio = prepared || PGRSoundPrompt.speaker(), controller = new AbortController();
          const req = { audio, controller, attempt: 0, preloaded: !!prepared };
          this.request = req;
          this.publish(this.frozen ? 'paused' : 'loading');
          this.adopt(req, audio);
          const ready = (url) => {
              if (this.request !== req)
                  return;
              req.url = typeof url === 'string' ? url : URL.createObjectURL(url);
              if (!prepared || typeof url !== 'string')
                  audio.src = req.url;
              this.advance();
          };
          if (this.source === 'original' && this.line.voice)
              ready(this.line.voice);
          else if (this.source === 'voice' && this.loader) {
              this.watch(req);
              void this.loader(controller.signal).then(ready).catch(() => {
                  if (this.request === req)
                      this.finish('error');
              });
          }
          else
              this.finish('error');
      }
      // Only real playback samples may start a clip. A preload's zero-frame, a
      // resize, or a still-frame paint at the end of a line must not start one.
      sample(line, ms) {
          if (!this.owns(line) || this.frozen || this.still)
              return;
          this.elapsed = ms;
          if (this.request && (ms >= this.until || this.status === 'waiting' && ms >= this.at))
              this.advance();
      }
      advance() {
          const req = this.request;
          if (!req)
              return;
          window.clearTimeout(this.watchdog);
          if (this.elapsed >= this.until) {
              this.finish('ended');
              return;
          }
          if (this.frozen) {
              this.publish('paused');
              return;
          }
          if (!req.url) {
              this.publish('loading');
              this.watch(req);
              return;
          }
          if (this.elapsed < this.at) {
              this.publish('waiting');
              return;
          }
          if (this.status === 'playing')
              return;
          PGRSoundPrompt.ready(req.audio);
          this.route();
          const attempt = ++req.attempt;
          this.publish('loading');
          this.watch(req);
          void req.audio.play().then(() => {
              if (this.request !== req || attempt !== req.attempt)
                  return;
              if (req.audio.ended)
                  this.finish('ended');
              else
                  this.publish('playing');
          }).catch(error => {
              if (this.request !== req || attempt !== req.attempt)
                  return;
              this.finish(error?.name === 'NotAllowedError' ? 'blocked' : 'error');
          });
      }
      hold(on) {
          if (this.frozen === on)
              return;
          this.frozen = on;
          const req = this.request;
          if (on) {
              this.freezeTimer();
              window.clearTimeout(this.watchdog);
              if (req) {
                  req.attempt++;
                  req.audio.pause();
                  if (req.audio.ended)
                      this.finish('ended');
                  else
                      this.publish('paused');
              }
          }
          else {
              if (this.still)
                  this.armTimer();
              this.advance();
          }
      }
      // The still-frame timer is measured with the old rate, then set again with the new one.
      repace(change) {
          const timed = this.fallbackStart !== undefined;
          if (timed)
              this.freezeTimer();
          change();
          if (this.request)
              paced(this.request.audio);
          if (timed)
              this.armTimer();
      }
      // With motion disabled or on a jump there is no live MovieClock. Keep the
      // original lead-in and explicit stop with one pausable timeout, never a RAF.
      fallback(line) {
          if (!this.owns(line) || this.still)
              return;
          this.still = true;
          this.elapsed = Math.max(0, this.elapsed);
          this.armTimer();
          this.advance();
      }
      freezeTimer() {
          window.clearTimeout(this.wake);
          if (this.fallbackStart !== undefined) {
              this.elapsed = Math.max(this.elapsed, (performance.now() - this.fallbackStart) * rate);
              this.fallbackStart = undefined;
          }
      }
      armTimer() {
          if (this.frozen)
              return;
          const next = this.elapsed < this.at ? this.at : this.until;
          if (!Number.isFinite(next) || next <= this.elapsed)
              return;
          this.fallbackStart = performance.now() - this.elapsed / rate;
          this.wake = window.setTimeout(() => {
              this.freezeTimer();
              this.armTimer();
              this.advance();
          }, Math.ceil((next - this.elapsed) / rate));
      }
      watch(req) {
          if (this.frozen)
              return;
          const position = req.audio.currentTime;
          this.watchdog = window.setTimeout(() => {
              if (this.request !== req || this.frozen)
                  return;
              if (req.audio.currentTime > position)
                  this.watch(req);
              else
                  this.finish('error');
          }, 14000);
      }
      release() {
          window.clearTimeout(this.watchdog);
          const req = this.request;
          if (!req)
              return;
          this.request = undefined;
          req.controller.abort();
          this.discard(req);
          if (req.url?.startsWith('blob:'))
              URL.revokeObjectURL(req.url);
      }
      finish(status) {
          this.release();
          this.publish(status);
      }
  }
  const screenCaptures = new Set(['fxuistorysuipingtongyong', 'fxuistorysuipingciyuanzhanv350', 'fxuimoviecai', 'fxuimoviecai01', 'fxuimoviecai02']);
  function effectNumber(value, fallback = 0) {
      const n = Number(value);
      return Number.isFinite(n) ? n : fallback;
  }
  function effectName(path) {
      return (path || '').split('/').pop().replace(/\.prefab$/i, '').toLowerCase();
  }
  function effectCommand(event) {
      const p = event.params || {};
      if (event.type === 111) {
          const preset = effectName(p[2]), start = String(p[1]) === '1';
          if (start && !preset)
              return null;
          const mode = screenCaptures.has(preset) ? 'scene' : 'background';
          return { key: event.imageSlot!=null?'@image/'+event.imageSlot:'@bg/'+mode,preset,start,mode,slot:0,imageSlot:event.imageSlot,layer:mode==='scene'?3:1 };
      }
      if (event.type !== 501 && event.type !== 505)
          return null;
      const start = event.type === 501, path = p[start ? 1 : 2] || '', raw = effectNumber(p[start ? 3 : 4]);
      if (!path && (start || !p[5]))
          return null;
      const slot = raw >= 1 && raw <= 21 ? raw : 0;
      return { key: String(p[5] || path + (slot || '')), start, preset: effectName(path), slot,
          bodySlot: effectNumber(p[4]), layer: effectNumber(p[2], 3) };
  }
  function moveTarget(p, from) {
      const xy = p[3]?.split('|') ?? [];
      return [effectNumber(xy[0], from[0]), effectNumber(xy[1], from[1]), from[2] + effectNumber(p[4])];
  }
  function indexEffects(lines) {
      const active = new Map(), instances = new Map();
      for (const line of lines) {
          delete line.fxBindings;
          line.fxBefore = [...active.values()];
          for (const event of line.events || []) {
              const command = effectCommand(event);
              if (command && event.type === 501) {
                  const prior = instances.get(command.key)?.fxBinding?.preset===command.preset ? instances.get(command.key) : null;
                  const fxBinding = prior?.fxBinding ?
                      { ...prior.fxBinding, bodySlot: command.bodySlot || prior.fxBinding.bodySlot } : command;
                  const bound = { ...event, fxBinding, fxPose: prior?.fxPose };
                  line.fxBindings ??= new Map();
                  line.fxBindings.set(event.id, bound);
                  instances.set(command.key, bound);
                  active.set(command.key, bound);
              }
              else if (command) {
                  if (command.start)
                      active.set(command.key, event);
                  else {active.delete(command.key);instances.delete(command.key);}
              }
              else if (event.type === 511) {
                  const key = String(event.params[1]), current = instances.get(key);
                  if (!current)
                      continue;
                  const moved = { ...current, fxPose: moveTarget(event.params, current.fxPose || [0, 0, 0]) };
                  instances.set(key, moved);
                  if (active.has(key))
                      active.set(key, moved);
              }
          }
          line.fxState = [...active.values()];
      }
  }
  function poseAt(item, time) {
      let pose = item.initialPose;
      for (const m of item.moves) {
          if (time < m.at)
              break;
          let t = m.ms ? Math.min(1, Math.max(0, (time - m.at) / m.ms)) : 1;
          t = m.curve === 1 ? 1 - (1 - t) ** 2 : m.curve === 2 ? t * t : m.curve === 3 ? 1 - (1 - t) ** 3 : m.curve === 4 ? t ** 3 : t;
          const mix = (j) => m.from[j] + (m.to[j] - m.from[j]) * t;
          pose = [mix(0), mix(1), mix(2)];
      }
      return pose;
  }
  const movieMiB = 1024 * 1024;
  class MovieResources {
      cache = new Map();
      bytes = 0;
      pending = new Map();
      queue = [];
      keep = new Set();
      warmed = new Set();
      cancel;
      route = [];
      generation = 0;
      hits = 0;
      loads = 0;
      failed = 0;
      evictions = 0;
      maxBytes = 96 * movieMiB;
      maxEntries = 48;
      concurrency = 2;
      remove(key) {
          const old = this.cache.get(key);
          if (!old)
              return;
          this.cache.delete(key);
          this.bytes -= old.bytes;
      }
      // Transfer the actual decoded image to the scene, then relinquish ownership.
      // Never retain a mounted DOM subtree or recycle its listeners or CSS.
      take(src) {
          const entry = this.cache.get(src);
          if (!entry?.ready)
              return;
          this.remove(src);
          this.hits++;
          return entry.image;
      }
      async load(job) {
          const key = job.asset.src;
          const old = this.cache.get(key);
          if (old && (!job.decode || old.decode))
              return;
          const image = old?.image ?? new Image();
          const entry = { ...job, image, ready: false };
          this.remove(key);
          this.cache.set(key, entry);
          this.bytes += job.bytes;
          try {
              if (!old) {
                  image.decoding = 'async';
                  image.fetchPriority = 'low';
                  this.loads++;
                  await new Promise((resolve, reject) => {
                      image.onload = () => resolve();
                      image.onerror = () => reject(Error('image preload'));
                      image.src = key;
                  });
                  image.onload = image.onerror = null;
              }
              if (this.cache.get(key) !== entry)
                  return;
              if (job.decode && typeof image.decode === 'function')
                  await image.decode();
              if (this.cache.get(key) !== entry)
                  return;
              const actual = image.naturalWidth * image.naturalHeight * 4;
              if (!actual || this.bytes - entry.bytes + actual > this.maxBytes) {
                  this.remove(key);
                  return;
              }
              this.bytes += actual - entry.bytes;
              entry.bytes = actual;
              entry.ready = true;
          }
          catch (error) {
              if (this.cache.get(key) === entry)
                  this.remove(key);
              throw error;
          }
      }
      pump() {
          while (this.pending.size < this.concurrency && this.queue.length) {
              const { key, run } = this.queue.shift();
              if (!this.keep.has(key) || this.pending.has(key))
                  continue;
              const epoch = this.generation;
              const job = Promise.resolve().then(() => epoch === this.generation && this.keep.has(key) ? run() : undefined)
                  .catch(() => { if (epoch === this.generation)
                  this.failed++; })
                  .finally(() => {
                  if (this.pending.get(key) !== job)
                      return;
                  this.pending.delete(key);
                  this.pump();
              });
              this.pending.set(key, job);
          }
      }
      plan(lines, index, opts, loader) {
          this.cancel?.();
          this.queue = [];
          this.route = [];
          if (!lines?.[index]) {
              this.clear();
              return;
          }
          const route = [];
          for (let i = index; i < lines.length && i <= index + 15; i++) {
              const line = lines[i];
              route.push(line);
              if (line.choices?.length || line.videos?.length)
                  break;
          }
          this.route = route.map(l => l.id);
          // Do not resolve the manifest or create images on the critical mount path.
          const prepare = () => {
              this.cancel = undefined;
              const jobs = [];
              const keep = new Set(), paths = new Set(), actors = new Set();
              let bytes = 0, count = 0, fx = 0, spines = 0;
              for (const [i, line] of route.entries()) {
                  const decode = i <= 5;
                  const add = (asset) => {
                      if (!asset?.src || keep.has(asset.src))
                          return;
                      const size = asset.w * asset.h * 4;
                      if (!(size > 0) || count >= this.maxEntries || bytes + size > this.maxBytes || (!decode && size > 12 * movieMiB))
                          return;
                      bytes += size;
                      count++;
                      keep.add(asset.src);
                      const job = { asset, bytes: size, decode };
                      jobs.push({ key: asset.src, run: () => this.load(job) });
                  };
                  const media = (path) => {
                      if (path && !paths.has(path)) {
                          paths.add(path);
                          add(loader.media(path));
                      }
                  };
                  const visual = (v) => {
                      if (!v)
                          return;
                      if (opts.background !== false)
                          for (const layer of v.backgrounds || [])
                              media(layer.path);
                      if (opts.art !== false)
                          for (const group of [v.overlays, v.inserts, v.items])
                              for (const layer of group || [])
                                  media(layer.path);
                  };
                  const cast = (list) => {
                      if (opts.portraits === false)
                          return;
                      for (const c of list || []) {
                          const key = c.roleId + '/' + c.faceId;
                          if (c.spine || actors.has(key))
                              continue;
                          actors.add(key);
                          const data = loader.actor(c);
                          add(data?.body);
                          add(data?.face);
                      }
                  };
                  if (decode) {
                      visual(line.visualBefore);
                      cast(line.actorBefore);
                      for (const step of [...line.visualSequence || [], ...line.visualTail || []])
                          visual(step);
                      for (const step of [...line.actorSequence || [], ...line.actorTail || []])
                          cast(step.cast);
                  }
                  visual(line);
                  cast(line.cast);
                  if (opts.background !== false && !line.backgrounds?.length)
                      media(line.sceneImage);
                  if (!decode || opts.sceneEffects === false)
                      continue;
                  for (const event of [...line.events || [], ...line.afterEvents || []]) {
                      const path = event.type === 105 && event.params?.[1];
                      const preset = effectCommand(event);
                      const isSpine = !!path && opts.background !== false;
                      const key = isSpine ? 'spine:' + path : preset?.start ? 'fx:' + preset.preset : '';
                      if (!key || keep.has(key) || (isSpine ? spines >= 1 : fx >= 4))
                          continue;
                      if (isSpine)
                          spines++;
                      else
                          fx++;
                      keep.add(key);
                      if (this.warmed.has(key))
                          continue;
                      jobs.push({ key, run: async () => {
                              const ok = await (isSpine ? loader.spine(path) : loader.effect(preset.preset));
                              if (this.keep.has(key) && ok !== false)
                                  this.warmed.add(key);
                          } });
                  }
              }
              this.keep = keep;
              for (const key of this.warmed)
                  if (!keep.has(key))
                      this.warmed.delete(key);
              for (const key of this.cache.keys())
                  if (!keep.has(key)) {
                      this.remove(key);
                      this.evictions++;
                  }
              this.queue = jobs;
              this.pump();
          };
          if (typeof requestIdleCallback === 'function') {
              const id = requestIdleCallback(prepare, { timeout: 120 });
              this.cancel = () => cancelIdleCallback(id);
          }
          else {
              const id = setTimeout(prepare, 16);
              this.cancel = () => clearTimeout(id);
          }
      }
      clear() {
          this.cancel?.();
          this.cancel = undefined;
          this.generation++;
          this.keep.clear();
          this.queue = [];
          this.warmed.clear();
          this.cache.clear();
          this.pending.clear();
          this.route = [];
          this.bytes = 0;
      }
      stats() {
          return { bytes: this.bytes, maxBytes: this.maxBytes, entries: this.cache.size, maxEntries: this.maxEntries,
              pending: this.pending.size, queued: this.queue.length, scheduled: !!this.cancel, concurrency: this.concurrency,
              decoded: [...this.cache.values()].filter(e => e.ready && e.decode).length,
              hits: this.hits, loads: this.loads, failed: this.failed, evictions: this.evictions, route: [...this.route] };
      }
  }
  function sampleMovieCurve(samples, t, step = false) {
      if (!samples?.length || samples[0][0] > t)
          return;
      let a = 0, b = samples.length;
      while (a + 1 < b) {
          const m = (a + b) >> 1;
          if (samples[m][0] <= t)
              a = m;
          else
              b = m;
      }
      const k = samples[a], s = t - k[0];
      return step || a === samples.length - 1 ? k[4] : ((k[1] * s + k[2]) * s + k[3]) * s + k[4];
  }
  // CSS transforms carry the camera pose and actor placement. Additive translate
  // and scale tracks can run over those poses without reparenting captured images.
  function movieFrames(ch, sec, scale) {
      const x = ch['m_AnchoredPosition.x'], y = ch['m_AnchoredPosition.y'], zoom = ch['scale.x'];
      const times = new Set([0, sec]);
      for (const keys of [x, y, zoom]) {
          if (!keys)
              continue;
          keys.forEach(([t, a, b, c], index) => {
              if (t < 0 || t >= sec)
                  return;
              times.add(t);
              const next = Math.min(sec, keys[index + 1]?.[0] ?? sec);
              if (a || b) {
                  for (let u = t + 1 / 60; u < next; u += 1 / 60)
                      times.add(u);
              }
              else if (!c && next > t && keys[index + 1]) {
                  // A constant segment followed by a jump must not turn into a pan.
                  times.add(Math.max(t, next - 0.000001));
              }
          });
      }
      return [...times].sort((a, b) => a - b).map(t => {
          const frame = { offset: t / sec };
          if (x || y)
              frame.translate = (sampleMovieCurve(x, t) ?? 0) * scale + 'px ' + (-(sampleMovieCurve(y, t) ?? 0) * scale) + 'px';
          if (zoom)
              frame.scale = String(sampleMovieCurve(zoom, t) ?? 1);
          return frame;
      });
  }
  // Type 115 can shake several actor, background and dialog targets at once.
  // The analytic sampler is shared by live keyframes, seeks and the no-WAAPI
  // fallback. A decaying shake cannot repeat its first cycle indefinitely.
  class MovieShake {
      at;
      targets = new WeakMap();
      offset;
      decay;
      rate;
      repeat;
      frequency;
      constructor(p, at) {
          this.at = at;
          this.offset = (p[1] || '').split('|').map(Number);
          this.decay = (p[5] || '').split('|').map(Number);
          this.rate = Math.max(.001, effectNumber(p[3], .15));
          this.repeat = Math.max(0, effectNumber(p[4]));
          this.frequency = String(p[2]) === '1' ? 2 : 1;
      }
      sample(seconds, scale) {
          const cycle = Math.floor(seconds / this.rate);
          const wave = Math.sin(Math.PI * (seconds / this.rate - cycle) * this.frequency);
          const axis = (j) => {
              const value = this.offset[j] || 0;
              return Math.sign(value) * Math.max(0, Math.abs(value) - Math.max(0, this.decay[j] || 0) * cycle) * wave * scale;
          };
          return { x: axis(0), y: -axis(1) };
      }
      frames(scale) {
          const steps = Math.max(1, this.repeat) * 48;
          const keys = [];
          for (let j = 0; j <= steps; j++) {
              const offset = j / steps;
              const { x, y } = this.sample(this.rate * Math.max(1, this.repeat) * offset, scale);
              keys.push({ offset, translate: x + 'px ' + y + 'px' });
          }
          return keys;
      }
      apply(tracks, el, scale, ms) {
          if (!Number.isInteger(this.repeat) || this.repeat > 32 || (!this.repeat && this.decay.some(v => v > 0)))
              return false;
          let clip = this.targets.get(el);
          if (!clip) {
              clip = { name: 'MovieShake', wave: this, at: this.at, until: Infinity, seconds: this.rate * Math.max(1, this.repeat), loop: !this.repeat };
              this.targets.set(el, clip);
          }
          return tracks.apply(clip, el, {}, scale, ms);
      }
  }
  class MovieTracks {
      active = new Map();
      failed = new WeakSet();
      live = new Set();
      apply(clip, el, ch, scale, ms) {
          if (!clip.seconds || !el.animate || this.failed.has(clip) ||
              !(/Shake(?:2)?(?:Loop)?$/.test(clip.name) || clip.name === 'RImgBgBlowUp'))
              return false;
          let current = this.active.get(clip);
          if (current && (current.target !== el || current.scale !== scale)) {
              current.animation.cancel();
              this.active.delete(clip);
              current = undefined;
          }
          this.live.add(clip);
          if (current)
              return true;
          let animation;
          try {
              animation = el.animate(clip.wave?.frames(scale) ?? movieFrames(ch, clip.seconds, scale), {
                  id: 'pgr-' + clip.name, duration: clip.seconds * 1000, iterations: clip.loop ? Infinity : 1, composite: 'add', easing: 'linear'
              });
              if (animation.effect?.composite !== 'add') {
                  animation.cancel();
                  this.failed.add(clip);
                  return false;
              }
              animation.playbackRate = rate;
              animation.currentTime = Math.max(0, ms - clip.at + (clip.phase ?? 0));
              this.active.set(clip, { animation, target: el, scale });
              return true;
          }
          catch {
              animation?.cancel();
              this.failed.add(clip);
              return false;
          }
      }
      get size() { return this.active.size; }
      repace() {
          for (const { animation } of this.active.values())
              animation.playbackRate = rate;
      }
      finishFrame() {
          for (const [clip, track] of this.active) {
              if (this.live.has(clip))
                  continue;
              track.animation.cancel();
              this.active.delete(clip);
          }
          this.live.clear();
      }
      stop() {
          this.live.clear();
          this.finishFrame();
      }
  }
  // Keep the scene at CSS dimensions. Only reduce the backing store of isolated
  // soft fog layers. Text, masks, captured frames and sharp particle art stay full size.
  function movieSurface(ctx, w, h, px) {
      const canvas = ctx.canvas;
      const ratio = canvas.dataset.quality === 'fog' ? Math.min(px, 640 / w, 360 / h) : px;
      const width = Math.max(1, Math.round(w * ratio)), height = Math.max(1, Math.round(h * ratio));
      if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
      }
      ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
  }
  class MovieClock {
      paint;
      connected;
      detach;
      tracks;
      frame = null;
      at = 0;
      last = 0;
      disposed = false;
      constructor(paint, connected, detach, tracks) {
          this.paint = paint;
          this.connected = connected;
          this.detach = detach;
          this.tracks = tracks;
      }
      get running() { return this.frame !== null; }
      cancel() {
          if (this.frame !== null)
              cancelAnimationFrame(this.frame);
          this.frame = null;
          this.tracks.stop();
      }
      play(duration, forever, from = 0) {
          if (this.disposed)
              return;
          this.cancel();
          this.at = from;
          this.last = performance.now();
          const tick = (now) => {
              if (this.disposed || !this.running)
                  return;
              if (!this.connected()) {
                  this.detach();
                  return;
              }
              // Added up frame by frame, so a new rate never makes the scene jump.
              this.at += (now - this.last) * rate;
              this.last = now;
              const ms = Math.max(0, this.at);
              this.paint(ms);
              if (!this.running)
                  return;
              if (forever || ms < duration + 100)
                  this.frame = requestAnimationFrame(tick);
              else
                  this.frame = null;
          };
          this.frame = requestAnimationFrame(tick);
          this.paint(from);
      }
      seek(ms) {
          if (this.disposed)
              return;
          this.cancel();
          this.paint(positiveMs(ms));
      }
      stop() {
          this.disposed = true;
          this.cancel();
      }
  }
  const movieBases = new WeakMap();
  function movieBase(element, opacity, light = 1) {
      const filter = light < .9999 ? 'brightness(' + light + ')' : '';
      const alpha = String(Math.max(0, Math.min(1, opacity)));
      const old = movieBases.get(element);
      if (old?.opacity === alpha && old.filter === filter)
          return;
      movieBases.set(element, { opacity: alpha, filter });
      element.style.opacity = alpha;
      element.style.filter = filter;
  }
  class MovieCompositor {
      saved = new Map();
      frame = new Map();
      target(element) {
          let value = this.frame.get(element);
          if (!value) {
              value = { x: 0, y: 0 };
              this.frame.set(element, value);
          }
          return value;
      }
      restore(el, original) {
          const live = movieBases.get(el);
          Object.assign(el.style, original, live);
      }
      commit() {
          for (const [el, original] of this.saved) {
              if (this.frame.has(el))
                  continue;
              this.restore(el, original);
              this.saved.delete(el);
          }
          for (const [el, pose] of this.frame) {
              const style = el.style;
              let saved = this.saved.get(el);
              if (!saved) {
                  saved = { translate: style.translate, scale: style.scale, opacity: style.opacity, filter: style.filter };
                  this.saved.set(el, saved);
              }
              const base = movieBases.get(el) ?? saved;
              style.translate = pose.x || pose.y ? pose.x + 'px ' + pose.y + 'px' : saved.translate;
              style.scale = pose.scale === undefined ? saved.scale : String(pose.scale);
              const alpha = pose.absolute || !base.opacity ? 1 : Number(base.opacity);
              style.opacity = pose.opacity === undefined ? base.opacity : String(Math.max(0, Math.min(1, alpha * pose.opacity)));
              const filter = base.filter === 'none' ? '' : base.filter;
              style.filter = pose.gray === undefined ? base.filter :
                  (filter + ' grayscale(' + Math.max(0, Math.min(1, pose.gray)) + ')').trim();
          }
          this.frame.clear();
      }
      stop() {
          for (const [el, original] of this.saved)
              this.restore(el, original);
          this.frame.clear();
          this.saved.clear();
      }
  }
  // Console/test instrumentation only. No HUD, timers or sampling frames are
  // installed on an idle reader. Stats cover the most recent live clock ticks.
  const movieLayerSelectors = {
      background: '[data-pgr-layer="background"]', overlay: '[data-pgr-layer="overlay"],[data-pgr-layer="insert"]',
      actors: '[data-pgr-actor]', expressions: '[data-pgr-face]', items: '[data-pgr-item]',
      spine: '[data-story-spine]', effects: '[data-pgr-performance]', attached: '[data-pgr-performance^="actor-"]',
      dialogue: '.rs-stage-speech'
  };
  class MovieMeter {
      container;
      count = 0;
      previous = 0;
      samples = new Float64Array(120);
      gaps = new Float64Array(120);
      cursor = 0;
      hidden = new Set();
      style;
      scope;
      static sequence = 0;
      constructor(container) {
          this.container = container;
      }
      reset() { this.previous = 0; this.cursor = 0; this.samples.fill(0); this.gaps.fill(0); }
      record(start, running) {
          this.count++;
          if (!running)
              return;
          const slot = this.cursor++ % this.samples.length;
          this.samples[slot] = performance.now() - start;
          this.gaps[slot] = this.previous ? start - this.previous : 0;
          this.previous = start;
      }
      stats() {
          const values = (a) => [...a].filter(v => v > 0).sort((a, b) => a - b);
          const p95 = (a) => a[Math.ceil(.95 * a.length) - 1] ?? 0;
          const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
          const gaps = values(this.gaps), times = values(this.samples);
          return { frames: this.count, samples: times.length, fps: gaps.length ? 1000 / mean(gaps) : null,
              frameP95: p95(gaps), framesOver50: gaps.filter(ms => ms > 50).length, paintMean: mean(times), paintP95: p95(times) };
      }
      layers() {
          const root = this.container.closest('.rs-stage-body') ?? this.container;
          return Object.fromEntries(Object.entries(movieLayerSelectors).map(([key, selector]) => [key, { visible: !this.hidden.has(key), count: root.querySelectorAll(selector).length }]));
      }
      layer(key, on) {
          if (!Object.hasOwn(movieLayerSelectors, key))
              return false;
          if (on)
              this.hidden.delete(key);
          else
              this.hidden.add(key);
          if (!this.hidden.size) {
              this.stop();
              return true;
          }
          if (!this.style) {
              const root = this.container.closest('.rs-stage-body') ?? this.container;
              root.dataset.movieProbe = String(++MovieMeter.sequence);
              this.scope = root;
              this.style = document.createElement('style');
              root.append(this.style);
          }
          const selector = '[data-movie-probe="' + this.scope.dataset.movieProbe + '"]';
          this.style.textContent = Array.from(this.hidden, k => selector + ' :is(' + movieLayerSelectors[k] + '){visibility:hidden!important}').join('\n');
          return true;
      }
      stop() {
          this.style?.remove();
          if (this.scope)
              delete this.scope.dataset.movieProbe;
          this.hidden.clear();
          this.scope = this.style = undefined;
      }
  }
  // END READER CORE
  const curve=sampleMovieCurve;
  function named(raw) {
    const m=/^(RImgBg|PanelActor)(\d+)(.+)$/.exec(raw||'');
    const name=m?m[1]+m[3]:raw||'';
    return {name,slot:m?Number(m[2]):1,clips:ui[name]||[]};
  }
  const length=n=>n==='ThemeEnable'?theme.duration*1000:Math.max(0,...named(n).clips.map(t=>t.duration*1000));
  const timeline=makeTimeline(length),scheduleLine=lineSchedule(timeline),dialogue=new MovieDialogue();
  function providerFor(preset,native=false){
    const official=window.PGROfficialFX?.get(preset,native);
    if(official)return {engine:window.PGROfficialFX,program:official};
    for(const preferNative of [native,!native]){
      for(const engine of [window.PGRSpecialFX,window.PGRParticleFX]){
        const program=engine?.get(preset,preferNative,false);
        if(program)return {engine,program};
      }
    }
    return null;
  }
  function prepare(line,previous,rows,exit,phases) {
    const plan=[],active=new Map(),instances=new Map(),clips=new Map();
    const events=[...(line.events||[]),...(line.afterEvents||[])],ids=new Set(events.map(e=>e.id));
    function add(v){v.until=Infinity;plan.push(v);return v;}
    function effect(e,at,carry=false){
      let command=effectCommand(e);
      if(!command)return;
      const instance=e.type===501&&instances.get(command.key)?.preset===command.preset?instances.get(command.key):null;
      if(instance || e.fxBinding){
        const old=e.fxBinding||instance;
        command={...command,preset:old.preset,slot:old.slot,layer:old.layer,bodySlot:command.bodySlot||old.bodySlot};
      }
      const {key,preset}=command;
      if(active.has(key)){active.get(key).until=at;active.delete(key);}
      if(!command.start){instances.delete(key);return;}
      const chapter=chapterEffects[preset],layers=chapter?.layers||emitters[preset],isOpening=preset==='fxuistorystartnew';
      const external=providerFor(preset,String(key).startsWith('nativefx-'));
      if(!external && !isOpening && !layers)return;
      const lifetime=external?.program.lifetime||0;
      const loop=external ? !lifetime && !!external.program.loop : layers?.some(l=>l.loop||l.animation?.loop)||false;
      const times=(layers||[]).map(l=>l.type==='mesh'?l.animation.duration||0:l.duration+Math.max(...l.delay)+Math.max(...l.life));
      const seconds=external ? lifetime||external.program.duration : isOpening ? opening.clipSeconds : Math.max(0,...times);
      const prev=carry?previous?.find(v=>v.key===key && v.id===e.id):null;
      const hold=external ? !lifetime && !!external.program.hold : chapter?.layers.some(l=>l.type==='mesh')||preset==='fxuijiyounew';
      if(carry&&!loop&&!hold&&!prev)return;
      const age=prev?.age??(carry?(loop?1.25:hold?Math.min(seconds,1.25):seconds):0);
      if(lifetime && age>=lifetime)return;
      const delay=!carry && command.mode==='scene'?50:0;
      const initialPose=instance?poseAt(instance,at):e.fxPose||prev?.pose||[0,0,0];
      const item=add({...command,carry,placement:e.placement,kind:'effect',external,at:at+delay,id:e.id,loop,seconds,age,hold,initialPose,moves:[],frozen:prev?.frozen||null});
      active.set(key,item);
      if(e.type===501)instances.set(key,item);
    }
    let themeData=line.themeBefore?.params||null,themeCard=null;
    function animation(raw,at){
      if(raw==='ThemeEnable'){
        if(themeCard)themeCard.until=at;
        themeCard=add({kind:'theme',data:themeData||{},at,seconds:theme.duration});return;
      }
      const n=named(raw);if(!n.clips.length)return;
      if(clips.has(raw))clips.get(raw).until=at;
      if(/Shake(?:2|Loop)Disable$/.test(raw)){
        const prefix=raw.replace(/(?:2|Loop)Disable$/,'');for(const [key,item] of clips)if(key.startsWith(prefix)&&item.loop)item.until=at;
      }
      if(fades.has(n.name))for(const item of clips.values())if(fades.has(item.name))item.until=at;
      clips.set(raw,add({kind:'named',raw,name:n.name,slot:n.slot,at,seconds:length(raw)/1000,loop:/Loop$/.test(raw),hold:fades.has(n.name)}));
    }
    for(const e of line.fxBefore||line.fxState||[])if(!ids.has(e.id))effect(e,0,true);
    for(const loop of line.loopBefore||[]){
      animation(loop,0);
      const item=clips.get(loop);
      if(item)item.phase=phases?.get(loop)||0;
    }
    for(const row of rows){
      const e=row.event,p=e.params||{},at=row.at;
      animation(e.beginAnim,row.begin);
      if(e.type===102){
        themeData=p;if(themeCard)themeCard.until=at;
        themeCard=add({kind:'theme',data:p,at,seconds:0,hold:true,initial:true});
      }
      if(e.type===501 || e.type===111 || e.type===505)effect(line.fxBindings?.get(e.id)||e,at);
      if(e.type===511){
        const item=instances.get(String(p[1]));
        if(item){
          const from=poseAt(item,at);
          item.moves.push({at,ms:1000*Math.max(0,num(p[2])),curve:num(p[6]),from,to:moveTarget(p,from)});
        }
      }
      if(row.action.clip)animation(row.action.clip,at);
      if(e.type===215 && p[2])animation(String(p[2]).replace('PanelActor','PanelActor'+p[1]),at);
      if(e.type===505){
        if(clips.has(p[1]))clips.get(p[1]).until=at;
      }
      if(e.type===115){
        if(String(p[6])==='1'){for(const i of plan)if(i.kind==='shake')i.until=at;}
        else add({kind:'shake',p,at,wave:new MovieShake(p,at),seconds:Math.max(.001,num(p[3],.15))*num(p[4]),loop:!num(p[4])});
      }
      if([203,205,504].includes(e.type)){
        add({kind:'params',p,type:e.type,at,hold:true,seconds:Math.max(0,num(p[e.type===203?2:e.type===205?5:8]))});
      }
      if(e!==exit)animation(e.endAnim,row.endStart);
    }
    // A source-level end time wins even if a child particle system repeats.
    // Apply it after any explicit unload commands and subtract carried age once.
    for(const item of plan){
      const lifetime=item.external?.program.lifetime;
      if(lifetime>0)item.until=Math.min(item.until,item.at+1000*(lifetime-item.age));
    }
    return plan;
  }
  function sampled(stops,t){
    if(!stops?.length)return 1;if(t<=stops[0][0])return stops[0][1];
    for(let i=1;i<stops.length;i++){const a=stops[i-1],b=stops[i];if(t<=b[0])return a[1]+(b[1]-a[1])*bounded((t-a[0])/(b[0]-a[0]||1));}
    return stops[stops.length-1][1];
  }
  function random(seed,slot) {
    let n=(Math.imul(seed|0,0x45d9f3b)+Math.imul(slot|0,0x119de1f3))|0;
    n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;
  }
  function hermite(keys,t,otherwise=1){
    if(!keys?.length)return otherwise;
    if(t<=keys[0][0])return keys[0][1];
    for(let j=1;j<keys.length;j++)if(t<=keys[j][0]){
      const a=keys[j-1],b=keys[j],dt=b[0]-a[0],x=dt?(t-a[0])/dt:0,xx=x*x,xxx=xx*x;
      return (2*xxx-3*xx+1)*a[1]+(xxx-2*xx+x)*dt*a[3]+(-2*xxx+3*xx)*b[1]+(xxx-xx)*dt*b[2];
    }return keys.at(-1)[1];
  }
  function drawMesh(g,l,t) {
    const a=l.animation,seconds=a.loop&&a.duration?t%a.duration:Math.min(t,a.duration||0);
    if(!(curve(a.active,seconds,true)??l.enabled)||l.gates?.some(gate=>!(curve(gate.keys,seconds,true)??gate.enabled)))return;
    const tex=image(l.texture);if(!tex.naturalWidth)return;
    g.globalAlpha=bounded(curve(a.alpha,seconds)??l.tintAlpha);
    const [x,y,w,h]=l.bounds,sx=curve(a.scalex,seconds),sy=curve(a.scaley,seconds);
    g.save();
    if(l.parentAxes){
      const delta=l.bindPosition.map((base,i)=>(curve(a['position'+'xyz'[i]],seconds)??base)-base);
      const offset=l.parentAxes.map(axis=>axis.reduce((sum,component,i)=>sum+component*delta[i],0));
      g.translate(offset[0],-offset[1]);
    }
    if(sx!=null||sy!=null)g.scale(sx!=null&&l.bindScale[0]?sx/l.bindScale[0]:1,sy!=null&&l.bindScale[1]?sy/l.bindScale[1]:1);g.drawImage(tex,x,y,w,h);g.restore();
  }
  function drawEmitter(g,l,t,seed){
    if(!l.enabled)return;
    const tex=image(l.texture);if(!tex.naturalWidth)return;
    const mix=(v,r)=>v[0]+(v[1]-v[0])*r;
    const maxLife=Math.max(...l.life),first=t-mix(l.delay,random(seed,0)),age=first+(l.prewarm?maxLife:0);
    if(first<0||!maxLife)return;
    const rate=Math.max(0,mix(l.rate,random(seed,1))),maxCount=Math.max(1,Math.min(l.maxParticles,200)),births=[];
    for(let j=Math.max(0,Math.ceil((age-maxLife)*rate));rate&&j<=Math.floor(age*rate)&&births.length<maxCount;j++){
      if(l.loop||j/rate<l.duration)births.push([j,j/rate]);
    }
    for(const [start,min,max,repeats,interval,prob] of l.bursts){
      const earliest=l.loop?Math.max(0,Math.floor((age-maxLife)/l.duration)):0,latest=l.loop?Math.floor(age/l.duration):0;
      for(let cycle=earliest;cycle<=latest;cycle++)for(let k=0;k<Math.max(1,repeats)&&births.length<maxCount;k++){
        const at=cycle*l.duration+start+k*interval;if(at>age||at+maxLife<age||random(seed+cycle,k)>prob)continue;
        const n=Math.round(mix([min,max],random(seed+cycle,k+96)));for(let j=0;j<n&&births.length<maxCount;j++)births.push([100000+cycle*500+k*200+j,at]);
      }
    }
    for(const [j,born] of births){
      const id=seed+Math.imul(j+1,337),r=n=>random(id,n),a=age-born,life=mix(l.life,r(1));
      if(a<0||life<=0||a>=life)continue;
      const frac=a/life,sz=Math.max(0,hermite(l.sizeCurve,frac)),width=sz*mix(l.size,r(2))*l.axisScale[0],height=sz*mix(l.sizeY,r(2))*l.axisScale[1];
      if(width<=0||height<=0)continue;
      const shape=l.shape,origin=shape.enabled?shape.pos.slice():[0,0,0],vel=l.velocity.length?l.velocity.map((q,i)=>mix(q,r(12+i))):[0,0,0];
      let direction=[0,0,1];if(shape.enabled){
        if([5,15,16].includes(shape.type)){for(let k=0;k<3;k++)origin[k]+=(r(5+k)-.5)*shape.scale[k];}
        else if([4,7,8,9,10,11].includes(shape.type)){
          const angle=r(5)*shape.arc*Math.PI/180,rad=shape.radius*Math.sqrt(1-(1-Math.pow(1-shape.thickness,2))*r(7));
          const x=Math.cos(angle),y=Math.sin(angle);origin[0]+=x*rad*shape.scale[0];origin[1]+=y*rad*shape.scale[1];
          if(shape.type===10||shape.type===11)direction=[x,y,0];
          else {const tilt=shape.angle*Math.PI/180;direction=[x*Math.sin(tilt),y*Math.sin(tilt),Math.cos(tilt)];}
        }else {const angle=r(5)*2*Math.PI,z=r(6)*2-1,xy=Math.sqrt(1-z*z),rad=shape.radius*Math.cbrt(r(7));direction=[Math.cos(angle)*xy,Math.sin(angle)*xy,z];for(let k=0;k<3;k++)origin[k]+=direction[k]*rad*shape.scale[k];}
      }
      const speed=mix(l.speed,r(8));for(let k=0;k<3;k++)origin[k]+=(direction[k]*speed+vel[k])*a;
      const m=l.transform;const point=row=>m[row][3]+origin.reduce((v,k,i)=>v+k*m[row][i],0);
      const [cols,rows]=l.tiles,cellWidth=tex.width/cols,cellHeight=tex.height/rows,frame=Math.min(cols*rows-1,Math.floor(bounded(hermite(l.uvCurve,frac,frac))*cols*rows));
      const alpha=bounded(l.opacity*sampled(l.alpha,frac));if(!alpha)continue;
      let rotation=-Math.atan2(m[1][0],m[0][0])-mix(l.birthRotation,r(10))-a*mix(l.rotation,r(11));
      let box=l.meshBox||[-.5,-.5,1,1],drawHeight=height;
      if(l.stretch){
        const vector=direction.map((v,i)=>v*speed+vel[i]);
        const proj=row=>vector.reduce((v,n,k)=>v+n*m[row][k],0);
        const dx=proj(0),dy=-proj(1),magnitude=Math.hypot(dx,dy);
        if(magnitude>.0001)rotation=Math.atan2(dy,dx)-Math.PI/2;
        drawHeight=Math.abs(l.stretch[0]*height+l.stretch[1]*magnitude)||height;
      }
      g.save();g.globalAlpha=alpha;g.translate(point(0),-point(1));g.rotate(rotation);
      g.drawImage(tex,(frame%cols)*cellWidth,Math.floor(frame/cols)*cellHeight,cellWidth,cellHeight,box[0]*width,box[1]*drawHeight,box[2]*width,box[3]*drawHeight);g.restore();
    }
  }
  function effectFrame(g,item,t,w,h){
    if(item.preset==='fxuistorystartnew'){
      g.fillStyle='black';g.fillRect(0,0,w,h);const s=Math.min(w/1920,h/1080);
      for(const card of Object.values(opening.assets)){
        if(!curve(card.active,t,true))continue;
        const alpha=curve(card.opacity,t)||0,i=image(card.img);
        if(i.naturalWidth&&alpha>0){let [left,top,right,bottom]=card.bounds;g.globalAlpha=bounded(alpha);g.drawImage(i,w/2+left*s,h/2+top*s,(right-left)*s,(bottom-top)*s);}
      }
      g.globalAlpha=1;return;
    }
    if(chapterEffects[item.preset]){
      g.save();g.translate(w/2,h/2);g.scale(w/1920,h/1080);
      for(const [index,l] of chapterEffects[item.preset].layers.entries()){
        g.globalCompositeOperation=l.blend;
        if(l.type==='mesh')drawMesh(g,l,t);else drawEmitter(g,l,t,(num(item.id,1)*97+index*7919)|0);
      }g.restore();return;
    }
    for(const [index,l] of emitters[item.preset].entries()){
      let age=t-l.delay[0];if(age<0)continue;
      const life=Math.max(.02,l.life[1]),rgb=l.rgb||{},opacity=bounded(rgb.a??1);
      if(solids.has(item.preset)){
        if(!l.loop&&age>=life)continue;
        g.fillStyle='rgb('+[rgb.r,rgb.g,rgb.b].map(v=>Math.round(bounded(num(v,1))*255)).join(',')+')';
        g.globalAlpha=opacity*bounded(sampled(l.alpha,Math.min(age/life,1)));g.fillRect(0,0,w,h);continue;
      }
      if(!l.texture)continue;
      const tex=image(l.texture);if(!tex.naturalWidth)continue;
      if(l.prewarm)age+=life;
      const rate=Math.max(0,l.rate[1]),births=[];
      for(let j=Math.max(0,Math.floor((age-life)*rate));rate&&j<=Math.floor(age*rate)&&births.length<160;j++){
        if(l.loop||j/rate<l.duration)births.push([j,j/rate]);
      }
      for(const [at,count] of l.bursts||[])if(age>=at&&age-at<life)for(let j=0;j<count&&births.length<160;j++)births.push([100000+j,at]);
      for(const [idx,born] of births){
        const id=idx*39+index*671+num(item.id,1)*31;
        const range=(v,k)=>v[0]+(v[1]-v[0])*random(id,k);
        const a=age-born,life=range(l.life,1);if(a<0||!life||a>=life)continue;
        const frac=a/life,sign=item.preset==='fxuistoryfirelizinew'?-1:1;
        const vx=l.axisVelocity?range(l.axisVelocity.x,7):0,vy=l.axisVelocity?range(l.axisVelocity.y,8):0;
        const x=(random(id,2)*1.2-.1+vx*a*.04)*w,y=(random(id,3)*1.3-.15+(sign*.075*range(l.speed,4)-vy*.04)*a)*h;
        const size=bounded(h*.09*range(l.size,5),2,w*1.5), cols=Math.max(1,l.tiles?.[0]||1),rows=Math.max(1,l.tiles?.[1]||1);
        const f=Math.min(cols*rows-1,Math.floor(frac*cols*rows)),sw=tex.naturalWidth/cols,sh=tex.naturalHeight/rows;
        g.globalAlpha=bounded(opacity*sampled(l.alpha,frac));g.drawImage(tex,(f%cols)*sw,Math.floor(f/cols)*sh,sw,sh,x-size/2,y-size/2,size,size);
      }
    }
    g.globalAlpha=1;
  }
  function drawTheme(g,data,t,w,h,staticCard){
    const channels=theme.channels;
    const value=(name,key,otherwise)=>staticCard?otherwise:curve(channels[name]?.[key],t,key==='m_IsActive')??otherwise;
    if(!value('PanelTheme','m_IsActive',true))return;
    g.save();g.translate(w/2,h/2);const scale=Math.min(w/1920,h/1080);g.scale(scale,scale);
    for(const [name,l] of Object.entries(theme.elements)){
      if(!value(name,'m_IsActive',l.active)||!l.color)continue;
      const [x,y]=l.position, [red,green,blue,a]=l.color;
      g.fillStyle='rgb('+[red,green,blue].map(v=>Math.round(255*v)).join(',')+')';
      g.globalAlpha=bounded(value(name,'m_Color.a',a)*value(name,'m_Alpha',1));
      if(name==='Bg'){
        const img=image(l.texture);if(img.naturalWidth)g.drawImage(img,-w/(2*scale),-h/(2*scale),w/scale,h/scale);
      }else if(name==='Dark1')g.fillRect(-w/(2*scale),-h/(2*scale),w/scale,h/scale);
      else if(name==='TxtTitle'||name==='TxtContent'||name==='TxtContent2'){
        const text=data[name==='TxtTitle'?1:name==='TxtContent'?2:4]||'';
        g.font=l.fontSize+'px "Microsoft YaHei",sans-serif';g.textAlign='center';g.textBaseline='middle';
        g.fillText(text,x,-y,l.size[0]);
      }else if(name==='Line1'||name==='Line2'){
        const width=value(name,'m_SizeDelta.x',l.size[0]);g.fillRect(x-width*l.pivot[0],-y-l.size[1]/2,width,l.size[1]);
      }
    }
    g.restore();
  }
  const resources=new MovieResources();
  let current=null;
  function warmEffect(name){
    const provider=providerFor(name);
    if(provider)return provider.engine.preload?.(provider.program);
    const jobs=[];
    for(const layer of chapterEffects[name]?.layers||[])jobs.push(image(layer.texture));
    if(name==='fxuistorystartnew')for(const card of Object.values(opening.assets))jobs.push(image(card.img));
    return Promise.all(jobs.map(img=>img.decode?.()));
  }
  function releaseResources(){
    resources.clear();
    dialogue.prepareOriginal([],0);
    if(runs.size)return;
    images.clear();
    window.PGRStorySpine?.release?.();
    window.PGRParticleFX?.release?.();
    window.PGRSpecialFX?.release?.();
    window.PGROffscreen?.release?.();
  }
  function mount(container,line,opts={}) {
    if(!container)return null;
    const prior=runs.get(container);
    if(opts.enabled!==false && prior && prior.line===line && opts.replay===false && typeof opts.seek!=='number')return prior;
    prior?.stop();if(opts.enabled===false)return null;
    // A text action waits for input before its end animation. Do not play
    // DialogDisable over the first characters of the newly mounted line.
    const exit=opts.step && line?.events?.find(e=>'a'+e.id===line.id && e.endAnim==='DialogDisable');
    const rows=scheduleLine(line),plan=prepare(line,opts.carry,rows,exit,opts.phases),surfaces=new Map();
    // Legacy rendering adapters receive the same rows, including trailing actions.
    const timings=events=>events.length===rows.length && events.every((e,i)=>e===rows[i].event)
      ? rows : timeline(events);
    const tracks=new MovieTracks();
    const mode={static:opts.seek===true || opts.replay===false};
    const motion=window.PGRBackdropMotion?.create(container,line,timings,mode);
    const filters=window.PGRSceneFilters?.create(container,line,timings,mode);
    const flash=window.PGRStoryFlash?.create(container,line,timings,mode);
    const captions=window.PGRStoryCaptions?.create(container,line,timings,mode);
    const extras=[window.PGRStoryPanels,window.PGRStoryStage3D,window.PGRStorySpecial,window.PGRStorySpine]
      .map(player=>player?.create(container,line,timings,{...mode,art:opts.art,portraits:opts.portraits,background:opts.background})).filter(Boolean);
    const attached=window.PGROfficialFX?.attach(container,plan,opts);if(attached)extras.push(attached);
    function surface(key,host,z,label=key){
      if(!surfaces.has(key)){
        const c=document.createElement('canvas');
        c.className='pgr-fx-canvas';c.dataset.pgrPerformance=label;c.setAttribute('aria-hidden','true');
        Object.assign(c.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
        surfaces.set(key,c.getContext('2d'));
      }
      const ctx=surfaces.get(key);
      ctx.canvas.style.zIndex=String(z);
      if(ctx.canvas.parentElement!==host)host.append(ctx.canvas);
      return ctx;
    }
    const g=surface('full',container,120);
    const stage=container.closest('.rs-stage');
    const mixer=new MovieCompositor(),meter=new MovieMeter(container);
    const target=el=>mixer.target(el);
    const actor=s=>typeof opts.actors==='function'?opts.actors(s):window.PGRActors?.actorElement?.(container,s)||container.querySelector('[data-slot="'+num(s)+'"]');
    const bg=s=>{
      const slot=num(s,1),tagged=container.querySelector('[data-pgr-bg-slot="'+slot+'"]');
      if(tagged)return tagged;
      if(container.querySelector('[data-pgr-bg-slot]'))return null;
      return container.querySelectorAll('[data-pgr-layer="background"]')[Math.max(0,slot-1)] || (slot===1?container.querySelector('.rs-stage-background'):null);
    };
    const speech=()=>opts.dialog||stage?.querySelector('.rs-stage-speech,.rs-stage-track [aria-current="step"],.rs-stage-transcript [aria-current="step"]');
    const dialogueBody=opts.step ? container.closest('.rs-stage-body') : null;
    if(dialogueBody && exit)dialogueBody.dataset.dialogExit='';
    const entrance=dialogueBody && plan.find(i=>i.name==='DialogEnable');
    const element=s=>num(s)===999?bg(3):num(s)>=1000?bg(num(s)%1000):actor(s);
    let closed=false,elapsed=0;
    const clock=new MovieClock(paint,()=>container.isConnected,stop,tracks);
    let refreshFrame=0,loading=false,playWhenReady=false;
    function captureFor(i){
      if(i.mode==='scene' && i.frozen)return i.frozen;
      i.captureCanvas||=document.createElement('canvas');
      const canvas=window.PGRFXCapture?.snapshot(container,{mode:i.mode||'scene',background:bg(i.imageSlot||1),canvas:i.captureCanvas,onReady:refresh});
      if(canvas && i.mode==='scene')i.frozen=canvas;
      return canvas||null;
    }
    function refresh(){
      if(closed || clock.running || refreshFrame)return;
      refreshFrame=requestAnimationFrame(()=>{refreshFrame=0;if(!closed && !clock.running)paint(elapsed);});
    }
    const maskSteps=rows.filter(t=>t.event.type===306);
    const maskEnd=maskSteps.reduce((end,t)=>Math.max(end,t.at+1000*ui[num(t.event.params?.[1])===1?'UiMaskEnable':'UiMaskDisable'][0].duration),0);
    const endTime=Math.max(maskEnd,...rows.map(t=>t.visualEnd),...extras.map(x=>x.duration||0),flash?.duration||0,motion?.duration||0,filters?.duration||0,captions?.duration||0,window.PGRActors?.duration?.(container)||0,...plan.map(i=>Math.min(i.until,Math.max(i.at+i.seconds*1000,...(i.moves||[]).map(m=>m.at+m.ms)))));
    // An idle portrait keeps moving by itself; the clock of the line only has to outlast its own actions.
    const forever=!mode.static&&(extras.some(x=>x.loop)||flash?.loop||plan.some(i=>i.loop&&!Number.isFinite(i.until)));
    // A motion-only frame never draws on the full-screen backing store.
    const needsFull=maskSteps.length||line.maskBefore||line.mask||
      plan.some(i=>i.kind==='theme'||i.kind==='effect'||(i.kind==='named'&&fades.has(i.name)));
    function paint(ms){
      const stamp=performance.now();
      // Read the viewport once, before actor/style writes in this frame.
      const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight),px=Math.min(window.devicePixelRatio||1,2);
      if(ms<elapsed)for(const i of plan)i.frozen=null;
      elapsed=ms;
      if(opts.step && !loading && !mode.static && clock.running)dialogue.sample(line,ms);
      filters?.clear();
      window.PGRActors?.seek?.(container,ms);
      if(opts.step && dialogue.output)dialogue.aim(line,speakerX(line,cast=>window.PGRActors?.stageX(container,cast)??num(cast.x)));
      motion?.paint(ms);
      flash?.paint(ms);
      captions?.paint(ms);
      for(const extra of extras)extra.paint(ms);
      window.PGRSpecialFX?.beginFrame?.(container);
      const init=ctx=>movieSurface(ctx,w,h,px);
      for(const ctx of surfaces.values())if(ctx!==g||needsFull)init(ctx);
      const scale=w/1920;
      if(entrance && !mode.static && ms<entrance.at && speech())target(speech()).opacity=0;
      // First compose every pose. Attached effects must see *this* frame's
      // actor transform, even when action 501 precedes a shake in the script.
      for(const i of plan){
        if(ms<i.at || ms>=i.until || i.kind==='effect' || i.kind==='theme')continue;
        let t=(ms-i.at)/1000;
        if(!i.loop&&!i.hold&&t>i.seconds)continue;
        if(i.kind==='named'){
          if(i.loop&&i.seconds>0)t=(t+(i.phase||0)/1000)%i.seconds;
          const c=ui[i.name][0].channels;
          if(fades.has(i.name))continue;
          const el=i.name.startsWith('PanelActor')?actor(i.slot):i.name.startsWith('RImgBg')?bg(i.slot):i.name.startsWith('Dialog')?speech():null;
          if(!el)continue;
          if(clock.running && !mode.static && tracks.apply(i,el,c,scale,ms))continue;
          const s=target(el);
          s.x+=(curve(c['m_AnchoredPosition.x'],t)||0)*scale;s.y-=(curve(c['m_AnchoredPosition.y'],t)||0)*scale;
          const alpha=curve(c.m_Alpha,t),size=curve(c['scale.x'],t);if(alpha!==undefined)s.opacity=(s.opacity??1)*alpha;if(size!==undefined)s.scale=(s.scale??1)*size;
        }else if(i.kind==='shake'){
          const p=i.p;
          for(const el of new Set([...fields(p[7]).map(bg),...fields(p[8]).map(actor),...(fields(p[9]).length?[speech()]:[])])){
            if(!el||clock.running&&!mode.static&&i.wave.apply(tracks,el,scale,ms))continue;
            const {x,y}=i.wave.sample(t,scale),s=target(el);
            s.x+=x;s.y+=y;
          }
        }else if(i.kind==='params'){
          const p=i.p,frac=i.seconds?bounded(t/i.seconds):1;
          if(i.type===504){
            const slots=[2,3,4,5,6,7].map(k=>p[k]).filter(v=>v!==null&&v!==undefined&&v!=='');
            const targets=slots.length?slots.map(element):[...container.querySelectorAll('[data-pgr-layer="background"],[data-pgr-actor]')];
            for(const el of targets)if(el)target(el).gray=num(p[1])*frac;
          }else if(i.type===205&&(num(p[1])>=999?!line.visualSequence:!line.actorSequence)){
            const el=element(p[1]);if(el){const s=target(el);s.absolute=true;s.opacity=num(p[3])+(num(p[4])-num(p[3]))*frac;}
          }else if(i.type===203&&!line.actorSequence&&frac<1){const el=actor(p[1]);if(el){const s=target(el);s.x-=num(p[3])*(1-frac)*scale;s.y+=num(p[4])*(1-frac)*scale;}}
        }
      }
      tracks.finishFrame();
      mixer.commit();
      const layerRoot=container.querySelector('.pgr-scene-layers');
      const orderedEffects=plan.filter(v=>v.placement?.layer&&ms>=v.at&&ms<v.until);
      const rank=(item)=>Math.min(8,new Set(orderedEffects.filter(v=>v.placement.layer===item.placement.layer&&v.placement.order<item.placement.order).map(v=>v.placement.order)).size);
      let rect;
      for(const i of plan){
        if(i.mode==='scene' && !i.frozen && ms>=i.at-50 && ms<i.until)captureFor(i);
        if(ms<i.at||ms>=i.until)continue;let t=(ms-i.at)/1000;
        if(!i.loop&&!i.hold&&t>i.seconds)continue;
        if(i.kind==='effect'){
          if(i.imageSlot!=null&&(!bg(i.imageSlot)||bg(i.imageSlot).style.opacity==='0'))continue;const anchored=i.placement?.anchor?i.officialAnchor:(i.slot>0?actor(i.slot):null);
          // No portrait exists for this carried attachment. Avoid redrawing it as a full-stage sprite.
          if(i.carry && i.placement?.target && !anchored)continue;
          // EffectBg selects a template, not an unconditional back layer. The original
          // prefab's renderers can sort above PanelRole (Canvas order 3), e.g. lens flares.
          const orders=i.external&&!i.slot&&i.layer===1&&!i.mode?i.external.engine.orders?.(i.external.program)||[]:[];
          const ranges=orders.length?[[Number.NEGATIVE_INFINITY,3],[3,Number.POSITIVE_INFINITY]].filter(([lo,hi])=>orders.some(o=>o>=lo&&o<hi)):[null];
          for(const orderRange of ranges){
          const key=i.imageSlot!=null?'image-'+i.imageSlot:i.placement?.anchor?'bound-'+i.placement.id:i.slot>0?'actor-'+i.slot:i.layer===1?'background':i.layer===2?'characters':'full';
          const foreground=orderRange?.[0]===3;
          const label=foreground?'background-front':key;
          // A source-additive flare must also add to the actor and the CG beneath
          // its DOM canvas. Keep each foreground effect's final blend independent.
          const fog=i.preset==='fxuifognew' && !anchored && !i.mode;
          const small=i.placement?.anchor?.avatar;
          if(small&&!anchored)continue;
          const surfaceKey=small?'avatar-'+i.placement.order:i.placement?.layer?'official-'+i.placement.layer+'-'+i.placement.order:fog?'fog:'+i.key:foreground?label+':'+i.id:key;
          const effectRoot=anchored?.parentElement?.classList.contains('pgr-dialogue-avatar-layer')?anchored.parentElement:anchored?.closest?.('[data-pgr-panel]')||layerRoot;
          const separate=effectRoot&&key!=='full',newLayer=separate&&!surfaces.has(surfaceKey);
          const z=i.imageSlot!=null?(parseInt(bg(i.imageSlot)?.style.zIndex,10)||0)+1:i.placement?.anchor||i.slot>0?(parseInt(anchored?.style.zIndex,10)||20)+1:i.layer===1?(orderRange?.[0]===3?90:10):90;
          const ctx=separate?surface(surfaceKey,effectRoot,line.staged&&!i.placement?.anchor&&[10,13].includes(i.placement?.layer)?window.PGRActors.stageDepth([i.placement.layer,i.placement.order])+999:i.placement?.layer===13?90+rank(i):i.placement?.layer===10?10+rank(i):z,label):g;
          if(separate&&foreground){
            ctx.canvas.style.mixBlendMode=i.external.engine.isAdditive?.(i.external.program)?'plus-lighter':'normal';
          }
          if(newLayer){
            if(fog)ctx.canvas.dataset.quality='fog';
            if(line.staged&&i.imageSlot!=null)ctx.canvas.style.scale='1.1';
            init(ctx);
          }
          ctx.save();
          if(anchored&&anchored.offsetWidth&&anchored.offsetHeight){
            rect??=container.getBoundingClientRect();
            const frame=small?anchored.firstElementChild||anchored:anchored;
            if(small){
              const window=anchored.getBoundingClientRect();
              ctx.beginPath();ctx.rect(window.left-rect.left,window.top-rect.top,window.width,window.height);ctx.clip();
              ctx.globalAlpha*=Number(getComputedStyle(anchored).opacity);
            }
            const actorRect=frame.getBoundingClientRect(),sx=actorRect.width/frame.offsetWidth,sy=actorRect.height/frame.offsetHeight;
            const transform=getComputedStyle(frame).transform;
            const matrix=new DOMMatrixReadOnly(transform==='none'?undefined:transform);
            // Effects are measured from the middle of the whole stage; a still portrait is only as large as its picture.
            const middle=small||anchored.dataset.pgrStaged?actorRect.bottom-h/2*sy:actorRect.top+actorRect.height/2;
            ctx.translate(actorRect.left-rect.left+actorRect.width/2,middle-rect.top);
            ctx.scale(matrix.a<0?-sx:sx,sy);
            const effectOrigin=i.placement?.anchor?.effectOrigin;
            if(effectOrigin)ctx.translate(effectOrigin[0]*w/1920,-effectOrigin[1]*h/1080);
            ctx.translate(-w/2,-h/2);
          }
          const [dx,dy,rotation]=poseAt(i,ms);
          if(dx||dy)ctx.translate(dx*w/1920,-dy*h/1080);
          if(rotation){ctx.translate(w/2,h/2);ctx.rotate(-rotation*Math.PI/180);ctx.translate(-w/2,-h/2);}
          try{
            if(i.external){
              const capture=()=>captureFor(i);
              i.external.engine.draw(ctx,i.external.program,t+i.age,w,h,{item:i,actor,background:bg,dialog:speech,container,capture,orderRange});
            }else effectFrame(ctx,i,t+i.age,w,h);
          }finally{ctx.restore();}
          }
          continue;
        }
        if(i.kind==='theme'){drawTheme(g,i.data,t,w,h,i.initial);continue;}
        if(i.kind==='named' && fades.has(i.name)){
          const c=ui[i.name][0].channels;
          const alpha=curve(c['m_Color.a']||c.m_Alpha,Math.min(t,i.seconds));
          if(alpha!==undefined){g.globalAlpha=bounded(alpha);g.fillStyle='#000';g.fillRect(0,0,w,h);g.globalAlpha=1;}
        }
      }
      window.PGRSpecialFX?.finishFrame?.(container);
      if(entrance)dialogueBody.style.setProperty('--dialog-alpha',speech()?.style.opacity||'1');
      filters?.paint(ms);
      if(maskSteps.length || line.maskBefore || line.mask){
        // Measure the final matte from the 720p reference. Sample the two
        // extracted UiMovie curves instead of treating UiMask as a full fade.
        let coverage=line.maskBefore?1:0,alpha=1;
        for(const step of maskSteps){
          if(step.at>ms)break;
          const enable=num(step.event.params?.[1])===1;
          const clip=ui[enable?'UiMaskEnable':'UiMaskDisable'][0];
          const time=mode.static?clip.duration:Math.min((ms-step.at)/1000,clip.duration);
          coverage=bounded((curve(clip.channels['m_AnchoredPosition.y'],time)+100)/200);
          alpha=bounded(curve(clip.channels.m_Alpha,time)??1);
        }
        if(!maskSteps.length)coverage=line.mask?1:0;
        // On a tall stage the bars keep the thickness they have on a 16:9 one.
        const depth=Math.round(Math.min(h,w*9/16)*138/720*coverage);
        if(depth>0){
          g.save();g.globalAlpha=alpha;g.fillStyle='#000';
          g.fillRect(0,0,w,depth);g.fillRect(0,h-depth,w,depth);g.restore();
        }
      }
      meter.record(stamp,clock.running);
    }
    function seek(ms){
      if(closed)return;
      playWhenReady=false;
      clock.seek(ms);
    }
    function replay(){
      if(closed)return;
      for(const i of plan)i.frozen=null;
      if(loading){playWhenReady=true;clock.seek(0);return;}
      meter.reset();clock.play(endTime,forever);
    }
    function stop(){if(closed)return;for(const extra of extras)extra.stop();flash?.stop();filters?.stop();motion?.stop();captions?.stop();if(dialogueBody){delete dialogueBody.dataset.dialogExit;dialogueBody.style.removeProperty('--dialog-alpha');}
      closed=true;clock.stop();cancelAnimationFrame(refreshFrame);window.PGROfficialFX?.stop(container);window.PGRSpecialFX?.stop?.(container);window.PGRParticleFX?.stop?.(container);meter.stop();mixer.stop();if(current===controller)current=null;for(const ctx of surfaces.values())ctx.canvas.remove();if(runs.get(container)===controller)runs.delete(container);}
    const controller={line,stop,seek,replay,repace:()=>tracks.repace(),duration:endTime,get elapsed(){return elapsed;},
      inspect(){
        const active=plan.filter(i=>i.at<=elapsed&&i.until>elapsed&&(i.loop||i.hold||elapsed<=i.at+i.seconds*1000));
        return {movie:opts.movie,line:line.id,elapsed,duration:endTime,running:clock.running,loading,
          meter:meter.stats(),layers:meter.layers(),waapi:tracks.size,
          actors:window.PGRActors?.describe?.(container),
          effects:active.map(i=>({kind:i.kind,slot:i.slot,preset:i.preset||i.raw||i.type,id:i.id,at:i.at,
            loop:!!i.loop,pose:i.moves?poseAt(i,elapsed):undefined})),
          events:rows.map(t=>({id:t.id,type:t.event.type,at:t.at,until:t.visualEnd,params:{...t.event.params}})),
          surfaces:[...surfaces.values()].map(c=>({name:c.canvas.dataset.pgrPerformance,width:c.canvas.width,height:c.canvas.height}))};
      },
      layer:(key,on)=>meter.layer(key,on),
      resume(){if(!closed&&!clock.running){meter.reset();clock.play(endTime,forever,elapsed)}},
      phases(){
        return new Map(plan.filter(i=>i.kind==='named'&&i.loop&&i.seconds>0&&elapsed>=i.at&&elapsed<i.until)
          .map(i=>[i.raw,((i.phase||0)+elapsed-i.at)%(i.seconds*1000)]));
      },
      snapshot(){return plan.filter(i=>i.kind==='effect'&&elapsed>=i.at&&elapsed<i.until).map(i=>({key:i.key,id:i.id,age:i.age+(elapsed-i.at)/1000,pose:poseAt(i,elapsed),frozen:i.frozen}));}};
    runs.set(container,controller);current=controller;
    const programs=new Set(),loads=[];
    for(const i of plan)if(i.external && !programs.has(i.external.program)){
      programs.add(i.external.program);const request=i.external.engine.preload?.(i.external.program,refresh,container);
      if(request)loads.push(request);
    }
    const portraits=line.staged&&opts.portraits!==false&&window.PGRStageSpine?.ready(line);
    if(portraits)loads.push(portraits);
    if(loads.length){
      loading=true;
      Promise.allSettled(loads).then(()=>{loading=false;if(closed)return;if(playWhenReady){playWhenReady=false;replay();}else refresh();});
    }
    const openingItem=plan.find(i=>i.preset==='fxuistorystartnew');
    if(plan.some(i=>i.kind==='theme')){
      const img=image(theme.elements.Bg.texture);if(!img.complete)img.addEventListener('load',()=>{if(!closed&&!clock.running)paint(elapsed);},{once:true});
    }
    if(openingItem){
      for(const card of Object.values(opening.assets)){const img=image(card.img);if(!img.complete)img.addEventListener('load',()=>{if(!closed&&!clock.running)paint(elapsed);},{once:true});}
    }
    for(const item of plan)if(!item.external)for(const l of chapterEffects[item.preset]?.layers||[]){
      const img=image(l.texture);if(!img.complete)img.addEventListener('load',()=>{if(!closed&&!clock.running)paint(elapsed);},{once:true});
    }
    if(opts.step && mode.static)dialogue.fallback(line);
    if(typeof opts.seek==='number')seek(opts.seek);else if(mode.static)seek(openingItem?openingItem.at+2200:endTime);else replay();
    return controller;
  }
  function hasVisualCue(line){
    for(const event of [...(line.events||[]),...(line.afterEvents||[])]){
      const p=event.params||{};
      if(event.type===115&&String(p[6])!=='1')return true;
      const command=effectCommand(event);
      if(command?.start){
        const preset=command.preset;
        if(preset==='fxuistorystartnew'||chapterEffects[preset]||emitters[preset]||providerFor(preset))return true;
      }
      if([102,103,104,105,106,107,108,109,110,112,113,114,116,215,218,219,220,304,306,307,310,311,312,504,506,507,508,513,601,701,702,703,704,707,708,712,713].includes(event.type))return true;
      for(const raw of [event.beginAnim,event.endAnim,event.type===502?p[1]:null]){
        if(raw==='ThemeEnable'||(raw&&!/^Dialog/.test(raw)&&named(raw).clips.length))return true;
      }
    }
    return (line.actorSequence||[]).some(({event})=>
      [203,204,205,206,213,214,216,217,221,230].includes(event.type)||
      ([201,211].includes(event.type)&&!Number(event.params?.[7]))||
      ([202,212].includes(event.type)&&!Number(event.params?.[6])));
  }
  window.PGRReaderEngine={
    dialogue,
    inspect:()=>({dialogue:dialogue.inspect(),...(current?.inspect()||{running:false}),runs:runs.size,resources:resources.stats(),
      spine:window.PGRStorySpine?.stats?.(),particles:window.PGRParticleFX?.stats?.(),
      gpu:window.PGRSpecialFX?.stats?.(),offscreen:window.PGROffscreen?.stats?.()}),
    get rate(){return rate;},
    setRate(value){
      const next=num(value,1);
      if(next===rate||!(next>0))return;
      const prior=rate;
      dialogue.repace(()=>{rate=next;});
      for(const run of runs.values())run.repace();
      window.PGRTypewriter?.repace(prior/next);
      window.PGRIntegration?.repace(prior/next);
    },
    seek:ms=>current?.seek(ms),pause(){dialogue.hold(true);current?.seek(current.elapsed)},
    step:(frames=1,fps=60)=>current?.seek(current.elapsed+num(frames,1)*1000/Math.max(1,num(fps,60))),
    resume(){current?.resume();dialogue.hold(false)},replay:()=>current?.replay(),layer:(name,visible)=>current?.layer(name,visible),
    compare(video,origin=0){
      if(!current||!video)return;
      current.seek(current.elapsed);video.pause();video.currentTime=Math.max(0,(current.elapsed+num(origin))/1000);
    },
    base:movieBase,take:src=>resources.take(src),release:releaseResources,
    prepare:(lines,index,settings,loader)=>resources.plan(lines,index,settings,{...loader,effect:warmEffect,
      spine:path=>window.PGRStorySpine?.preload(path)})
  };
  window.PGRPerformance={mount,timeline,scheduleLine,indexLoops,indexEffects,stageTransition,hasVisualCue,effectCommand,moveTarget,stop(){for(const c of [...runs.values()])c.stop();}};
})();
