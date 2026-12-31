// From the end of one chapter to the next, through the directory. The page steps back into the cover of the finished
// chapter, its lamp lights up, and the camera goes on into the next cover, with its name. The page behind is not left:
// address and history change only when `done` opens the next chapter. A press skips it. Where the 3D picture would keep
// the reader waiting, or on a phone, the chapter changes at once and `announce` has the reader name it.
import { buildLifeTreeModel } from './life-tree-data.mjs';
import { mountLifeTree, titleOf, pace } from './life-tree-view.mjs';

// Milliseconds. PATIENCE: how long the picture may take to be ready. DEAF: a double click must not skip what it has
// started. QUIET: after the change, presses meant for the old page are caught until there have been none for this long.
const PATIENCE = 1200, DEAF = 350, QUIET = 350, LAST = 1500;
// A phone shows too little of two covers at once. The card with the next chapter's name reads better there.
// Building the directory shows how fast the device is. Without a visit in this session nothing is known, and nothing is tried.
const able = () => pace.build < 300 && !pace.slow && !matchMedia('(max-width:760px)').matches;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let busy = false;
// `from` and `to` are book ids. `done` opens the next chapter and is called exactly once, unless the reader goes back meanwhile.
export async function crossDirectory({ from, to, done, announce, ctx, stats, imageUrl, tree }) {
  if (busy) return;
  const { allNodes } = buildLifeTreeModel(ctx.books, stats), nodeOf = id => allNodes.find(node => node.bookIds.includes(id)), last = nodeOf(from), next = nodeOf(to);
  if (last === next) { await done(); return; }
  // The directory opens where the reader now is.
  if (tree && next) { tree.selectedNodeId = next.id; delete tree.slot; }
  if (!last || !next || !able()) { announce?.(); await done(); return; }
  busy = true;
  const dialog = document.createElement('dialog'), shell = document.createElement('section');
  dialog.className = 'lt-cross'; dialog.setAttribute('aria-label', `前往 ${titleOf(next)}`);
  shell.className = 'gd-shell'; shell.dataset.view = 'tree'; dialog.append(shell);
  let view = null, pressed = 0, skip, gone = false;
  const opened = performance.now(), skipped = new Promise(resolve => { skip = resolve; });
  const press = event => {
    event.preventDefault(); event.stopPropagation(); pressed = performance.now();
    if (pressed - opened > DEAF && !event.repeat) skip(true);
  };
  const leave = () => { gone = true; skip(true); };
  for (const type of ['pointerdown', 'click', 'keydown', 'wheel', 'cancel']) dialog.addEventListener(type, press, { capture: true, passive: false });
  PGRScreen.page.addEventListener('popstate', leave);
  document.body.append(dialog); dialog.showModal();
  try {
    // The page darkens first, so that building the picture does not hold it.
    await wait(60);
    const walked = new Promise(resolve => {
      view = mountLifeTree({ shell, ctx, stats, imageUrl, state: { selectedNodeId: last.id, arrived: true }, stride: { to: next.id, done: resolve, until: opened + PATIENCE } });
    });
    const shown = await Promise.race([walked, skipped]);
    if (gone) return;
    if (!shown) { pace.slow = true; announce?.(); }
    dialog.classList.add('lt-cross-dark');
    await Promise.race([done(), wait(6000)]);
  } finally {
    PGRScreen.page.removeEventListener('popstate', leave);
    dialog.classList.add('lt-cross-out');
    const over = performance.now();
    await wait(260); view?.dispose(); shell.remove();
    while (!gone && performance.now() - pressed < QUIET && performance.now() - over < LAST) await wait(60);
    // The reader waits while a dialog is open, and only the closing tells it that this one is gone.
    dialog.close(); dialog.remove(); busy = false;
  }
}
