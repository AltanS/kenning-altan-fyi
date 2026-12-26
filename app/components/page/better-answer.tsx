import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/page/text-button';
import { usePairName } from '#app/components/page/use-pair-name';
import type { Direction } from '#app/lib/page/pair';
import { megabytes, percent } from '#app/lib/page/sizes';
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
  const { t, i18n } = useTranslation(['translate', 'common']);
  const pair = usePairName(direction);
  const button = useRef<HTMLButtonElement>(null);
  const { offer, progress, outcome } = better;
  const isBusy = progress !== null;

  useEffect(() => {
    // A button that waits cannot hold the focus. Who came with the keyboard gets it back for the next try.
    if (outcome !== null && document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [outcome]);

  const label = (): string => {
    if (offer.bytes === undefined) return t('betterGet');
    return t('betterGetSize', { size: t('common:common.mb', { n: megabytes(offer.bytes, i18n.language) }) });
  };
  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <TextButton ref={button} pending={isBusy} onClick={onImprove} className="has-[>svg]:px-0">
          {isBusy ? t('betterGetting') : label()}
        </TextButton>
        {isBusy && progress > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {t('downloadedPercent', { n: percent(progress) })}
          </span>
        )}
      </div>
      {offer.needs === 'download' && offer.bytes === undefined && (
        <p className="text-xs text-muted-foreground">{t('firstCostUnknown', { pair })}</p>
      )}
      <output className="mt-1 block text-sm text-muted-foreground">{outcome !== null && t(OUTCOME[outcome])}</output>
    </div>
  );
}
