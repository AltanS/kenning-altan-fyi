/**
 * One question at the top of the app shell: there are words on this device that belong to no account. Does
 * the reader want them in the account that is signed in now?
 *
 * They can be somebody else's, on a device that two people share. So nothing happens until the reader
 * answers, and each account is asked once. Settings shows them for as long as they are there.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

import { countsPhrase } from '#app/components/reader-counts-text';
import { sayNoPlace } from '#app/components/say-no-place';
import { RIBBON_CLASSES } from '#app/components/sync-paused-ribbon';
import { Button } from '#app/components/ui/button';
import { addUp, useLeftOver } from '#app/hooks/use-left-over';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { reportError } from '#app/lib/report-error';
import type { ReaderCounts } from '#app/lib/store/reader-counts';
import { leftOverWords } from '#app/lib/sync/client/left-over-words';
import { cn } from '#app/lib/utils';

export interface LeftOverNoticeViewProps {
  counts: ReaderCounts;
  hasFailed: boolean;
  isBusy: boolean;
  onAdd: () => void;
  onLeave: () => void;
}

export function LeftOverNoticeView({ counts, hasFailed, isBusy, onAdd, onLeave }: LeftOverNoticeViewProps) {
  const { t, i18n } = useTranslation();
  const { t: tSettings } = useTranslation('settings');
  const { what, count } = countsPhrase({ counts, t: tSettings, language: i18n.language });
  return (
    <output className={cn(RIBBON_CLASSES, 'flex-wrap py-1.5')}>
      <Info className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60">
        {count > 0 ? t('leftOver.ask', { what, count }) : t('leftOver.askOther')} {hasFailed && t('leftOver.failed')}
      </span>
      <Button type="button" size="sm" variant="outline" className="h-11 shrink-0 sm:h-7" pending={isBusy} onClick={onAdd}>
        {t('leftOver.add', { count })}
      </Button>
      <Button type="button" size="sm" variant="outline" className="h-11 shrink-0 sm:h-7" disabled={isBusy} onClick={onLeave}>
        {t('leftOver.leave', { count })}
      </Button>
    </output>
  );
}

export function LeftOverNotice() {
  const { t } = useTranslation();
  const hint = useSignedInHint();
  const userId = hint?.pause === undefined ? (hint?.userId ?? null) : null;
  const found = useLeftOver(userId === null ? null : leftOverWords);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  if (userId === null) return null;
  const asked = found.filter(({ isOpen, leftBy }) => !isOpen && !leftBy.includes(userId));
  if (asked.length === 0) return null;
  const answer = { names: asked.map(({ name }) => name), userId };

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await work();
    } catch (cause) {
      reportError(cause, { operation: 'left-over' });
      setHasFailed(true);
    }
    setIsBusy(false);
  }

  return (
    <LeftOverNoticeView
      counts={addUp(asked)}
      hasFailed={hasFailed}
      isBusy={isBusy}
      onAdd={() => void run(async () => sayNoPlace(await leftOverWords.add(answer), t))}
      onLeave={() => void run(() => leftOverWords.leave(answer))}
    />
  );
}
