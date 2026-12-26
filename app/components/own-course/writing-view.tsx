/** The parts as they are written, or why nothing moves. */
import { useCallback } from 'react';
import { Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/practice/ui/text-link';
import { PlanHead } from '#app/components/practice/plan/plan-card';
import { Button } from '#app/components/ui/button';
import { MAKE_PATH } from '#app/lib/own-course/addresses';
import { maker, type MakerSnapshot } from '#app/lib/own-course/client';
import { haltOf } from '#app/lib/own-course/halt';
import { partState, readyParts } from '#app/lib/own-course/part-line-of';
import type { Account, RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON } from './buttons';
import { HaltNotice } from './halt-notice';
import { Notice } from './notice';
import { PartLine } from './part-line';
import type { ModelChoice } from './use-choice';
import { useConnect } from './use-connect';
import { formatDuration, useMoney } from './use-format';
import { useMaker, usePrice } from './use-maker';
import { useElapsed, useWakeLock, useWhenOnline } from './use-writing';
import { AccountFault } from './account-fault';
import { WishLine } from './wish-line';

const finish = (): void => maker.send({ type: 'finish' });

export interface WritingViewProps {
  run: RunView;
  account: Account;
  accountProblem: MakerSnapshot['accountProblem'];
  choice: ModelChoice;
  onChange: () => void;
}

export function WritingView({ run, account, accountProblem, choice, onChange }: WritingViewProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const price = usePrice(run.models);
  const { connect, failed } = useConnect({ back: MAKE_PATH, stay: choice.stay });
  const { isGoPending } = useMaker();
  const isWriting = run.status === 'making';
  const elapsed = useElapsed(`${run.startedAt}`, isWriting);
  const halt = isWriting ? null : haltOf({ problem: run.problem, account, accountProblem });
  const ready = readyParts(run);
  const total = run.parts.length;

  const go = useCallback(
    (limitUsd = Math.max(run.limitUsd, choice.limitUsd)) => maker.send({ type: 'go', models: choice.models, limitUsd }),
    [run.limitUsd, choice.limitUsd, choice.models],
  );
  const goOn = useCallback(() => go(), [go]);
  useWakeLock(isWriting);
  useWhenOnline(halt === 'offline' && account.connected, goOn);

  return (
    <>
      <WishLine text={run.wish.request} />
      {total > 0 && (
        <>
          <div className="mt-7 tabular-nums">
            <p className="mb-1 font-semibold">{run.plan?.title}</p>
            <PlanHead
              title={t('ready', { count: ready, total })}
              action={
                isWriting ? (
                  <Button type="button" variant="outline" className={BUTTON} onClick={() => maker.send({ type: 'stop' })}>
                    {t('stop')}
                  </Button>
                ) : null
              }
            >
              {elapsed !== null && (
                <p className="max-w-[44ch] text-sm">
                  {t('writingFacts', { time: formatDuration(elapsed), spent: money(run.spentUsd), limit: money(run.limitUsd) })}
                </p>
              )}
            </PlanHead>
          </div>
          <div aria-hidden="true" className="mt-4 h-0.5 bg-border">
            <div className="h-full bg-brand-ink" style={{ width: `${(ready / total) * 100}%` }} />
          </div>
        </>
      )}
      {isGoPending && (
        <div className={total > 0 ? '-mt-px' : 'mt-6'}>
          <Notice icon={Hourglass} title={t('waitLast')} body={[t('waitLastBody')]}>
            <Button type="button" className={BUTTON} pending>
              {t('goOn')}
            </Button>
          </Notice>
        </div>
      )}
      {!isGoPending && halt !== null && (
        <div className={total > 0 ? '-mt-px' : 'mt-6'}>
          <HaltNotice
            kind={halt}
            run={run}
            models={choice.models}
            ready={ready}
            onGo={goOn}
            onAllow={(usd) => go(run.limitUsd + usd)}
            onConnect={connect}
            onFinish={finish}
          />
          <AccountFault problem={failed} />
        </div>
      )}
      <ol>
        {run.parts.map((part, index) => (
          <PartLine key={part.title} n={index + 1} part={part} state={partState(part, run)} models={run.models} lang={run.wish.lang}>
            {account.connected && !isGoPending && (
              <>
                <Button type="button" variant="outline" className={BUTTON} onClick={goOn}>
                  {price ? `${t('againAction')}, ${money(price.partUsd)}` : t('againAction')}
                </Button>
                {ready > 0 && run.rewrite === null && <TextButton onClick={finish}>{t('finishWith', { count: ready })}</TextButton>}
              </>
            )}
          </PartLine>
        ))}
      </ol>
      {isWriting && (
        <div className="mt-4 grid max-w-[60ch] gap-1 text-sm">
          <p>{t('keepOpen')}</p>
          <p className="text-muted-foreground">{account.connected && account.stayConnected ? t('closeStay') : t('closeMemory')}</p>
        </div>
      )}
      {total === 0 && (
        <div className="mt-5">
          <Button type="button" variant="outline" className={BUTTON} onClick={onChange}>
            {t('changeWish')}
          </Button>
        </div>
      )}
    </>
  );
}
