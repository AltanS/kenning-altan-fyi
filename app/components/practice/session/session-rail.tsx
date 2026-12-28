/** What stands beside the exercise: the rule it belongs to, and what is solved already. On a phone both are folded under it. */
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import type { Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { withMeaning, type LearnerSetup } from '../learner/learner-setup';
import { ExplainText } from '../text/explain-text';
import { InkedText } from '../text/target-text';
import { Pill } from '../ui/pill';
import { RailCard } from '../ui/rail-card';
import { TONE_BOX } from '../ui/tones';
import { RuleLink } from './rule-link';

const EXAMPLES = 2;

export interface RuleCardProps {
  unit: Unit;
  lang: Lang;
  /** With the language that the course of this rule is written in. */
  setup: LearnerSetup;
}

export function RuleCard({ unit, lang, setup }: RuleCardProps) {
  const { t } = useTranslation('session');
  const { explainIn } = setup;
  const isOwn = ownPartOf(unit.id) !== null;
  const examples = withMeaning(unit.rule.examples, setup).slice(0, EXAMPLES);
  return (
    <RailCard
      title={t('railRule')}
      badge={
        <Pill tone="hint" icon={BookOpen}>
          {t(isOwn ? 'railPart' : 'course:unit', { n: unit.order })}
        </Pill>
      }
    >
      <div className={cn('rounded-xl p-3.5', TONE_BOX.hint)}>
        <h3 lang={explainIn} className="text-[0.9375rem] leading-snug font-semibold text-hint">
          {unit.title[explainIn]}
        </h3>
        <p lang={explainIn} className="mt-1.5 text-sm">
          <ExplainText text={unit.rule.short[explainIn]} lang={lang} />
        </p>
        {examples.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {examples.map(({ entry: { target } }) => (
              <li
                key={target}
                lang={lang}
                className="min-w-0 flex-auto rounded-lg border bg-card px-3 py-1.5 text-center font-mono text-sm wrap-anywhere"
              >
                <InkedText text={target} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-1 -mb-2">
        <RuleLink unit={unit} lang={lang} setup={setup} label={() => t('course:openRule')} />
      </div>
    </RailCard>
  );
}

/** What is solved, with one quiet sentence until there is something. */
export function SolvedCard({
  count,
  hasEarlier,
  children,
}: {
  count: number;
  hasEarlier: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation('session');
  return (
    <RailCard
      title={t(hasEarlier ? 'railToday' : 'railDone')}
      badge={
        <span className="text-xs font-semibold whitespace-nowrap text-muted-foreground tabular-nums">
          {t('railCount', { n: count })}
        </span>
      }
    >
      {count === 0 ?
        <p className="text-sm text-muted-foreground">{t('railEmpty')}</p>
      : children}
    </RailCard>
  );
}
