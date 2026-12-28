import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Fact, Facts } from '#app/components/own-course/facts';
import { inPlace } from '#app/components/own-course/in-place';
import { PANEL } from '#app/components/own-course/panel';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { languageName } from '#app/components/practice/text/language-name';
import { Section } from '#app/components/practice/ui/section';
import { COURSE_LICENCE, type PublicCourse } from '#app/lib/shared-courses/contract';
import { plain } from '#app/lib/lang';
import type { OwnCourse, OwnPart } from '#app/lib/own-course/format';
import { formatDay } from '#app/lib/shared-courses/format-day';
import { cn } from '#app/lib/utils';
import { Ruled, RuledItem } from './parts';

const LEVEL_KEYS = { A1: 'own:levelA1', A2: 'own:levelA2', B1: 'own:levelB1', B2: 'own:levelB2', C1: 'own:levelC1' } as const satisfies Record<OwnCourse['level'], string>;

/** One part before the course is added: what it teaches, and its first example as a taste of the language. */
function PartOutline({ part: { title, goal, rule }, n, lang, explainIn }: Pick<OwnCourse, 'lang' | 'explainIn'> & { part: OwnPart; n: number }) {
  const [example] = rule.examples;
  return (
    <li className="grid grid-cols-[1.75rem_1fr] items-baseline gap-x-3 border-b py-3.5">
      <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
        {n}
      </span>
      <div className="min-w-0 break-words">
        <p lang={explainIn} className="font-semibold">
          {title}
        </p>
        <p lang={explainIn} className="mt-0.5 text-sm">
          <ExplainText text={goal} lang={lang} />
        </p>
        {example !== undefined && (
          <p lang={lang} className="mt-1 text-[0.9375rem] text-muted-foreground">
            {plain(example.target)}
          </p>
        )}
      </div>
    </li>
  );
}

/** What is in a course, and the facts about this version. */
export function CourseBody({ found }: { found: PublicCourse }) {
  const { t, i18n } = useTranslation(['shared', 'own']);
  const { course, day, licence } = found;
  const licenceName = licence === COURSE_LICENCE.id ? t('licenceName') : licence;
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
            <PartOutline key={part.id} part={part} n={place + 1} lang={course.lang} explainIn={course.explainIn} />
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
          <p className="max-w-[60ch] text-sm break-words text-muted-foreground">
            <ExplainText text={course.notHere} lang={course.lang} />
          </p>
        </Section>
      )}
      <div className={cn('mt-8 tabular-nums', PANEL)}>
        <Facts>
          {facts.map(([label, value]) => (
            <Fact key={label} term={label}>
              {value}
            </Fact>
          ))}
        </Facts>
      </div>
    </>
  );
}
