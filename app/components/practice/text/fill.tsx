/** A sentence of the interface with an element in the place of a value: "You wrote [okulda]." */
import type { ReactNode } from 'react';

/** Pass this as the value to `t`. The character is from a private range, so no copy and no answer holds it. */
export const SLOT = '\uE000';

export function Fill({ text, children }: { text: string; children: ReactNode }) {
  const [before, after] = text.split(SLOT);
  return (
    <>
      {before}
      {after !== undefined && children}
      {after}
    </>
  );
}
