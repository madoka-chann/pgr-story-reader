/*
 * <pgr-switch>, <pgr-checkbox> and <pgr-slider>: shadcn controls with the API of
 * <input type=checkbox> and <input type=range> (checked / value, min, max, step, disabled,
 * and the "input" and "change" events), so existing settings code keeps working.
 */
import { ReactElement } from './react-element';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';

abstract class CheckElement extends ReactElement {
  static observedAttributes = ['checked', 'disabled', 'aria-label', 'label', 'title'];
  private _checked: boolean | null = null;
  attributeChangedCallback() {
    this.update();
  }
  get checked() {
    return this._checked ?? this.hasAttribute('checked');
  }
  set checked(v: boolean) {
    this._checked = !!v;
    this.update();
  }
  get defaultChecked() {
    return this.hasAttribute('checked');
  }
  get disabled() {
    return this.bool('disabled');
  }
  set disabled(v: boolean) {
    this.setBool('disabled', v);
  }
  get type() {
    return 'checkbox';
  }
  get value() {
    return this.getAttribute('value') ?? 'on';
  }
  /** Activate like a click on a native checkbox: toggles and fires input + change. */
  click() {
    if (this.disabled) return;
    (this.querySelector('[data-pgr-focus]') as HTMLElement | null)?.click();
  }
  protected toggle(v: boolean) {
    this._checked = v;
    this.update(true);
    this.emit('input');
    this.emit('change');
  }
}

export class PgrSwitch extends CheckElement {
  protected view() {
    return (
      <Switch
        data-pgr-focus=""
        checked={this.checked}
        disabled={this.disabled}
        aria-label={this.accessibleName}
        title={this.title || undefined}
        onCheckedChange={v => this.toggle(!!v)}
      />
    );
  }
}

export class PgrCheckbox extends CheckElement {
  protected view() {
    return (
      <Checkbox
        data-pgr-focus=""
        checked={this.checked}
        disabled={this.disabled}
        aria-label={this.accessibleName}
        title={this.title || undefined}
        onCheckedChange={v => this.toggle(!!v)}
      />
    );
  }
}

/*
 * orientation="vertical" draws it upright. Base UI puts the minimum at the bottom; add `inverted`
 * for a scroll position, where the minimum is the top (as a native range in vertical-lr writing
 * mode). The element's value stays the caller's; only the drawn track is flipped, and the thumb
 * announces the element's aria-valuetext, or its value, rather than the flipped number.
 */
export class PgrSlider extends ReactElement {
  static observedAttributes = ['min', 'max', 'step', 'value', 'disabled', 'aria-label', 'label', 'title', 'orientation', 'inverted', 'aria-valuetext'];
  private _value: number | null = null;
  constructor() {
    super();
    // Flipped, Base UI's Home (its minimum, drawn at the bottom) would jump to the end. Home and
    // End keep their meaning for the caller's value: the start and the end, as on a scroll bar.
    this.addEventListener('keydown', e => {
      if (!this.inverted || this.disabled || (e.key !== 'Home' && e.key !== 'End')) return;
      e.preventDefault();
      e.stopPropagation();
      const n = this.clamp(Number(e.key === 'Home' ? this.min : this.max));
      if (n === this.valueAsNumber) return;
      this._value = n;
      this.update(true);
      this.emit('input');
      this.emit('change');
    }, true);
  }
  attributeChangedCallback(name: string) {
    if (name === 'value') this._value = null;
    this.update();
  }
  private num(name: string, fallback: number) {
    const n = Number(this.getAttribute(name));
    return this.hasAttribute(name) && Number.isFinite(n) ? n : fallback;
  }
  get min() {
    return String(this.num('min', 0));
  }
  set min(v: string | number) {
    this.setAttribute('min', String(v));
  }
  get max() {
    return String(this.num('max', 100));
  }
  set max(v: string | number) {
    this.setAttribute('max', String(v));
  }
  get step() {
    return String(this.num('step', 1));
  }
  set step(v: string | number) {
    this.setAttribute('step', String(v));
  }
  private clamp(n: number) {
    const min = Number(this.min), max = Number(this.max), step = Number(this.step) || 1;
    if (!Number.isFinite(n)) n = min + (max - min) / 2;
    const decimals = (String(step).split('.')[1] || '').length;
    const snapped = min + Math.round((n - min) / step) * step;
    // Round to the step's precision: 0.35, not 0.35000000000000003.
    return Math.min(max, Math.max(min, Number(snapped.toFixed(decimals))));
  }
  get valueAsNumber() {
    return this.clamp(this._value ?? this.num('value', NaN));
  }
  set valueAsNumber(v: number) {
    this._value = this.clamp(Number(v));
    this.update();
  }
  get value() {
    return String(this.valueAsNumber);
  }
  set value(v: string) {
    this.valueAsNumber = Number(v);
  }
  get disabled() {
    return this.bool('disabled');
  }
  set disabled(v: boolean) {
    this.setBool('disabled', v);
  }
  get type() {
    return 'range';
  }
  get orientation(): 'horizontal' | 'vertical' {
    return this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';
  }
  private get inverted() {
    return this.bool('inverted');
  }
  /** Between the element's value and the drawn one; flipping twice is the identity. */
  private flip(n: number) {
    return this.inverted ? Number(this.min) + Number(this.max) - n : n;
  }
  protected view() {
    const value = this.valueAsNumber;
    const text = this.getAttribute('aria-valuetext');
    return (
      <Slider
        className="pgr-slider"
        value={[this.flip(value)]}
        min={Number(this.min)}
        max={Number(this.max)}
        step={Number(this.step)}
        orientation={this.orientation}
        disabled={this.disabled}
        thumbLabel={this.accessibleName}
        getAriaValueText={text || this.inverted ? () => text || String(this.valueAsNumber) : undefined}
        // "edge" hides the thumb until it has measured itself, which never happens for a slider first
        // drawn inside a closed panel (the sound card). Centre alignment needs no measurement.
        thumbAlignment="center"
        onValueChange={v => {
          const n = this.clamp(this.flip(Array.isArray(v) ? v[0] : v));
          if (n === this.valueAsNumber) return;
          this._value = n;
          this.update(true);
          this.emit('input');
        }}
        onValueCommitted={() => this.emit('change')}
      />
    );
  }
}
