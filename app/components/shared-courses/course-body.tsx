import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { inPlace } from '#app/components/own-course/in-place';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { languageName } from '#app/components/practice/text/language-name';
import { Section } from '#app/components/practice/ui/section';
import { COURSE_LICENCE, type PublicCourse } from '#app/lib/shared-courses/contract';
import type { OwnCourse } from '#app/lib/own-course/format';
import { formatDay } from '#app/lib/shared-courses/format-day';
import { Ruled, RuledItem } from './parts';

const LEVEL_KEYS = { A1: 'own:levelA1', A2: 'own:levelA2', B1: 'own:levelB1', B2: 'own:levelB2', C1: 'own:levelC1' } as const satisfies Record<OwnCourse['level'], string>;

/** What is in a course, and the facts about this version. */
export function CourseBody({ found }: { found: PublicCourse }) {
  const { t, i18n } = useTranslation(['shared', 'own']);
  const { course, day, licence } = found;
  const licenceName = licence.toLowerCase().startsWith('cc0') || licence === COURSE_LICENCE?.id ? t('licenceName') : licence;
  const tags: [string, ReactNode][] = course.tags.length > 0 ? [[t('own:tags'), course.tags.join(', ')]] : [];
  const facts: [string, ReactNode][] = [
    [t('filterLevel'), t(LEVEL_KEYS[course.level])],
    [t('filterExplain'), languageName(course.explainIn, i18n.language)],
    [t('version'), t('versionLine', { n: course.version, day: formatDay(day, { uiLanguage: i18n.language, withYear: true }) })],
    [t('licence'), licenceName],
    ...tags,
  ];
  return (
    <>
      <Section title={t('inIt')}>
        <ol className="border-t">
          {course.parts.map((part, place) => (
            <li key={part.id} className="grid grid-cols-[2rem_1fr] gap-x-2 border-b py-3.5">
              <span aria-hidden="true" className="text-sm text-muted-foreground">
                {place + 1}
              </span>
              <div className="min-w-0 break-words">
                <p className="font-semibold">{part.title}</p>
                <p className="mt-0.5 text-sm">
                  <ExplainText text={part.goal} lang={course.lang} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Section>
      {course.assumes.length > 0 && (
        <Section title={t('own:assumes')}>
          <Ruled>
            {inPlace(course.assumes).map(({ at, entry }) => (
              <RuledItem key={at}>
                <ExplainText text={entry} lang={course.lang} />
              </RuledItem>
            ))}
          </Ruled>
        </Section>
      )}
      {course.notHere !== '' && (
        <Section title={t('own:notHereTitle')}>
          <p className="border-y py-3 text-sm break-words">
            <ExplainText text={course.notHere} lang={course.lang} />
          </p>
        </Section>
      )}
      <dl className="mt-8 border-t text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-4 border-b py-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
