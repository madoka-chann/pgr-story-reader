/*
 * Plain-DOM builders for the plain-script modules. Elements without behaviour of their own
 * (button, input, textarea, badge, kbd, separator) are created as the native element with the
 * same classes and data-slot the shadcn component renders, so they are the shadcn component and
 * stay a real <button>/<input> for existing code and tests. Interactive controls are the
 * <pgr-*> elements (select.tsx, toggles.tsx).
 */
import type { ComponentType, SVGProps } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { cn } from 'cn';
import { buttonVariants } from '@/components/ui/button';
import { badgeVariants } from '@/components/ui/badge';
import { inputClass } from '@/components/ui/input';
import { textareaClass } from '@/components/ui/textarea';
import { kbdClass } from '@/components/ui/kbd';
import { icons } from './icons';

type Attrs = Record<string, string | number | boolean | null | undefined>;
export interface Common {
  cls?: string;
  attrs?: Attrs;
  title?: string;
  label?: string;
  disabled?: boolean;
}

function apply<T extends HTMLElement>(node: T, opts: Common = {}): T {
  // setAttribute: an <svg>'s className is a read-only SVGAnimatedString.
  if (opts.cls) node.setAttribute('class', cn(node.getAttribute('class') || '', opts.cls));
  if (opts.title) node.title = opts.title;
  if (opts.label) node.setAttribute('aria-label', opts.label);
  if (opts.disabled) (node as any).disabled = true;
  for (const [k, v] of Object.entries(opts.attrs || {})) {
    if (v === false || v == null) node.removeAttribute(k);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

/* ---------- icons ---------- */
const svgCache = new Map<string, string>();
function svgMarkup(Icon: ComponentType<SVGProps<SVGSVGElement>>, key: string) {
  let markup = svgCache.get(key);
  if (!markup) {
    const holder = document.createElement('div');
    const root = createRoot(holder);
    flushSync(() => root.render(<Icon aria-hidden="true" strokeWidth={1.7} />));
    markup = holder.innerHTML;
    root.unmount();
    svgCache.set(key, markup);
  }
  return markup;
}
/** A Lucide icon as an <svg> element. Unknown names fall back to a circle. */
export function icon(name: string, opts: Common & { size?: number } = {}) {
  const Icon = (icons as Record<string, ComponentType<SVGProps<SVGSVGElement>>>)[name] || icons.circle;
  const t = document.createElement('template');
  t.innerHTML = svgMarkup(Icon, name in icons ? name : 'circle');
  const svg = t.content.firstElementChild as SVGSVGElement;
  if (opts.size) {
    svg.setAttribute('width', String(opts.size));
    svg.setAttribute('height', String(opts.size));
  }
  svg.dataset.icon = 'inline-start';
  return apply(svg as unknown as HTMLElement, opts) as unknown as SVGSVGElement;
}

/* ---------- button ---------- */
export type Variant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link';
export type Size = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg';
export interface ButtonOptions extends Common {
  variant?: Variant;
  size?: Size;
  icon?: string;
  iconEnd?: string;
  pressed?: boolean;
  wrap?: boolean;
  href?: string;
  download?: string;
  type?: 'button' | 'submit' | 'reset';
}

export function buttonClass(variant: Variant = 'outline', size: Size = 'default', extra?: string) {
  return cn(buttonVariants({ variant, size }), extra);
}

/** A shadcn Button as a native <button> (or <a> with href). */
export function button(text: string | Node | Array<string | Node> | null, onClick?: ((e: MouseEvent) => void) | null, opts: ButtonOptions = {}) {
  const b = document.createElement(opts.href ? 'a' : 'button') as HTMLButtonElement & HTMLAnchorElement;
  if (opts.href) {
    b.href = opts.href;
    if (opts.download) b.download = opts.download;
  } else b.type = opts.type || 'button';
  b.dataset.slot = 'button';
  const variant = opts.variant || 'outline';
  const size = opts.size || 'default';
  b.dataset.variant = variant;
  b.dataset.size = size;
  b.className = buttonClass(variant, size, opts.wrap ? 'h-auto min-h-9 whitespace-normal py-1.5 text-start' : undefined);
  if (opts.icon) b.append(icon(opts.icon));
  if (text != null) b.append(...(Array.isArray(text) ? text : [text]));
  if (opts.iconEnd) {
    const end = icon(opts.iconEnd);
    end.dataset.icon = 'inline-end';
    b.append(end);
  }
  if (opts.pressed != null) setPressed(b, opts.pressed);
  if (onClick) b.addEventListener('click', onClick);
  return apply(b, opts);
}

/** An icon-only shadcn Button. The label is its accessible name and tooltip. */
export function iconButton(name: string, label: string, onClick?: ((e: MouseEvent) => void) | null, opts: ButtonOptions = {}) {
  const b = button(null, onClick, { variant: 'ghost', size: 'icon', ...opts, icon: undefined });
  b.classList.add('pgr-icon');
  b.append(icon(name));
  b.setAttribute('aria-label', label);
  if (!opts.title) b.title = label;
  return b;
}

/** The pressed look of a toggle button: shadcn's Toggle "on" state, plus aria-pressed. */
export function setPressed(b: Element, pressed: boolean) {
  b.setAttribute('aria-pressed', String(!!pressed));
  if (pressed) b.setAttribute('data-pressed', '');
  else b.removeAttribute('data-pressed');
}

/** Restyle an existing native button (kept for its listeners and attributes) as a shadcn Button. */
export function asButton<T extends HTMLElement>(b: T, variant: Variant = 'outline', size: Size = 'default', extra?: string): T {
  b.dataset.slot = 'button';
  b.dataset.variant = variant;
  b.dataset.size = size;
  b.className = cn(buttonClass(variant, size), b.className, extra);
  return b;
}

/* ---------- form fields ---------- */
export function input(opts: Common & {
  type?: string; value?: string; placeholder?: string; min?: number; max?: number; step?: number;
  onInput?: (v: string, e: Event) => void; onChange?: (v: string, e: Event) => void; onEnter?: (v: string, e: KeyboardEvent) => void;
} = {}) {
  const i = document.createElement('input');
  i.type = opts.type || 'text';
  i.dataset.slot = 'input';
  i.className = inputClass;
  if (opts.value != null) i.value = opts.value;
  if (opts.placeholder) i.placeholder = opts.placeholder;
  if (opts.min != null) i.min = String(opts.min);
  if (opts.max != null) i.max = String(opts.max);
  if (opts.step != null) i.step = String(opts.step);
  if (opts.onInput) i.addEventListener('input', e => opts.onInput!(i.value, e));
  if (opts.onChange) i.addEventListener('change', e => opts.onChange!(i.value, e));
  if (opts.onEnter) i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) opts.onEnter!(i.value, e); });
  return apply(i, opts);
}

