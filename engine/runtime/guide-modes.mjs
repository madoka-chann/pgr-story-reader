// 阅读指南里“五种读法”那一步：上面一排名字，下面一次放一种的短片，放完自己换下一种。样子在 game-directory.css。
// 短片有游戏画面，不进仓库（scripts/guide-clips.cjs）。没有那包素材时只有名字和说明，照样能点。

/** `modes` 每条是 [短片的名字, 按钮上的字, 说明]。交回 `node`，和离开这一步时要调的 `stop`。 */
export function modesOf({ el, button, icon, modes }) {
  const upright = matchMedia('(max-width:760px) and (orientation:portrait)');
  const clips = () => { const all = /** @type {any} */ (window).PGRGuideClips, mine = all?.[window.PGRText?.lang] ?? all?.zh; return mine?.[upright.matches ? 'phone' : 'wide']; };
  let at = 0, film = null, next = null, tick = 0, halted = false;
  const keys = modes.map(([, name], i) => button('lt-tour-mode', '', () => show(i), el('span', '', name)));
  // 点短片是停和放，不是下一步。
  const screen = button('lt-tour-clip', '', () => { halted = !film?.paused; if (halted) film?.pause(); else play(film); });
  const sign = el('i', 'lt-tour-halted', icon('play', 28)), words = el('p', 'lt-tour-about');
  const node = el('div', 'lt-tour-modes', el('div', 'lt-tour-names', ...keys), el('div', 'lt-tour-frame-of', screen), words);
  const mark = () => { const still = !film || film.paused; screen.toggleAttribute('data-still', still); screen.setAttribute('aria-label', still ? '播放演示' : '暂停演示'); };
  // 省电时浏览器会拦自动播放：停在第一帧，按一下再放。
  const play = video => { video?.play().catch(() => { if (video === film) mark(); }); };
  function load(id) {
    const src = clips()?.[id];
    if (!src) return null;
    const video = document.createElement('video');
    Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: '/' + src });
    // iPhone 只认写在标签上的。
    video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.dataset.clip = id;
    return video;
  }
  const drop = video => { if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); } };
  function show(i) {
    at = i;
    const [id, , about] = modes[i], video = next?.dataset.clip === id ? next : load(id), old = film;
    if (next !== video) drop(next);
    next = null; film = video; halted = false;
    keys.forEach((key, k) => { key.setAttribute('aria-pressed', String(k === i)); key.style.removeProperty('--run'); });
    words.textContent = about;
    node.toggleAttribute('data-empty', !video);
    if (!video) { drop(old); return; }
    // 新的那段能看了才换下旧的，中间不闪黑。
    const swap = () => { if (video !== film) return; screen.replaceChildren(video, sign); if (old !== video) drop(old); play(video); };
    video.onplay = video.onpause = mark;
    // 先把下一段备好。
    video.oncanplaythrough = () => { if (video === film && !next) next = load(modes[(i + 1) % modes.length][0]); };
    video.onended = () => { if (video === film) show((i + 1) % modes.length); };
    video.onerror = () => { if (video === film) { node.toggleAttribute('data-empty', true); drop(old); } };
    if (video.readyState >= 2) swap(); else video.onloadeddata = swap;
  }
  const turn = () => { drop(next); next = null; show(at); };
  const run = () => { if (film?.duration) keys[at].style.setProperty('--run', film.currentTime / film.duration); tick = requestAnimationFrame(run); };
  // 切到别的标签页时浏览器会停下短片，回来接着放。
  const back = () => { if (!document.hidden && film?.paused && !halted) play(film); };
  upright.addEventListener('change', turn); document.addEventListener('visibilitychange', back);
  show(0); run();
  return { node, stop() { cancelAnimationFrame(tick); upright.removeEventListener('change', turn); document.removeEventListener('visibilitychange', back); const all = [film, next]; film = next = null; all.forEach(drop); } };
}
