/** One line of a form with a box or a circle to tick. The whole line takes the tap, and a ticked line is tinted. */
import type { ComponentProps, ReactNode } from 'react';

export interface ChoiceRowProps extends Omit<ComponentProps<'input'>, 'type' | 'className' | 'children'> {
  type: 'checkbox' | 'radio';
  children: ReactNode;
}

export function ChoiceRow({ children, ...input }: ChoiceRowProps) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-surface-subtle has-checked:bg-target-subtle">
      <input {...input} className="mt-px size-4.5 shrink-0 accent-primary" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}
