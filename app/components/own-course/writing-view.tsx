/** The parts as they are written, or why nothing moves. */
import { useCallback } from 'react';
import { Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import {
  connectionOf,
  isFree,
  leftUsdOf,
  pricesOf,
  staysConnected,
  usesDeviceEngine,
  type CourseModels,
} from '#app/lib/own-course/course-models';
import { guessPrice } from '#app/lib/own-course/estimate';
import { haltOf } from '#app/lib/own-course/halt';
import { partState, readyParts } from '#app/lib/own-course/part-line-of';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { HaltNotice } from './halt-notice';
import { Notice } from './notice';
import { PANEL } from './panel';
import { PartLine } from './part-line';
import { ProgressHead } from './progress-head';
import { formatDuration, useMoney } from './use-format';
import { useRun } from './use-maker';
import { useElapsed, useWakeLock, useWhenOnline } from './use-writing';
import { WishLine } from './wish-line';

const finish = (): void => maker.send({ type: 'finish' });

export interface WritingViewProps {
  run: RunView;
  /** What the device uses now. It counts from the next step. */
  models: CourseModels;
  onChange: () => void;
}

export function WritingView({ run, models, onChange }: WritingViewProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const { isGoPending } = useRun();
  const isWriting = run.status === 'making';
  const elapsed = useElapsed(`${run.startedAt}`, isWriting);
  const asked = connectionOf(run.problemAt ?? run.models.advanced, models.connections);
  const halt = isWriting ? null : haltOf({ ...run, reach: models.reach, place: asked?.place ?? null, leftUsd: leftUsdOf(asked) });
  const isReady = models.reach === 'ready';
  const partUsd = isFree(models) ? undefined : guessPrice(pricesOf(models), run.size)?.partUsd;
  const ready = readyParts(run);
  const total = run.parts.length;

  const chosen = models.chosen ?? run.models;
  const go = useCallback(
    (limitUsd = Math.max(run.limitUsd, models.limitUsd)) => maker.send({ type: 'go', models: chosen, limitUsd }),
    [run.limitUsd, models.limitUsd, chosen],
  );
  const goOn = useCallback(() => go(), [go]);
  useWakeLock(isWriting);
  useWhenOnline(halt === 'offline', goOn);

  function factsText(): string | null {
    if (elapsed === null) return null;
    const time = formatDuration(elapsed);
    return run.isFree ? t('writingFactsFree', { time }) : t('writingFacts', { time, spent: money(run.spentUsd), limit: money(run.limitUsd) });
  }

  return (
    <>
      <WishLine text={run.wish.request} />
      {/* Above the parts, because nothing goes on until this is read. */}
      {isGoPending && (
        <div className="mt-6">
          <Notice icon={Hourglass} title={t('waitLast')} body={[t('waitLastBody')]}>
            <Button type="button" className={MAIN_BUTTON} pending>
              {t('goOn')}
            </Button>
          </Notice>
        </div>
      )}
      {!isGoPending && halt !== null && (
        <div className="mt-6">
          <HaltNotice
            kind={halt}
            run={run}
            models={models}
            ready={ready}
            onGo={goOn}
            onAllow={(usd) => go(run.limitUsd + usd)}
            onFinish={finish}
          />
        </div>
      )}
      {total > 0 && (
        <section className={cn(PANEL, isGoPending || halt !== null ? 'mt-4' : 'mt-6')}>
          <ProgressHead
            title={run.plan?.title}
            states={run.parts.map((part) => partState(part, run))}
            facts={factsText()}
            action={
              isWriting ? (
                <Button type="button" variant="outline" className={BUTTON} onClick={() => maker.send({ type: 'stop' })}>
                  {t('stop')}
                </Button>
              ) : null
            }
          />
          <ol className="divide-y">
            {run.parts.map((part, index) => (
              <PartLine key={part.title} n={index + 1} part={part} state={partState(part, run)} models={run.models} lang={run.wish.lang}>
                {isReady && !isGoPending && (
                  <>
                    <Button type="button" variant="outline" className={BUTTON} onClick={goOn}>
                      {partUsd === undefined ? t('againAction') : `${t('againAction')}, ${money(partUsd)}`}
                    </Button>
                    {ready > 0 && run.rewrite === null && <TextButton onClick={finish}>{t('finishWith', { count: ready })}</TextButton>}
                  </>
                )}
              </PartLine>
            ))}
          </ol>
        </section>
      )}
      {isWriting && (
        <div className="mt-4 grid max-w-[60ch] gap-1 text-sm">
          <p>{t(usesDeviceEngine(run.models, models.connections) ? 'keepInSight' : 'keepOpen')}</p>
          <p className="text-muted-foreground">{t(staysConnected(run.models, models.connections) ? 'closeStay' : 'closeMemory')}</p>
        </div>
      )}
      {total === 0 && (
        <div className="mt-4">
          <Button type="button" variant="outline" className={BUTTON} onClick={onChange}>
            {t('changeWish')}
          </Button>
        </div>
      )}
    </>
  );
}
