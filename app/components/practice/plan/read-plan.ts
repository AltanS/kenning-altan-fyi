/** Everything the page for today shows, read from the store in one go. */
import type { Store } from '#app/lib/store/ports';
import { langOfKey, ownPartOf, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { skillKey, type Card, type Scene, type Today } from '#app/lib/tutor/types';
import { coursePackOf, unitsOf, withOwnCourses, type LanguageContent } from '../content/language-content';
import { unitStates, type UnitRow } from '../course/unit-states';
import type { LearnerSetup } from '../learner/learner-setup';
import { waitingKeys } from '../learner/word-meaning';
import { readOwnCourses, type OwnCourses } from '../own/own-courses';
import { lemmaOfKey } from '../session/word-view';
import type { WordsAndRules } from '../text/count-text';
import { readTomorrow } from './tomorrow';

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
  /** What the plan of tomorrow holds, its new words too. */
  dueTomorrow: WordsAndRules;
  next: NextDue | null;
  /** The words that are new today, by name. Empty when one of them was met already: then its name is an answer. */
  newWords: string[];
}

export interface ReadPlanInput {
  planner: Pick<Planner, 'planToday'>;
  content: LanguageContent;
  profile: LearnerSetup['profile'];
  glossLang: LearnerSetup['glossLang'];
  now: number;
}

const LOOK_AHEAD_DAYS = 365;

/** A part that was deleted keeps its card, and nothing can ask it. */
function isGonePart({ kind, itemKey }: Card, unitIds: ReadonlySet<string>): boolean {
  if (kind !== 'skill') return false;
  const unitId = unitIdOfKey(itemKey);
  return ownPartOf(unitId) !== null && !unitIds.has(unitId);
}

/** True for the cards of this language that can be asked now. `content` has to hold the own courses. */
async function countedCards(
  store: Pick<Store, 'rows'>,
  { content, glossLang }: Pick<ReadPlanInput, 'content' | 'glossLang'>,
): Promise<(card: Card) => boolean> {
  const waiting = waitingKeys(await store.rows.items.list(), { content, glossLang });
  const unitIds = new Set(unitsOf(content).map(({ id }) => id));
  return (card) =>
    langOfKey(card.itemKey) === content.lang && !waiting.has(card.itemKey) && !isGonePart(card, unitIds);
}

interface NextInput {
  /** What the plan of tomorrow holds. */
  tomorrow: WordsAndRules;
  today: number;
  /** The cards that can be asked, by any day. */
  cards: readonly Card[];
}

/** Tomorrow when its plan holds something, also when that is a new word without a card. Else the next card. */
function nextDue({ tomorrow, today, cards }: NextInput): NextDue | null {
  if (tomorrow.words + tomorrow.rules > 0) return { day: today + 1, hasWords: tomorrow.words > 0 };
  const later = cards.filter((card) => card.dueDay > today + 1);
  if (later.length === 0) return null;
  const day = Math.min(...later.map((card) => card.dueDay));
  return { day, hasWords: later.some((card) => card.dueDay === day && card.kind === 'word') };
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

/** Only words that the learner meets before they are asked. */
async function readNewWords(
  store: Pick<Store, 'rows'>,
  { today, content, glossLang }: Pick<ReadPlanInput, 'content' | 'glossLang'> & { today: Today },
): Promise<string[]> {
  const steps = today.full.steps.filter((step) => step.kind === 'meet-word' || step.kind === 'first-recall');
  const met = new Set(steps.filter((step) => step.kind === 'meet-word').map((step) => step.itemKey));
  if (steps.length === 0 || steps.some((step) => !met.has(step.itemKey))) return [];
  const rows = await store.rows.items.list();
  const sources = { content, setup: { glossLang }, rows, cardOf: () => null, hidden: new Set<string>() };
  // A word that is gone is not in the session either.
  return [...met].flatMap((itemKey) => lemmaOfKey(itemKey, sources) ?? []);
}

export async function readPlan(
  store: Store,
  { planner, content: base, profile, glossLang, now }: ReadPlanInput,
): Promise<PlanPage> {
  const today = await planner.planToday(now);
  const { day } = today.card;
  const own = await readOwnCourses(store, base.lang);
  const content = withOwnCourses(base, own);
  const [units, upcoming, dueTomorrow, isCounted, newWords] = await Promise.all([
    readUnits(store, { content, profile }),
    store.cards.upcoming(day + 1, day + LOOK_AHEAD_DAYS),
    readTomorrow(planner, { today, now }),
    countedCards(store, { content, glossLang }),
    readNewWords(store, { today, content, glossLang }),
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
    next: nextDue({ tomorrow: dueTomorrow, today: day, cards: upcoming.filter(isCounted) }),
    newWords,
  };
}
