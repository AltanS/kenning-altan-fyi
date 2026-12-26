/** Reads the store once and lays out the page: what was solved today, and what comes now. */
import type { Lang } from '#app/lib/lang';
import type { Store } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { langOfKey, ownPartOf, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { bankTask } from '#app/lib/tutor/today/sentences';
import { settingsOf } from '#app/lib/tutor/today/started-plan';
import {
  bankSentenceId,
  DAY_MS,
  ownSentenceId,
  skillKey,
  type AnswerEvent,
  type Card,
  type Mode,
  type ResolvedExercise,
  type Today,
  type TranslateItem,
  type Unit,
} from '#app/lib/tutor/types';
import { coursePackOf, unitsOf, withOwnCourses, type LanguageContent } from '../content/language-content';
import type { Clock } from '../learner/clock';
import { repairClock } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { chooseLanguage, startCourse } from '../learner/profile-writes';
import { readOwnCourses } from '../own/own-courses';
import type { PlanPlace } from './keep-plan';
import { entriesOf, reasonFor, type PlannedStep, type StepSources } from './resolve-step';
import type { SessionStart } from './session-state';
import { setupForTask, type Task } from './task';
import { unitSteps } from './unit-steps';
import { lemmaOfKey, wordTask } from './word-view';
import { rightAnswerOf, writtenLine, type LineStatus, type WrittenLine } from './written-line';

export type SessionRequest = { kind: 'plan'; isShort: boolean } | { kind: 'unit'; unitId: string };

export interface StartedSession extends SessionStart {
  /** With the own courses as they were at the start: what is asked must not change under the hands of the learner. */
  content: LanguageContent;
  day: number;
  deviceId: string;
  /** Fixes the order of the options, so that a redraw does not shuffle them. */
  seed: string;
  mode: Mode;
  /** Where the plan of today is written down. null while one unit is practised by hand. */
  place: PlanPlace | null;
  /** Finishing the plan finishes the day. Practising one unit by hand does not. */
  countsForDay: boolean;
}

export interface StartInput {
  store: Store;
  planner: Planner;
  content: LanguageContent;
  setup: LearnerSetup;
  request: SessionRequest;
  clock: Clock;
}

function answersOf(
  events: Parameters<typeof liveEvents>[0],
  { day, lang }: { day: number; lang: Lang },
): AnswerEvent[] {
  return liveEvents(events).filter(
    (event): event is AnswerEvent => event.kind === 'answer' && event.day === day && langOfKey(event.itemKey) === lang,
  );
}

async function readCards(store: Store, keys: readonly string[]): Promise<Map<string, Card>> {
  const found = await store.cards.getMany([...new Set(keys)]);
  return new Map(found.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
}

/** The sentence with this id: from the learner's page, or from the sentence bank through the word it was asked for. */
async function sentenceOf(id: string, itemKey: string, sources: StepSources): Promise<ResolvedExercise | null> {
  const row = sources.rows.find((candidate) => ownSentenceId(candidate.id) === id);
  if (row?.context != null) {
    const gloss: TranslateItem['gloss'] = {};
    if (row.contextGloss !== null) gloss[row.glossLang] = row.contextGloss;
    return { recordKey: itemKey, item: { type: 'translate', id, gloss, accepted: [row.context], wrong: [] } };
  }
  const lemma = lemmaOfKey(itemKey, sources);
  const known = lemma === null ? [] : await sources.content.sentencesWith(lemma);
  const bank = known.find((sentence) => bankSentenceId(sentence.id) === id);
  return bank === undefined ? null : bankTask({ sentence: bank, recordKey: itemKey });
}

/** The exercise behind an answer of today. null when it is gone. */
async function taskOfAnswer(event: AnswerEvent, sources: StepSources): Promise<Task | null> {
  const { itemKey, exerciseId } = event;
  if (itemKey.startsWith('s:')) {
    const unit = sources.units.find((candidate) => candidate.id === unitIdOfKey(itemKey));
    const item = unit?.items.find((candidate) => candidate.id === exerciseId);
    return unit === undefined || item === undefined ?
        null
      : { kind: 'exercise', item, recordKey: itemKey, unit, word: null };
  }
  if (event.exercise !== 'translate' || exerciseId === null) return wordTask(itemKey, sources);
  const sentence = await sentenceOf(exerciseId, itemKey, sources);
  return sentence === null ? null : { kind: 'exercise', ...sentence, unit: null, word: null };
}

function statusOf({ retry, verdict, rating }: AnswerEvent): LineStatus {
  if (retry) return 'repeat';
  if (rating === 'again') return 'missed';
  return verdict === 'not-checked' ? 'judged' : 'right';
}

/** What was solved earlier today. The log holds no typed text, so each line shows the right form. */
async function linesOfToday(answers: readonly AnswerEvent[], sources: StepSources): Promise<WrittenLine[]> {
  const tasks = await Promise.all(answers.map((event) => taskOfAnswer(event, sources)));
  return answers.flatMap((event, index) => {
    const task = tasks[index] ?? null;
    if (task === null) return [];
    const answer = rightAnswerOf(task, sources.content.lang);
    const setup = setupForTask(task, sources);
    return writtenLine({ id: event.id, task, answer, status: statusOf(event), setup }) ?? [];
  });
}

async function stepsOf({
  request,
  today,
  store,
  units,
  seed,
}: {
  request: SessionRequest;
  today: Today;
  store: Store;
  units: readonly Unit[];
  seed: string;
}): Promise<readonly PlannedStep[]> {
  if (request.kind === 'plan') {
    const { full, short, resumed } = today;
    const { steps } = request.isShort ? (short ?? full) : full;
    return steps.map((step, index) => ({ step, isRepeat: resumed?.isRepeat[index] ?? false }));
  }
  const unit = units.find((candidate) => candidate.id === request.unitId);
  if (unit === undefined) return [];
  const itemKey = skillKey(unit.lang, unit.id);
  const [card, events] = await Promise.all([store.cards.get(itemKey), store.reviews.forItem(itemKey)]);
  return unitSteps({ unit, card, events, today: today.card.day, seed }).map((step) => ({ step, isRepeat: false }));
}

/** Exercises the learner took out of the words of this session. The planner knows the ones of the course itself. */
async function hiddenExercises(store: Store, itemKeys: readonly string[]): Promise<Set<string>> {
  const logs = await Promise.all([...new Set(itemKeys)].map((itemKey) => store.reviews.forItem(itemKey)));
  return new Set(
    logs.flatMap((events) => liveEvents(events).flatMap((event) => (event.kind === 'hide' ? [event.ref] : []))),
  );
}

/** What practising one unit by hand says about the learner. */
async function beginUnit({ store, content, setup }: StartInput, unitId: string): Promise<void> {
  const { lang } = content;
  const { explainIn, person } = setup;
  if ((coursePackOf(content)?.units ?? []).some((unit) => unit.id === unitId))
    return startCourse(store, { lang, unitId, explainIn });
  // An own part starts no course of ours. Without a language nothing would plan the day on which it comes back.
  const hasLanguage = person !== null && person.activeLang !== null;
  if (ownPartOf(unitId) !== null && !hasLanguage) await chooseLanguage(store, { lang, explainIn });
}

export async function startSession(input: StartInput): Promise<StartedSession> {
  const { store, planner, setup, request, clock } = input;
  const { now } = clock;
  const deviceId = (await store.kv.get('deviceId')) ?? '';
  await repairClock(store, clock);
  const today = await planner.planToday(now);
  const { day } = today.card;
  // "A few more" after another device has finished the day: from here on this one knows it too.
  if (request.kind === 'plan' && today.card.state === 'done') await store.kv.set('lastFinishedDay', day);

  const content = withOwnCourses(input.content, await readOwnCourses(store, input.content.lang));
  const units = unitsOf(content);
  if (request.kind === 'unit' && units.some((unit) => unit.id === request.unitId))
    await beginUnit(input, request.unitId);
  const [items, recent] = await Promise.all([store.rows.items.list(), store.reviews.since(now - 2 * DAY_MS)]);
  const rows = items.filter((row) => row.lang === content.lang);
  const answers = answersOf(recent, { day, lang: content.lang });
  const seed = `${deviceId}:${day}:${answers.length}`;
  const steps = await stepsOf({ request, today, store, units, seed });
  const stepKeys = steps.map(({ step }) => step.itemKey);
  const [cards, hidden] = await Promise.all([
    readCards(store, [...rows.flatMap(candidateKeys), ...stepKeys, ...answers.map((event) => event.itemKey)]),
    hiddenExercises(store, stepKeys),
  ]);
  const sources: StepSources = {
    content,
    setup,
    rows,
    cardOf: (itemKey) => cards.get(itemKey) ?? null,
    hidden,
    units,
    resolveExercise: planner.resolveExercise,
  };
  return {
    queue: entriesOf(steps, {
      sources,
      reasonOf: (step) =>
        request.kind === 'unit' ? { kind: 'rule', unitId: request.unitId, isNew: false } : reasonFor(step, today),
    }),
    lines: await linesOfToday(answers, sources),
    content,
    cards,
    hidden,
    asked: new Set(answers.flatMap(({ exerciseId }) => exerciseId ?? [])),
    day,
    deviceId,
    seed,
    mode: request.kind === 'unit' ? 'normal' : today.full.mode,
    place:
      request.kind === 'unit' ?
        null
      : {
          day,
          lang: content.lang,
          settings: settingsOf(setup.profile),
          mode: today.full.mode,
          done: today.resumed?.done ?? 0,
        },
    countsForDay: request.kind === 'plan',
  };
}
