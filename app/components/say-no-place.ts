import type { TFunction } from 'i18next';

import { withToast } from '#app/lib/shell/late-toast';

/** The question has gone by then, so the page says it in a toast. Two sentences take a while to read. */
const READING_MS = 12_000;

/** After "Add them", when the history of the account was full. The lookups stay where they were. */
export function sayNoPlace({ noPlace }: { noPlace: number }, t: TFunction): void {
  if (noPlace === 0) return;
  withToast((toast) => toast(t('leftOver.noPlace', { count: noPlace }), { duration: READING_MS }));
}
