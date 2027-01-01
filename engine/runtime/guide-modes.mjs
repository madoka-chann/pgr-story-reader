// 阅读指南里“五种读法”那一步：上面一排名字，下面一次放一种的短片，放完自己换下一种。
// 沉浸式横屏竖屏一起摆，别的只放和手上屏幕一样的那种。样子在 game-directory.css。
// 短片有游戏画面，不进仓库（scripts/guide-clips.cjs）。没有那包素材时只有名字和说明，照样能点。

/** `modes` 每条是 [短片的名字, 按钮上的字, 说明, 横竖是不是都摆]。交回 `node`，和离开这一步时要调的 `stop`。 */
export function modesOf({ el, button, icon, modes }) {
  const upright = matchMedia('(max-width:760px) and (orientation:portrait)');
  const clips = () => { const all = /** @type {any} */ (window).PGRGuideClips; return all?.[window.PGRText?.lang] ?? all?.zh; };
  // `films` 是正在放的几段，`next` 是备好的下一种。
  let at = 0, films = [], next = null, tick = 0, halted = false;
  const keys = modes.map(([, name], i) => button('lt-tour-mode', '', () => show(i), el('span', '', name)));
  // 点短片是停和放，不是下一步。
  const screen = button('lt-tour-clip', '', () => { halted = films.some(video => !video.paused); if (halted) films.forEach(video => video.pause()); else play(); });
  const sign = el('i', 'lt-tour-halted', icon('play', 28)), words = el('p', 'lt-tour-about');
  const node = el('div', 'lt-tour-modes', el('div', 'lt-tour-names', ...keys), el('div', 'lt-tour-frame-of', screen), words);
  const mark = () => { const still = films.every(video => video.paused); screen.toggleAttribute('data-still', still); screen.setAttribute('aria-label', still ? '播放演示' : '暂停演示'); };
  // 省电时浏览器会拦自动播放：停在第一帧，按一下再放。已经放完的那段等着另一段。
  const play = () => { for (const video of films) if (!video.ended) video.play().catch(() => { if (films.includes(video)) mark(); }); };
  function load(i) {
    const [id, , , both] = modes[i], all = clips(), shapes = both ? ['wide', 'phone'] : [upright.matches ? 'phone' : 'wide'];
    return shapes.filter(shape => all?.[shape]?.[id]).map(shape => {
      const video = document.createElement('video');
      Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: '/' + all[shape][id] });
      // iPhone 只认写在标签上的。
      video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.dataset.clip = id; video.dataset.shape = shape;
      return video;
    });
  }
  const drop = list => list?.forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); });
  function show(i) {
    const ready = next?.at === i ? next.list : null, mine = ready || load(i), old = films;
    if (!ready) drop(next?.list);
    at = i; next = null; films = mine; halted = false;
    keys.forEach((key, k) => { key.setAttribute('aria-pressed', String(k === i)); key.style.removeProperty('--run'); });
    words.textContent = modes[i][2];
    node.toggleAttribute('data-empty', !mine.length);
    if (!mine.length) { drop(old); return; }
    const now = () => films === mine;
    // 新的都能看了才换下旧的，中间不闪黑，横竖两段也一起开始。
    let shown = false;
    const swap = () => {
      if (shown || !now() || mine.some(video => video.readyState < 2)) return;
      shown = true; screen.replaceChildren(...mine.map(video => el('span', video.dataset.shape === 'phone' ? 'lt-tour-phone' : 'lt-tour-window', video)), sign);
      drop(old); play();
    };
    for (const video of mine) {
      video.onplay = video.onpause = () => { if (now()) mark(); };
      // 先把下一种备好。
      video.oncanplaythrough = () => { if (now() && !next && mine.every(one => one.readyState === 4)) { const to = (i + 1) % modes.length; next = { at: to, list: load(to) }; } };
      video.onended = () => { if (now() && mine.every(one => one.ended)) show((i + 1) % modes.length); };
      video.onerror = () => { if (now()) { node.toggleAttribute('data-empty', true); drop(old); } };
      video.onloadeddata = swap;
    }
    swap();
  }
  const turn = () => { drop(next?.list); next = null; show(at); };
  const run = () => {
    const long = films.reduce((a, b) => (b.duration || 0) > (a?.duration || 0) ? b : a, null);
    if (long) keys[at].style.setProperty('--run', String(long.currentTime / long.duration));
    tick = requestAnimationFrame(run);
  };
  // 切到别的标签页时浏览器会停下短片，回来接着放。
  const back = () => { if (!document.hidden && !halted) play(); };
  upright.addEventListener('change', turn); document.addEventListener('visibilitychange', back);
  show(0); run();
  return { node, stop() { cancelAnimationFrame(tick); upright.removeEventListener('change', turn); document.removeEventListener('visibilitychange', back); const all = [...films, ...next?.list || []]; films = []; next = null; drop(all); } };
}
