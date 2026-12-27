/** Drives a session of practice against a store, the way the page does it. Everything is new but the store. */
import assert from 'node:assert/strict';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { learnerSetup } from '#app/components/practice/learner/learner-setup';
import { readPlan, type PlanPage } from '#app/components/practice/plan/read-plan';
import { endSession, type EndFacts } from '#app/components/practice/session/end-session';
import { answerEvent, passEvents } from '#app/components/practice/session/review-events';
import {
  currentEntry,
  openSession,
  sessionReducer,
  type SessionState,
} from '#app/components/practice/session/session-state';
import { startSession, type SessionRequest, type StartedSession } from '#app/components/practice/session/start-session';
import { recordKeyOf, type Entry } from '#app/components/practice/session/task';
import type { WeekLesson } from '#app/lib/ai/tutor/contracts';
import type { Store } from '#app/lib/store/ports';
import { content, NOW, plannerFor } from './helpers';

export interface OpenPage {
  started: StartedSession;
  state: SessionState;
}

export interface OpenOptions {
  from?: LanguageContent;
  now?: number;
  request?: SessionRequest;
  /** What the tutor says about the last seven days. */
  week?: WeekLesson | null;
}

const PLAN: SessionRequest = { kind: 'plan', isShort: false };

/** As after a reload: what the page knows comes from the store. */
export async function openPage(
  store: Store,
  { from = content(), now = NOW, request = PLAN, week = null }: OpenOptions = {},
): Promise<OpenPage> {
  const [profiles, items] = await Promise.all([store.rows.profile.list(), store.rows.items.list()]);
  const setup = learnerSetup({ profiles, items, uiLanguage: 'en' });
  const started = await startSession({
    store,
    planner: plannerFor(store, from),
    content: from,
    setup,
    request,
    clock: { now, isConfirmed: true },
    readWeek: async () => week,
  });
  return { started, state: openSession(started) };
}

export async function planPage(
  store: Store,
  { from = content(), now = NOW }: Omit<OpenOptions, 'request'> = {},
): Promise<PlanPage> {
  return readPlan(store, { planner: plannerFor(store, from), content: from, profile: null, glossLang: 'en', now });
}

export const hasAnswer = ({ task }: Entry): boolean => recordKeyOf(task) !== null;

/** No two lines are done in the same millisecond. */
let ticks = 0;

/** What the hook of the page does for one line: the marks and the answer first, then the line. */
export async function solve(
  store: Store,
  { started, state }: OpenPage,
  { isMiss = false, goesOn = true, now = NOW }: { isMiss?: boolean; goesOn?: boolean; now?: number } = {},
): Promise<OpenPage> {
  const entry = currentEntry(state);
  assert.ok(entry !== null);
  ticks += 1;
  const place = { day: started.day, deviceId: started.deviceId, now: now + ticks };
  // A card without a question leaves its mark only when the learner goes on.
  const marks = hasAnswer(entry) || goesOn ? passEvents({ entry, lang: started.content.lang, startsShort: started.startsShort && state.index === 0, startsMore: started.startsMore && state.index === 0 }, place) : [];
  for (const event of marks) await store.reviews.append(event);
  if (hasAnswer(entry)) {
    const verdict = isMiss ? ({ kind: 'miss', errorTag: null } as const) : ({ kind: 'correct', slip: null } as const);
    await store.reviews.append(answerEvent({ entry, verdict, isHinted: false, self: null, askedAt: now }, place));
  }
  return { started, state: goesOn ? sessionReducer(state, { type: 'advance', line: null, comesBack: isMiss && hasAnswer(entry) }) : state };
}

export async function solveMany(store: Store, page: OpenPage, count: number, now = NOW): Promise<OpenPage> {
  let at = page;
  for (let line = 0; line < count; line += 1) at = await solve(store, at, { now });
  return at;
}

/** Every line that is left, and then the end card. */
export async function finish(
  store: Store,
  page: OpenPage,
  { from = page.started.content, now = NOW }: Omit<OpenOptions, 'request'> = {},
): Promise<EndFacts> {
  const { started, state } = page;
  const end = await solveMany(store, page, state.queue.length - state.index, now);
  assert.equal(currentEntry(end.state), null);
  return endSession({
    store,
    planner: plannerFor(store, from),
    before: started.cards,
    itemKeys: [],
    now,
  });
}

const nameOf = ({ step, isRepeat }: Entry): string => `${JSON.stringify(step)} ${isRepeat}`;
export const names = (queue: readonly Entry[]): string[] => queue.map(nameOf);
export const left = ({ state }: OpenPage): string[] => names(state.queue.slice(state.index));
