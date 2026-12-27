/** Practice: the plan for today. How much waits, one button, and why each part is there. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { CourseNotice } from '../course/course-notice';
import { currentUnit } from '../course/unit-states';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { startCourse } from '../learner/profile-writes';
import { useLearner } from '../learner/use-learner';
import { languageName } from '../text/language-name';
import { planHeadline } from '../text/plan-headline';
import { dayText } from '../text/reason-text';
import { countText } from '../text/count-text';
import { ContentLoading } from '../ui/content-loading';
import { RowLink } from '../ui/row-link';
import { Section } from '../ui/section';
import { FreeTalkRow } from '../talk/free-talk-row';
import { isWeek } from '../week/paths';
import { useWeek } from '../week/use-week';
import { WeekLine } from '../week/week-line';
import { WeekStartScreen } from '../week/week-start-screen';
import type { WeekPage } from '../week/week-topics';
import { FirstDay, firstWay } from './first-day';
import { LanguageSelect } from './language-select';
import { LookUpButton } from './look-up-button';
import { MoreCourses } from './more-courses';
import { PickLanguage } from './pick-language';
import { PlanCard, PlanHead, TEXT_LINK } from './plan-card';
import { planLineTexts } from './plan-lines';
import type { PlanPage } from './read-plan';
import { storedNote } from './stored-note';
import { usePlanPage } from './use-plan-page';

interface PageProps {
  page: PlanPage;
  content: LanguageContent;
  setup: LearnerSetup;
}

const START = 'h-11 min-w-36 px-4 max-sm:flex-1';

/** "Start" or "Go on", with the short day under it. */
function StartButton({ page }: { page: PlanPage }) {
  const { t } = useTranslation('practice');
  const { state, minutes, shortMinutes } = page.today.card;
  const hasShort = shortMinutes !== null && shortMinutes < minutes;
  return (
    <div className="flex min-w-36 flex-col items-stretch max-sm:flex-1">
      <Button asChild className="h-11 px-4">
        <Link to="/practice/session">{t(state === 'started' ? 'goOn' : 'startNow')}</Link>
      </Button>
      {hasShort && (
        <Link to="/practice/session?plan=short" className={`${TEXT_LINK} -mb-3 justify-center`}>
          {t('short', { count: shortMinutes })}
        </Link>
      )}
    </div>
  );
}

interface Head {
  title: string;
  note: string;
  action: ReactNode;
}

/** What stands over the plan in each state of the day. */
function useHead({ page }: PageProps): Head {
  const { t, i18n } = useTranslation('practice');
  const { today, dueTomorrow, next } = page;
  const { state, day } = today.card;
  const steps = today.full.steps.length;
  const waiting = dueTomorrow.words + dueTomorrow.rules;

  if (state === 'done') {
    const more = (
      <Button asChild variant="outline" className={START}>
        <Link to="/practice/session">{t('more')}</Link>
      </Button>
    );
    return {
      title: t('doneTitle'),
      note: waiting > 0 ? t('doneNext', { count: waiting, what: countText(dueTomorrow, t) }) : '',
      action: steps > 0 ? more : null,
    };
  }
  if (steps === 0) {
    const note =
      next === null ?
        t('nothingWaits')
      : t(next.hasWords ? 'nextDue' : 'nextRules', {
          day: dayText(next.day, { isPhrase: true, today: day, uiLanguage: i18n.language, t }),
        });
    return { title: t('nothingDueTitle'), note, action: <LookUpButton isMain={false} /> };
  }
  const { title, minutes } = planHeadline({ today, uiLanguage: i18n.language, t });
  return { title, note: minutes, action: <StartButton page={page} /> };
}

interface CourseSectionProps extends PageProps {
  onReload: () => void;
  /** The plan offers to start with the first unit, so its name stands there and not here a second time. */
  isOffered: boolean;
}

function CourseSection({ page, content, setup, onReload, isOffered }: CourseSectionProps) {
  const { t } = useTranslation('practice');
  const { units } = page;
  const current = currentUnit(units);
  const title = isOffered ? undefined : current?.unit.title[setup.explainIn];
  return (
    <Section title={t('courseHeading')}>
      {content.course.state !== 'ready' && <CourseNotice content={content} onReload={onReload} />}
      {content.course.state === 'ready' && (
        <RowLink to="/practice/course" title={title ?? t('courseDone')}>
          <span className="tabular-nums">
            {isOffered ?
              t('unitCount', { count: units.length })
            : t('courseAt', { n: current?.n ?? units.length, total: units.length })}
          </span>
        </RowLink>
      )}
    </Section>
  );
}

function TalkSection({ page, setup }: Pick<PageProps, 'page' | 'setup'>) {
  const { t } = useTranslation('practice');
  return (
    <Section title={t('talkHeading')}>
      {page.scenes.map((scene) => (
        <RowLink key={scene.id} to={`/practice/talk/${scene.id}`} title={scene.title[setup.explainIn]}>
          {t('talkBody')}
        </RowLink>
      ))}
      <FreeTalkRow />
    </Section>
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
  const { title, note, action } = useHead(props);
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
  const aside = {
    first: full.steps.length > 0 ? t('firstLine') : '',
    started: t('startedLine'),
    ready: full.mode === 'return' ? t('returnLine') : '',
    done: '',
    quiet: '',
  }[card.state];

  return (
    <>
      {isEmptyFirst ?
        <FirstDay content={content} way={way} onStartCourse={() => void startNow()} onReload={onReload} />
      : <section className="border-b border-brand-ink pb-5">
          <PlanHead title={title} action={action}>
            {note !== '' && <p>{note}</p>}
          </PlanHead>
          {aside !== '' && <p className="mt-3 text-sm">{aside}</p>}
        </section>
      }
      {week !== null && !week.isClosed && <WeekLine key={week.week} week={week} />}
      {hasPlan && (
        <div className="mt-6">
          <PlanCard lines={lines} lang={lang} offer={offer} />
        </div>
      )}
      {hasCourseSection && <CourseSection {...props} isOffered={hasPlan && offer !== null} />}
      {/* On an empty first day there is one thing to do, and it is not a talk. */}
      {(!isEmptyFirst || page.scenes.length > 0) && <TalkSection page={page} setup={setup} />}
      <MoreCourses lang={lang} />
      <p className="mt-8 text-xs text-muted-foreground">{t(storedNote(hint))}</p>
    </>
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
      <>
        <PickLanguage setup={setup} />
        <MoreCourses lang={null} />
      </>
    );
  }
  return content === null ?
      <ContentLoading />
    : <PlanOf key={setup.lang} content={content} setup={setup} onReload={reload} />;
}

function TodayScreen() {
  const setup = useLearner();
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {setup === null ?
        <ContentLoading />
      : <>
          {setup.lang !== null && (
            <div className="mb-5">
              <LanguageSelect setup={setup} />
            </div>
          )}
          <PlanBody setup={setup} />
        </>
      }
    </div>
  );
}

export function PlanScreen() {
  useClockRepair();
  const [search] = useSearchParams();
  return isWeek(search) ? <WeekStartScreen /> : <TodayScreen />;
}
