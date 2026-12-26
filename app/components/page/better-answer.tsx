import { useTranslation } from 'react-i18next';

import { PackOffer } from '#app/components/page/pack-offer';
import { usePackCost, useSizeText } from '#app/components/page/use-pack-cost';
import type { Direction } from '#app/lib/page/pair';
import type { BetterAnswer } from '#app/lib/page/translate-run';

const OUTCOME = {
  'tap-again': 'betterAgain',
  failed: 'betterFailed',
  offline: 'betterOffline',
} as const;

export interface BetterAnswerOfferProps {
  direction: Direction;
  better: BetterAnswer;
  /** Runs inside the tap: the browser starts its own engine only then. */
  onImprove: () => void;
}

/** A better engine can translate this. It is offered under the answer that is there, and the answer stays meanwhile. */
export function BetterAnswerOffer({ direction, better, onImprove }: BetterAnswerOfferProps) {
  const { t } = useTranslation('translate');
  const costOf = usePackCost(direction);
  const sizeOf = useSizeText();
  const { offer, progress, outcome } = better;
  const { bytes, needs } = offer;
  return (
    <PackOffer
      label={bytes === undefined ? t('betterGet') : t('betterGetSize', { size: sizeOf(bytes) })}
      cost={needs === 'download' && bytes === undefined ? costOf(bytes) : null}
      progress={progress}
      outcome={outcome === null ? null : t(OUTCOME[outcome])}
      onGet={onImprove}
    />
  );
}
