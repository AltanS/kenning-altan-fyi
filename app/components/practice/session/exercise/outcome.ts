/** How a field looks once the answer is in. 'quiet': nobody said right or wrong. */
import type { Shown } from '../session-state';

export type Outcome = 'right' | 'miss' | 'quiet';

const OUTCOMES = {
  right: 'right',
  miss: 'miss',
  revealed: 'quiet',
  'not-checked': 'quiet',
} as const satisfies Record<Shown['kind'], Outcome>;

/** null while the learner still writes. */
export function outcomeOf(shown: Pick<Shown, 'kind'> | null): Outcome | null {
  return shown === null ? null : OUTCOMES[shown.kind];
}
