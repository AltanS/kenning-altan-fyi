/** Before the first answer: the way in, and what waits behind it. */
import { ArrowRight, BookOpen, Languages, PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { CourseState, LanguageContent } from '../content/language-content';
import { getWayOf } from '../course/course-notice';
import { GetCourse } from '../course/get-course';
import { languageName } from '../text/language-name';
import { FOCAL_PANEL, Panel } from '../ui/panel';
import { LanguagePill } from './language-pill';
import { LookUpButton } from './look-up-button';

/** The parts of the first plan, in the order in which they come. */
const PARTS = [
  { part: 'words', icon: Languages },
  { part: 'rule', icon: BookOpen },
  { part: 'exercises', icon: PenLine },
] as const;

export function FirstSession() {
  const { t } = useTranslation('practice');
  return (
    <Panel title={t('firstSession.heading')}>
      <ol className="grid gap-2.5">
        {PARTS.map(({ part, icon: Icon }, index) => (
          <li key={part} className="flex items-start gap-3 rounded-xl border bg-surface-subtle p-4">
            <span className="flex items-center gap-2 text-sm font-semibold text-target tabular-nums">
              <span aria-hidden="true">{index + 1}</span>
              <Icon aria-hidden="true" className="size-4.5" />
            </span>
            <span className="min-w-0 text-[0.9375rem] leading-snug">{t(`firstSession.${part}`)}</span>
          </li>
        ))}
      </ol>
    </Panel>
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
    <section className={FOCAL_PANEL}>
      <LanguagePill lang={lang} />
      <h2 className="mt-3.5 font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
        {t(COPY[way].title)}
      </h2>
      <p className="mt-2 max-w-[46ch] text-lg text-muted-foreground">
        {t(COPY[way].body, { language: languageName(lang, i18n.language) })}
      </p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        {(way === 'start' || way === 'arriving') && (
          <Button
            type="button"
            className="h-12 px-5 text-base max-sm:w-full"
            pending={way === 'arriving'}
            onClick={onStartCourse}
          >
            {t('emptyCourse')}
            {way === 'start' && <ArrowRight aria-hidden="true" />}
          </Button>
        )}
        {getWay !== null && <GetCourse lang={lang} way={getWay} isMain onReady={onReload} />}
        <LookUpButton isMain={way === 'own'} />
      </div>
    </section>
  );
}
