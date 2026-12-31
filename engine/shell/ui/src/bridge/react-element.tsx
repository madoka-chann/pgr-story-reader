/*
 * Base for the custom elements that let the plain-script modules use shadcn/ui controls.
 *
 * Each element renders one React tree into a light-DOM mount point of its own, so Tailwind and
 * the reader's CSS both reach it, and so does document.querySelector. The element keeps the API
 * of the native control it stands in for (value, checked, disabled, change/input events), which
 * is what the existing modules and tests address.
 */
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ReactNode } from 'react';

export abstract class ReactElement extends HTMLElement {
  protected root?: Root;
  protected mount?: HTMLElement;
  private queued = false;

  constructor() {
    super();
    // Base UI renders hidden native inputs inside the control; their own input/change events must
    // not reach page code as if the element had changed (it emits its own, once). Added first, so it
    // runs before any listener the page adds to the element.
    for (const type of ['input', 'change']) {
      this.addEventListener(type, e => {
        if (e.target !== this) e.stopImmediatePropagation();
      });
    }
  }

  /** Rendered into the mount point. Read state from the element itself. */
  protected abstract view(): ReactNode;

  connectedCallback() {
    if (!this.mount) {
      // Its own tag, so page selectors such as `.x span` never pick up the mount point.
      this.mount = document.createElement('pgr-mount');
      this.mount.dataset.pgrMount = '';
      this.mount.className = 'contents';
      this.append(this.mount);
      this.root = createRoot(this.mount);
    } else if (this.mount.parentNode !== this) {
      // A caller cleared the children (replaceChildren) while the element was detached.
      this.append(this.mount);
    }
    // Synchronous first render: callers measure and focus right after inserting the control.
    flushSync(() => this.root!.render(this.view()));
  }

  disconnectedCallback() {
    // A module may move the control (e.g. into the reading toolbar); only unmount when it is gone.
    queueMicrotask(() => {
      if (!this.isConnected && this.root) {
        this.root.unmount();
        this.root = undefined;
        this.mount?.remove();
        this.mount = undefined;
      }
    });
  }

  /** Re-render after a property change. Batched to one render per task. */
  protected update(sync = false) {
    if (!this.root) return;
    if (sync) {
      flushSync(() => this.root!.render(this.view()));
      return;
    }
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.root?.render(this.view());
    });
  }

  protected emit(type: 'change' | 'input') {
    this.dispatchEvent(new Event(type, { bubbles: true }));
  }

  protected bool(name: string) {
    return this.hasAttribute(name);
  }
  protected setBool(name: string, value: boolean) {
    this.toggleAttribute(name, !!value);
  }

  /** The accessible name the native control would have had. */
  protected get accessibleName() {
    return this.getAttribute('aria-label') || this.getAttribute('label') || this.title || undefined;
  }

  /** Popups render at body; inside the always-dark stage they carry its palette with them. */
  protected get surfaceClass() {
    return this.closest('.pgr-stage-surface, .pgr-immersive, body.pgr-cinema') ? 'pgr-stage-surface dark' : '';
  }

  focus(options?: FocusOptions) {
    this.querySelector<HTMLElement>('[data-pgr-focus], [data-slot=slider-thumb] input[type=range]')?.focus(options);
  }
  blur() {
    this.querySelector<HTMLElement>('[data-pgr-focus], [data-slot=slider-thumb] input[type=range]')?.blur();
  }
}
