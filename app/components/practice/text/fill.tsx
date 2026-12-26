/** A sentence of the interface with an element in the place of a value: "You wrote [okulda]." */
import type { ReactNode } from 'react';

/** Pass this as the value to `t`. The character is from a private range, so no copy and no answer holds it. */
export const SLOT = '\uE000';

/**
 * One full stop where an answer that is a sentence stands in a sentence of the interface. Without it the screen said
 * "Here it is Ich bin müde.." and "Du hast Ich ist müde. gewählt."
 */
export function quote(text: string, answer: string) {
  if (!text.includes(`${SLOT}.`)) return { text, answer: answer.replace(/\.$/u, '') };
  return { text: /[.?!]$/u.test(answer) ? text.replace(`${SLOT}.`, SLOT) : text, answer };
}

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
