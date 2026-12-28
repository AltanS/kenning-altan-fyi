/** Practice in four parts: today, grammar, vocabulary, and talks with the courses. The lesson of the week is a page of its own. */
import { useSearchParams } from 'react-router';

import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { GrammarSection } from '../course/grammar-section';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { ContentLoading } from '../ui/content-loading';
import { FOCAL_PANEL, WIDE_PAGE } from '../ui/panel';
import { VocabularySection } from '../vocab/vocabulary-section';
import { isWeek } from '../week/paths';
import { useWeek } from '../week/use-week';
import { WeekStartScreen } from '../week/week-start-screen';
import { MoreCourses } from './more-courses';
import { PickLanguage } from './pick-language';
import { SectionBar } from './section-bar';
import { sectionOf, type SectionId } from './sections';
import { TalkSection } from './talk-section';
import { Hub, TodaySection } from './today-section';
import { usePlanPage } from './use-plan-page';

interface SectionProps {
  section: SectionId;
  content: LanguageContent;
  setup: LearnerSetup;
  onReload: () => void;
}

function OpenSection({ section, content, setup, onReload }: SectionProps) {
  // The plan is made here and not in its section, so the way back to Today does not wait for it again.
  const page = usePlanPage({ content, profile: setup.profile, glossLang: setup.glossLang });
  const week = useWeek(content, page);
  if (section === 'grammar') return <GrammarSection content={content} setup={setup} onReload={onReload} />;
  if (section === 'vocabulary') return <VocabularySection content={content} setup={setup} />;
  if (section === 'talk') return <TalkSection content={content} setup={setup} onReload={onReload} />;
  // Both at once, so that the line of the week does not push the rest down.
  if (page === null || week === undefined) return <ContentLoading isPlanning />;
  return <TodaySection page={page} week={week} content={content} setup={setup} onReload={onReload} />;
}

function Sections({ setup }: { setup: LearnerSetup }) {
  const [search] = useSearchParams();
  const section = sectionOf(search);
  const loaded = useLanguageContent(setup.lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  return (
    <>
      <SectionBar current={section} />
      {content === null ?
        <ContentLoading />
      : <OpenSection key={setup.lang} section={section} content={content} setup={setup} onReload={reload} />}
    </>
  );
}

/** Before a language is chosen there is nothing to divide. */
function NoLanguage({ setup }: { setup: LearnerSetup }) {
  return (
    <Hub
      main={
        <div className={FOCAL_PANEL}>
          <PickLanguage setup={setup} />
        </div>
      }
    >
      <MoreCourses lang={null} />
    </Hub>
  );
}

function PracticeHome() {
  const setup = useLearner();
  return (
    <div className={WIDE_PAGE}>
      {setup === null && <ContentLoading />}
      {setup !== null && (setup.lang === null ? <NoLanguage setup={setup} /> : <Sections setup={setup} />)}
    </div>
  );
}

export function PlanScreen() {
  useClockRepair();
  const [search] = useSearchParams();
  return isWeek(search) ? <WeekStartScreen /> : <PracticeHome />;
}
