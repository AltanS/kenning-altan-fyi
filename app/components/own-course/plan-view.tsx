/** The plan, with the price on its button. */
import { useTranslation } from 'react-i18next';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { Section } from '#app/components/practice/ui/section';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { useMoney } from './use-format';
import { WishLine } from './wish-line';

/** A part is written with 14 exercises (app/lib/own-course/prompts.ts). */
const ITEMS_ASKED = 14;

export interface PlanViewProps {
  run: RunView;
  /** Without a key the button connects first. */
  isConnected: boolean;
  onWrite: () => void;
  onConnect: () => void;
  onChange: () => void;
  onDelete: () => void;
}

export function PlanView({ run, isConnected, onWrite, onConnect, onChange, onDelete }: PlanViewProps) {
  const { t } = useTranslation(['own', 'settings']);
  const money = useMoney();
  const { plan, wish, parts } = run;
  if (plan === null) return null;
  const planned = plan.parts.slice(0, parts.length);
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
            <ExplainText text={t('notHere', { text: plan.notHere })} lang={wish.lang} />
          </p>
        )}
      </Section>
      <p className="mt-4 text-sm tabular-nums">
        {t('planFacts', { count: planned.length, items: planned.length * ITEMS_ASKED, spent: money(run.spentUsd) })}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {isConnected ? (
          <Button type="button" className={MAIN_BUTTON} onClick={onWrite}>
            {run.restUsd === null ? t('goOn') : t('writeIt', { price: money(run.restUsd) })}
          </Button>
        ) : (
          <Button type="button" className={MAIN_BUTTON} onClick={onConnect}>
            {t('settings:modelConnect')}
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
