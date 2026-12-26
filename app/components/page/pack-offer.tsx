import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/page/text-button';
import { percent } from '#app/lib/page/sizes';

export interface PackOfferProps {
  label: string;
  /** What the tap costs, when the label does not say it. */
  cost: string | null;
  /** 0 to 1 from the tap until it is there, else null. */
  progress: number | null;
  /** What the last tap came to, in words. */
  outcome: string | null;
  /** Runs inside the tap: the browser starts its own engine only then. */
  onGet: () => void;
}

/** A quiet button that gets a language pack, beside something that already answers without it. */
export function PackOffer({ label, cost, progress, outcome, onGet }: PackOfferProps) {
  const { t } = useTranslation('translate');
  const button = useRef<HTMLButtonElement>(null);
  const isBusy = progress !== null;

  useEffect(() => {
    // A button that waits cannot hold the focus. Who came with the keyboard gets it back for the next try.
    if (outcome !== null && document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [outcome]);

  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <TextButton ref={button} pending={isBusy} onClick={onGet} className="has-[>svg]:px-0">
          {isBusy ? t('betterGetting') : label}
        </TextButton>
        {isBusy && progress > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {t('downloadedPercent', { n: percent(progress) })}
          </span>
        )}
      </div>
      {cost !== null && <p className="mt-1 text-xs text-muted-foreground">{cost}</p>}
      <output className="mt-1 block text-sm text-muted-foreground">{outcome}</output>
    </div>
  );
}
