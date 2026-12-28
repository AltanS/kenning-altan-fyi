/** The course is whole and goes to the shelf. When that fails, the run stays and the learner tries again. */
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, TriangleAlert } from 'lucide-react';

import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { wishDraft } from '#app/lib/own-course/wish-draft';
import { cn } from '#app/lib/utils';
import { MAIN_BUTTON } from './buttons';
import { Dots } from './dots';
import { Notice } from './notice';
import { PANEL } from './panel';
import { useKeep } from './use-keep';
import { WishLine } from './wish-line';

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
    <>
      <WishLine text={run.wish.request} />
      <div className="mt-6">
        {hasFailed && course !== null ? (
          <Notice icon={TriangleAlert} title={t('states:notSaved')} body={[]} isWarning>
            <Button type="button" className={MAIN_BUTTON} onClick={() => void keep(course)}>
              {t('goOn')}
            </Button>
          </Notice>
        ) : (
          <output className={cn(PANEL, 'flex gap-3 p-4')}>
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
            <span className="min-w-0">
              <span className="block font-semibold">{t('savingTitle')}</span>
              <span className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
                {t('savingBody')}
                <Dots />
              </span>
            </span>
          </output>
        )}
      </div>
    </>
  );
}
