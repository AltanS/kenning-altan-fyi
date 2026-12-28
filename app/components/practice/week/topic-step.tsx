/** One rule of the week in short, before its exercises. The whole card is one tap away. */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';
import { RuleBox } from '../course/rule-box';
import { withMeaning, type LearnerSetup } from '../learner/learner-setup';
import { ActionRow, MAIN_ACTION } from '../session/exercise/actions';
import { RuleLink } from '../session/rule-link';
import { ExplainText } from '../text/explain-text';
import { InkedText } from '../text/target-text';

const EXAMPLES = 2;

export interface TopicStepProps {
  unit: Unit;
  lang: Lang;
  setup: LearnerSetup;
  onNext: () => void;
}

export function TopicStep({ unit, lang, setup, onNext }: TopicStepProps) {
  const { t } = useTranslation('tutor');
  const { explainIn } = setup;
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div>
      <RuleBox className="mt-5 sm:p-5">
        <h2 lang={explainIn} className="text-sm font-semibold text-hint">
          {unit.title[explainIn]}
        </h2>
        <p lang={explainIn} className="mt-1.5 text-xl leading-snug font-semibold tracking-tight text-balance">
          <ExplainText text={unit.rule.short[explainIn]} lang={lang} />
        </p>
      </RuleBox>
      <ul className="mt-4 grid gap-2">
        {withMeaning(unit.rule.examples, setup)
          .slice(0, EXAMPLES)
          .map(({ entry: { target }, meaning }) => (
            <li key={target} className="rounded-lg border bg-surface-subtle px-4 py-3">
              <p lang={lang} className="font-mono text-lg wrap-anywhere">
                <InkedText text={target} />
              </p>
              <p lang={meaning.lang} className="text-sm text-muted-foreground">
                {meaning.text}
              </p>
            </li>
          ))}
      </ul>
      <div className="mt-2">
        <RuleLink unit={unit} lang={lang} setup={setup} />
      </div>
      <ActionRow>
        <Button ref={nextRef} type="button" className={MAIN_ACTION} onClick={onNext}>
          {t('week.practise')}
        </Button>
      </ActionRow>
    </div>
  );
}
