/** The maker as the page sees it, and the price of a pair of models. */
import { useEffect, useSyncExternalStore } from 'react';

import { maker, priceName, type MakerSnapshot } from '#app/lib/own-course/client';
import type { PriceGuess } from '#app/lib/own-course/estimate';
import type { Models } from '#app/lib/own-course/model-choice';

export function useMaker(): MakerSnapshot {
  return useSyncExternalStore(maker.subscribe, maker.snapshot, maker.serverSnapshot);
}

/** undefined while it is not answered, null when a price is unknown. */
export function usePrice(models: Models | null): PriceGuess | null | undefined {
  const { prices } = useMaker();
  const advanced = models?.advanced;
  const fast = models?.fast;
  useEffect(() => {
    if (advanced !== undefined && fast !== undefined) maker.send({ type: 'price', models: { advanced, fast } });
  }, [advanced, fast]);
  return models === null ? undefined : prices.get(priceName(models));
}
