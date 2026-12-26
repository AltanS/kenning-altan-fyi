/** Practice: the plan for today. How much waits, one button, and why each part is there. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { LanguageContent } from '../content/language-content';
import { useLanguageContent } from '../content/use-language-content';
import { CourseNotice } from '../course/course-notice';
import { currentUnit } from '../course/unit-states';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { startCourse } from '../learner/profile-writes';
import { useLearner } from '../learner/use-learner';
import { languageName } from '../text/language-name';
import { dayText } from '../text/reason-text';
import { RowLink } from '../ui/row-link';
import { RuledLines } from '../ui/ruled';
import { Section } from '../ui/section';
import { LanguageSelect } from './language-select';
import { PlanCard, PlanHead, TEXT_LINK } from './plan-card';
import { planLineTexts } from './plan-lines';
import type { PlanPage } from './read-plan';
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

function LookUpButton({ isMain }: { isMain: boolean }) {
  const { t } = useTranslation('practice');
  return (
    <Button asChild variant={isMain ? 'default' : 'outline'} className="h-11 px-4">
      <Link to="/">{t('emptyAction')}</Link>
    </Button>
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
  const { state, minutes, day } = today.card;
  const steps = today.full.steps.length;

  if (state === 'done') {
    const more = (
      <Button asChild variant="outline" className={START}>
        <Link to="/practice/session">{t('more')}</Link>
      </Button>
    );
    return {
      title: t('doneTitle'),
      note: dueTomorrow > 0 ? t('doneNext', { count: dueTomorrow }) : '',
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
  return {
    title: t('steps', { count: steps }),
    note: t('minutes', { count: minutes }),
    action: <StartButton page={page} />,
  };
}

function CourseSection({ page, content, setup, onReload }: PageProps & { onReload: () => void }) {
  const { t } = useTranslation('practice');
  const { units } = page;
  const current = currentUnit(units);
  return (
    <Section title={t('courseHeading')}>
      {content.course.state !== 'ready' && <CourseNotice content={content} onReload={onReload} />}
      {content.course.state === 'ready' && (
        <RowLink to="/practice/course" title={current?.unit.title[setup.explainIn] ?? t('courseDone')}>
          <span className="tabular-nums">{t('courseAt', { n: current?.n ?? units.length, total: units.length })}</span>
        </RowLink>
      )}
    </Section>
  );
}

function TalkSection({ page, setup }: Pick<PageProps, 'page' | 'setup'>) {
  const { t } = useTranslation('practice');
  if (page.scenes.length === 0) return null;
  return (
    <Section title={t('talkHeading')}>
      {page.scenes.map((scene) => (
        <RowLink key={scene.id} to={`/practice/talk/${scene.id}`} title={scene.title[setup.explainIn]}>
          {t('talkBody')}
        </RowLink>
      ))}
    </Section>
  );
}

/** Before the first word: no numbers and no empty plan, only the two ways in. */
function FirstDay({ page, onStartCourse }: { page: PlanPage; onStartCourse: () => void }) {
  const { t } = useTranslation('practice');
  const hasOffer = page.today.card.courseOffer !== null;
  return (
    <section>
      <h2 className="font-display text-[1.375rem] leading-snug font-semibold tracking-tight">{t('emptyTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t(hasOffer ? 'emptyBody' : 'emptyBodyNoCourse')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <LookUpButton isMain />
        {hasOffer && (
          <Button type="button" variant="outline" className="h-11 px-4" onClick={onStartCourse}>
            {t('emptyCourse')}
          </Button>
        )}
      </div>
      <RuledLines />
    </section>
  );
}

function Day(props: PageProps & { onReload: () => void }) {
  const { page, content, setup, onReload } = props;
  const { t, i18n } = useTranslation('practice');
  const store = useStore();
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

  const isEmptyFirst = card.state === 'first' && full.steps.length === 0;
  const lines =
    card.state === 'done' ?
      []
    : planLineTexts({
        today,
        units: units.map(({ unit }) => unit),
        explainIn: setup.explainIn,
        language: languageName(lang, i18n.language),
        t,
      });
  const offer =
    offered === null || card.state === 'done' ? null : { title: offered.title[setup.explainIn], onStart: start };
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
        <FirstDay page={page} onStartCourse={() => void start()} />
      : <section className="border-b border-brand-ink pb-5">
          <PlanHead title={title} action={action}>
            {note !== '' && <p>{note}</p>}
          </PlanHead>
          {aside !== '' && <p className="mt-3 text-sm">{aside}</p>}
        </section>
      }
      {!isEmptyFirst && (lines.length > 0 || offer !== null) && (
        <div className="mt-6">
          <PlanCard lines={lines} offer={offer} />
        </div>
      )}
      <CourseSection {...props} onReload={onReload} />
      <TalkSection page={page} setup={setup} />
      <p className="mt-8 text-xs text-muted-foreground">{t('storedHere')}</p>
    </>
  );
}

function PlanOf({ content, setup, onReload }: { content: LanguageContent; setup: LearnerSetup; onReload: () => void }) {
  const page = usePlanPage({ content, profile: setup.profile });
  return page === null ? <PlanLoading /> : <Day page={page} content={content} setup={setup} onReload={onReload} />;
}

function PlanLoading() {
  const { t } = useTranslation('practice');
  return (
    <div aria-live="polite">
      <span className="sr-only">{t('loading')}</span>
      <RuledLines isLoading />
    </div>
  );
}

function PickLanguage() {
  const { t } = useTranslation('practice');
  return (
    <section>
      <h2 className="font-display text-[1.375rem] leading-snug font-semibold tracking-tight">{t('pickTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t('pickBody')}</p>
      <RuledLines />
    </section>
  );
}

function PlanBody({ setup }: { setup: LearnerSetup }) {
  const { content, reload } = useLanguageContent(setup.lang);
  if (setup.lang === null) return <PickLanguage />;
  return content === null ?
      <PlanLoading />
    : <PlanOf key={setup.lang} content={content} setup={setup} onReload={reload} />;
}

export function PlanScreen() {
  useClockRepair();
  const setup = useLearner();
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {setup === null ?
        <PlanLoading />
      : <>
          <div className="mb-5">
            <LanguageSelect setup={setup} />
          </div>
          <PlanBody setup={setup} />
        </>
      }
    </div>
  );
}