/** Give an existing <input>/<textarea> the shadcn look without replacing it. */
export function asInput<T extends HTMLInputElement | HTMLTextAreaElement>(i: T, extra?: string): T {
  const area = i instanceof HTMLTextAreaElement;
  i.dataset.slot = area ? 'textarea' : 'input';
  i.className = cn(area ? textareaClass : inputClass, i.className, extra);
  return i;
}

export function textarea(opts: Common & { value?: string; placeholder?: string; rows?: number; onInput?: (v: string) => void } = {}) {
  const t = document.createElement('textarea');
  t.dataset.slot = 'textarea';
  t.className = textareaClass;
  if (opts.value != null) t.value = opts.value;
  if (opts.placeholder) t.placeholder = opts.placeholder;
  if (opts.rows) t.rows = opts.rows;
  if (opts.onInput) t.addEventListener('input', () => opts.onInput!(t.value));
  return apply(t, opts);
}

/* ---------- interactive controls (React-backed custom elements) ---------- */
export type Choice = [value: unknown, label: string, extra?: { disabled?: boolean; title?: string }];

/** <pgr-select> with these options; behaves like a native <select>. */
export function select(choices: Choice[], value: unknown, onChange?: ((v: string, e: Event) => void) | null, opts: Common & { size?: 'sm' | 'default'; placeholder?: string } = {}) {
  const s = document.createElement('pgr-select') as HTMLSelectElement;
  for (const [v, label, extra] of choices) {
    const o = new Option(label, String(v ?? ''));
    if (extra?.disabled) o.disabled = true;
    if (extra?.title) o.title = extra.title;
    s.append(o);
  }
  s.value = String(value ?? '');
  if (opts.size) s.setAttribute('size', opts.size);
  if (opts.placeholder) s.setAttribute('placeholder', opts.placeholder);
  if (onChange) s.addEventListener('change', e => onChange(s.value, e));
  return apply(s as unknown as HTMLElement, opts) as unknown as HTMLSelectElement;
}

/** <pgr-radio-group> with these choices; behaves like a native <select> shown as radio buttons. */
export function radioGroup(choices: Choice[], value: unknown, onChange?: ((v: string, e: Event) => void) | null, opts: Common = {}) {
  const s = document.createElement('pgr-radio-group') as HTMLSelectElement;
  for (const [v, label, extra] of choices) {
    const o = new Option(label, String(v ?? ''));
    if (extra?.disabled) o.disabled = true;
    if (extra?.title) o.title = extra.title;
    s.append(o);
  }
  s.value = String(value ?? '');
  if (onChange) s.addEventListener('change', e => onChange(s.value, e));
  return apply(s as unknown as HTMLElement, opts) as unknown as HTMLSelectElement;
}

export function switchControl(checked: boolean, onChange?: ((v: boolean, e: Event) => void) | null, opts: Common = {}) {
  const s = document.createElement('pgr-switch') as HTMLInputElement;
  s.checked = !!checked;
  if (onChange) s.addEventListener('change', e => onChange(s.checked, e));
  return apply(s as unknown as HTMLElement, opts) as unknown as HTMLInputElement;
}

export function checkbox(checked: boolean, onChange?: ((v: boolean, e: Event) => void) | null, opts: Common = {}) {
  const s = document.createElement('pgr-checkbox') as HTMLInputElement;
  s.checked = !!checked;
  if (onChange) s.addEventListener('change', e => onChange(s.checked, e));
  return apply(s as unknown as HTMLElement, opts) as unknown as HTMLInputElement;
}

