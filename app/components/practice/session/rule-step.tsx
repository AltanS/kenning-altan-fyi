import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { RuleBody } from '../course/rule-body';
import type { LearnerSetup } from '../learner/learner-setup';
import { titleFace } from '../own/title-face';
import { ExplainText } from '../text/explain-text';
import { ActionRow, MAIN_ACTION } from './exercise/actions';

/** The rule before its exercises: the whole card the first time, one sentence later. */
export function RuleStep({
  unit,
  form,
  lang,
  setup,
  onNext,
}: {
  unit: Unit;
  form: 'full' | 'recap';
  lang: Lang;
  setup: LearnerSetup;
  onNext: () => void;
}) {
  const { t } = useTranslation('session');
  const { explainIn } = setup;
  const nextRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);

  // A long card is read from the top, so the focus goes to its title and not to the button below it.
  useEffect(() => {
    (form === 'full' ? headRef : nextRef).current?.focus({ preventScroll: true });
  }, [form]);

  return (
    <div>
      <h2
        ref={headRef}
        tabIndex={-1}
        lang={explainIn}
        className={cn('mt-2 mb-3 text-xl font-semibold tracking-tight outline-none', titleFace(unit.id))}
      >
        {unit.title[explainIn]}
      </h2>
      {form === 'full' ?
        <RuleBody unit={unit} lang={lang} setup={setup} />
      : <p className="text-lg leading-snug">
          <ExplainText text={unit.rule.short[explainIn]} lang={lang} />
        </p>
      }
      <ActionRow>
        <Button ref={nextRef} type="button" className={MAIN_ACTION} onClick={onNext}>
          {t('gotIt')}
        </Button>
      </ActionRow>
    </div>
  );
}
