import { useTranslation } from 'react-i18next';
import type { ShareState } from '#app/lib/shared-courses/share-state';
import { formatDay } from '#app/lib/shared-courses/format-day';

/** Where the course stands, in words. The reason of the owner is shown as text. */
export function ShareStateText({ state }: { state: ShareState }) {
  const { t, i18n } = useTranslation('shared');
  const dayOf = (day: string): string => formatDay(day, { uiLanguage: i18n.language, withYear: false });
  const quiet = 'text-xs text-muted-foreground';
  switch (state.kind) {
    case 'none':
      return <p className={quiet}>{t('shareHint')}</p>;
    case 'waiting':
      return (
        <p className={quiet}>
          {t('shareWaiting', { day: dayOf(state.day) })}
          {state.isNewerHere && <span className="mt-1 block">{t('shareReplaceHint')}</span>}
        </p>
      );
    case 'public':
      return (
        <p className={quiet}>
          {state.name === null ? t('sharePublicNoName', { day: dayOf(state.day) }) : t('sharePublic', { day: dayOf(state.day), name: state.name })}
        </p>
      );
    case 'changed':
      return <p className={quiet}>{t('shareChanged', { n: state.version })}</p>;
    case 'new-waiting':
      return (
        <p className={quiet}>
          {t('shareNewWaiting', { next: state.next, n: state.version })}
          {state.isNewerHere && <span className="mt-1 block">{t('shareReplaceHint')}</span>}
        </p>
      );
    case 'withdrawn':
      return <p className={quiet}>{t('shareGone', { day: dayOf(state.day) })}</p>;
    case 'refused':
      return <p className={quiet}>{t('shareRefused')}</p>;
    case 'taken-down':
      return <p className={quiet}>{t('shareDown', { day: dayOf(state.day) })}</p>;
  }
}

/** Why the owner said no, and how to object. Full width, below the line with the button. The reason is shown as text. */
export function ShareReason({ state }: { state: ShareState }) {
  const { t } = useTranslation('shared');
  if (state.kind !== 'refused' && state.kind !== 'taken-down') return null;
  return (
    <div className="mt-2 text-sm">
      {state.reason !== null && <blockquote className="break-words whitespace-pre-line">“{state.reason}”</blockquote>}
      <p className="mt-2 text-muted-foreground">{t('shareRefusedNext')}</p>
      <p className="mt-2 text-muted-foreground">{t('shareObject')}</p>
    </div>
  );
}
