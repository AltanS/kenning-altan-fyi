/** Talk & Courses: the talks of the course at the left, and at the right the courses beside ours. */
import { useTranslation } from 'react-i18next';

import { coursePackOf, type LanguageContent } from '../content/language-content';
import { CourseNotice } from '../course/course-notice';
import type { UnitRow } from '../course/unit-states';
import { useUnits } from '../course/use-course';
import type { LearnerSetup } from '../learner/learner-setup';
import { FreeTalkRow } from '../talk/free-talk-row';
import { FOCAL_PANEL } from '../ui/panel';
import { RowLink } from '../ui/row-link';
import { RuledLines } from '../ui/ruled';
import { MoreCourses } from './more-courses';

/** The unit that a scene builds on, while the learner has not met it. The scene is open all the same. */
function unitBefore(rows: readonly UnitRow[], unitId: string): UnitRow | null {
  const row = rows.find(({ unit }) => unit.id === unitId);
  return row === undefined || row.state === 'practising' || row.state === 'now' ? null : row;
}

export interface TalkSectionProps {
  content: LanguageContent;
  setup: LearnerSetup;
  onReload: () => void;
}

export function TalkSection({ content, setup, onReload }: TalkSectionProps) {
  const { t } = useTranslation(['practice', 'course']);
  const { explainIn } = setup;
  const rows = useUnits(content, setup);
  if (rows === null) return <RuledLines />;
  const scenes = coursePackOf(content)?.scenes ?? [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.9fr)] lg:gap-6">
      <section className={FOCAL_PANEL}>
        <h2 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          {t('practice:guidedTalk')}
        </h2>
        <p className="mt-2 max-w-[46ch] text-lg text-muted-foreground">{t('practice:talkBody')}</p>
        <div className="mt-5">
          {content.course.state !== 'ready' && <CourseNotice content={content} onReload={onReload} />}
          {scenes.map((scene) => {
            const before = unitBefore(rows, scene.after);
            return (
              <RowLink
                key={scene.id}
                to={`/practice/talk/${scene.id}`}
                title={<span lang={explainIn}>{scene.title[explainIn]}</span>}
              >
                <span lang={explainIn}>{scene.setting[explainIn]}</span>
                {before !== null && (
                  <span className="mt-1 block font-semibold tabular-nums">
                    {t('course:stateLater', { n: before.n })}
                  </span>
                )}
              </RowLink>
            );
          })}
          <FreeTalkRow />
        </div>
      </section>
      <MoreCourses lang={content.lang} />
    </div>
  );
}
