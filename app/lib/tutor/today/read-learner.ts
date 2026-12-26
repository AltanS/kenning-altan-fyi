/** One read of everything the plan of today is made from. */
import type { Lang } from '#app/lib/lang';
import type { LanguageProfile, LearnerItem, PersonProfile, Stored } from '#app/lib/store/ports';
import { langOfKey } from '#app/lib/tutor/plan/item-key';
import { resolveToday } from '#app/lib/tutor/schedule/clock';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import { DAY_MS, type AnswerEvent, type ReviewEvent } from '#app/lib/tutor/types';

/** How far back the log is read for "when did I see this sentence" and the weak spots. */
const LOG_DAYS = 60;
/** Wide enough to get past answers that were taken out: they stay the newest by time until then. */
const RECENT = 500;

export interface Learner {
  lang: Lang | null;
  profile: LanguageProfile | null;
  lookupsIn: boolean;
  rows: Stored<LearnerItem>[];
  today: number;
  /** The newest answer of all, null when the learner never answered. */
  last: AnswerEvent | null;
  events: ReviewEvent[];
}

export async function readLearner({ store, now, buildTime }: { store: PlannerStore; now: number; buildTime: number }): Promise<Learner> {
  const [profiles, items, recent, events] = await Promise.all([
    store.rows.profile.list(),
    store.rows.items.list(),
    store.reviews.recent(RECENT),
    store.reviews.since(now - LOG_DAYS * DAY_MS),
  ]);
  const person = profiles.find((row): row is Stored<PersonProfile> => row.kind === 'person');
  // Before a profile exists, the newest looked-up word says which language is learned.
  const [newest] = items.toSorted((a, b) => b.lastLookupAt - a.lastLookupAt);
  const lang = person?.activeLang ?? newest?.lang ?? null;
  const last = liveEvents([...recent, ...events]).findLast((event): event is AnswerEvent => event.kind === 'answer') ?? null;
  return {
    lang,
    profile: profiles.find((row): row is Stored<LanguageProfile> => row.kind === 'language' && row.id === lang) ?? null,
    lookupsIn: person?.lookupsIn ?? true,
    rows: items.filter((row) => row.lang === lang),
    today: resolveToday({ now, buildTime, lastEventDay: last?.day ?? null }),
    last,
    events: events.filter((event) => langOfKey(event.itemKey) === lang),
  };
}
