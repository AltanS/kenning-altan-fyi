import { CircleCheck, Hourglass, RefreshCw, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ShareState } from '#app/lib/shared-courses/share-state';
import { formatDay } from '#app/lib/shared-courses/format-day';
import { cn } from '#app/lib/utils';

/** The sign beside the words. null: it was never sent, so there is no state to see at a glance. */
const SIGNS = {
  none: null,
  waiting: { icon: Hourglass, tone: '' },
  public: { icon: CircleCheck, tone: 'text-success' },
  changed: { icon: RefreshCw, tone: '' },
  'new-waiting': { icon: Hourglass, tone: '' },
  withdrawn: { icon: Undo2, tone: '' },
  refused: { icon: TriangleAlert, tone: 'text-warning' },
  'taken-down': { icon: TriangleAlert, tone: 'text-warning' },
} as const satisfies Record<ShareState['kind'], { icon: LucideIcon; tone: string } | null>;

/** Where the course stands, in words. */
function useStateWords(state: ShareState): string {
  const { t, i18n } = useTranslation('shared');
  const dayOf = (day: string): string => formatDay(day, { uiLanguage: i18n.language, withYear: false });
  switch (state.kind) {
    case 'none':
      return t('shareHint');
    case 'waiting':
      return t('shareWaiting', { day: dayOf(state.day) });
    case 'public':
      return state.name === null ? t('sharePublicNoName', { day: dayOf(state.day) }) : t('sharePublic', { day: dayOf(state.day), name: state.name });
    case 'changed':
      return t('shareChanged', { n: state.version });
    case 'new-waiting':
      return t('shareNewWaiting', { next: state.next, n: state.version });
    case 'withdrawn':
      return t('shareGone', { day: dayOf(state.day) });
    case 'refused':
      return t('shareRefused');
    case 'taken-down':
      return t('shareDown', { day: dayOf(state.day) });
  }
}

/** Where the course stands, with a sign. */
export function ShareStateText({ state }: { state: ShareState }) {
  const { t } = useTranslation('shared');
  const words = useStateWords(state);
  const sign = SIGNS[state.kind];
  const isNewerHere = (state.kind === 'waiting' || state.kind === 'new-waiting') && state.isNewerHere;
  return (
    <div className="mt-0.5 flex gap-1.5 text-xs text-muted-foreground">
      {sign !== null && <sign.icon aria-hidden="true" className={cn('mt-px size-3.5 shrink-0', sign.tone)} />}
      <div className="min-w-0 break-words tabular-nums">
        <p>{words}</p>
        {isNewerHere && <p className="mt-1">{t('shareReplaceHint')}</p>}
      </div>
    </div>
  );
}

/** Why the owner said no, and how to object. Full width, below the line with the button. The reason is shown as text. */
export function ShareReason({ state }: { state: ShareState }) {
  const { t } = useTranslation('shared');
  if (state.kind !== 'refused' && state.kind !== 'taken-down') return null;
  return (
    <div className="mt-2 grid max-w-[60ch] gap-2 text-sm">
      {state.reason !== null && <blockquote className="rounded-md bg-muted px-3 py-2 break-words whitespace-pre-line">{state.reason}</blockquote>}
      <p className="text-muted-foreground">{t('shareRefusedNext')}</p>
      <p className="text-muted-foreground">{t('shareObject')}</p>
    </div>
  );
}
