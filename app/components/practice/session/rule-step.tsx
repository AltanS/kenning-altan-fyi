import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';
import { RuleBody } from '../course/rule-body';
import { RuleBox } from '../course/rule-box';
import type { LearnerSetup } from '../learner/learner-setup';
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
      {/* A title quotes words of the learned language, and the display face has no ş, ğ and İ. */}
      <h2
        ref={headRef}
        tabIndex={-1}
        lang={explainIn}
        className="mt-5 mb-4 text-2xl leading-tight font-bold tracking-tight text-balance outline-none"
      >
        {unit.title[explainIn]}
      </h2>
      {form === 'full' ?
        <RuleBody unit={unit} lang={lang} setup={setup} />
      : <RuleBox>
          <p lang={explainIn} className="text-lg leading-snug font-semibold">
            <ExplainText text={unit.rule.short[explainIn]} lang={lang} />
          </p>
        </RuleBox>
      }
      <ActionRow>
        <Button ref={nextRef} type="button" className={MAIN_ACTION} onClick={onNext}>
          <Check aria-hidden="true" />
          {t('gotIt')}
        </Button>
      </ActionRow>
    </div>
  );
}
