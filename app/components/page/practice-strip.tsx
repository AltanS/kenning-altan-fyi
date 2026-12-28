import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { TextButton } from '#app/components/page/text-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { planHeadline } from '#app/components/practice/text/plan-headline';
import { Button } from '#app/components/ui/button';
import { usePageServices } from '#app/lib/page/services';
import { readStripFacts, stripOf } from '#app/lib/page/strip';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { learningDay, type Today } from '#app/lib/tutor/types';

/** The plan for the strip, null for no strip. It is made again when a word, an answer or a setting changes. */
function useStrip(): Today | null {
  const store = useStore();
  const { planToday } = usePageServices();
  const [strip, setStrip] = useState<Today | null>(null);
  const known = useLive(
    useCallback(() => readStripFacts(store, learningDay(Date.now())), [store]),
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

/** The buttons go under the text when both do not fit in one line. They are never pushed off the screen. */
export function StripRow({ today, onHide }: { today: Today; onHide: () => void }) {
  const { t, i18n } = useTranslation('practice');
  const { title, minutes } = planHeadline({ today, uiLanguage: i18n.language, t });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-border-strong bg-card px-5 py-3 shadow-sm">
      <p className="min-w-0 grow">
        <b className="text-[1.0625rem] font-semibold tabular-nums">{title}</b>{' '}
        <span className="text-sm text-muted-foreground">{minutes}</span>
      </p>
      <div className="ml-auto flex items-center gap-x-3">
        <TextButton onClick={onHide}>{t('notToday')}</TextButton>
        <Button asChild variant="outline" className="h-11 px-4">
          <Link to="/practice/session">{t('start')}</Link>
        </Button>
      </div>
    </div>
  );
}

/** Says what practice holds today. No streak and no red number: "Not today" is a full answer. */
export function PracticeStrip() {
  const { t } = useTranslation('practice');
  const store = useStore();
  const attempt = useAttempt();
  const today = useStrip();
  if (today === null) return null;

  const hide = async (): Promise<void> => {
    await store.kv.set('stripHiddenDay', learningDay(Date.now()));
    toast(t('notTodayToast'));
  };
  return <StripRow today={today} onHide={() => attempt('hide-strip', hide)} />;
}
