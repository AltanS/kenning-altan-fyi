/** Who writes, who checks and what it costs, before anything is sent. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { connectionName, connectionOf, isFree, isOneModel, pricesOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessPrice, longUsd } from '#app/lib/own-course/estimate';
import type { MakerModels, MakerSize } from '#app/lib/own-course/run';
import { cn } from '#app/lib/utils';
import { Fact, Facts } from './facts';
import { ModelLabel } from './model-label';
import { Panel } from './panel';
import { useMoney } from './use-format';

export interface ModelFactsProps {
  models: CourseModels;
  chosen: MakerModels;
  size: MakerSize;
  /** What the learner should know about these models. */
  children?: ReactNode;
}

function PriceLine({ label, usd, isMain = false }: { label: string; usd: number; isMain?: boolean }) {
  const { t } = useTranslation('own');
  const money = useMoney();
  return (
    <li className={cn('flex items-baseline justify-between gap-3', isMain ? 'font-semibold' : 'text-muted-foreground')}>
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{t('about', { price: money(usd) })}</span>
    </li>
  );
}

function Price({ models, chosen, size }: Omit<ModelFactsProps, 'children'>) {
  const { t } = useTranslation('own');
  const money = useMoney();
  if (isFree(models)) return t('priceFree');
  const prices = pricesOf(models);
  const price = guessPrice(prices, size);
  if (price === null) {
    const connection = connectionOf(prices.advanced === undefined ? chosen.advanced : chosen.fast, models.connections);
    return t('priceUnknown', { provider: connection === null ? '' : connectionName(connection), limit: money(models.limitUsd) });
  }
  return (
    <>
      <ul className="grid max-w-xs gap-1">
        <PriceLine label={t('pricePlan')} usd={price.planUsd} />
        <PriceLine label={t('priceCourse')} usd={price.restUsd} isMain />
        <PriceLine label={t('priceLong')} usd={longUsd(price.restUsd, models.limitUsd)} />
      </ul>
      <p className="mt-2 text-muted-foreground">{t('priceFirst')}</p>
    </>
  );
}

export function ModelFacts({ models, chosen, size, children }: ModelFactsProps) {
  const { t } = useTranslation(['own', 'ai']);
  return (
    <Panel title={t('waysTitle')}>
      <Facts>
        <Fact term={t('writes')}>
          <span className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 font-semibold">
              <ModelLabel id={chosen.advanced.model} name={models.facts.advanced?.info?.name} />
            </span>
            <Link to={MODELS_PATH} className="relative shrink-0 underline underline-offset-4 after:absolute after:-inset-3.5 hover:no-underline">
              {t('change')}
            </Link>
          </span>
        </Fact>
        <Fact term={t('checks')}>
          <p className="font-semibold">
            <ModelLabel id={chosen.fast.model} name={models.facts.fast?.info?.name} />
          </p>
          <p className="mt-1 text-muted-foreground">{isOneModel(models) ? t('ai:role.sameModel') : `${t('checksHint')} ${t('checksRead')}`}</p>
        </Fact>
        <Fact term={t('price')}>
          <Price models={models} chosen={chosen} size={size} />
        </Fact>
      </Facts>
      {children}
    </Panel>
  );
}
