/*
 * <pgr-dialog>: the reader's shared panel, a shadcn (Base UI) Dialog with the API of a native
 * <dialog>.
 *
 * The plain-script modules open it with showModal(), close it with close(), read .open, listen for
 * "close" and "cancel", scroll it through scrollTop, and fill #dialogBody themselves. The popup is
 * portalled into this element (not body) and kept mounted while closed, so #dialogTitle,
 * #dialogClose and #dialogBody exist from the start, sit inside #dialog, and classes put on #dialog
 * (quick-word, pgr-reading-settings, …) reach them through ordinary descendant selectors.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { XIcon } from 'lucide-react';
import { ReactElement } from './react-element';
import { Button } from '@/components/ui/button';
import { cn } from 'cn';

export class PgrDialog extends ReactElement {
  private _open = false;
  private listeners = new Set<() => void>();
  private programmatic = false;
  private subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private snapshot = () => this._open;

  get open() {
    return this._open;
  }
  set open(v: boolean) {
    if (v) this.showModal();
    else this.close();
  }
  get returnValue() {
    return '';
  }

  private setOpen(v: boolean) {
    if (this._open === v) return;
    this._open = v;
    this.toggleAttribute('open', v);
    flushSync(() => this.listeners.forEach(fn => fn()));
  }
  showModal() {
    this.setOpen(true);
  }
  show() {
    this.setOpen(true);
  }
  close() {
    this.programmatic = true;
    this.setOpen(false);
    this.programmatic = false;
  }

  /** The popup scrolls (its header is sticky), as the native dialog itself did. */
  private get scroller() {
    return this.querySelector<HTMLElement>('[data-slot=dialog-content]');
  }
  get scrollTop() {
    return this.scroller?.scrollTop ?? 0;
  }
  set scrollTop(v: number) {
    const s = this.scroller;
    if (s) s.scrollTop = v;
  }
  get scrollHeight() {
    return this.scroller?.scrollHeight ?? 0;
  }
  get clientHeight() {
    return this.scroller?.clientHeight ?? 0;
  }
  scrollTo(...args: any[]) {
    (this.scroller?.scrollTo as any)?.(...args);
  }

  protected view() {
    return <ReaderDialog host={this} subscribe={this.subscribe} snapshot={this.snapshot} />;
  }

  /** Called by the React tree when Base UI asks to close (Escape, outside press, close button). */
  requestClose(reason: string, cancel: () => void, event?: Event) {
    // A native modal <dialog> opened on top of this one (e.g. the video archive) owns Escape and
    // presses outside this popup: leave them to it.
    const above = [...document.querySelectorAll('dialog')].some(d => d.matches(':modal') && !this.contains(d));
    if (above && (reason === 'escape-key' || reason === 'outside-press')) return cancel();
    if (reason === 'escape-key') {
      if (event?.defaultPrevented) return cancel();
      const ev = new Event('cancel', { cancelable: true });
      this.dispatchEvent(ev);
      if (ev.defaultPrevented) return cancel();
    }
    this.close();
  }
  closed() {
    this.dispatchEvent(new Event('close'));
  }
  scrolled() {
    this.dispatchEvent(new Event('scroll'));
  }
}

function ReaderDialog({ host, subscribe, snapshot }: { host: PgrDialog; subscribe: (fn: () => void) => () => void; snapshot: () => boolean }) {
  const open = useSyncExternalStore(subscribe, snapshot);
  const [container] = useState(() => host);
  // "close" is fired once the dialog has actually closed, as the native element does.
  const [was, setWas] = useState(open);
  useEffect(() => {
    if (was && !open) host.closed();
    setWas(open);
  }, [open]);
  // The native dialog lived in the top layer, above a fullscreen stage. The popup does the same
  // as a manual popover; its ::backdrop dims the page.
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = popup.current;
    if (!el?.showPopover) return;
    try {
      if (open && !el.matches(':popover-open')) el.showPopover();
      if (!open && el.matches(':popover-open')) el.hidePopover();
    } catch {}
  }, [open]);
  return (
    <DialogPrimitive.Root
      // Like the native showModal(): focus stays inside, but the page's scrolling is left to the
      // reader, which locks it itself where it must (reading-layout.css) without a scrollbar gutter.
      modal="trap-focus"
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        host.requestClose(details.reason, () => details.cancel(), details.event as Event | undefined);
      }}
    >
      <DialogPrimitive.Portal container={container} keepMounted>
        <DialogPrimitive.Popup
          ref={popup}
          // Search mounts its input after showModal; resolve it when the focus trap activates.
          initialFocus={host.dataset.archivePanel === 'search' ? () => host.querySelector<HTMLInputElement>('#ls-query') ?? true : undefined}
          popover="manual"
          data-slot="dialog-content"
          className={cn(
            'pgr-dialog-popup fixed inset-0 m-auto h-fit w-[min(720px,calc(100%-22px))] max-h-[88dvh] overflow-auto overscroll-contain p-0',
            'backdrop:bg-black/40',
            'rounded-xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10 outline-none',
            'data-open:animate-in data-open:fade-in-0 data-open:zoom-in-98 [animation-duration:120ms]',
          )}
          onScroll={() => host.scrolled()}
          // A press on the ::backdrop lands on the popup itself, outside its box: close, as the native dialog did.
          onClick={e => {
            if (e.target !== e.currentTarget) return;
            const r = e.currentTarget.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) host.close();
          }}
        >
          <div data-slot="dialog-header" className="dialoghead sticky top-0 z-[2] flex items-center justify-between gap-3 border-b border-border bg-popover px-[22px] py-3">
            <DialogPrimitive.Title id="dialogTitle" data-slot="dialog-title" className="min-w-0 text-[22px] leading-snug font-semibold" />
            <Button id="dialogClose" variant="ghost" size="icon" className="pgr-icon shrink-0" aria-label="关闭" title="关闭" onClick={() => host.close()}>
              <XIcon className="size-5" />
            </Button>
          </div>
          <div id="dialogBody" />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
