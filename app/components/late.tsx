import type { ComponentType } from 'react';

import { latePart, useLatePart } from '#app/lib/shell/late-part';

/**
 * A component that comes after the first text, and draws nothing until then.
 * Create it once, outside of any component. See `late-part.ts` for the rule.
 */
export function late<Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
  const part = latePart(load);
  return function Late(props: Props) {
    const Part = useLatePart(part);
    return Part === null ? null : <Part {...props} />;
  };
}
