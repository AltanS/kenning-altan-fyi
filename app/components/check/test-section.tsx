import { useTranslation } from 'react-i18next';

import { Warn } from '#app/components/settings/ai-parts';
import { SettingsGroup, SettingsSection } from '#app/components/settings/row';
import { Button } from '#app/components/ui/button';
import { isInstalled } from './choice';
import type { PairRow } from './engines';
import { useLabels } from './labels';
import { isSameDirection, type Direction } from './pairs';
import { TEST_SENTENCES } from './sentences';
import type { Read } from './use-device-facts';
import type { StartTest, TestRun } from './use-test-run';

function RunStatus({ run }: { run: TestRun }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  if (run.phase === 'preparing') {
    return <p>{run.progress > 0 ? t('test.preparingPercent', { percent: labels.number(run.progress * 100) }) : t('test.preparing')}</p>;
  }
  if (run.phase === 'failed') return <Warn isAlert>{t(`test.failed.${run.failure ?? 'unknown'}`)}</Warn>;
  if (run.phase === 'running') {
    return <p>{t('test.running', { done: run.sentences.length, total: TEST_SENTENCES[run.from].length })}</p>;
  }
  const times = run.sentences.map((sentence) => sentence.ms).toSorted((one, other) => one - other);
  const engines = [...new Set(run.sentences.map((sentence) => sentence.engine))];
  return (
    <p>
      {t('test.done', {
        ready: labels.number((run.readyMs ?? 0) / 1000, 1),
        typical: labels.number(times[Math.floor(times.length / 2)] ?? 0),
        translator: engines.map((engine) => t(`translator.${engine === 'browser' ? 'browser' : 'bergamot'}`)).join(', '),
      })}
    </p>
  );
}

function Sentences({ run }: { run: TestRun }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  return (
    <ol>
      {run.sentences.map((sentence) => (
        <li key={sentence.source} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b py-3 text-sm last:border-b-0">
          <p lang={run.from} className="text-muted-foreground">
            {sentence.source}
          </p>
          <span className="row-span-2 self-center font-medium tabular-nums">{t('test.ms', { ms: labels.number(sentence.ms) })}</span>
          <p lang={run.to}>{sentence.text}</p>
        </li>
      ))}
    </ol>
  );
}

export interface TestSectionProps {
  pair: Direction | null;
  pairs: Read<PairRow[]>;
  run: TestRun | null;
  onStart: (test: StartTest) => void;
}

export function TestSection({ pair, pairs, run, onStart }: TestSectionProps) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  const isBusy = run?.phase === 'preparing' || run?.phase === 'running';
  const row = pair === null ? undefined : pairs?.find((candidate) => isSameDirection(candidate, pair));
  return (
    <SettingsSection id="test" title={t('test.title')} hint={pair === null ? undefined : t('test.body', { pair: labels.pair(pair) })} className="lg:col-span-2">
      {row?.packBytes !== null && row?.packBytes !== undefined && (
        <p className="mt-1 text-sm text-muted-foreground">{t('test.download', { size: labels.size(row.packBytes) })}</p>
      )}
      <Button
        type="button"
        className="mt-3 min-h-11"
        disabled={pair === null || pairs === undefined || isBusy}
        onClick={() => pair !== null && onStart({ ...pair, getReady: row === undefined || !isInstalled(row) })}
      >
        {t('test.button')}
      </Button>
      <div className="mt-3 max-w-[60ch] text-sm tabular-nums empty:hidden" aria-live="polite">
        {run?.browserRefused === true && <p>{t('test.browserRefused')}</p>}
        {run !== null && <RunStatus run={run} />}
      </div>
      {run?.phase === 'done' && run.sentences.some((sentence) => sentence.offer !== null) && (
        <div className="mt-3 text-sm">
          <p>{t('test.offer')}</p>
          <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => onStart({ from: run.from, to: run.to, getReady: true })}>
            {t('test.getBetter')}
          </Button>
        </div>
      )}
      {run !== null && run.sentences.length > 0 && (
        <SettingsGroup>
          <Sentences run={run} />
        </SettingsGroup>
      )}
    </SettingsSection>
  );
}
