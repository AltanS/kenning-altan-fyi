/** What the foot of the plan says about where the answers are. */
import type { SignedInHint } from '#app/lib/auth/signed-in-hint';

/** While sync is paused nothing goes to the account, so the page does not say so. */
export function storedNote(hint: SignedInHint | null): 'storedHere' | 'storedInAccount' {
  return hint === null || hint.pause !== undefined ? 'storedHere' : 'storedInAccount';
}
