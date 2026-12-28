/** Our course on the page of today: the units around the one of now, and the way to all of them. */
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { LanguageContent } from '../content/language-content';
import { CourseNotice } from '../course/course-notice';
import { currentUnit, type UnitRow } from '../course/unit-states';
import { UnitTile } from '../course/unit-tile';
import type { LearnerSetup } from '../learner/learner-setup';
import { languageName } from '../text/language-name';
import { Panel } from '../ui/panel';
import { TEXT_LINK } from './plan-card';

const SHOWN = 6;

/** The unit before the one of now and the ones after it. At the end of the course, the last ones. */
export function unitsAround(units: readonly UnitRow[]): readonly UnitRow[] {
  const at = (currentUnit(units)?.n ?? 1) - 1;
  const from = Math.max(0, Math.min(at - 1, units.length - SHOWN));
  return units.slice(from, from + SHOWN);
}

export interface CoursePathProps {
  units: readonly UnitRow[];
  content: LanguageContent;
  explainIn: LearnerSetup['explainIn'];
  onReload: () => void;
}

export function CoursePath({ units, content, explainIn, onReload }: CoursePathProps) {
  const { t, i18n } = useTranslation(['practice', 'course']);
  const { lang, course } = content;
  const isReady = course.state === 'ready';
  const current = currentUnit(units);
  const place =
    current === null || current.state === 'start' ?
      t('practice:unitCount', { count: units.length })
    : t('practice:courseAt', { n: current.n, total: units.length });
  return (
    <Panel
      title={t('course:heading', { language: languageName(lang, i18n.language) })}
      badge={isReady && <span className="text-xs font-semibold text-muted-foreground tabular-nums">{place}</span>}
    >
      {!isReady && <CourseNotice content={content} onReload={onReload} />}
      {isReady && (
        <>
          <ol className="grid gap-3 sm:grid-cols-2">
            {unitsAround(units).map((row) => (
              <UnitTile key={row.unit.id} row={row} lang={lang} explainIn={explainIn} />
            ))}
          </ol>
          <Link to="/practice/course" className={`${TEXT_LINK} mt-2 -mb-2 gap-1.5`}>
            {t('course:allUnits')}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </>
      )}
    </Panel>
  );
}
