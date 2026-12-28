import { CircleCheck, CircleX, Clock, RefreshCw, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { BOX, INK, type Tone } from '#app/components/own-course/tones';
import type { ShareState } from '#app/lib/shared-courses/share-state';
import { formatDay } from '#app/lib/shared-courses/format-day';
import { cn } from '#app/lib/utils';

/** The sign beside the words, and the colour and the line of the box. null: it was never sent, so there is no state to see. */
const SIGNS = {
  none: null,
  waiting: { icon: Clock, tone: 'hint' },
  public: { icon: CircleCheck, tone: 'success' },
  changed: { icon: RefreshCw, tone: 'target' },
  'new-waiting': { icon: Clock, tone: 'hint' },
  withdrawn: { icon: Undo2, tone: 'neutral' },
  refused: { icon: CircleX, tone: 'miss' },
  'taken-down': { icon: TriangleAlert, tone: 'miss' },
} as const satisfies Record<ShareState['kind'], { icon: LucideIcon; tone: Tone } | null>;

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

/** Where the course stands, in a box with a sign. */
export function ShareStateText({ state }: { state: ShareState }) {
  const { t } = useTranslation('shared');
  const words = useStateWords(state);
  const sign = SIGNS[state.kind];
  if (sign === null) return <p className="mt-0.5 text-xs text-muted-foreground">{words}</p>;
  const isNewerHere = (state.kind === 'waiting' || state.kind === 'new-waiting') && state.isNewerHere;
  return (
    <div className={cn('mt-1.5 flex gap-2 rounded-lg px-3 py-2 text-sm', BOX[sign.tone])}>
      <sign.icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK[sign.tone])} />
      <div className="min-w-0 break-words tabular-nums">
        <p>{words}</p>
        {isNewerHere && <p className="mt-1">{t('shareReplaceHint')}</p>}
      </div>
    </div>
  );
}

/** Why the owner said no, and how to object, below the state. The reason is shown as text. */
export function ShareReason({ state }: { state: ShareState }) {
  const { t } = useTranslation('shared');
  if (state.kind !== 'refused' && state.kind !== 'taken-down') return null;
  return (
    <div className="mt-2 grid max-w-[60ch] gap-2 text-sm">
      {state.reason !== null && <blockquote className="rounded-lg border bg-surface-subtle px-3 py-2 break-words whitespace-pre-line">{state.reason}</blockquote>}
      <p className="text-muted-foreground">{t('shareRefusedNext')}</p>
      <p className="text-muted-foreground">{t('shareObject')}</p>
    </div>
  );
}
