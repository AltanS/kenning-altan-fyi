/** The course is whole and goes to the shelf. When that fails, the run stays and the learner tries again. */
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, TriangleAlert } from 'lucide-react';

import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { wishDraft } from '#app/lib/own-course/wish-draft';
import { cn } from '#app/lib/utils';
import { MAIN_BUTTON } from './buttons';
import { Dots } from './dots';
import { RunModels } from './model-box';
import { Notice } from './notice';
import { RunFrame } from './run-frame';
import { BOX, INK } from './tones';
import { useKeep } from './use-keep';

function discard(): void {
  maker.send({ type: 'discard' });
  wishDraft.clear();
}

export function SavingView({ run }: { run: RunView }) {
  const { t } = useTranslation(['own', 'states']);
  const { keep, hasFailed } = useKeep(discard);
  const { course } = run;

  const keepWhenWhole = useEffectEvent(() => {
    if (course !== null) void keep(course);
  });
  // Once for each version of a course.
  useEffect(() => keepWhenWhole(), [course?.id, course?.version]);

  return (
    <RunFrame run={run} aside={<RunModels models={run.models} />}>
      {hasFailed && course !== null ? (
        <Notice icon={TriangleAlert} tone="miss" title={t('states:notSaved')} body={[]}>
          <Button type="button" className={MAIN_BUTTON} onClick={() => void keep(course)}>
            {t('goOn')}
          </Button>
        </Notice>
      ) : (
        <output className={cn('flex gap-3 rounded-xl p-4 shadow-xs sm:p-5', BOX.success)}>
          <CircleCheck aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', INK.success)} />
          <span className="min-w-0">
            <span className="block font-semibold">{t('savingTitle')}</span>
            <span className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
              {t('savingBody')}
              <Dots />
            </span>
          </span>
        </output>
      )}
    </RunFrame>
  );
}
