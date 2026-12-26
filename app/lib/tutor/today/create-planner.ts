/**
 * The plan for today, read through the store ports. `planToday` also keeps the exercises of its plan,
 * so that `resolveExercise` answers without another read.
 *
 * WHAT IS DONE TODAY FOLLOWS FROM THE LOG, because the log is what travels between two devices. Once an answer of
 * today exists, the day is planned again from what was known before the first one, and the answers are taken out.
 * Nothing left means done. What this device wrote down for itself comes first: the plan it started, and that it
 * finished the day.
 */
import type { Lang } from '#app/lib/lang';
import type { FavoriteRow, LearnerItem, Stored } from '#app/lib/store/ports';
import { unreadableKeys } from '#app/lib/tutor/own-words/gloss-lang';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { costOf, REST_DAYS } from '#app/lib/tutor/plan/budget';
import { langOfKey, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { dayState, minutesOf, planLines } from '#app/lib/tutor/plan/plan-card';
import { planSession, secondsOf } from '#app/lib/tutor/plan/plan-session';
import { reasonOf } from '#app/lib/tutor/plan/reason';
import { unitGate } from '#app/lib/tutor/plan/unit-gate';
import { conceptStates, type ConceptStates } from '#app/lib/tutor/today/concepts';
import { courseWords, isStarred, ownCandidates, ownConcepts, type CourseWord } from '#app/lib/tutor/today/new-words';
import type { PlannerDeps } from '#app/lib/tutor/today/ports';
import { readLearner, type Learner } from '#app/lib/tutor/today/read-learner';
import { restOfDay, restOfPlan } from '#app/lib/tutor/today/resume-plan';
import { sentenceTasks, type PlanWord } from '#app/lib/tutor/today/sentences';
import type { StartedPlan } from '#app/lib/tutor/today/started-plan';
import { foldCard, liveEvents } from '#app/lib/tutor/schedule/fold';
import { courseSkills, heatByUnit, lastSeenDays } from '#app/lib/tutor/today/skills';
import {
  cardKindOf,
  OWN_SENTENCES,
  partOf,
  skillKey,
  type Card,
  type ItemOrigin,
  type PlanInput,
  type PlanToday,
  type ResolvedExercise,
  type ResolveExercise,
  type ReviewEvent,
  type SessionPlan,
  type Skill,
  type Step,
  type Today,
  type Unit,
} from '#app/lib/tutor/types';

/** More than any learner has due: the planner must see them all to know whether new material fits. */
const ALL_DUE = 100_000;

export interface Planner {
  planToday: PlanToday;
  resolveExercise: ResolveExercise;
}

interface Gathered {
  /** Its rows are the readable ones. */
  learner: Learner;
  input: PlanInput;
  cards: ReadonlyMap<string, Card>;
  /** Of the course, in its order. */
  courseUnits: Unit[];
  /** Everything that can be asked: the units of the course, then the parts of the own courses. */
  units: Unit[];
  courseWordList: CourseWord[];
  favorites: readonly FavoriteRow[];
  isFinishedToday: boolean;
  concepts: ConceptStates;
  /** The plan the session has kept, of whatever day. */
  started: StartedPlan | null;
}

async function readCards(deps: PlannerDeps, itemKeys: string[]): Promise<Map<string, Card>> {
  const found = await deps.store.cards.getMany([...new Set(itemKeys)]);
  return new Map(found.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
}

/** No answer at all is a first day. Answers that are all from the future say nothing of how long it was. */
function daysAwayOf({ last, hasAnswers, today }: Learner): number | null {
  if (last !== null) return today - last.day;
  return hasAnswers ? 0 : null;
}

/** The cards as they are without some of their answers. */
async function cardsWithout({ deps, isOut, cards, itemKeys }: { deps: PlannerDeps; isOut: (event: ReviewEvent) => boolean; cards: ReadonlyMap<string, Card>; itemKeys: readonly string[] }): Promise<Map<string, Card>> {
  const trusted = new Map(cards);
  await Promise.all(
    itemKeys.map(async (itemKey) => {
      const events = await deps.store.reviews.forItem(itemKey);
      const kept = events.filter((event) => !isOut(event));
      if (kept.length === events.length) return;
      const card = foldCard(itemKey, kept);
      trusted.delete(itemKey);
      if (card !== null) trusted.set(itemKey, card);
    }),
  );
  return trusted;
}

/** A second session of the day draws other exercises than the first. */
const seedOf = ({ today, isFinishedToday }: { today: number; isFinishedToday: boolean }): string => `${today}:${isFinishedToday ? 1 : 0}`;

/** Steps already due on each of the next seven days. */
function loadOf(upcoming: readonly Card[], today: number): number[] {
  return Array.from({ length: 7 }, (_, index) => upcoming.filter((card) => card.dueDay === today + index + 1).reduce((sum, card) => sum + costOf(card), 0));
}

/**
 * The words that have a meaning in the learner's one language: their own, or the one of the word list. A word that was
 * looked up in this language comes first, because two rows can share a card.
 */
async function readableRows({ deps, learner }: { deps: PlannerDeps; learner: Learner }): Promise<Stored<LearnerItem>[]> {
  const { rows, glossLang } = learner;
  if (glossLang === null) return rows;
  const others = rows.filter((row) => row.glossLang !== glossLang);
  const listed = await Promise.all(others.map(({ conceptId }) => (conceptId === null ? null : deps.lemmaOf(conceptId, glossLang))));
  return [...rows.filter((row) => row.glossLang === glossLang), ...others.filter((_, index) => (listed[index] ?? null) !== null)];
}

const isWordKey = (itemKey: string): boolean => cardKindOf(itemKey) === 'word';

/**
 * Words that came too late for the plan of today: they were looked up after its last new word was asked, or they came
 * with a course that was started after it. Without this a finished day would open again with every word looked up.
 */
function lateWords({ learner, begun, rows, courseWordList }: { learner: Learner; begun: ReadonlySet<string>; rows: readonly LearnerItem[]; courseWordList: readonly CourseWord[] }): Set<string> {
  const { answered, profile } = learner;
  const ofNewWords = answered.filter(({ itemKey }) => begun.has(itemKey));
  const until = Math.max(...(ofNewWords.length > 0 ? ofNewWords : answered).map(({ at }) => at));
  const late = rows.filter(({ lastLookupAt }) => lastLookupAt > until).flatMap(candidateKeys);
  return new Set(profile !== null && profile.updatedAt > until ? [...late, ...courseWordList.map(({ itemKey }) => itemKey)] : late);
}

/** `isMorning` reads the day as it was before its first answer. The new words and the new rule of the day keep their place in it. */
async function gather({ deps, learner: found, now, isMorning = false }: { deps: PlannerDeps; learner: Learner; now: number; isMorning?: boolean }): Promise<Gathered> {
  const learner: Learner = isMorning ? { ...found, ...found.before } : found;
  const { lang, today, profile, rows, events, answered } = learner;
  const isOut = (event: ReviewEvent): boolean => isMorning && event.kind === 'answer' && event.day === today;
  const { store } = deps;
  const pack = lang === null ? null : await deps.course(lang);
  const courseUnits = (pack?.units ?? []).toSorted((a, b) => a.order - b.order);
  const own = lang === null || deps.ownParts === undefined ? { units: [], tags: [] } : await deps.ownParts(lang);
  const units = [...courseUnits, ...own.units];
  const isCourse = profile?.source === 'course';
  const topics = lang !== null && isCourse ? await deps.topicWords(lang) : [];
  const [dueAll, upcomingAll, favorites, sessionDay, started = null] = await Promise.all([
    store.cards.due(today, ALL_DUE),
    store.cards.upcoming(today + 1, today + 7),
    store.rows.favorites.list(),
    store.kv.get('lastFinishedDay'),
    store.kv.get('startedPlan'),
  ]);
  const skillKeys = lang === null ? [] : units.map((unit) => skillKey(lang, unit.id));
  const todayKeys = [...new Set(answered.map((event) => event.itemKey))];
  const vocabKeys = lang === null ? [] : courseWords({ lang, topics, units: courseUnits }).flatMap((word) => [word.itemKey, word.itemKey.replace(/:p$/u, ':r')]);
  // A meaning left out in one direction is left out in the other, so both are read for every due card.
  const siblingKeys = [...dueAll, ...upcomingAll].flatMap(({ itemKey }) => (itemKey.startsWith('c:') ? [itemKey.replace(/:p$/u, ':r'), itemKey.replace(/:r$/u, ':p')] : []));
  const startedKeys = (started?.rest ?? []).map(({ step, wordKey }) => wordKey ?? step.itemKey);
  const read = await readCards(deps, [...new Set([...startedKeys, ...skillKeys, ...todayKeys, ...vocabKeys, ...siblingKeys, ...rows.flatMap(candidateKeys)])]);
  const cardsNow = new Map([...read, ...dueAll.map((card) => [card.itemKey, card] as const)]);
  const cards = isMorning ? await cardsWithout({ deps, isOut, cards: cardsNow, itemKeys: todayKeys }) : cardsNow;
  const scheduled = [...dueAll, ...upcomingAll].filter(({ itemKey }) => !todayKeys.includes(itemKey)).concat(todayKeys.flatMap((itemKey) => cards.get(itemKey) ?? []));

  const heat = heatByUnit({ events, tags: [...(pack?.tags ?? []), ...own.tags], today });
  const skills = lang === null ? new Map<string, Skill>() : await courseSkills({ lang, units, cards, heat, eventsOf: async (itemKey) => (await store.reviews.forItem(itemKey)).filter((event) => !isOut(event)) });
  const empty = new Set([...skills.values()].filter((skill) => skill.pool.length === 0).map((skill) => skill.itemKey));
  // Only the course has an order in which units open.
  const order = skillKeys.slice(0, courseUnits.length);
  // An answer from the future opens or blocks no unit.
  const gateCards = await cardsWithout({ deps, isOut: (event) => isOut(event) || learner.isAhead(event), cards, itemKeys: order });
  const requires = new Map(courseUnits.map((unit, index) => [order[index] ?? '', unit.requires.map((id) => (lang === null ? id : skillKey(lang, id)))]));
  const startAt = Math.max(0, courseUnits.findIndex((unit) => unit.id === profile?.startUnit));
  const introduced = [...cardsNow.values()].filter((card) => card.firstDay === today && card.status === 'active').map((card) => card.itemKey);
  const begunSkills = introduced.filter((itemKey) => !isWordKey(itemKey));
  const opens = isCourse ? unitGate({ order, requires, cards: gateCards, startAt, empty }) : null;
  // A unit or a part of an own course that was begun by hand is the new one of the day.
  const nextSkill = isMorning && isCourse && !begunSkills.includes(opens ?? '') ? (begunSkills[0] ?? opens) : opens;

  // Words of the units the learner has met, and of the one that may open now.
  const openUnits = courseUnits.filter((_, index) => cards.has(order[index] ?? '') || order[index] === nextSkill);
  const courseWordList = lang === null || !isCourse ? [] : courseWords({ lang, topics, units: openUnits });
  const readable = await readableRows({ deps, learner });
  const unreadable = unreadableKeys(rows, (row) => readable.some(({ id }) => id === row.id));
  const owned = { rows: readable, favorites, lookupsIn: learner.lookupsIn, now, cards };
  const taught = ownConcepts(owned);
  const concepts = conceptStates({ rows, cards, lang });
  const isKept = (card: Card): boolean => !concepts.leftOut.has(concepts.conceptOf(card.itemKey) ?? '');
  const fromCourse = courseWordList
    .filter((word) => !taught.has(word.conceptId) && !concepts.carded.has(word.conceptId))
    .map((word) => word.itemKey);
  const ownWords = ownCandidates({ ...owned, concepts });
  const isKnownSkill = (card: Card): boolean => card.kind !== 'skill' || skills.has(card.itemKey);
  const ofLang = (card: Card): boolean => langOfKey(card.itemKey) === lang && isKnownSkill(card) && !unreadable.has(card.itemKey);
  const begunWords = new Set(introduced.filter(isWordKey));
  const candidates = [...ownWords, ...fromCourse];
  const late = isMorning ? lateWords({ learner, begun: begunWords, rows: readable, courseWordList }) : new Set<string>();
  const waiting = candidates.filter((itemKey) => !begunWords.has(itemKey) && !late.has(itemKey));
  // The mark of this device names no language. Answers of today in another one only: that was the plan it finished.
  const isOfOther = answered.length === 0 && learner.last?.day === today;
  const isFinishedToday = sessionDay === today && !isOfOther;

  const planned = scheduled.filter(ofLang).filter(isKept);
  const input: PlanInput = {
    today,
    seed: seedOf({ today, isFinishedToday }),
    size: profile?.size ?? 'normal',
    daysAway: daysAwayOf(learner),
    due: planned.filter((card) => card.dueDay <= today),
    load: loadOf(planned, today),
    introducedToday: isMorning ? { words: 0, units: 0 } : { words: begunWords.size, units: begunSkills.length },
    newWords: isMorning ? [...candidates.filter((itemKey) => begunWords.has(itemKey)), ...waiting] : candidates,
    nextSkill,
    skills,
  };
  return { learner: { ...learner, rows: readable }, input, cards, courseUnits, units, courseWordList, favorites, isFinishedToday, concepts, started };
}

/** The lemma of a word of the plan: from its row, from its own key, or from the word list. */
async function planWord({ deps, gathered, itemKey }: { deps: PlannerDeps; gathered: Gathered; itemKey: string }): Promise<PlanWord | null> {
  const { lang, rows } = gathered.learner;
  if (lang === null) return null;
  const row = rows.find((candidate) => candidateKeys(candidate).includes(itemKey)) ?? null;
  const [kind, second = '', third = ''] = itemKey.split(':');
  const written = kind === 'w' ? third.replaceAll('%3A', ':').replaceAll('%25', '%') : await deps.lemmaOf(second, lang);
  const lemma = row?.lemma ?? written;
  return lemma === null ? null : { itemKey, lemma, row };
}

interface Built {
  plan: SessionPlan;
  tasks: ResolvedExercise[];
}

/** The reference planner draws "make a sentence" from a skill pool. This pool has no card and is never due. */
function withSentencePool({ input, lang, pool }: { input: PlanInput; lang: Lang; pool: Skill['pool'] }): PlanInput {
  const itemKey = skillKey(lang, OWN_SENTENCES);
  const extra: Skill = { itemKey, reps: 2, introduced: true, heat: 0, pool };
  return { ...input, skills: new Map([...input.skills, [itemKey, extra]]) };
}

const hasSentence = (plan: SessionPlan): boolean => plan.steps.some((step) => step.kind === 'exercise' && step.why === 'production');

/** The sentences marked "not right", however long ago: the log of each word, not the recent log. */
async function hiddenSentences({ deps, words }: { deps: PlannerDeps; words: readonly PlanWord[] }): Promise<Set<string>> {
  const keys = words.flatMap(({ row, itemKey }) => (row === null ? [itemKey] : candidateKeys(row)));
  const logs = await Promise.all([...new Set(keys)].map((itemKey) => deps.store.reviews.forItem(itemKey)));
  return new Set(liveEvents(logs.flat()).flatMap((event) => (event.kind === 'hide' ? [event.ref] : [])));
}

/** A course skill makes the sentence when it can. Else the learner's own sentences, then the sentence bank. */
async function buildPlan({ deps, gathered, input }: { deps: PlannerDeps; gathered: Gathered; input: PlanInput }): Promise<Built> {
  const { lang, glossLang, events } = gathered.learner;
  const fromCourse = planSession(input);
  if (lang === null || glossLang === null || fromCourse.mode !== 'normal' || hasSentence(fromCourse)) return { plan: fromCourse, tasks: [] };

  // Which words the plan holds does not depend on the sentences, only on there being a pool. So draft with a stand-in.
  const draft = planSession(withSentencePool({ input, lang, pool: [{ id: 'draft', type: 'translate', lastSeen: null }] }));
  const keys = draft.steps.flatMap((step) => (step.kind === 'review-word' || step.kind === 'meet-word' ? [step.itemKey] : []));
  const words = await Promise.all(keys.map((itemKey) => planWord({ deps, gathered, itemKey })));

  const seen = lastSeenDays(events);
  const planned = words.filter((word) => word !== null);
  const hidden = await hiddenSentences({ deps, words: planned });
  const isUsable = (id: string): boolean => !hidden.has(id) && input.today - (seen.get(id) ?? Number.NEGATIVE_INFINITY) >= REST_DAYS;
  const found = await sentenceTasks({ lang, glossLang, deps, words: planned, isUsable });
  const tasks = [...new Map(found.toReversed().map((task) => [task.item.id, task])).values()].toReversed();
  if (tasks.length === 0) return { plan: fromCourse, tasks };
  const pool = tasks.map(({ item }) => ({ id: item.id, type: item.type, lastSeen: seen.get(item.id) ?? null }));
  return { plan: planSession(withSentencePool({ input, lang, pool })), tasks };
}

async function originOf({ deps, gathered, itemKey }: { deps: PlannerDeps; gathered: Gathered; itemKey: string }): Promise<{ origin: ItemOrigin | null; lookups: number }> {
  const row = gathered.learner.rows.find((candidate) => candidateKeys(candidate).includes(itemKey));
  if (row === undefined) return { origin: gathered.courseWordList.find((word) => word.itemKey === itemKey)?.from ?? null, lookups: 0 };
  const { lookups, entryId, source } = row;
  if (isStarred(row, gathered.favorites)) return { origin: { kind: 'starred' }, lookups };
  if (source === 'starred' || source === 'list' || source === 'room') return { origin: { kind: source }, lookups };
  const entry = entryId === null ? null : await deps.store.rows.history.get(entryId);
  return { origin: { kind: 'page', entryId, day: entry?.day ?? null }, lookups };
}

async function reasonFor({ deps, gathered, step }: { deps: PlannerDeps; gathered: Gathered; step: Step }) {
  const card = gathered.cards.get(step.itemKey) ?? null;
  const isWord = step.kind !== 'exercise' && step.kind !== 'rule';
  const facts = isWord ? await originOf({ deps, gathered, itemKey: step.itemKey }) : { origin: null, lookups: 0 };
  return reasonOf(step, { card, ...facts });
}

/** The words of the kept plan that can still be asked. */
async function openWords({ deps, gathered, itemKeys }: { deps: PlannerDeps; gathered: Gathered; itemKeys: readonly string[] }): Promise<Set<string>> {
  const { learner, cards, concepts } = gathered;
  const isThere = async (itemKey: string): Promise<boolean> => {
    if (learner.rows.some((row) => candidateKeys(row).includes(itemKey))) return true;
    const [kind, conceptId = ''] = itemKey.split(':');
    return kind === 'c' && learner.lang !== null && (await deps.lemmaOf(conceptId, learner.lang)) !== null;
  };
  const isIn = (itemKey: string): boolean => (cards.get(itemKey)?.status ?? 'active') === 'active' && !concepts.leftOut.has(concepts.conceptOf(itemKey) ?? '');
  const there = await Promise.all(itemKeys.map(isThere));
  return new Set(itemKeys.filter((itemKey, index) => there[index] === true && isIn(itemKey)));
}

/** The sentence of one step, made again: a reload has forgotten it. null when it is gone or marked "not right". */
async function sentenceAgain({ deps, gathered, wordKey, exerciseId }: { deps: PlannerDeps; gathered: Gathered; wordKey: string; exerciseId: string }): Promise<ResolvedExercise | null> {
  const { lang, glossLang } = gathered.learner;
  const word = await planWord({ deps, gathered, itemKey: wordKey });
  if (lang === null || glossLang === null || word === null) return null;
  const hidden = await hiddenSentences({ deps, words: [word] });
  const [task] = await sentenceTasks({ lang, glossLang, deps, words: [word], isUsable: (id) => id === exerciseId && !hidden.has(id) });
  return task ?? null;
}

function planOf(mode: SessionPlan['mode'], steps: Step[]): SessionPlan {
  return { mode, steps, dueShown: steps.filter((step) => partOf(step) === 'bring-back').length, seconds: secondsOf(steps) };
}

interface Resumed extends Built {
  resumed: NonNullable<Today['resumed']>;
}

/** The plan of today from where the learner stopped, without a step when it is through. null when there is none that fits. */
async function resume({ deps, gathered }: { deps: PlannerDeps; gathered: Gathered }): Promise<Resumed | null> {
  const { started, learner, units, input } = gathered;
  const itemKeys = (started?.rest ?? []).flatMap(({ step, wordKey }) => wordKey ?? (step.kind === 'exercise' || step.kind === 'rule' ? [] : step.itemKey));
  const kept = restOfPlan({ started, learner, isExtra: gathered.isFinishedToday, units, skills: input.skills, openWords: await openWords({ deps, gathered, itemKeys }) });
  if (kept === null) return null;
  const found = await Promise.all(
    kept.rest.map(async ({ step, wordKey }) => (step.kind !== 'exercise' || wordKey === null ? null : sentenceAgain({ deps, gathered, wordKey, exerciseId: step.exerciseId }))),
  );
  const rest = kept.rest.filter(({ wordKey }, index) => wordKey === null || (found[index] ?? null) !== null);
  return {
    plan: planOf(kept.mode, rest.map(({ step }) => step)),
    tasks: found.filter((task) => task !== null),
    resumed: { done: kept.done, isRepeat: rest.map(({ isRepeat }) => isRepeat) },
  };
}

/** The plan of a day that has not begun, and the short one. */
async function buildBoth({ deps, gathered, input }: { deps: PlannerDeps; gathered: Gathered; input: PlanInput }): Promise<{ full: Built; short: Built }> {
  const [full, short] = await Promise.all([buildPlan({ deps, gathered, input }), buildPlan({ deps, gathered, input: { ...input, short: true } })]);
  return { full, short };
}

/** What the answers of today, of any device, leave of the plan of the day. */
async function restOfToday({ deps, learner, now }: { deps: PlannerDeps; learner: Learner; now: number }): Promise<{ full: Built; short: Built; hadSteps: boolean }> {
  const morning = await gather({ deps, learner, now, isMorning: true });
  const { full, short } = await buildBoth({ deps, gathered: morning, input: morning.input });
  const restOf = ({ plan, tasks }: Built): Built => {
    const entries = plan.steps.map((step) => ({ step, isRepeat: false, wordKey: null }));
    return { plan: planOf(plan.mode, restOfDay(entries, learner.answered).map(({ step }) => step)), tasks };
  };
  return { full: restOf(full), short: restOf(short), hadSteps: full.plan.steps.length > 0 };
}

interface Plans {
  full: SessionPlan;
  short: SessionPlan | null;
  resumed?: Today['resumed'];
}

async function toToday({ deps, gathered, full, short, resumed }: { deps: PlannerDeps; gathered: Gathered } & Plans): Promise<Today> {
  const { learner, courseUnits, isFinishedToday } = gathered;
  const reasons = await Promise.all(full.steps.map((step) => reasonFor({ deps, gathered, step })));
  // A short plan that is the same, or that holds nothing, gets no button.
  const offered = short === null || short.steps.length === 0 || JSON.stringify(short.steps) === JSON.stringify(full.steps) ? null : short;
  const [first] = courseUnits;
  const state = dayState({
    hasAnswers: learner.hasAnswers,
    isFinishedToday,
    answeredToday: learner.events.some((event) => event.kind === 'answer' && event.day === learner.today),
    steps: full.steps.length,
  });
  const planned: Today = {
    full,
    short: offered,
    reasons,
    card: {
      day: learner.today,
      // Who has only met new words has started, although the log is still empty.
      state: resumed === undefined || isFinishedToday ? state : 'started',
      parts: planLines(full, reasons),
      minutes: minutesOf(full),
      shortMinutes: offered === null ? null : minutesOf(offered),
      courseOffer: learner.profile?.source === 'course' || first === undefined ? null : { unitId: first.id },
    },
  };
  if (resumed !== undefined) planned.resumed = resumed;
  return planned;
}

export function createPlanner(deps: PlannerDeps): Planner {
  let units: Unit[] = [];
  const tasks = new Map<string, ResolvedExercise>();

  // Added, never replaced: a session that is running keeps its sentences when the plan is made again.
  const keepTasks = (built: readonly Built[]): void => {
    for (const task of built.flatMap((one) => one.tasks)) tasks.set(task.item.id, task);
  };

  const planToday: PlanToday = async (now) => {
    const learner = await readLearner({ store: deps.store, now, buildTime: deps.buildTime });
    const gathered = await gather({ deps, learner, now });
    units = gathered.units;
    const kept = await resume({ deps, gathered });
    if (kept !== null && kept.plan.steps.length > 0) {
      keepTasks([kept]);
      return toToday({ deps, gathered, full: kept.plan, short: null, resumed: kept.resumed });
    }

    const hasBegun = learner.answered.length > 0;
    const isOver = gathered.isFinishedToday || (hasBegun && kept !== null);
    const rest = hasBegun && !isOver ? await restOfToday({ deps, learner, now }) : null;
    if (rest !== null && rest.full.plan.steps.length > 0) {
      keepTasks([rest.short, rest.full]);
      return toToday({ deps, gathered, full: rest.full.plan, short: rest.short.plan });
    }

    const isThrough = isOver || rest !== null;
    const { full, short } = await buildBoth({ deps, gathered, input: { ...gathered.input, seed: seedOf({ today: learner.today, isFinishedToday: isThrough }) } });
    keepTasks([short, full]);
    // A day that never had a step, and has none now, is quiet and not done.
    const isFinishedToday = isOver || (rest !== null && (rest.hadSteps || full.plan.steps.length > 0));
    return toToday({ deps, gathered: { ...gathered, isFinishedToday }, full: full.plan, short: short.plan });
  };

  const resolveExercise: ResolveExercise = ({ itemKey, exerciseId }) => {
    const unitId = unitIdOfKey(itemKey);
    if (unitId === OWN_SENTENCES) return tasks.get(exerciseId) ?? null;
    const item = units.find((unit) => unit.id === unitId)?.items.find((candidate) => candidate.id === exerciseId);
    return item === undefined ? null : { item, recordKey: itemKey };
  };

  return { planToday, resolveExercise };
}
