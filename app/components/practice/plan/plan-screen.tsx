/** Practice: the plan for today at the left, and at the right what a learner can do besides. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { startCourse } from '../learner/profile-writes';
import { useLearner } from '../learner/use-learner';
import { FreeTalkRow } from '../talk/free-talk-row';
import { languageName } from '../text/language-name';
import { ContentLoading } from '../ui/content-loading';
import { FOCAL_PANEL, Panel, WIDE_PAGE } from '../ui/panel';
import { RowLink } from '../ui/row-link';
import { isWeek } from '../week/paths';
import { useWeek } from '../week/use-week';
import { WeekLine } from '../week/week-line';
import { WeekStartScreen } from '../week/week-start-screen';
import type { WeekPage } from '../week/week-topics';
import { CoursePath } from './course-path';
import { FirstDay, FirstSession, firstWay } from './first-day';
import { MoreCourses } from './more-courses';
import { PickLanguage } from './pick-language';
import { PlanCard } from './plan-card';
import { planLineTexts } from './plan-lines';
import type { PlanPage } from './read-plan';
import { storedNote } from './stored-note';
import { TodayCard } from './today-card';
import { usePlanPage } from './use-plan-page';

interface PageProps {
  page: PlanPage;
  content: LanguageContent;
  setup: LearnerSetup;
}

interface HubProps {
  main: ReactNode;
  /** What the first card holds in detail, and what else is for these days. */
  plan?: ReactNode;
  course: ReactNode;
  /** What a learner can do besides. */
  children: ReactNode;
}

/** Two columns on a wide screen. On a phone the plan follows the first card, before the course. */
function Hub({ main, plan, course, children }: HubProps) {
  const column = 'max-lg:contents lg:grid lg:grid-cols-[minmax(0,1fr)]';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.9fr)] lg:gap-6">
      <div className={cn(column, 'lg:gap-6')}>
        <div className="max-lg:order-1">{main}</div>
        {course !== null && <div className="max-lg:order-3">{course}</div>}
      </div>
      <div className={cn(column, 'lg:gap-4')}>
        {/* It may be empty, and then it takes no room. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 empty:hidden max-lg:order-2">{plan}</div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-lg:order-4">{children}</div>
      </div>
    </div>
  );
}

function TalkCard({ page, setup }: Pick<PageProps, 'page' | 'setup'>) {
  const { t } = useTranslation('practice');
  return (
    <Panel title={t('talkHeading')}>
      {page.scenes.map((scene) => (
        <RowLink key={scene.id} to={`/practice/talk/${scene.id}`} title={scene.title[setup.explainIn]}>
          {t('talkBody')}
        </RowLink>
      ))}
      <FreeTalkRow />
    </Panel>
  );
}

function Day(props: PageProps & { week: WeekPage | null; onReload: () => void }) {
  const { page, week, content, setup, onReload } = props;
  const { t, i18n } = useTranslation('practice');
  const store = useStore();
  const navigate = useNavigate();
  const hint = useSignedInHint();
  const { today, units } = page;
  const { card, full } = today;
  const { lang } = content;

  const offered = units.find(({ unit }) => unit.id === card.courseOffer?.unitId)?.unit ?? null;
  const start = async (): Promise<void> => {
    if (offered === null) return;
    try {
      await startCourse(store, { lang, unitId: offered.id, explainIn: setup.explainIn });
    } catch (error) {
      reportError(error, { operation: 'start-course', lang });
    }
  };

  /** "Start unit 1" starts it. The plan with one more "Start" on it would only stand in the way. */
  const startNow = async (): Promise<void> => {
    await start();
    await navigate('/practice/session');
  };

  const isEmptyFirst = card.state === 'first' && full.steps.length === 0;
  const way = firstWay({ course: content.course, hasOffer: offered !== null });
  // On the first day the button above speaks for a course that is not here yet.
  const hasCourseSection = !isEmptyFirst || way === 'start' || way === 'own';
  const lines =
    card.state === 'done' ?
      []
    : planLineTexts({
        today,
        newWords: page.newWords,
        units: [...units.map(({ unit }) => unit), ...page.own.units],
        own: page.own,
        explainIn: setup.explainIn,
        language: languageName(lang, i18n.language),
        t,
      });
  const offer =
    offered === null || card.state === 'done' ? null : { title: offered.title[setup.explainIn], onStart: start };
  const hasPlan = !isEmptyFirst && (lines.length > 0 || offer !== null);
  const main =
    isEmptyFirst ?
      <FirstDay content={content} way={way} onStartCourse={() => void startNow()} onReload={onReload} />
    : <TodayCard page={page} lang={lang} />;
  return (
    <Hub
      main={main}
      plan={
        <>
          {isEmptyFirst && way !== 'own' && <FirstSession />}
          {hasPlan && <PlanCard lines={lines} lang={lang} offer={offer} />}
          {week !== null && !week.isClosed && <WeekLine key={week.week} week={week} />}
        </>
      }
      course={
        hasCourseSection ?
          <CoursePath units={units} content={content} explainIn={setup.explainIn} onReload={onReload} />
        : null
      }
    >
      {/* On an empty first day there is one thing to do, and it is not a talk. */}
      {(!isEmptyFirst || page.scenes.length > 0) && <TalkCard page={page} setup={setup} />}
      <MoreCourses lang={lang} />
      <p className="px-1 text-xs text-muted-foreground">{t(storedNote(hint))}</p>
    </Hub>
  );
}

function PlanOf({ content, setup, onReload }: { content: LanguageContent; setup: LearnerSetup; onReload: () => void }) {
  const page = usePlanPage({ content, profile: setup.profile, glossLang: setup.glossLang });
  const week = useWeek(content, page);
  // Both at once, so that the line of the week does not push the plan down.
  return page === null || week === undefined ?
      <ContentLoading isPlanning />
    : <Day page={page} week={week} content={content} setup={setup} onReload={onReload} />;
}

function PlanBody({ setup }: { setup: LearnerSetup }) {
  const loaded = useLanguageContent(setup.lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (setup.lang === null) {
    return (
      <Hub
        main={
          <div className={FOCAL_PANEL}>
            <PickLanguage setup={setup} />
          </div>
        }
        course={null}
      >
        <MoreCourses lang={null} />
      </Hub>
    );
  }
  return content === null ?
      <ContentLoading />
    : <PlanOf key={setup.lang} content={content} setup={setup} onReload={reload} />;
}

function TodayScreen() {
  const setup = useLearner();
  return (
    <div className={WIDE_PAGE}>
      {setup === null ?
        <ContentLoading />
      : <PlanBody setup={setup} />}
    </div>
  );
}

export function PlanScreen() {
  useClockRepair();
  const [search] = useSearchParams();
  return isWeek(search) ? <WeekStartScreen /> : <TodayScreen />;
}
