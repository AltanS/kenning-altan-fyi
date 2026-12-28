import { useTranslation } from 'react-i18next';

import { WaitWords } from '#app/components/page/wait-words';
import { TextButton } from '#app/components/page/text-button';
import { usePairName } from '#app/components/page/use-pair-name';
import type { PageRequest } from '#app/lib/page/request';
import { megabytes, percent } from '#app/lib/page/sizes';

export interface PackProgressProps {
  request: PageRequest;
  /** 0 to 1 */
  progress: number;
  /** null for the browser's own engine, which reports no size. */
  bytes: number | null;
  /** Another tab does the work. There is nothing to cancel here. */
  isElsewhere: boolean;
  onCancel: () => void;
}

export function PackProgress({ request, progress, bytes, isElsewhere, onCancel }: PackProgressProps) {
  const { t, i18n } = useTranslation(['translate', 'common']);
  const pair = usePairName(request);
  const done = percent(progress);
  const size = (): string => {
    if (isElsewhere) return t('otherTab');
    if (bytes === null) return t('downloadedPercent', { n: done });
    return t('downloadedOf', {
      done: megabytes(bytes * progress, i18n.language),
      total: megabytes(bytes, i18n.language),
    });
  };
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
      <p className="font-semibold">{t('downloading', { pair })}</p>
      <progress
        max={100}
        value={isElsewhere ? undefined : done}
        aria-label={t('downloading', { pair })}
        className="mt-3 mb-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-accent [&::-moz-progress-bar]:bg-target [&::-webkit-progress-bar]:bg-accent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-target"
      />
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground tabular-nums">{size()}</span>
        {!isElsewhere && <TextButton onClick={onCancel}>{t('common:common.cancel')}</TextButton>}
      </div>
      <WaitWords request={request} className="mt-2 border-t pt-4" />
    </section>
  );
}