export function slider(min: number, max: number, step: number, value: number, onInput?: ((v: number, e: Event) => void) | null, onChange?: ((v: number, e: Event) => void) | null, opts: Common = {}) {
  const r = document.createElement('pgr-slider') as HTMLInputElement;
  r.setAttribute('min', String(min));
  r.setAttribute('max', String(max));
  r.setAttribute('step', String(step));
  r.value = String(value);
  if (onInput) r.addEventListener('input', e => onInput(r.valueAsNumber, e));
  if (onChange) r.addEventListener('change', e => onChange(r.valueAsNumber, e));
  return apply(r as unknown as HTMLElement, opts) as unknown as HTMLInputElement;
}

/* ---------- display ---------- */
export function badge(text: string, opts: Common & { variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'link' } = {}) {
  const b = document.createElement('span');
  b.dataset.slot = 'badge';
  b.className = badgeVariants({ variant: opts.variant || 'secondary' });
  b.textContent = text;
  return apply(b, opts);
}

export function kbd(text: string, opts: Common = {}) {
  const k = document.createElement('kbd');
  k.dataset.slot = 'kbd';
  k.className = kbdClass;
  k.textContent = text;
  return apply(k, opts);
}

export function separator(opts: Common & { vertical?: boolean } = {}) {
  const d = document.createElement('div');
  d.dataset.slot = 'separator';
  d.setAttribute('role', 'separator');
  d.className = opts.vertical ? 'shrink-0 bg-border w-px self-stretch' : 'shrink-0 bg-border h-px w-full';
  return apply(d, opts);
}

/** A shadcn Field: label above the control, optional description below. */
export function field(labelText: string, control: Element, opts: Common & { description?: string; horizontal?: boolean } = {}) {
  const f = document.createElement('div');
  f.dataset.slot = 'field';
  f.setAttribute('role', 'group');
  f.className = opts.horizontal ? 'flex items-center justify-between gap-3' : 'grid gap-2';
  const l = document.createElement('label');
  l.dataset.slot = 'field-label';
  l.className = 'text-sm leading-snug font-medium select-none';
  l.textContent = labelText;
  if (control.id) l.htmlFor = control.id;
  f.append(l, control);
  if (opts.description) {
    const p = document.createElement('p');
    p.dataset.slot = 'field-description';
    p.className = 'text-sm leading-normal text-muted-foreground';
    p.textContent = opts.description;
    f.append(p);
  }
  return apply(f, opts);
}

/** A collapsible section (shadcn Collapsible look on a native <details>, which keeps .open). */
export function details(summary: string, content?: Node | Node[] | null, opts: Common & { open?: boolean } = {}) {
  const d = document.createElement('details');
  d.dataset.slot = 'collapsible';
  d.className = 'group/collapsible rounded-md border border-border';
  const s = document.createElement('summary');
  s.dataset.slot = 'collapsible-trigger';
  s.className = 'flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden';
  s.append(summary);
  const chevron = icon('chevron-down', { cls: 'size-4 text-muted-foreground transition-transform group-open/collapsible:rotate-180' });
  s.append(chevron);
  const body = document.createElement('div');
  body.dataset.slot = 'collapsible-content';
  body.className = 'border-t border-border px-3 py-3';
  if (content) body.append(...(Array.isArray(content) ? content : [content]));
  d.append(s, body);
  if (opts.open) d.open = true;
  return apply(d, opts);
}

/**
 * Turn static markup into shadcn controls: <button data-ui="button" data-variant data-size>
 * gets the Button classes, data-ui="icon-button" the icon Button look, <input data-ui="input">
 * the Input look, and data-icon="name" children become Lucide icons. Used for index.html, whose
 * controls exist before any script runs.
 */
export function upgrade(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-ui]')) {
    const kind = el.dataset.ui;
    delete el.dataset.ui;
    if (kind === 'button' || kind === 'icon-button') {
      const variant = (el.dataset.variant as Variant) || (kind === 'icon-button' ? 'ghost' : 'outline');
      const size = (el.dataset.size as Size) || (kind === 'icon-button' ? 'icon' : 'default');
      asButton(el, variant, size, kind === 'icon-button' ? 'pgr-icon' : undefined);
      if (kind === 'icon-button' && !el.title) el.title = el.getAttribute('aria-label') || '';
    } else if (kind === 'input' || kind === 'textarea') asInput(el as HTMLInputElement);
    else if (kind === 'kbd') {
      el.dataset.slot = 'kbd';
      el.className = cn(kbdClass, el.className);
    }
  }
  for (const holder of root.querySelectorAll<HTMLElement>('i[data-icon], span[data-icon]')) {
    const svg = icon(holder.dataset.icon!);
    for (const a of holder.getAttributeNames()) if (a !== 'data-icon') svg.setAttribute(a, holder.getAttribute(a)!);
    svg.dataset.icon = holder.dataset.position || 'inline-start';
    svg.removeAttribute('data-position');
    holder.replaceWith(svg);
  }
}
