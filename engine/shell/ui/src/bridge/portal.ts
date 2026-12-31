/*
 * Where a control's popup (select list, tooltip, menu) is portalled.
 *
 * Inside the reader dialog it must stay inside the dialog's popup: the dialog is modal, so
 * anything outside it is inert and a press there counts as "outside" and closes the dialog.
 * In a fullscreen stage it goes into the fullscreen element. Elsewhere it goes to body.
 */
export function portalContainer(from: Element): HTMLElement | undefined {
  const inDialog = from.closest('[data-slot=dialog-content], [data-slot=sheet-content], dialog[open]') as HTMLElement | null;
  if (inDialog) return inDialog;
  // A fullscreen element hides everything outside it, popups at body included.
  const full = document.fullscreenElement as HTMLElement | null;
  return full && full.contains(from) ? full : undefined;
}
