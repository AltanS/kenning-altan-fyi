/** Who writes, who checks and what it costs, before anything is sent. */
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { connectionName, connectionOf, isFree, isOneModel, pricesOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessPrice, longUsd } from '#app/lib/own-course/estimate';
import type { MakerModels, MakerSize } from '#app/lib/own-course/run';
import { Fact, Facts } from './facts';
import { ModelLabel } from './model-label';
import { useMoney } from './use-format';

export interface ModelFactsProps {
  models: CourseModels;
  chosen: MakerModels;
  size: MakerSize;
}

export function ModelFacts({ models, chosen, size }: ModelFactsProps) {
  const { t } = useTranslation(['own', 'ai']);
  const money = useMoney();

  function priceText(): string {
    if (isFree(models)) return t('priceFree');
    const prices = pricesOf(models);
    const price = guessPrice(prices, size);
    if (price !== null) {
      return t('priceWish', { plan: money(price.planUsd), rest: money(price.restUsd), long: money(longUsd(price.restUsd, models.limitUsd)) });
    }
    const connection = connectionOf(prices.advanced === undefined ? chosen.advanced : chosen.fast, models.connections);
    return t('priceUnknown', { provider: connection === null ? '' : connectionName(connection), limit: money(models.limitUsd) });
  }

  return (
    <Facts>
      <Fact term={t('writes')}>
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0">
            <ModelLabel id={chosen.advanced.model} name={models.facts.advanced?.info?.name} />
          </span>
          <Link to={MODELS_PATH} className="relative underline underline-offset-4 after:absolute after:-inset-3.5 hover:no-underline">
            {t('change')}
          </Link>
        </span>
      </Fact>
      <Fact term={t('checks')}>
        <p>
          <ModelLabel id={chosen.fast.model} name={models.facts.fast?.info?.name} />
        </p>
        <p className="text-muted-foreground">{isOneModel(models) ? t('ai:role.sameModel') : `${t('checksHint')} ${t('checksRead')}`}</p>
      </Fact>
      <Fact term={t('price')}>{priceText()}</Fact>
    </Facts>
  );
}
