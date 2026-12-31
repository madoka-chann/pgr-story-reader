/*
 * <pgr-radio-group>: the shadcn RadioGroup with the API of a native <select> (options, value,
 * disabled, the "input" and "change" events), for a short choice shown all at once.
 *
 * As with <pgr-select>, the choices are plain <option> children, kept as data and hidden by CSS.
 */
import { PgrSelect } from './select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export class PgrRadioGroup extends PgrSelect {
  get type() {
    return 'radio';
  }

  protected view() {
    const items = this.items();
    const current = this.current;
    // Focus lands on the checked choice, as it does in a native radio group.
    const focus = items.some(i => i.value === current) ? current : items[0]?.value;
    return (
      <RadioGroup
        className="pgr-radio-group flex flex-wrap gap-x-4 gap-y-2"
        value={current}
        disabled={this.disabled}
        aria-label={this.accessibleName}
        onValueChange={value => this.choose(value)}
      >
        {items.map(item => (
          <label key={item.value} className="inline-flex items-center gap-2 text-sm leading-none" title={item.title} data-disabled={item.disabled || this.disabled ? '' : undefined}>
            <RadioGroupItem value={item.value} disabled={item.disabled} data-pgr-focus={item.value === focus ? '' : undefined} />
            {item.label}
          </label>
        ))}
      </RadioGroup>
    );
  }
}
