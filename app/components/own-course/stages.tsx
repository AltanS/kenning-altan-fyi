/** Wish, plan, course: where the learner is on the way to a new course. */
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { MakerScreenName } from '#app/lib/own-course/maker-screen-of';
import { cn } from '#app/lib/utils';

const STAGES = ['stageWish', 'stagePlan', 'stageCourse'] as const;

/** null: no place on the way. The chat has steps of its own, and a run that is open comes before a new way. */
const PLACE_OF = {
  loading: null,
  paste: null,
  'open-run': null,
  wish: 0,
  planning: 1,
  question: 1,
  refused: 1,
  plan: 1,
  writing: 2,
  saving: 2,
} as const satisfies Record<MakerScreenName, number | null>;

export function Stages({ screen }: { screen: MakerScreenName }) {
  const { t } = useTranslation('own');
  const current = PLACE_OF[screen];
  if (current === null) return null;
  return (
    <ol aria-label={t('stages')} className="mt-3 flex items-center gap-2 text-xs">
      {STAGES.map((stage, place) => (
        <li
          key={stage}
          aria-current={place === current ? 'step' : undefined}
          className={cn('flex items-center gap-2 not-first:flex-1', place === current ? 'font-semibold' : 'text-muted-foreground')}
        >
          {place > 0 && <span aria-hidden="true" className={cn('h-px min-w-4 flex-1', place <= current ? 'bg-brand-ink' : 'bg-border')} />}
          <span className="inline-flex items-center gap-1.5">
            {place < current ? <Check aria-hidden="true" className="size-3.5" /> : <span className="tabular-nums">{place + 1}</span>}
            {t(stage)}
          </span>
        </li>
      ))}
    </ol>
  );
}
