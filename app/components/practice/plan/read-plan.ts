/** Everything the page for today shows, read from the store in one go. */
import type { Store } from '#app/lib/store/ports';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { skillKey, type Card, type Scene, type Today } from '#app/lib/tutor/types';
import { coursePackOf, type LanguageContent } from '../content/language-content';
import { unitStates, type UnitRow } from '../course/unit-states';
import type { LearnerSetup } from '../learner/learner-setup';
import { countDueBy, countedCards } from '../session/end-session';
import { lemmaOfKey } from '../session/word-view';
import type { WordsAndRules } from '../text/count-text';

/** The next day on which something comes back. */
export interface NextDue {
  day: number;
  /** False when only exercises of the course come back that day. */
  hasWords: boolean;
}

export interface PlanPage {
  today: Today;
  units: UnitRow[];
  /** Scenes whose unit the learner has met. */
  scenes: Scene[];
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
  { planner, content, profile, glossLang, now }: ReadPlanInput,
): Promise<PlanPage> {
  const today = await planner.planToday(now);
  const { day } = today.card;
  const [units, upcoming, dueTomorrow, isCounted, newWords] = await Promise.all([
    readUnits(store, { content, profile }),
    store.cards.upcoming(day + 1, day + LOOK_AHEAD_DAYS),
    countDueBy(store, { day: day + 1, content, glossLang }),
    countedCards(store, { content, glossLang }),
    readNewWords(store, { today, content, glossLang }),
  ]);
  const met = new Set(
    units.filter(({ state }) => state === 'practising' || state === 'now').map(({ unit }) => unit.id),
  );
  return {
    today,
    units,
    scenes: (coursePackOf(content)?.scenes ?? []).filter((scene) => met.has(scene.after)),
    dueTomorrow,
    next: nextDue(upcoming.filter(isCounted)),
    newWords,
  };
}
