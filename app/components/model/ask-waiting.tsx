/** What stands there while there is no model to ask: the way to one, and the wait for the one that is on its way. */
import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { QuietButton } from './quiet-button';
import type { ModelArrival } from './tutor-services';

/** The model file that is being downloaded. */
export type Arrival = NonNullable<ReturnType<ModelArrival['read']>>;

const GB = 1_000_000_000;

function roughGigabytes(bytes: number, language: string): string {
  const format = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${format.format(bytes / GB)} GB`;
}

export interface ModelOnItsWayProps {
  arrival: Arrival;
  onPause: () => void;
  onGoOn: () => void;
  onClose: () => void;
}

/** The question stands above this and is asked by itself when the file is there. */
export function ModelOnItsWay({ arrival, onPause, onGoOn, onClose }: ModelOnItsWayProps) {
  const { t, i18n } = useTranslation(['tutor', 'explain']);
  const { doneBytes, totalBytes, isPaused } = arrival;
  const size = { done: roughGigabytes(doneBytes, i18n.language), size: roughGigabytes(totalBytes, i18n.language) };
  return (
    <div>
      <p className="mt-2 text-sm tabular-nums">
        {isPaused ? t('explain:settingsPaused', size) : t('ask.loading', size)}
      </p>
      <progress
        aria-label={t('ask.loadingBar')}
        value={doneBytes}
        max={totalBytes}
        className="mt-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-accent [&::-moz-progress-bar]:bg-target [&::-webkit-progress-bar]:bg-accent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-target"
      />
      <div className="flex flex-wrap gap-x-5">
        <QuietButton onClick={isPaused ? onGoOn : onPause}>
          {isPaused ? t('explain:settingsResume') : t('explain:settingsPause')}
        </QuietButton>
        <QuietButton onClick={onClose}>{t('ask.close')}</QuietButton>
      </div>
    </div>
  );
}

/** One quiet line under a written answer, or alone where there is none. After "Not now" it never comes back unasked. */
export function NoModelLine({ onSee, onRefuse }: { onSee: () => void; onRefuse?: () => void }) {
  const { t } = useTranslation('tutor');
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 border-t pt-1 first:mt-0 first:border-t-0 first:pt-0">
      <p className="flex min-h-11 items-center gap-2 text-sm">
        <Cpu className="size-4 shrink-0" aria-hidden="true" />
        {t('ask.none')}
      </p>
      <QuietButton onClick={onSee}>{t('ask.noneAction')}</QuietButton>
      {onRefuse !== undefined && <QuietButton onClick={onRefuse}>{t('ask.noneClose')}</QuietButton>}
    </div>
  );
}
