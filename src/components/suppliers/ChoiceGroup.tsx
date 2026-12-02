import { cn } from '@/lib/utils';

interface ChoiceGroupProps<T extends string> {
  /** Given to the group, so a label or an error check can point at it. */
  id?: string;
  label: string;
  value: T | '';
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}

/** Buttons side by side where exactly one is chosen (a radio group), styled like the payment sheet's switch. */
export function ChoiceGroup<T extends string>({ id, label, value, options, onChange, invalid, describedBy, className }: ChoiceGroupProps<T>) {
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      tabIndex={-1}
      className={cn('grid gap-1 rounded-lg bg-muted p-1 focus-visible:outline-none', invalid && 'ring-1 ring-destructive', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'rounded-md px-2 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
