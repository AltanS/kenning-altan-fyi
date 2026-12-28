/** Before the first answer: the way in, and what waits behind it. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { CourseState, LanguageContent } from '../content/language-content';
import { getWayOf } from '../course/course-notice';
import { GetCourse } from '../course/get-course';
import { languageName } from '../text/language-name';
import { Section } from '../ui/section';
import { LookUpButton } from './look-up-button';

/** The parts of the first plan, in the order in which they come. */
const PARTS = ['words', 'rule', 'exercises'] as const;

function FirstSession() {
  const { t } = useTranslation('practice');
  return (
    <Section title={t('firstSession.heading')}>
      <ol className="border-t">
        {PARTS.map((part, index) => (
          <li key={part} className="grid grid-cols-[1.5rem_1fr] border-b py-3">
            <span aria-hidden="true" className="text-sm leading-6 font-medium text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            {t(`firstSession.${part}`)}
          </li>
        ))}
      </ol>
    </Section>
  );
}

const COPY = {
  start: { title: 'firstTitle', body: 'firstBody' },
  arriving: { title: 'firstTitle', body: 'courseArriving' },
  saving: { title: 'getTitle', body: 'getBody' },
  failed: { title: 'getTitle', body: 'courseFailed' },
  unreadable: { title: 'getTitle', body: 'courseUnreadable' },
  own: { title: 'emptyTitle', body: 'emptyBodyNoCourse' },
} as const;

export type FirstWay = keyof typeof COPY;

/** Who opens Practice wants to practise, so the course comes first. Own words lead only where it cannot come. */
export function firstWay({ course, hasOffer }: { course: CourseState; hasOffer: boolean }): FirstWay {
  if (hasOffer) return 'start';
  if (course.state === 'arriving' || course.state === 'unreadable') return course.state;
  return course.state === 'absent' && course.why !== 'offline' ? course.why : 'own';
}

export interface FirstDayProps {
  content: LanguageContent;
  way: FirstWay;
  onStartCourse: () => void;
  onReload: () => void;
}

export function FirstDay({ content: { course, lang }, way, onStartCourse, onReload }: FirstDayProps) {
  const { t, i18n } = useTranslation('practice');
  const getWay = course.state === 'absent' || course.state === 'unreadable' ? getWayOf(course) : null;
  return (
    <>
      <section>
        <h2 className="font-display text-[1.375rem] leading-snug font-semibold tracking-tight">{t(COPY[way].title)}</h2>
        <p className="mt-2 max-w-[46ch] text-muted-foreground">
          {t(COPY[way].body, { language: languageName(lang, i18n.language) })}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {(way === 'start' || way === 'arriving') && (
            <Button type="button" className="h-11 px-4" pending={way === 'arriving'} onClick={onStartCourse}>
              {t('emptyCourse')}
            </Button>
          )}
          {getWay !== null && <GetCourse lang={lang} way={getWay} isMain onReady={onReload} />}
          <LookUpButton isMain={way === 'own'} />
        </div>
      </section>
      {way !== 'own' && <FirstSession />}
    </>
  );
}
