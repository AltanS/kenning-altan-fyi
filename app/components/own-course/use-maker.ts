/** The maker as the page sees it. */
import { useSyncExternalStore } from 'react';

import { maker, type MakerSnapshot } from '#app/lib/own-course/client';
import { guessPrice, type PriceGuess } from '#app/lib/own-course/estimate';
import { LISTED_PRICES } from '#app/lib/own-course/listed-prices';
import type { Models } from '#app/lib/own-course/model-choice';
import type { Account } from '#app/lib/own-course/old-account';
import type { MakerProblem } from '#app/lib/own-course/problem';

export function useRun(): MakerSnapshot {
  return useSyncExternalStore(maker.subscribe, maker.snapshot, maker.serverSnapshot);
}

// ───────────────────────── for settings/model-*.tsx, until they go (old-account.ts) ─────────────────────────

const NOT_CONNECTED: Account = { connected: false };

interface OldSnapshot extends MakerSnapshot {
  account: Account;
  accountProblem: MakerProblem | null;
}

export function useMaker(): OldSnapshot {
  return { ...useRun(), account: NOT_CONNECTED, accountProblem: null };
}

export function usePrice(models: Models | null): PriceGuess | null | undefined {
  if (models === null) return undefined;
  return guessPrice({ advanced: LISTED_PRICES.get(models.advanced), fast: LISTED_PRICES.get(models.fast) }, 'course');
}
