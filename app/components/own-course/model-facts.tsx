/** Who writes, who checks and what it costs, before anything is sent. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { connectionName, connectionOf, isFree, isOneModel, pricesOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessPrice, longUsd } from '#app/lib/own-course/estimate';
import type { MakerModels, MakerSize } from '#app/lib/own-course/run';
import { cn } from '#app/lib/utils';
import { ModelBox } from './model-box';
import { Panel } from './panel';
import { useMoney } from './use-format';

export interface ModelFactsProps {
  models: CourseModels;
  chosen: MakerModels;
  size: MakerSize;
  /** What the learner should know about these models, and the button. */
  children?: ReactNode;
}

function PriceLine({ label, usd, isMain = false }: { label: string; usd: number; isMain?: boolean }) {
  const { t } = useTranslation('own');
  const money = useMoney();
  return (
    <li className={cn('flex items-baseline justify-between gap-3', isMain ? 'text-base font-semibold' : 'text-muted-foreground')}>
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{t('about', { price: money(usd) })}</span>
    </li>
  );
}

function Price({ models, chosen, size }: Omit<ModelFactsProps, 'children'>) {
  const { t } = useTranslation('own');
  const money = useMoney();
  if (isFree(models)) return <p>{t('priceFree')}</p>;
  const prices = pricesOf(models);
  const price = guessPrice(prices, size);
  if (price === null) {
    const connection = connectionOf(prices.advanced === undefined ? chosen.advanced : chosen.fast, models.connections);
    return <p>{t('priceUnknown', { provider: connection === null ? '' : connectionName(connection), limit: money(models.limitUsd) })}</p>;
  }
  return (
    <>
      <ul className="grid gap-1.5">
        <PriceLine label={t('pricePlan')} usd={price.planUsd} />
        <PriceLine label={t('priceCourse')} usd={price.restUsd} isMain />
        <PriceLine label={t('priceLong')} usd={longUsd(price.restUsd, models.limitUsd)} />
      </ul>
      <p className="mt-2.5 border-t pt-2.5 text-muted-foreground">{t('priceFirst')}</p>
    </>
  );
}

export function ModelFacts({ models, chosen, size, children }: ModelFactsProps) {
  const { t } = useTranslation(['own', 'ai']);
  return (
    <Panel
      title={t('waysTitle')}
      action={
        <Link to={MODELS_PATH} className="relative shrink-0 text-sm underline underline-offset-4 after:absolute after:-inset-3.5 hover:no-underline">
          {t('change')}
        </Link>
      }
    >
      <div className="grid gap-4 p-4">
        <dl className="grid gap-2">
          <ModelBox does="writes" id={chosen.advanced.model} name={models.facts.advanced?.info?.name} />
          <ModelBox does="checks" id={chosen.fast.model} name={models.facts.fast?.info?.name}>
            {isOneModel(models) ? t('ai:role.sameModel') : `${t('checksHint')} ${t('checksRead')}`}
          </ModelBox>
        </dl>
        <div className="rounded-lg border bg-surface-subtle px-3 py-2.5 text-sm">
          <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{t('price')}</h3>
          <Price models={models} chosen={chosen} size={size} />
        </div>
        {children}
      </div>
    </Panel>
  );
}
