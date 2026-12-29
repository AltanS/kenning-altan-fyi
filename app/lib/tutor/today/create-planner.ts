/**
 * The plan for today, read through the store ports. `planToday` also keeps the exercises of its plan,
 * so that `resolveExercise` answers without another read.
 *
 * WHAT IS DONE TODAY FOLLOWS FROM WHAT TRAVELS between two devices, and from nothing that one device wrote down
 * for itself. The facts of the day are its answers and the marks of the lines without one (day-facts.ts). The plan is
 * made from what was known before them, and they are taken out of it. Nothing left means done. Another round, "a few
 * more", marks where it begins, so only the round that runs is worked out again, however many the day has had.
 */
import type { Lang } from '#app/lib/lang';
import type { FavoriteRow, LearnerItem, Stored } from '#app/lib/store/ports';
import { unreadableKeys } from '#app/lib/tutor/own-words/gloss-lang';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { costOf, MAX_NEW_WORDS, REST_DAYS } from '#app/lib/tutor/plan/budget';
import { langOfKey, ownPartOf, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { dayState, minutesOf, planLines } from '#app/lib/tutor/plan/plan-card';
import { planSession, secondsOf } from '#app/lib/tutor/plan/plan-session';
import { reasonOf } from '#app/lib/tutor/plan/reason';
import { conceptStates, type ConceptStates } from '#app/lib/tutor/today/concepts';
import { courseWords, isStarred, ownCandidates, ownConcepts, type CourseWord } from '#app/lib/tutor/today/new-words';
import { nextRule } from '#app/lib/tutor/today/next-rule';
import type { PlannerDeps } from '#app/lib/tutor/today/ports';
import { readLearner, type Learner } from '#app/lib/tutor/today/read-learner';
import { factsOfDay, isPassOf, passRef, type DayFact } from '#app/lib/tutor/today/day-facts';
import { restOfRound, type DayLine } from '#app/lib/tutor/today/resume-plan';
import { sentenceTasks, type PlanWord } from '#app/lib/tutor/today/sentences';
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
  concepts: ConceptStates;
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

/** Another round of the day draws other exercises than the first. */
const seedOf = ({ today, isMore }: { today: number; isMore: boolean }): string => `${today}:${isMore ? 1 : 0}`;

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
 * Words that came too late for the plan: they are new since its first line was done, or they came with a
 * course that was started after it. Without this a finished day would open again with every word looked up.
 */
function lateWords({ learner, until, rows, courseWordList }: { learner: Learner; until: number | null; rows: readonly LearnerItem[]; courseWordList: readonly CourseWord[] }): Set<string> {
  if (until === null) return new Set();
  const late = rows.filter(({ addedAt }) => addedAt > until).flatMap(candidateKeys);
  const isLateCourse = learner.profile !== null && learner.profile.updatedAt > until;
  return new Set(isLateCourse ? [...late, ...courseWordList.map(({ itemKey }) => itemKey)] : late);
}

interface Round {
  deps: PlannerDeps;
  learner: Learner;
  now: number;
  /** The facts of the round that runs. The day is read as it was without them. */
  open?: readonly DayFact[];
  isMore?: boolean;
}

interface DayView {
  view: Learner;
  /** True for what belongs to the open facts. */
  isOut: (event: ReviewEvent) => boolean;
  /** When the first open fact was made, null when none is open. */
  until: number | null;
}

/** What was known before the open facts: their answers are out, and so are the marks made after the first of them. */
function viewOf({ learner, open }: { learner: Learner; open: readonly DayFact[] }): DayView {
  const until = open[0]?.at ?? null;
  const ids = new Set(open.map(({ id }) => id));
  const isOut = (event: ReviewEvent): boolean => {
    if (until === null || event.day !== learner.today) return false;
    return event.kind === 'answer' ? ids.has(event.id) : event.kind !== 'void' && event.at > until;
  };
  const answers = learner.answers.filter((event) => !isOut(event));
  const view = {
    ...learner,
    last: answers.findLast((event) => !learner.isAhead(event)) ?? null,
    hasAnswers: answers.length > 0,
    events: learner.events.filter((event) => !isOut(event)),
    answered: learner.answered.filter((event) => !isOut(event)),
  };
  return { view, isOut, until };
}

/**
 * The new rule of the round. One that was begun by hand is the one, and it stays the one when its course was deleted
 * on the same day: then nothing asks it, and no second new rule takes its place.
 */
function newRuleOf({ opens, begun, skills }: { opens: string | null; begun: readonly string[]; skills: ReadonlyMap<string, Skill> }): string | null {
  if (begun.length === 0 || (opens !== null && begun.includes(opens))) return opens;
  return begun.find((itemKey) => skills.has(itemKey)) ?? null;
}

/** The new words and the new rule of the round keep their place in it, also when they have their card now. */
async function gather({ deps, learner: found, now, open = [], isMore = false }: Round): Promise<Gathered> {
  const { view: learner, isOut, until } = viewOf({ learner: found, open });
  const { lang, today, profile, rows, events } = learner;
  const { store } = deps;
  const pack = lang === null ? null : await deps.course(lang);
  const courseUnits = (pack?.units ?? []).toSorted((a, b) => a.order - b.order);
  const own = lang === null || deps.ownParts === undefined ? { units: [], tags: [] } : await deps.ownParts(lang);
  const units = [...courseUnits, ...own.units];
  const isCourse = profile?.source === 'course';
  const topics = lang !== null && isCourse ? await deps.topicWords(lang) : [];
  const [dueAll, upcomingAll, favorites] = await Promise.all([
    store.cards.due(today, ALL_DUE),
    store.cards.upcoming(today + 1, today + 7),
    store.rows.favorites.list(),
  ]);
  const skillKeys = lang === null ? [] : units.map((unit) => skillKey(lang, unit.id));
  const todayKeys = [...new Set(found.events.filter((event) => event.day === today && event.kind !== 'void').map((event) => event.itemKey))];
  const vocabKeys = lang === null ? [] : courseWords({ lang, topics, units: courseUnits }).flatMap((word) => [word.itemKey, word.itemKey.replace(/:p$/u, ':r')]);
  // A meaning left out in one direction is left out in the other, so both are read for every due card.
  const siblingKeys = [...dueAll, ...upcomingAll].flatMap(({ itemKey }) => (itemKey.startsWith('c:') ? [itemKey.replace(/:p$/u, ':r'), itemKey.replace(/:r$/u, ':p')] : []));
  const read = await readCards(deps, [...new Set([...skillKeys, ...todayKeys, ...vocabKeys, ...siblingKeys, ...rows.flatMap(candidateKeys)])]);
  const cardsNow = new Map([...read, ...dueAll.map((card) => [card.itemKey, card] as const)]);
  // Only the cards that the round has touched read otherwise than now.
  const touched = [...new Set(found.events.filter(isOut).map((event) => event.itemKey))];
  const cards = await cardsWithout({ deps, isOut, cards: cardsNow, itemKeys: touched });
  const scheduled = [...dueAll, ...upcomingAll].filter(({ itemKey }) => !todayKeys.includes(itemKey)).concat(todayKeys.flatMap((itemKey) => cards.get(itemKey) ?? []));

  const heat = heatByUnit({ events, tags: [...(pack?.tags ?? []), ...own.tags], today });
  const skills = lang === null ? new Map<string, Skill>() : await courseSkills({ lang, units, cards, heat, eventsOf: async (itemKey) => (await store.reviews.forItem(itemKey)).filter((event) => !isOut(event)) });
  const empty = new Set([...skills.values()].filter((skill) => skill.pool.length === 0).map((skill) => skill.itemKey));
  // An answer from the future opens or blocks no unit.
  const gateCards = await cardsWithout({ deps, isOut: (event) => isOut(event) || learner.isAhead(event), cards, itemKeys: skillKeys });
  const begunOn = (from: ReadonlyMap<string, Card>): string[] =>
    [...from.values()].filter((card) => card.firstDay === today && card.status === 'active').map((card) => card.itemKey);
  // Begun before this round, and begun in it. A card that was read is begun too, although it has no card yet.
  const introduced = begunOn(cards);
  const metKeys = open.flatMap((fact) => (fact.kind !== 'answer' && fact.ref === passRef('meet-word') ? [fact.itemKey] : []));
  const begun = [...begunOn(cardsNow), ...metKeys].filter((itemKey) => !introduced.includes(itemKey));
  // A unit of ours belongs to the plan only while the learner is in the course. An own part needs no course of ours.
  const begunSkills = begun.filter((itemKey) => !isWordKey(itemKey) && (isCourse || ownPartOf(unitIdOfKey(itemKey)) !== null));
  const course = isCourse ? { units: courseUnits, startUnit: profile.startUnit } : null;
  const opens = lang === null ? null : nextRule({ lang, course, ownUnits: own.units, cards: gateCards, empty });
  const nextSkill = newRuleOf({ opens, begun: begunSkills, skills });

  // Words of the units the learner has met, and of the one that may open now.
  const openUnits = courseUnits.filter((_, index) => cards.has(skillKeys[index] ?? '') || skillKeys[index] === nextSkill);
  const courseWordList = lang === null || !isCourse ? [] : courseWords({ lang, topics, units: openUnits });
  const readable = await readableRows({ deps, learner });
  const unreadable = unreadableKeys(rows, (row) => readable.some(({ id }) => id === row.id));
  const owned = { rows: readable, favorites, lookupsIn: learner.lookupsIn, now, cards, roundStart: until };
  const taught = ownConcepts(owned);
  const concepts = conceptStates({ rows, cards, lang });
  const isKept = (card: Card): boolean => !concepts.leftOut.has(concepts.conceptOf(card.itemKey) ?? '');
  const fromCourse = courseWordList
    .filter((word) => !taught.has(word.conceptId) && !concepts.carded.has(word.conceptId))
    .map((word) => word.itemKey);
  const ownWords = ownCandidates({ ...owned, concepts });
  const isKnownSkill = (card: Card): boolean => card.kind !== 'skill' || skills.has(card.itemKey);
  const ofLang = (card: Card): boolean => langOfKey(card.itemKey) === lang && isKnownSkill(card) && !unreadable.has(card.itemKey);
  const begunWords = new Set(begun.filter(isWordKey));
  const late = lateWords({ learner, until, rows: readable, courseWordList });
  const inTime = [...ownWords, ...fromCourse].filter((itemKey) => !introduced.includes(itemKey) && (begunWords.has(itemKey) || !late.has(itemKey)));
  // A begun word keeps its place. It goes to the front only when the others would now leave it no room.
  const isCrowdedOut = inTime.slice(MAX_NEW_WORDS).some((itemKey) => begunWords.has(itemKey));
  const newWords = isCrowdedOut ? [...inTime.filter((itemKey) => begunWords.has(itemKey)), ...inTime.filter((itemKey) => !begunWords.has(itemKey))] : inTime;
  const planned = scheduled.filter(ofLang).filter(isKept);
  const input: PlanInput = {
    today,
    seed: seedOf({ today, isMore }),
    size: profile?.size ?? 'normal',
    daysAway: daysAwayOf(learner),
    due: planned.filter((card) => card.dueDay <= today),
    load: loadOf(planned, today),
    introducedToday: { words: introduced.filter(isWordKey).length, units: introduced.filter((itemKey) => !isWordKey(itemKey)).length },
    newWords,
    nextSkill,
    skills,
  };
  return { learner: { ...learner, rows: readable }, input, cards, courseUnits, units, courseWordList, favorites, concepts };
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

/** The words of a plan that can still be asked. */
async function openWords({ deps, gathered, itemKeys }: { deps: PlannerDeps; gathered: Gathered; itemKeys: readonly string[] }): Promise<Set<string>> {
  const { learner, concepts } = gathered;
  const cards = await readCards(deps, [...itemKeys]);
  const isThere = async (itemKey: string): Promise<boolean> => {
    if (learner.rows.some((row) => candidateKeys(row).includes(itemKey))) return true;
    const [kind, conceptId = ''] = itemKey.split(':');
    return kind === 'c' && learner.lang !== null && (await deps.lemmaOf(conceptId, learner.lang)) !== null;
  };
  const isIn = (itemKey: string): boolean => (cards.get(itemKey)?.status ?? 'active') === 'active' && !concepts.leftOut.has(concepts.conceptOf(itemKey) ?? '');
  const there = await Promise.all(itemKeys.map(isThere));
  return new Set(itemKeys.filter((itemKey, index) => there[index] === true && isIn(itemKey)));
}

function planOf(mode: SessionPlan['mode'], steps: Step[]): SessionPlan {
  return { mode, steps, dueShown: steps.filter((step) => partOf(step) === 'bring-back').length, seconds: secondsOf(steps) };
}

/** The plan of a day that has not begun, and the short one. */
async function buildBoth({ deps, gathered, input }: { deps: PlannerDeps; gathered: Gathered; input: PlanInput }): Promise<{ full: Built; short: Built }> {
  const [full, short] = await Promise.all([buildPlan({ deps, gathered, input }), buildPlan({ deps, gathered, input: { ...input, short: true } })]);
  return { full, short };
}

/** The lines of a plan. A sentence of one's own is recorded against its word. */
function linesOf({ plan, tasks }: Built): DayLine[] {
  return plan.steps.map((step) => {
    const isOwnSentence = step.kind === 'exercise' && unitIdOfKey(step.itemKey) === OWN_SENTENCES;
    const wordKey = isOwnSentence ? (tasks.find(({ item }) => item.id === step.exerciseId)?.recordKey ?? null) : null;
    return { step, isRepeat: false, wordKey };
  });
}

/** True for a line that was answered or marked. It was done, whatever became of its item since. */
const isDoneLine = ({ step, wordKey }: DayLine, facts: readonly DayFact[]): boolean =>
  facts.some((fact) => fact.itemKey === (wordKey ?? step.itemKey) && (step.kind !== 'exercise' || (fact.kind === 'answer' && fact.exerciseId === step.exerciseId)));

/** True for a rule or an exercise of the course, which is no word of the learner's. */
const isOfCourse = ({ step, wordKey }: DayLine): boolean => (step.kind === 'rule' || step.kind === 'exercise') && wordKey === null;

/**
 * A plan that was begun loses the lines that cannot be asked any more: the word was deleted or left out, or the
 * exercise hidden. Before its first line it is the plan as it was made.
 */
async function openLines({ deps, current, lines, facts }: { deps: PlannerDeps; current: Gathered; lines: readonly DayLine[]; facts: readonly DayFact[] }): Promise<readonly DayLine[]> {
  if (facts.length === 0) return lines;
  const words = await openWords({ deps, gathered: current, itemKeys: lines.filter((line) => !isOfCourse(line)).map(({ step, wordKey }) => wordKey ?? step.itemKey) });
  return lines.filter((line) => {
    const { step, wordKey } = line;
    if (isDoneLine(line, facts)) return true;
    if (!isOfCourse(line)) return words.has(wordKey ?? step.itemKey);
    if ((current.cards.get(step.itemKey)?.status ?? 'active') !== 'active') return false;
    return step.kind !== 'exercise' || (current.input.skills.get(step.itemKey)?.pool.some(({ id }) => id === step.exerciseId) ?? false);
  });
}

interface DayPlan {
  full: SessionPlan;
  short: SessionPlan | null;
  isDone: boolean;
  startsRound?: true;
  resumed?: Today['resumed'];
  built: Built[];
}

/** The exercises the learner took out of a plan's rules. */
const hiddenOf = (current: Gathered): Set<string> =>
  new Set(liveEvents(current.learner.events).flatMap((event) => (event.kind === 'hide' ? [event.ref] : [])));

interface DayInput {
  deps: PlannerDeps;
  learner: Learner;
  /** The day as it stands now. */
  current: Gathered;
  now: number;
}

/**
 * The round that runs is the one since the last mark of "a few more", else the whole day. While something of it is
 * left, that is the plan. Else the plan is what comes next, made from the day as it stands.
 */
async function dayOfPlan({ deps, learner, current, now }: DayInput): Promise<DayPlan> {
  const facts = factsOfDay({ answered: learner.answered, events: learner.events, day: learner.today });
  const start = facts.findLast((fact) => isPassOf('more', fact))?.at;
  const isMore = start !== undefined;
  const round = isMore ? facts.filter((fact) => fact.at >= start) : facts;
  const lineFacts = round.filter((fact) => !isPassOf('more', fact) && !isPassOf('short', fact));
  let hadSteps = false;
  if (lineFacts.length > 0) {
    const gathered = await gather({ deps, learner, now, open: lineFacts, isMore });
    const { full, short } = await buildBoth({ deps, gathered, input: gathered.input });
    const chosen = round.some((fact) => isPassOf('short', fact)) ? short : full;
    const lines = await openLines({ deps, current, lines: linesOf(chosen), facts: lineFacts });
    const { rest, total, replayed } = restOfRound({ lines, facts: lineFacts, units: current.units, hidden: hiddenOf(current) });
    const resumed = { done: total - rest.length, replayed, isRepeat: rest.map(({ isRepeat }) => isRepeat) };
    const plan = planOf(chosen.plan.mode, rest.map(({ step }) => step));
    if (rest.length > 0) return { full: plan, short: null, isDone: isMore, resumed, built: [short, full] };
    hadSteps = total > 0;
  }
  const isNext = isMore || lineFacts.length > 0;
  const input = isNext ? { ...current.input, seed: seedOf({ today: learner.today, isMore: true }) } : current.input;
  const { full, short } = await buildBoth({ deps, gathered: current, input });
  const day: DayPlan = { full: full.plan, short: short.plan, isDone: isMore || (isNext && (hadSteps || full.plan.steps.length > 0)), built: [short, full] };
  return isNext ? { ...day, startsRound: true } : day;
}

interface Plans {
  full: SessionPlan;
  short: SessionPlan | null;
  startsRound?: true;
  resumed?: Today['resumed'];
}

async function toToday({ deps, gathered, full, short, startsRound, resumed, isDone }: { deps: PlannerDeps; gathered: Gathered; isDone: boolean } & Plans): Promise<Today> {
  const { learner, courseUnits } = gathered;
  const reasons = await Promise.all(full.steps.map((step) => reasonFor({ deps, gathered, step })));
  // A short plan that is the same, or that holds nothing, gets no button.
  const offered = short === null || short.steps.length === 0 || JSON.stringify(short.steps) === JSON.stringify(full.steps) ? null : short;
  const [first] = courseUnits;
  const parts = planLines(full, reasons);
  // One new rule a day: beside a part of an own course the first unit of ours is not offered.
  const isOffered = learner.profile?.source !== 'course' && parts.new.unitId === null;
  const state = dayState({
    hasAnswers: learner.hasAnswers,
    isFinishedToday: isDone,
    answeredToday: learner.events.some((event) => event.kind === 'answer' && event.day === learner.today),
    steps: full.steps.length,
  });
  const planned: Today = {
    full,
    short: offered,
    reasons,
    card: {
      day: learner.today,
      // Who has only met new words has started, although there is no answer yet.
      state: resumed === undefined || isDone ? state : 'started',
      parts,
      minutes: minutesOf(full),
      shortMinutes: offered === null ? null : minutesOf(offered),
      courseOffer: isOffered && first !== undefined ? { unitId: first.id } : null,
    },
  };
  if (startsRound === true) planned.startsRound = true;
  if (resumed !== undefined) planned.resumed = resumed;
  return planned;
}

/** One plan asks for the log of one item several times. It reads it once. */
function readingOnce(deps: PlannerDeps): PlannerDeps {
  const logs = new Map<string, Promise<ReviewEvent[]>>();
  const forItem = (itemKey: string): Promise<ReviewEvent[]> => {
    const read = logs.get(itemKey) ?? deps.store.reviews.forItem(itemKey);
    logs.set(itemKey, read);
    return read;
  };
  return { ...deps, store: { ...deps.store, reviews: { ...deps.store.reviews, forItem } } };
}

export function createPlanner(deps: PlannerDeps): Planner {
  let units: Unit[] = [];
  const tasks = new Map<string, ResolvedExercise>();

  // Added, never replaced: a session that is running keeps its sentences when the plan is made again.
  const keepTasks = (built: readonly Built[]): void => {
    for (const task of built.flatMap((one) => one.tasks)) tasks.set(task.item.id, task);
  };

  const planToday: PlanToday = async (now) => {
    const once = readingOnce(deps);
    const learner = await readLearner({ store: once.store, now, buildTime: once.buildTime, offsetMinutes: once.offsetMinutes });
    const current = await gather({ deps: once, learner, now });
    units = current.units;
    const { built, ...day } = await dayOfPlan({ deps: once, learner, current, now });
    keepTasks(built);
    return toToday({ deps: once, gathered: current, ...day });
  };

  const resolveExercise: ResolveExercise = ({ itemKey, exerciseId }) => {
    const unitId = unitIdOfKey(itemKey);
    if (unitId === OWN_SENTENCES) return tasks.get(exerciseId) ?? null;
    const item = units.find((unit) => unit.id === unitId)?.items.find((candidate) => candidate.id === exerciseId);
    return item === undefined ? null : { item, recordKey: itemKey };
  };

  return { planToday, resolveExercise };
}
