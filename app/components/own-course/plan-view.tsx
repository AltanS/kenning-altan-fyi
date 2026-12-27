/** The plan, with the price on its button. */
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
import { ModelNotes } from './model-notes';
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

export function PlanView({ run, models, onWrite, onChange, onDelete }: PlanViewProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const { plan, wish, parts } = run;
  if (plan === null) return null;
  const planned = plan.parts.slice(0, parts.length);
  const writer = models.facts.advanced?.cls ?? 'capable';
  const facts = { count: planned.length, items: planned.length * EXERCISES_ASKED[writer].all };
  const minutes = guessMinutes({ speeds: models.speeds, parts: planned.length, writer });
  const rest = guessRest(pricesOf(models), planned.map(() => ({ isWritten: false })));

  function factsText(): string {
    if (!isFree(models)) {
      const paid = t('planFacts', { ...facts, spent: money(run.spentUsd) });
      return rest === null ? paid : `${paid} ${t('planLong', { price: money(longUsd(rest, run.limitUsd)) })}`;
    }
    const free = t('planFactsFree', facts);
    // The note about a small model says the rest.
    if (smallWriterOf(models, planned.length)?.minutes) return free;
    return [free, t('priceFree'), ...(minutes === null ? [] : [t('takes', { count: minutes })])].join(' ');
  }

  function writeText(): string {
    if (isFree(models)) return t('writeItFree');
    return rest === null ? t('goOn') : t('writeIt', { price: money(rest) });
  }

  return (
    <>
      <WishLine text={wish.request} />
      <div className="mt-7">
        <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">{plan.title}</h2>
        <p className="mt-2 max-w-[60ch] text-[1.0625rem]">
          <ExplainText text={plan.goal} lang={wish.lang} />
        </p>
        <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{t('grammarName', { name: plan.name })}</p>
      </div>
      <Section title={t('planHeading')}>
        <ol className="border-t">
          {planned.map((part, index) => (
            <li key={part.title} className="grid grid-cols-[1.75rem_1fr] items-baseline gap-x-3 border-b py-3.5">
              <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <span className="min-w-0 font-semibold">{part.title}</span>
              <span className="col-start-2 mt-0.5 text-[0.9375rem]">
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
      <p className="mt-4 text-sm tabular-nums">
        {factsText()}
      </p>
      {models.reach === 'ready' && <ModelNotes models={models} parts={planned.length} />}
      <div className="mt-4 flex flex-wrap gap-2">
        {models.reach === 'ready' ? (
          <Button type="button" className={MAIN_BUTTON} onClick={onWrite}>
            {writeText()}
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
      <div className="mt-3">
        <TextButton onClick={onDelete}>{t('deletePlan')}</TextButton>
      </div>
    </>
  );
}
