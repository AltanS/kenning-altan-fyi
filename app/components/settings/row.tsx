import { useId, type ReactNode } from 'react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { Switch } from '#app/components/ui/switch';
import { cn } from '#app/lib/utils';

/** A link like `/settings#data` leads here and puts the focus on the heading (`use-section-link.ts`). */
export function SettingsSection({ id, title, hint, className, children }: { id?: string; title: string; hint?: string; className?: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className={cn('min-w-0', className)}>
      <h2 id={headingId} tabIndex={-1} className="font-display text-lg font-semibold tracking-tight outline-none">
        {title}
      </h2>
      {hint !== undefined && <p className="mt-0.5 max-w-[60ch] text-sm text-muted-foreground">{hint}</p>}
      {children}
    </section>
  );
}

/** One surface with its rows. Where a section has more than one, a title says what each is about. */
export function SettingsGroup({ title, hint, className, children }: { title?: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn(title === undefined ? 'mt-3' : 'mt-6 first-of-type:mt-4', className)}>
      {title !== undefined && <h3 className="text-sm font-semibold">{title}</h3>}
      {hint !== undefined && <p className="mt-0.5 max-w-[60ch] text-xs text-muted-foreground">{hint}</p>}
      <div className={cn('divide-y rounded-2xl border bg-card px-5 shadow-sm', title !== undefined && 'mt-2')}>{children}</div>
    </div>
  );
}

/** A label with an optional second line, and one control on the right. */
export function SettingsRow({ label, hint, labelId, children }: { label: ReactNode; hint?: ReactNode; labelId?: string; children?: ReactNode }) {
  return (
    <div className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b py-3 last:border-b-0">
      <div className="min-w-0">
        <div id={labelId} className="wrap-break-word hyphens-auto">
          {label}
        </div>
        {hint !== undefined && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="flex justify-end">{children}</div>
    </div>
  );
}

export interface Option<V extends string> {
  value: V;
  label: string;
}

export function SelectRow<V extends string>({
  label,
  hint,
  value,
  options,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  /** null while nothing was chosen. */
  value: V | null;
  options: readonly Option<V>[];
  placeholder?: string;
  onChange: (value: V) => void;
}) {
  const labelId = useId();
  return (
    <SettingsRow label={label} hint={hint} labelId={labelId}>
      <Select
        value={value ?? ''}
        onValueChange={(next) => {
          const option = options.find((candidate) => candidate.value === next);
          if (option !== undefined) onChange(option.value);
        }}
      >
        <SelectTrigger aria-labelledby={labelId} className="min-h-11 w-32 sm:w-44">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="min-h-11">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}

export function SwitchRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const labelId = useId();
  return (
    <SettingsRow label={label} hint={hint} labelId={labelId}>
      <Switch aria-labelledby={labelId} checked={checked} onCheckedChange={onChange} className="relative after:absolute after:-inset-3.5" />
    </SettingsRow>
  );
}
