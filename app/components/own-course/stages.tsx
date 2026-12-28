/** Wish, plan, course: where the learner is on the way to a new course. */
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { MakerScreenName } from '#app/lib/own-course/maker-screen-of';
import { cn } from '#app/lib/utils';
import { BOX, INK } from './tones';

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

type Progress = 'done' | 'now' | 'later';

/** A check for what is done, a filled number for where the learner is, and a plain one for what comes. */
const PILL = {
  done: cn(BOX.success, INK.success, 'font-medium'),
  now: cn(BOX.target, INK.target, 'font-semibold shadow-xs'),
  later: 'border bg-card text-muted-foreground',
} as const satisfies Record<Progress, string>;

const NUMBER = {
  done: '',
  now: 'bg-target text-card',
  later: 'bg-muted',
} as const satisfies Record<Progress, string>;

function progressOf(place: number, current: number): Progress {
  if (place < current) return 'done';
  return place === current ? 'now' : 'later';
}

export function Stages({ screen }: { screen: MakerScreenName }) {
  const { t } = useTranslation('own');
  const current = PLACE_OF[screen];
  if (current === null) return null;
  return (
    <ol aria-label={t('stages')} className="mt-3 flex items-center gap-2 text-xs sm:text-sm">
      {STAGES.map((stage, place) => {
        const progress = progressOf(place, current);
        return (
          <li key={stage} aria-current={progress === 'now' ? 'step' : undefined} className="flex items-center gap-2 not-first:flex-1">
            {place > 0 && <span aria-hidden="true" className={cn('h-0.5 min-w-3 flex-1', progress === 'later' ? 'bg-border' : 'bg-success-border')} />}
            <span className={cn('inline-flex min-h-8 items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5', PILL[progress])}>
              <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums', NUMBER[progress])}>
                {progress === 'done' ? <Check aria-hidden="true" className="size-4" /> : place + 1}
              </span>
              {t(stage)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
