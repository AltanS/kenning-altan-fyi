import { useTranslation } from 'react-i18next';

import type { CourseState, LanguageContent } from '../content/language-content';
import { languageName } from '../text/language-name';
import { TextButton } from '../ui/text-link';
import { GetCourse, type GetWay } from './get-course';

export interface CourseNoticeProps {
  content: LanguageContent;
  onReload: () => void;
}

const COPY = {
  saving: { fact: 'noPack', reason: 'noPackSaving' },
  offline: { fact: 'noPack', reason: 'noPackOffline' },
  failed: { fact: 'courseFailed', reason: 'noPackBody' },
  arriving: { fact: 'courseArriving', reason: 'noPackBody' },
  unreadable: { fact: 'courseUnreadable', reason: 'noPackBody' },
} as const;

type Missing = Exclude<CourseState, { state: 'ready' | 'none' | 'unknown' }>;

/** What a button can do about it. Without a network it can do nothing, and a course on its way needs none. */
export function getWayOf(course: Missing): GetWay | null {
  if (course.state === 'unreadable') return { kind: 'replace' };
  if (course.state === 'arriving' || course.why === 'offline') return null;
  return course.why === 'saving' ? { kind: 'ask', bytes: course.bytes } : { kind: 'retry' };
}

/** Why the course is not here. Practice on own words goes on in each case, and the text says so. */
export function CourseNotice({ content, onReload }: CourseNoticeProps) {
  const { t, i18n } = useTranslation('practice');
  const { course, lang } = content;
  const language = languageName(lang, i18n.language);
  if (course.state === 'ready') return null;
  if (course.state === 'none')
    return (
      <p className="rounded-xl border bg-surface-subtle p-4 text-sm text-muted-foreground">
        {t('courseNone', { language })}
      </p>
    );
  if (course.state === 'unknown') {
    return (
      <div className="rounded-xl border bg-surface-subtle p-4 text-sm">
        <p className="text-muted-foreground">
          {t('courseUnknown')} {t('noPackBody')}
        </p>
        <TextButton onClick={onReload}>{t('tryAgain')}</TextButton>
      </div>
    );
  }
  const { fact, reason } = COPY[course.state === 'absent' ? course.why : course.state];
  const way = getWayOf(course);
  return (
    <div className="grid gap-3 rounded-xl border bg-surface-subtle p-4">
      <div>
        <p>{t(fact, { language })}</p>
        <p className="text-sm text-muted-foreground">{t(reason)}</p>
      </div>
      {way !== null && <GetCourse lang={lang} way={way} isMain={false} onReady={onReload} />}
    </div>
  );
}
