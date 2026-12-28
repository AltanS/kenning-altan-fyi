/** The plan, what writing it takes, and the price on its button. */
import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { isFree, pricesOf, smallWriterOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessMinutes, guessRest, longUsd } from '#app/lib/own-course/estimate';
import { EXERCISES_ASKED } from '#app/lib/own-course/prompts';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { Fact, Facts } from './facts';
import { inPlace } from './in-place';
import { ModelNotes } from './model-notes';
import { FOCAL_PANEL, Panel, PANEL } from './panel';
import { LangPill, Pill } from './pill';
import { RunFrame } from './run-frame';
import { useMoney } from './use-format';

export interface PlanViewProps {
  run: RunView;
  /** The ones that will write it. They can be others than the ones that planned it. */
  models: CourseModels;
  onWrite: () => void;
  onChange: () => void;
  onDelete: () => void;
}

interface EffortProps {
  models: CourseModels;
  /** How many parts the plan has. */
  count: number;
  spentUsd: number;
  limitUsd: number;
  /** A guess of what is left to pay. null: nobody knows the price. */
  restUsd: number | null;
  /** What to know about the models, and the buttons. */
  children: ReactNode;
}

/** How much gets written, how long that takes and what it costs, one row each. */
function Effort({ models, count, spentUsd, limitUsd, restUsd, children }: EffortProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const writer = models.facts.advanced?.cls ?? 'capable';
  const minutes = guessMinutes({ speeds: models.speeds, parts: count, writer });
  const isCostless = isFree(models);
  // The note about a small model says how long it takes, and that it costs no money.
  const isSaidBelow = isCostless && Boolean(smallWriterOf(models, count)?.minutes);
  return (
    <Panel title={t('effort')}>
      <Facts>
        <Fact term={t('size')}>
          <span className="tabular-nums">{t('planSize', { count, items: count * EXERCISES_ASKED[writer].all })}</span>
        </Fact>
        {!isCostless && <Fact term={t('time')}>{t('usualTime')}</Fact>}
        {isCostless && !isSaidBelow && minutes !== null && (
          <Fact term={t('time')}>
            <span className="tabular-nums">{t('takes', { count: minutes })}</span>
          </Fact>
        )}
        {isCostless && !isSaidBelow && <Fact term={t('price')}>{t('priceFree')}</Fact>}
        {!isCostless && (
          <Fact term={t('price')}>
            <div className="tabular-nums">
              {restUsd !== null && <p className="text-base font-semibold">{t('about', { price: money(restUsd) })}</p>}
              <p className="text-muted-foreground">
                {t('planSpent', { spent: money(spentUsd) })}
                {restUsd !== null && ` ${t('planLong', { price: money(longUsd(restUsd, limitUsd)) })}`}
              </p>
            </div>
          </Fact>
        )}
      </Facts>
      <div className="grid gap-3 border-t p-4">{children}</div>
    </Panel>
  );
}

type Plan = NonNullable<RunView['plan']>;

/** One part of the plan: what it is called and what it is for. */
function PlannedPart({ n, part: { title, goal }, lang }: { n: number; part: Plan['parts'][number]; lang: RunView['wish']['lang'] }) {
  return (
    <li className="flex gap-3 rounded-lg border bg-surface-subtle p-4">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-card text-sm font-semibold tabular-nums">
        {n}
      </span>
      <span className="min-w-0 pt-1">
        <span className="block font-semibold break-words">{title}</span>
        <span className="mt-0.5 block text-[0.9375rem] break-words text-muted-foreground">
          <ExplainText text={goal} lang={lang} />
        </span>
      </span>
    </li>
  );
}

export function PlanView({ run, models, onWrite, onChange, onDelete }: PlanViewProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const { plan, wish, parts } = run;
  if (plan === null) return null;
  const planned = plan.parts.slice(0, parts.length);
  const rest = guessRest(pricesOf(models), planned.map(() => ({ isWritten: false })));

  function writeText(): string {
    if (isFree(models)) return t('writeItFree');
    return rest === null ? t('goOn') : t('writeIt', { price: money(rest) });
  }

  const effort = (
    <>
      <Effort models={models} count={planned.length} spentUsd={run.spentUsd} limitUsd={run.limitUsd} restUsd={rest}>
        {models.reach === 'ready' && <ModelNotes models={models} parts={planned.length} />}
        {models.reach === 'ready' ? (
          <Button type="button" className="h-11 w-full px-4" onClick={onWrite}>
            <span className="tabular-nums">{writeText()}</span>
          </Button>
        ) : (
          <Button asChild className="h-11 w-full px-4">
            <Link to={MODELS_PATH}>{t(models.reach === 'needs-key' ? 'connectAgain' : 'connectModel')}</Link>
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11 w-full px-4" onClick={onChange}>
          {t('changeWish')}
        </Button>
      </Effort>
      <div className="px-1">
        <TextButton className="text-muted-foreground hover:text-foreground" onClick={onDelete}>
          {t('deletePlan')}
        </TextButton>
      </div>
    </>
  );

  return (
    <RunFrame run={run} aside={effort}>
      <section className={cn('p-5 sm:p-6', FOCAL_PANEL)}>
        <div className="flex flex-wrap gap-2">
          <LangPill lang={wish.lang} />
          <Pill tone="neutral" className="text-foreground">
            {plan.level}
          </Pill>
        </div>
        <h2 className="mt-3 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance break-words">{plan.title}</h2>
        <p className="mt-2 max-w-[60ch] text-[1.0625rem]">
          <ExplainText text={plan.goal} lang={wish.lang} />
        </p>
        <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">{t('grammarName', { name: plan.name })}</p>
        <h3 className="mt-6 mb-3 border-t pt-5 text-sm font-semibold">{t('planHeading')}</h3>
        <ol className="grid gap-3">
          {inPlace(planned).map(({ at, entry }) => (
            <PlannedPart key={at} n={at + 1} part={entry} lang={wish.lang} />
          ))}
        </ol>
        {plan.notHere.trim() !== '' && (
          <p className="mt-4 max-w-[60ch] text-sm text-muted-foreground">
            <ExplainText text={plan.notHere} lang={wish.lang} />
          </p>
        )}
      </section>
      {plan.assumes.length > 0 && (
        <section className={cn('p-4 sm:p-5', PANEL)}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Info aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            {t('assumes')}
          </h3>
          <ul className="mt-2 divide-y">
            {inPlace(plan.assumes).map(({ at, entry }) => (
              <li key={at} className="py-2.5 text-sm last:pb-0">
                <ExplainText text={entry} lang={wish.lang} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </RunFrame>
  );
}
