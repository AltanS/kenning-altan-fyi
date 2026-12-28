/** The plan is being made. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { BUTTON } from './buttons';
import { Dots } from './dots';
import { RunModels } from './model-box';
import { PANEL } from './panel';
import { RunFrame } from './run-frame';
import { BOX, INK } from './tones';

const BARS = ['w-3/5', 'w-2/5', 'w-1/2'];

export function PlanningView({ run, onCancel }: { run: RunView; onCancel: () => void }) {
  const { t } = useTranslation('own');
  return (
    <RunFrame run={run} aside={<RunModels models={run.models} />}>
      <output className={cn('grid gap-4 p-4 sm:p-5', PANEL)}>
        <span className={cn('flex items-center gap-3 rounded-lg px-4 py-3 text-sm', BOX.target)}>
          <span className={cn('inline-flex', INK.target)}>
            <Dots />
          </span>
          {/* A model at home: nobody knows how long it takes. */}
          <span className="min-w-0">{t(run.isFree ? 'planningSlow' : 'planning')}</span>
        </span>
        <span aria-hidden="true" className="grid gap-3 motion-safe:animate-pulse">
          {BARS.map((width) => (
            <span key={width} className="flex h-16 items-center gap-3 rounded-lg border bg-surface-subtle px-4">
              <span className="size-8 shrink-0 rounded-lg bg-accent" />
              <span className={cn('h-3 rounded-sm bg-accent', width)} />
            </span>
          ))}
        </span>
      </output>
      <div>
        <Button type="button" variant="outline" className={BUTTON} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </RunFrame>
  );
}
