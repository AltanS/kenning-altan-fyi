/** Today: what waits now at the left, with the ways into the other parts, and the plan at the right. */
import type { ReactNode } from 'react';
import { BookOpen, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { newCourseAddress } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { CourseNotice } from '../course/course-notice';
import { currentUnit, type UnitRow } from '../course/unit-states';
import type { LearnerSetup } from '../learner/learner-setup';
import { startCourse } from '../learner/profile-writes';
import { SHARED_COURSES_PATH } from '../own/paths';
import { languageName } from '../text/language-name';
import { Panel } from '../ui/panel';
import { RowLink } from '../ui/row-link';
import { useWordStack } from '../vocab/use-word-stack';
import { countStack } from '../vocab/word-stack';
import { WeekLine } from '../week/week-line';
import type { WeekPage } from '../week/week-topics';
import { EntryCard } from './entry-card';
import { FirstDay, FirstSession, firstWay } from './first-day';
import { OwnCourseRows } from './more-courses';
import { PlanCard } from './plan-card';
import { planLineTexts } from './plan-lines';
import type { PlanPage } from './read-plan';
import { sectionPath } from './sections';
import { storedNote } from './stored-note';
import { TodayCard } from './today-card';

interface HubProps {
  main: ReactNode;
  /** What the first card holds in detail. */
  plan?: ReactNode;
  /** The ways into the other parts. */
  entries?: ReactNode;
  /** What a learner can do besides. */
  children: ReactNode;
}

/** Two columns on a wide screen. On a phone the plan follows the first card, before the ways into the other parts. */
export function Hub({ main, plan, entries, children }: HubProps) {
  const column = 'max-lg:contents lg:grid lg:grid-cols-[minmax(0,1fr)]';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.9fr)] lg:gap-6">
      <div className={cn(column, 'lg:gap-6')}>
        <div className="max-lg:order-1">{main}</div>
        {/* A part may be empty, and then it takes no room. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 empty:hidden max-lg:order-3">{entries}</div>
      </div>
      <div className={cn(column, 'lg:gap-4')}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 empty:hidden max-lg:order-2">{plan}</div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-lg:order-4">{children}</div>
      </div>
    </div>
  );
}

function GrammarEntry({ units, setup }: { units: readonly UnitRow[]; setup: Pick<LearnerSetup, 'explainIn'> }) {
  const { t } = useTranslation('practice');
  const current = currentUnit(units);
  const isBegun = current !== null && current.state !== 'start';
  return (
    <EntryCard to={sectionPath('grammar')} icon={BookOpen} title={t('section.grammar')}>
      {units.length === 0 && t('grammarBody')}
      {units.length > 0 && !isBegun && t('unitCount', { count: units.length })}
      {isBegun && (
        <>
          <span className="block">{t('courseAt', { n: current.n, total: units.length })}</span>
          <span lang={setup.explainIn} className="block wrap-anywhere">
            {current.unit.title[setup.explainIn]}
          </span>
        </>
      )}
    </EntryCard>
  );
}

function VocabularyEntry({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const { t } = useTranslation('practice');
  const stack = useWordStack(content, setup);
  const counts = stack === null ? null : countStack(stack);
  return (
    <EntryCard to={sectionPath('vocabulary')} icon={Languages} title={t('section.vocabulary')}>
      {counts !== null && counts.saved > 0 && (
        <span className="block">{`${counts.saved} ${t('vocab.saved', { count: counts.saved })}`}</span>
      )}
      {counts !== null && counts.due > 0 && (
        <span className="block">{`${counts.due} ${t('vocab.due', { count: counts.due })}`}</span>
      )}
      {counts !== null && counts.saved + counts.due === 0 && t('vocab.bodyEmpty')}
    </EntryCard>
  );
}

function QuickLinks({ content, hasTalk }: { content: LanguageContent; hasTalk: boolean }) {
  const { t } = useTranslation('practice');
  const { t: tOwn } = useTranslation('own');
  return (
    <Panel title={t('quickLinks')}>
      {hasTalk && (
        <RowLink to={sectionPath('talk')} title={t('guidedTalk')}>
          {t('talkBody')}
        </RowLink>
      )}
      <div className="mt-2 empty:hidden">
        <OwnCourseRows lang={content.lang} limit={1} />
      </div>
      <RowLink to={newCourseAddress({ lang: content.lang })} title={tOwn('make')}>
        {tOwn('makeBody')}
      </RowLink>
      <RowLink to={SHARED_COURSES_PATH} title={t('sharedOpen')}>
        {tOwn('othersBody')}
      </RowLink>
    </Panel>
  );
}

export interface TodaySectionProps {
  page: PlanPage;
  week: WeekPage | null;
  content: LanguageContent;
  setup: LearnerSetup;
  onReload: () => void;
}

export function TodaySection({ page, week, content, setup, onReload }: TodaySectionProps) {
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
  const hasNotice = content.course.state !== 'ready' && (!isEmptyFirst || way === 'own');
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
  return (
    <Hub
      main={
        isEmptyFirst ?
          <FirstDay content={content} way={way} onStartCourse={() => void startNow()} onReload={onReload} />
        : <TodayCard page={page} lang={lang} />
      }
      entries={
        <>
          {hasNotice && <CourseNotice content={content} onReload={onReload} />}
          {/* The column is narrow between lg and xl, so the two stand below each other there. */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <GrammarEntry units={units} setup={setup} />
            <VocabularyEntry content={content} setup={setup} />
          </div>
          {week !== null && !week.isClosed && <WeekLine key={week.week} week={week} />}
        </>
      }
      plan={
        <>
          {isEmptyFirst && way !== 'own' && <FirstSession />}
          {hasPlan && <PlanCard lines={lines} lang={lang} offer={offer} />}
        </>
      }
    >
      {/* On an empty first day there is one thing to do, and it is not a talk. */}
      <QuickLinks content={content} hasTalk={!isEmptyFirst || page.scenes.length > 0} />
      <p className="px-1 text-xs text-muted-foreground">{t(storedNote(hint))}</p>
    </Hub>
  );
}
