/**
 * One row at the top of the app shell: the words of the old app could not be copied into this one.
 *
 * Without it the reader would see an empty notebook and think that everything is gone. Nothing is: the old
 * database is still there and complete. The two controls are the way out, so there is no dismiss control.
 */
import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

import { RIBBON_CLASSES } from '#app/components/sync-paused-ribbon';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { appDevice } from '#app/lib/store/app-device';
import { saveOldWords } from '#app/lib/store/device-files';
import { cn } from '#app/lib/utils';

export interface OldWordsNoticeViewProps {
  /** The reader has just tried, and it did not work. */
  hasFailedAgain: boolean;
  isBusy: boolean;
  onTryAgain: () => void;
  onSave: () => void;
}

export function OldWordsNoticeView({ hasFailedAgain, isBusy, onTryAgain, onSave }: OldWordsNoticeViewProps) {
  const { t } = useTranslation();
  return (
    <output className={cn(RIBBON_CLASSES, 'flex-wrap py-1.5')}>
      <Info className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60">
        {t('oldWords.unread')} {hasFailedAgain && t('oldWords.failedAgain')}
      </span>
      <Button type="button" size="sm" variant="outline" className="h-7 shrink-0" pending={isBusy} onClick={onTryAgain}>
        {t('oldWords.tryAgain')}
      </Button>
      <Button type="button" size="sm" variant="outline" className="h-7 shrink-0" disabled={isBusy} onClick={onSave}>
        {t('oldWords.save')}
      </Button>
    </output>
  );
}

const onServer = (): boolean => false;

export function OldWordsNotice() {
  const { oldWords } = appDevice;
  const isShown = useSyncExternalStore(oldWords.subscribe, oldWords.hasFailed, onServer);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailedAgain, setHasFailedAgain] = useState(false);

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
    setHasFailedAgain(false);
    try {
      await work();
    } catch (cause) {
      reportError(cause, { operation: 'old-words' });
      setHasFailedAgain(true);
    }
    setIsBusy(false);
  }

  if (!isShown) return null;
  return (
    <OldWordsNoticeView
      hasFailedAgain={hasFailedAgain}
      isBusy={isBusy}
      onTryAgain={() => void run(oldWords.copyAgain)}
      onSave={() => void run(() => saveOldWords())}
    />
  );
}
