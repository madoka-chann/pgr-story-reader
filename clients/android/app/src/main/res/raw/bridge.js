/* Runs before the reader's own scripts. The client puts `restore` and `economy` in front of it. */
(() => {
  'use strict';
  const saved = 'pgr-client-saved';
  // Progress of the last pause, in case the system ended the app before WebView wrote it to disk.
  if (restore && localStorage.getItem(saved) !== restore.savedAt) {
    for (const [key, value] of Object.entries(restore.items)) localStorage.setItem(key, value);
  }
  // Chrome 113. Without it the reader's address loses the line, and with it the place to go on from.
  if (!('size' in URLSearchParams.prototype)) Object.defineProperty(URLSearchParams.prototype, 'size', {get() { return [...this].length; }, configurable: true});
  // WebView has no screen.orientation.lock; the reader's 横屏全屏 button uses it.
  if (screen.orientation) {
    const own = (name, value) => Object.defineProperty(screen.orientation, name, {value, configurable: true});
    own('lock', async kind => { PGRNative.lock(String(kind)); });
    own('unlock', () => PGRNative.unlock());
  }
  // Weak phones: draw at one pixel per point and skip the decorative motion, as the system setting would.
  if (economy) {
    Object.defineProperty(window, 'devicePixelRatio', {get: () => 1, configurable: true});
    const ask = window.matchMedia.bind(window);
    window.matchMedia = query => ask(/prefers-reduced-motion:\s*reduce/.test(query) ? 'all' : query);
  }
  window.PGRClient = {
    collect(at) { localStorage.setItem(saved, at); return JSON.stringify(Object.fromEntries(Object.entries(localStorage))); },
    // Panels close on Escape and mark the event as used. True: this back press is done.
    back() {
      const key = new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', bubbles: true, cancelable: true});
      if (!(document.activeElement || document.body).dispatchEvent(key)) return true;
      const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
      if (!dialog) return false;
      if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();
      return true;
    },
  };
})();
