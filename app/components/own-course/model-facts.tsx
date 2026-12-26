/** Who writes, who checks and what it costs, before anything is sent. */
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { PriceGuess } from '#app/lib/own-course/estimate';
import { Fact, Facts } from './facts';
import { ModelLabel } from './model-label';
import type { ModelChoice } from './use-choice';
import { useMoney } from './use-format';

export function ModelFacts({ choice, price }: { choice: ModelChoice; price: PriceGuess | null | undefined }) {
  const { t } = useTranslation('own');
  const money = useMoney();
  return (
    <Facts>
      <Fact term={t('writes')}>
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0">
            <ModelLabel id={choice.models.advanced} />
          </span>
          <Link to="/settings#model" className="relative underline underline-offset-4 after:absolute after:-inset-3.5 hover:no-underline">
            {t('change')}
          </Link>
        </span>
      </Fact>
      <Fact term={t('checks')}>
        <p>
          <ModelLabel id={choice.models.fast} />
        </p>
        <p className="text-muted-foreground">{t('checksHint')}</p>
      </Fact>
      {price !== undefined && (
        <Fact term={t('price')}>
          {price === null
            ? t('priceUnknown', { limit: money(choice.limitUsd) })
            : t('priceWish', { plan: money(price.planUsd), low: money(price.lowUsd), high: money(price.highUsd) })}
        </Fact>
      )}
    </Facts>
  );
}
