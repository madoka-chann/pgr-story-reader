/*
 * <pgr-select>: the shadcn Select with the API of a native <select>.
 *
 * Options are plain <option> children, as with a native select, so existing code keeps calling
 * add(new Option(...)), replaceChildren(...), .options, .value and listening for "change".
 * The children are data only (hidden by CSS); the visible control is the React tree.
 */
import { ReactElement } from './react-element';
import { portalContainer } from './portal';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Item = { value: string; label: string; disabled: boolean; title?: string };

export class PgrSelect extends ReactElement {
  static observedAttributes = ['disabled', 'aria-label', 'label', 'size', 'placeholder', 'title'];
  private _value: string | null = null;
  // Options change through ordinary DOM calls; ignore the React tree's own mutations. A caller's
  // replaceChildren() also removes the mount point, which is put back (the root stays attached to it).
  private observer = new MutationObserver(records => {
    if (this.mount && this.mount.parentNode !== this) this.append(this.mount);
    if (records.some(r => !this.mount?.contains(r.target))) this.update();
  });

  connectedCallback() {
    super.connectedCallback();
    this.observer.observe(this, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['value', 'disabled', 'label', 'selected', 'title'] });
  }
  disconnectedCallback() {
    this.observer.disconnect();
    super.disconnectedCallback();
  }
  attributeChangedCallback() {
    this.update();
  }

  /* --- native <select> surface --- */
  get options(): HTMLOptionElement[] {
    return [...this.children].filter((n): n is HTMLOptionElement => n instanceof HTMLOptionElement);
  }
  get length() {
    return this.options.length;
  }
  item(i: number) {
    return this.options[i] ?? null;
  }
  add(option: HTMLOptionElement, before?: HTMLOptionElement | number | null) {
    const ref = typeof before === 'number' ? this.options[before] : before;
    if (ref && ref.parentNode === this) this.insertBefore(option, ref);
    else this.append(option);
  }
  remove(index?: number) {
    if (index === undefined) super.remove();
    else this.options[index]?.remove();
  }
  get selectedIndex() {
    const opts = this.options;
    if (this._value === null) {
      const marked = opts.findIndex(o => o.defaultSelected);
      return opts.length ? Math.max(0, marked) : -1;
    }
    return opts.findIndex(o => o.value === this._value);
  }
  set selectedIndex(i: number) {
    const o = this.options[i];
    this._value = o ? o.value : '\u0000';
    this.update();
  }
  get selectedOptions() {
    const o = this.options[this.selectedIndex];
    return o ? [o] : [];
  }
  get value() {
    return this.options[this.selectedIndex]?.value ?? '';
  }
  set value(v: string) {
    this._value = String(v ?? '');
    this.update();
  }
  get disabled() {
    return this.bool('disabled');
  }
  set disabled(v: boolean) {
    this.setBool('disabled', v);
  }
  get type() {
    return 'select-one';
  }

  protected items(): Item[] {
    return this.options.map(o => ({ value: o.value, label: o.label || o.textContent || o.value, disabled: o.disabled, title: o.title || undefined }));
  }

  /** The value of the selected option, or null when there is none. */
  protected get current() {
    const index = this.selectedIndex;
    return index >= 0 ? (this.options[index]?.value ?? null) : null;
  }

  /** A choice made in the control: fires input and change like the native element. */
  protected choose(value: unknown) {
    if (value === null || value === undefined || String(value) === this.value) return;
    this._value = String(value);
    this.update(true);
    this.emit('input');
    this.emit('change');
  }

  protected view() {
    const items = this.items();
    const size = this.getAttribute('size') === 'default' ? 'default' : 'sm';
    return (
      <Select
        items={items}
        value={this.current}
        disabled={this.disabled}
        onValueChange={value => this.choose(value)}
      >
        <SelectTrigger
          size={size}
          data-pgr-focus=""
          aria-label={this.accessibleName}
          title={this.title || undefined}
          className="pgr-select-trigger max-w-full min-w-0"
        >
          <SelectValue placeholder={this.getAttribute('placeholder') || undefined} />
        </SelectTrigger>
        <SelectContent container={portalContainer(this)} className={this.surfaceClass} alignItemWithTrigger={false}>
          {items.map(item => (
            <SelectItem key={item.value} value={item.value} disabled={item.disabled} title={item.title}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
}
