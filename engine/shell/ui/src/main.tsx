/*
 * Entry of the reader's component layer (React + shadcn/ui on Base UI + Tailwind).
 *
 * Built to one classic script (ui.js) and one stylesheet (ui.css) and loaded before every other
 * reader script. It defines the <pgr-*> elements that wrap shadcn controls with native-control
 * APIs, mounts the toaster, and exposes window.PGRUI for the plain-script modules. React panels
 * that replace whole hand-built screens are mounted through PGRUI.mount().
 */
import './index.css';
import './shell.css';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { toast as sonner } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { PgrSelect } from './bridge/select';
import { PgrSwitch, PgrCheckbox, PgrSlider } from './bridge/toggles';
import { PgrDialog } from './bridge/dialog';
import { PgrRadioGroup } from './bridge/radio';
import * as dom from './bridge/dom';
import { panels } from './panels';

for (const [name, ctor] of [
  ['pgr-select', PgrSelect],
  ['pgr-switch', PgrSwitch],
  ['pgr-checkbox', PgrCheckbox],
  ['pgr-slider', PgrSlider],
  ['pgr-radio-group', PgrRadioGroup],
  ['pgr-dialog', PgrDialog],
] as const) {
  if (!customElements.get(name)) customElements.define(name, ctor as CustomElementConstructor);
}

/* Toasts: one toaster for the page, used by notify() and the modules. */
const toasterHost = document.createElement('div');
toasterHost.id = 'pgr-toaster';
document.body.append(toasterHost);
flushSync(() => createRoot(toasterHost).render(<Toaster position="bottom-center" offset={24} mobileOffset={16} visibleToasts={3} />));

function toast(message: string, opts: { variant?: 'default' | 'success' | 'warning' | 'error' | 'info'; duration?: number; id?: string } = {}) {
  const options = { duration: opts.duration ?? 3800, id: opts.id };
  const v = opts.variant || 'default';
  return v === 'default' ? sonner(message, options) : sonner[v](message, options);
}

/* React panels mounted into DOM the plain-script modules own (e.g. #dialogBody). */
const roots = new WeakMap<Element, Root>();
function mount(container: Element, node: ReactNode) {
  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
    // The dialog body is cleared with replaceChildren() when another panel opens; drop the root then.
    const watch = new MutationObserver(() => {
      if (!container.isConnected || !container.firstChild) {
        watch.disconnect();
        roots.get(container)?.unmount();
        roots.delete(container);
      }
    });
    queueMicrotask(() => watch.observe(container.parentNode || container, { childList: true, subtree: true }));
  }
  flushSync(() => root!.render(node));
  return () => {
    roots.get(container)?.unmount();
    roots.delete(container);
  };
}

/** The open reader dialog, if any (replaces document.querySelector('dialog[open]')). */
function openDialog(): HTMLElement | null {
  return document.querySelector('pgr-dialog[open], dialog[open]');
}

const PGRUI = Object.freeze({ ...dom, toast, mount, openDialog, panels, version: 2 });
declare global {
  interface Window {
    PGRUI: typeof PGRUI;
  }
}
window.PGRUI = PGRUI;
// ui.js is the first deferred script: the page is parsed, the other scripts have not run yet.
dom.upgrade(document);
document.documentElement.dataset.pgrUi = 'shadcn';
