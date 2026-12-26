/** Everything the page for today shows, read from the store in one go. */
import type { Store } from '#app/lib/store/ports';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { skillKey, type Card, type Scene, type Today } from '#app/lib/tutor/types';
import { coursePackOf, withOwnCourses, type LanguageContent } from '../content/language-content';
import { unitStates, type UnitRow } from '../course/unit-states';
import type { LearnerSetup } from '../learner/learner-setup';
import { readOwnCourses, type OwnCourses } from '../own/own-courses';
import { countDueBy, countedCards } from '../session/end-session';
import type { WordsAndRules } from '../text/count-text';

/** The next day on which something comes back. */
export interface NextDue {
  day: number;
  /** False when only exercises of the course come back that day. */
  hasWords: boolean;
}

export interface PlanPage {
  today: Today;
  /** The units of our course. */
  units: UnitRow[];
  /** The learner's own courses in this language, which the plan can name too. */
  own: OwnCourses;
  /** Scenes whose unit the learner has met. */
  scenes: Scene[];
  dueTomorrow: WordsAndRules;
  next: NextDue | null;
}

export interface ReadPlanInput {
  planner: Pick<Planner, 'planToday'>;
  content: LanguageContent;
  profile: LearnerSetup['profile'];
  glossLang: LearnerSetup['glossLang'];
  now: number;
}

const LOOK_AHEAD_DAYS = 365;

function nextDue(cards: readonly Card[]): NextDue | null {
  const own = cards.toSorted((a, b) => a.dueDay - b.dueDay);
  const [first] = own;
  if (first === undefined) return null;
  return { day: first.dueDay, hasWords: own.some((card) => card.dueDay === first.dueDay && card.kind === 'word') };
}

/** The cards of the units, for the course list. */
export async function readUnits(
  store: Pick<Store, 'cards'>,
  { content, profile }: Pick<ReadPlanInput, 'content' | 'profile'>,
): Promise<UnitRow[]> {
  const units = coursePackOf(content)?.units ?? [];
  const cards = await store.cards.getMany(units.map((unit) => skillKey(unit.lang, unit.id)));
  return unitStates({
    units,
    cards: new Map(cards.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const]))),
    profile,
  });
}

export async function readPlan(
  store: Store,
  { planner, content: base, profile, glossLang, now }: ReadPlanInput,
): Promise<PlanPage> {
  const today = await planner.planToday(now);
  const { day } = today.card;
  const own = await readOwnCourses(store, base.lang);
  const content = withOwnCourses(base, own);
  const [units, upcoming, dueTomorrow, isCounted] = await Promise.all([
    readUnits(store, { content, profile }),
    store.cards.upcoming(day + 1, day + LOOK_AHEAD_DAYS),
    countDueBy(store, { day: day + 1, content, glossLang }),
    countedCards(store, { content, glossLang }),
  ]);
  const met = new Set(
    units.filter(({ state }) => state === 'practising' || state === 'now').map(({ unit }) => unit.id),
  );
  return {
    today,
    units,
    own,
    scenes: (coursePackOf(content)?.scenes ?? []).filter((scene) => met.has(scene.after)),
    dueTomorrow,
    next: nextDue(upcoming.filter(isCounted)),
  };
}
