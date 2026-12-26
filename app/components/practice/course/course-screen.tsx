/** The course as a table of contents. Nothing is locked: the plan has an order, the learner has the choice. */
import { useTranslation } from 'react-i18next';

import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { LanguageSelect } from '../plan/language-select';
import { PickLanguage } from '../plan/pick-language';
import { languageName } from '../text/language-name';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { RuledLines } from '../ui/ruled';
import { checkClaim } from './check-claim';
import { CourseNotice } from './course-notice';
import { UnitLine } from './unit-line';
import { useUnits } from './use-course';

function Units({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const { t } = useTranslation('course');
  const rows = useUnits(content, setup);
  if (rows === null) return <RuledLines />;
  return (
    <>
      <p className="mt-4 max-w-[60ch] text-muted-foreground">{t('intro', { count: rows.length })}</p>
      <p className="mt-3 max-w-[60ch] text-sm">{t(checkClaim(rows.map(({ unit }) => unit)))}</p>
      <ol className="mt-6 border-t">
        {rows.map((row) => (
          <UnitLine key={row.unit.id} row={row} lang={content.lang} explainIn={setup.explainIn} />
        ))}
      </ol>
    </>
  );
}

function CourseOf({ setup }: { setup: LearnerSetup }) {
  const loaded = useLanguageContent(setup.lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (content === null) return <ContentLoading />;
  if (content.course.state === 'ready') return <Units content={content} setup={setup} />;
  return (
    <div className="mt-6">
      <CourseNotice content={content} onReload={reload} />
    </div>
  );
}

export function CourseScreen() {
  const { t, i18n } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  useClockRepair();
  const setup = useLearner();
  if (setup === null) return <RuledLines />;
  const title =
    setup.lang === null ?
      tPractice('courseHeading')
    : t('heading', { language: languageName(setup.lang, i18n.language) });
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      <PageTitle backTo="/practice" backLabel={t('back')}>
        {title}
      </PageTitle>
      <div className="mt-3">
        {setup.lang === null ?
          <PickLanguage setup={setup} />
        : <>
            <LanguageSelect setup={setup} />
            <CourseOf setup={setup} />
          </>
        }
      </div>
    </div>
  );
}
