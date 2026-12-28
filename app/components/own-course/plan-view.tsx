/** The plan, what writing it takes, and the price on its button. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { Section } from '#app/components/practice/ui/section';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { isFree, pricesOf, smallWriterOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessMinutes, guessRest, longUsd } from '#app/lib/own-course/estimate';
import { EXERCISES_ASKED } from '#app/lib/own-course/prompts';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { Fact, Facts } from './facts';
import { ModelNotes } from './model-notes';
import { Panel } from './panel';
import { useMoney } from './use-format';
import { WishLine } from './wish-line';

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
  /** What to know about the models. */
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
    <Panel title={t('effort')} className="mt-8">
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
              {restUsd !== null && <p className="font-semibold">{t('about', { price: money(restUsd) })}</p>}
              <p className="text-muted-foreground">
                {t('planSpent', { spent: money(spentUsd) })}
                {restUsd !== null && ` ${t('planLong', { price: money(longUsd(restUsd, limitUsd)) })}`}
              </p>
            </div>
          </Fact>
        )}
      </Facts>
      {children}
    </Panel>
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

  return (
    <>
      <WishLine text={wish.request} />
      <div className="mt-7">
        <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance break-words">{plan.title}</h2>
        <p className="mt-2 max-w-[60ch] text-[1.0625rem]">
          <ExplainText text={plan.goal} lang={wish.lang} />
        </p>
        <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">{t('grammarName', { name: plan.name })}</p>
      </div>
      <Section title={t('planHeading')}>
        <ol className="border-t">
          {planned.map((part, index) => (
            <li key={part.title} className="grid grid-cols-[1.75rem_1fr] items-baseline gap-x-3 border-b py-3.5">
              <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <span className="min-w-0 font-semibold break-words">{part.title}</span>
              <span className="col-start-2 mt-0.5 min-w-0 text-[0.9375rem] break-words text-muted-foreground">
                <ExplainText text={part.goal} lang={wish.lang} />
              </span>
            </li>
          ))}
        </ol>
        {plan.notHere.trim() !== '' && (
          <p className="mt-3 max-w-[60ch] text-sm text-muted-foreground">
            <ExplainText text={plan.notHere} lang={wish.lang} />
          </p>
        )}
      </Section>
      {plan.assumes.length > 0 && (
        <Section title={t('assumes')}>
          <ul className="border-t">
            {plan.assumes.map((line) => (
              <li key={line} className="border-b py-2.5 text-sm">
                <ExplainText text={line} lang={wish.lang} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Effort models={models} count={planned.length} spentUsd={run.spentUsd} limitUsd={run.limitUsd} restUsd={rest}>
        {models.reach === 'ready' && <ModelNotes models={models} parts={planned.length} />}
      </Effort>
      <div className="mt-5 flex flex-wrap gap-2">
        {models.reach === 'ready' ? (
          <Button type="button" className={MAIN_BUTTON} onClick={onWrite}>
            <span className="tabular-nums">{writeText()}</span>
          </Button>
        ) : (
          <Button asChild className={MAIN_BUTTON}>
            <Link to={MODELS_PATH}>{t(models.reach === 'needs-key' ? 'connectAgain' : 'connectModel')}</Link>
          </Button>
        )}
        <Button type="button" variant="outline" className={BUTTON} onClick={onChange}>
          {t('changeWish')}
        </Button>
      </div>
      <div className="mt-6 border-t pt-2">
        <TextButton className="text-muted-foreground hover:text-foreground" onClick={onDelete}>
          {t('deletePlan')}
        </TextButton>
      </div>
    </>
  );
}
