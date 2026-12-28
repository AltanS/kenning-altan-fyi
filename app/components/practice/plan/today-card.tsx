/** The first card of Practice: what waits today, in one sentence and a few numbers, and the one button. */
import type { ReactNode } from 'react';
import { ArrowRight, CircleCheck, MessagesSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { currentUnit } from '../course/unit-states';
import { countPlan, countText } from '../text/count-text';
import { languageName } from '../text/language-name';
import { planHeadline } from '../text/plan-headline';
import { dayText } from '../text/reason-text';
import { FOCAL_PANEL } from '../ui/panel';
import { LanguagePill } from './language-pill';
import { LookUpButton } from './look-up-button';
import { TEXT_LINK } from './plan-card';
import type { PlanPage } from './read-plan';

interface Stat {
  label: string;
  value: string | number;
}

/** At most three: how much there is to do, what of, and where in the course. A number that is zero has no tile. */
function useStats({ units, today, dueTomorrow }: PlanPage): Stat[] {
  const { t } = useTranslation(['practice', 'course']);
  const isDone = today.card.state === 'done';
  const steps = isDone ? 0 : today.full.steps.length;
  const { words, rules } = isDone ? dueTomorrow : countPlan(today.full);
  const unit = currentUnit(units);
  const what =
    words > 0 ?
      { label: t(isDone ? 'practice:stat.wordsTomorrow' : 'practice:stat.words', { count: words }), value: words }
    : { label: t(isDone ? 'practice:stat.rulesTomorrow' : 'practice:stat.rules', { count: rules }), value: rules };
  const stats = [{ label: t('practice:stat.steps', { count: steps }), value: steps }, what].filter(
    ({ value }) => value > 0,
  );
  if (stats.length === 0 || unit === null) return stats;
  const label = unit.state === 'start' ? t('course:stateStart') : t('practice:stat.unit', { total: units.length });
  return [...stats, { label, value: t('course:unit', { n: unit.n }) }];
}

function Stats({ stats }: { stats: readonly Stat[] }) {
  if (stats.length === 0) return null;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] sm:gap-3">
      {stats.map(({ label, value }) => (
        <div
          key={label}
          className="flex min-w-0 flex-col-reverse justify-end rounded-xl border bg-surface-subtle px-4 py-3 max-sm:last:odd:col-span-2"
        >
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-2xl leading-tight font-bold tracking-tight tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Head {
  title: string;
  body: string;
  /** The filled button, or a quiet one when the day is done. */
  main: ReactNode;
}

/** What the card says in each state of the day. */
function useHead(page: PlanPage, lang: Lang): Head {
  const { t, i18n } = useTranslation('practice');
  const { today, dueTomorrow, next } = page;
  const { state, day } = today.card;
  const steps = today.full.steps.length;
  const waiting = dueTomorrow.words + dueTomorrow.rules;

  if (state === 'done') {
    return {
      title: t('doneTitle'),
      body: waiting > 0 ? t('doneNext', { count: waiting, what: countText(dueTomorrow, t) }) : '',
      main:
        steps > 0 ?
          <Button asChild variant="outline" className="h-12 px-5 text-base max-sm:w-full">
            <Link to="/practice/session">{t('more')}</Link>
          </Button>
        : null,
    };
  }
  if (steps === 0) {
    const body =
      next === null ?
        t('nothingWaits')
      : t(next.hasWords ? 'nextDue' : 'nextRules', {
          day: dayText(next.day, { isPhrase: true, today: day, uiLanguage: i18n.language, t }),
        });
    return { title: t('nothingDueTitle'), body, main: null };
  }
  const { title: what, minutes } = planHeadline({ today, uiLanguage: i18n.language, t });
  return {
    title: t('todayTitle', { language: languageName(lang, i18n.language) }),
    body: t('todayBody', { what, minutes }),
    main: (
      <Button asChild className="h-12 px-5 text-base max-sm:w-full">
        <Link to="/practice/session">
          {t(state === 'started' ? 'goOn' : 'startNow')}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    ),
  };
}

export function TodayCard({ page, lang }: { page: PlanPage; lang: Lang }) {
  const { t } = useTranslation('practice');
  const { title, body, main } = useHead(page, lang);
  const stats = useStats(page);
  const { card, full } = page.today;
  const { state, minutes, shortMinutes } = card;
  const hasShort = shortMinutes !== null && shortMinutes < minutes && full.steps.length > 0 && state !== 'done';
  // The newest talk goes with the rule of these days.
  const scene = page.scenes.at(-1);
  const aside = {
    first: full.steps.length > 0 ? t('firstLine') : '',
    started: t('startedLine'),
    ready: full.mode === 'return' ? t('returnLine') : '',
    done: '',
    quiet: '',
  }[state];

  return (
    <section className={FOCAL_PANEL}>
      <LanguagePill lang={lang} />
      <h2 className="mt-3.5 flex items-start gap-3 font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
        {state === 'done' && (
          <CircleCheck aria-hidden="true" className="mt-0.5 size-8 shrink-0 text-success sm:mt-1.5" />
        )}
        {title}
      </h2>
      {body !== '' && <p className="mt-2 text-lg text-muted-foreground tabular-nums">{body}</p>}
      {aside !== '' && <p className="mt-1.5 text-sm">{aside}</p>}
      <Stats stats={stats} />
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        {main}
        {scene === undefined ?
          <LookUpButton isMain={false} />
        : <Button asChild variant="outline" className="h-12 px-5 text-base max-sm:w-full">
            <Link to={`/practice/talk/${scene.id}`}>
              <MessagesSquare aria-hidden="true" />
              {t('guidedTalk')}
            </Link>
          </Button>
        }
      </div>
      {hasShort && (
        <Link
          to="/practice/session?plan=short"
          className={`${TEXT_LINK} mt-1.5 -mb-3 max-sm:w-full max-sm:justify-center`}
        >
          {t('short', { count: shortMinutes })}
        </Link>
      )}
    </section>
  );
}
