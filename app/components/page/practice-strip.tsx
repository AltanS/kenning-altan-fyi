import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { TextButton } from '#app/components/page/text-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { Button } from '#app/components/ui/button';
import { usePageServices } from '#app/lib/page/services';
import { stripOf, type Strip } from '#app/lib/page/strip';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { learningDay } from '#app/lib/tutor/types';

/** The strip for now. The plan is made again when a word, an answer or a setting changes. */
function useStrip(): Strip | null {
  const store = useStore();
  const { planToday } = usePageServices();
  const [strip, setStrip] = useState<Strip | null>(null);
  const known = useLive(
    useCallback(async () => {
      const day = learningDay(Date.now());
      const [items, due, off, hiddenDay, finishedDay] = await Promise.all([
        store.rows.items.list(),
        store.cards.countDue(day),
        store.kv.get('stripOff'),
        store.kv.get('stripHiddenDay'),
        store.kv.get('lastFinishedDay'),
      ]);
      return { items, due, isOff: off ?? false, hiddenDay: hiddenDay ?? null, finishedDay: finishedDay ?? null };
    }, [store]),
    null,
  );

  useEffect(() => {
    if (known === null) return;
    let isCurrent = true;
    const plan = async (): Promise<void> => {
      const now = Date.now();
      const { items, isOff, hiddenDay } = known;
      const today = items.length === 0 && known.due === 0 ? null : await planToday(now);
      if (isCurrent) setStrip(today === null ? null : stripOf({ today, isOff, hiddenDay, items, now }));
    };
    plan().catch((cause: Error) => reportError(cause, { operation: 'plan-strip' }));
    return () => {
      isCurrent = false;
    };
  }, [known, planToday]);

  return strip;
}

/** One line that says practice is ready. No streak and no red number: "Not today" is a full answer. */
export function PracticeStrip() {
  const { t } = useTranslation('practice');
  const store = useStore();
  const attempt = useAttempt();
  const strip = useStrip();
  if (strip === null) return null;

  const hide = async (): Promise<void> => {
    await store.kv.set('stripHiddenDay', learningDay(Date.now()));
    toast(t('notTodayToast'));
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 border-y border-brand-ink py-3">
      <p className="min-w-0 flex-1">
        <b className="text-[1.0625rem] font-semibold tabular-nums">{t('readyCount', { count: strip.steps })}</b>{' '}
        <span className="text-sm text-muted-foreground">{t('about', { minutes: strip.minutes })}</span>
      </p>
      <TextButton onClick={() => attempt('hide-strip', hide)}>{t('notToday')}</TextButton>
      <Button asChild variant="outline" className="h-11 px-4">
        <Link to="/practice/session">{t('start')}</Link>
      </Button>
    </div>
  );
}
