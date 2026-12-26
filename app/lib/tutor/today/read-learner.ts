/** One read of everything the plan of today is made from. */
import type { Lang } from '#app/lib/lang';
import type { LanguageProfile, LearnerItem, PersonProfile, Stored } from '#app/lib/store/ports';
import { activeLangOf } from '#app/lib/tutor/own-words/active-lang';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';
import { langOfKey } from '#app/lib/tutor/plan/item-key';
import { isFutureDay, resolveToday } from '#app/lib/tutor/schedule/clock';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import { DAY_MS, learningDay, type AnswerEvent, type ReviewEvent } from '#app/lib/tutor/types';

/** How far back the log is read for "when did I see this sentence" and the weak spots. */
const LOG_DAYS = 60;
/** Wide enough to get past answers that were taken out: they stay the newest by time until then. */
const RECENT = 500;

export interface Learner {
  lang: Lang | null;
  profile: Stored<LanguageProfile> | null;
  /** The one language of all meanings, null before there is a word or a setting. */
  glossLang: Lang | null;
  lookupsIn: boolean;
  rows: Stored<LearnerItem>[];
  today: number;
  /** The newest answer that is not from the future, null when there is none. */
  last: AnswerEvent | null;
  hasAnswers: boolean;
  /** True for an answer dated after tomorrow: a clock ran ahead, or this one runs behind. */
  isAhead: (event: ReviewEvent) => boolean;
  events: ReviewEvent[];
  /** The answers of today that count, in this language and from any device. */
  answered: AnswerEvent[];
  /** What the log said before the first of them. */
  before: Pick<Learner, 'last' | 'hasAnswers' | 'events'>;
}

export async function readLearner({ store, now, buildTime }: { store: PlannerStore; now: number; buildTime: number }): Promise<Learner> {
  const [profiles, items, recent, events] = await Promise.all([
    store.rows.profile.list(),
    store.rows.items.list(),
    store.reviews.recent(RECENT),
    store.reviews.since(now - LOG_DAYS * DAY_MS),
  ]);
  const person = profiles.find((row): row is Stored<PersonProfile> => row.kind === 'person');
  const lang = activeLangOf({ profiles, items });
  const answers = liveEvents([...recent, ...events]).filter((event): event is AnswerEvent => event.kind === 'answer');
  // A clock behind the build is broken, so it judges no date.
  const clockDay = now < buildTime ? null : learningDay(now);
  const isAhead = (event: ReviewEvent): boolean => event.kind === 'answer' && clockDay !== null && isFutureDay(event.day, clockDay);
  const last = answers.findLast((event) => !isAhead(event)) ?? null;
  const today = resolveToday({ now, buildTime, lastEventDay: last?.day ?? null });
  const ofLang = events.filter((event) => langOfKey(event.itemKey) === lang);
  const isOfToday = (event: ReviewEvent): boolean => event.kind === 'answer' && event.day === today && langOfKey(event.itemKey) === lang;
  const earlier = answers.filter((event) => !isOfToday(event));
  const profile = profiles.find((row): row is Stored<LanguageProfile> => row.kind === 'language' && row.id === lang) ?? null;
  return {
    lang,
    profile,
    glossLang: glossLangOf({ lang, profile, rows: items }),
    lookupsIn: person?.lookupsIn ?? true,
    rows: items.filter((row) => row.lang === lang),
    today,
    last,
    hasAnswers: answers.length > 0,
    isAhead,
    events: ofLang,
    answered: answers.filter(isOfToday),
    before: { last: earlier.findLast((event) => !isAhead(event)) ?? null, hasAnswers: earlier.length > 0, events: ofLang.filter((event) => !isOfToday(event)) },
  };
}
