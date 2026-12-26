import { useEffect, useReducer, useRef, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { Rating, ReviewEvent, Verdict } from '#app/lib/tutor/types';
import { useContentSource } from '../content/content-context';
import { readClock } from '../learner/clock';
import type { LearnerSetup } from '../learner/learner-setup';
import { checkAnswer, revealAnswer, type AnswerTask } from './check-answer';
import { endSession, type EndFacts } from './end-session';
import { planToKeep } from './keep-plan';
import { answerEvent, markEvent } from './review-events';
import { currentEntry, openSession, sessionReducer, type SessionState } from './session-state';
import type { StartedSession } from './start-session';
import { recordKeyOf, setupForTask, type Entry } from './task';
import { rightAnswerOf, writtenLine, type LineStatus } from './written-line';

export interface SessionActions {
  check: (typed: string) => void;
  hint: () => void;
  reveal: () => void;
  /** The learner's word on an unchecked answer. */
  judge: (isRight: boolean) => void;
  /** The learner's own grade on a turned card. */
  grade: (rating: Extract<Rating, 'again' | 'good' | 'easy'>) => void;
  goOn: () => void;
  /** "That was a slip": takes the last answer back and asks again. */
  redo: () => void;
  /** Takes the word out of practice. Returns the way back. */
  leaveOut: () => () => void;
  /** Takes this one exercise out. Returns the way back. */
  hideExercise: () => () => void;
}

export interface Session {
  state: SessionState;
  entry: Entry | null;
  /** null until the last line is written. */
  facts: EndFacts | null;
  /** True after an answer could not be written to this device. */
  isUnsaved: boolean;
  act: SessionActions;
}

export interface SessionInput {
  started: StartedSession;
  setup: LearnerSetup;
}

const MISS: Verdict = { kind: 'miss', errorTag: null };
const RIGHT: Verdict = { kind: 'correct', slip: null };

function toAnswerTask(entry: Entry): AnswerTask {
  const { task } = entry;
  if (task.kind !== 'exercise' && task.kind !== 'recall')
    throw new Error(`A ${task.kind} step takes no written answer`);
  return task;
}

function keyToRecord(entry: Entry): string {
  const itemKey = entry.task.kind === 'meet' ? entry.task.word.itemKey : recordKeyOf(entry.task);
  if (itemKey === null) throw new Error('A rule has no card to mark');
  return itemKey;
}

/** The session on the page. Every answer is written the moment its verdict falls, so leaving loses nothing. */
export function useSession({ started, setup }: SessionInput): Session {
  const { content } = started;
  const store = useStore();
  const { planner } = useContentSource();
  const [state, dispatch] = useReducer(sessionReducer, started, openSession);
  const [facts, setFacts] = useState<EndFacts | null>(null);
  const [isUnsaved, setIsUnsaved] = useState(false);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const askedAt = useRef(0);
  const isEnding = useRef(false);
  const keptPlan = useRef<string | null>(null);
  const entry = currentEntry(state);
  const { index, attempt, shown, lines } = state;

  useEffect(() => {
    askedAt.current = readClock().now;
  }, [index, attempt]);

  /** One write after the other: a mark that takes an answer back must come after that answer. */
  const record = (event: ReviewEvent): void => {
    const write = async (): Promise<void> => {
      try {
        const card = await store.reviews.append(event);
        dispatch({ type: 'card', itemKey: event.itemKey, card });
      } catch (error) {
        reportError(error, { operation: 'write-review-event', kind: event.kind });
        setIsUnsaved(true);
      }
    };
    writes.current = writes.current.then(write);
  };

  /** Writes down where the learner is, after the answers that led there. */
  useEffect(() => {
    if (started.place === null) return;
    const plan = planToKeep(state, started.place);
    const text = JSON.stringify(plan);
    // To open the page is not to start the plan: until the first line is done it may still change.
    const isUntouched = plan.done === started.place.done && state.queue === started.queue;
    if (text === keptPlan.current || (keptPlan.current === null && isUntouched)) return;
    keptPlan.current = text;
    const keep = async (): Promise<void> => {
      try {
        await store.kv.set('startedPlan', plan);
      } catch (error) {
        reportError(error, { operation: 'keep-plan' });
      }
    };
    writes.current = writes.current.then(keep);
  }, [state, started, store]);

  const place = () => ({ day: started.day, deviceId: started.deviceId, now: readClock().now });

  const recordAnswer = (answered: Entry, verdict: Verdict, self: Rating | null): string => {
    const event = answerEvent(
      { entry: answered, verdict, isHinted: state.isHinted, self, askedAt: askedAt.current },
      place(),
    );
    record(event);
    return event.id;
  };

  const advance = (answered: Entry, line: { id: string; status: LineStatus; comesBack: boolean }): void => {
    const status = answered.isRepeat ? 'repeat' : line.status;
    const answer = shown?.feedback.right ?? rightAnswerOf(answered.task, content.lang);
    dispatch({
      type: 'advance',
      line: writtenLine({
        id: line.id,
        task: answered.task,
        answer,
        status,
        setup: setupForTask(answered.task, { content, setup }),
      }),
      comesBack: line.comesBack,
    });
  };

  useEffect(() => {
    // An empty plan is not a finished day.
    if (entry !== null || started.queue.length === 0 || isEnding.current) return;
    isEnding.current = true;
    const finish = async (): Promise<void> => {
      await writes.current;
      const itemKeys = lines.map((line) => line.itemKey);
      setFacts(
        await endSession({
          store,
          planner,
          content,
          glossLang: setup.glossLang,
          day: started.day,
          countsForDay: started.countsForDay,
          before: started.cards,
          itemKeys,
          now: readClock().now,
        }),
      );
    };
    finish().catch((error) => {
      reportError(error, { operation: 'end-session' });
      setFacts({ safeNow: 0, tomorrow: { words: 0, rules: 0 }, hasMore: false, hasPage: false });
    });
  }, [entry, lines, started, store, planner, content, setup.glossLang]);

  /** Marks that can be taken back write the mark now and its void later. */
  const mark = (itemKey: string, ref: string): (() => void) => {
    const event = markEvent({ kind: 'hide', itemKey, ref }, place());
    record(event);
    return () => record(markEvent({ kind: 'void', itemKey, ref: event.id }, place()));
  };

  const takeBack = (answered: Entry): void => {
    if (shown?.eventId == null) return;
    record(markEvent({ kind: 'void', itemKey: keyToRecord(answered), ref: shown.eventId }, place()));
  };

  const sourcesFor = ({ task }: Entry) => ({ content, setup: setupForTask(task, { content, setup }) });

  const act: SessionActions = {
    check: (typed) => {
      if (entry === null || shown !== null) return;
      const checked = checkAnswer(toAnswerTask(entry), { typed, isNudged: state.isNudged }, sourcesFor(entry));
      if (checked.kind === 'nudge') return dispatch({ type: 'nudge', reason: checked.reason });
      const { verdict, feedback, isArticleUnchecked } = checked;
      const shownNow = { feedback, isArticleUnchecked };
      if (verdict.kind === 'not-checked')
        return dispatch({ type: 'verdict', shown: { ...shownNow, kind: 'not-checked', eventId: null } });
      const eventId = recordAnswer(entry, verdict, null);
      const kind = verdict.kind === 'correct' ? 'right' : 'miss';
      dispatch({ type: 'verdict', shown: { ...shownNow, kind, eventId } });
    },
    hint: () => dispatch({ type: 'hint' }),
    reveal: () => {
      if (entry === null || shown !== null) return;
      const feedback = revealAnswer(toAnswerTask(entry), sourcesFor(entry));
      const eventId = recordAnswer(entry, MISS, null);
      dispatch({ type: 'verdict', shown: { kind: 'revealed', feedback, isArticleUnchecked: false, eventId } });
    },
    judge: (isRight) => {
      if (entry === null || shown?.kind !== 'not-checked') return;
      const id = recordAnswer(entry, { kind: 'not-checked' }, isRight ? 'good' : 'again');
      advance(entry, { id, status: isRight ? 'judged' : 'missed', comesBack: !isRight });
    },
    grade: (rating) => {
      if (entry === null) return;
      const id = recordAnswer(entry, rating === 'again' ? MISS : RIGHT, rating);
      advance(entry, { id, status: rating === 'again' ? 'missed' : 'right', comesBack: rating === 'again' });
    },
    goOn: () => {
      if (entry === null) return;
      if (shown === null) return dispatch({ type: 'advance', line: null, comesBack: false });
      const isRight = shown.kind === 'right';
      advance(entry, { id: shown.eventId ?? entry.id, status: isRight ? 'right' : 'missed', comesBack: !isRight });
    },
    redo: () => {
      if (entry === null) return;
      takeBack(entry);
      dispatch({ type: 'redo' });
    },
    leaveOut: () => {
      if (entry === null) return () => undefined;
      const itemKey = keyToRecord(entry);
      const undo = mark(itemKey, itemKey);
      dispatch({ type: 'leave-out', itemKey });
      return undo;
    },
    hideExercise: () => {
      if (entry?.task.kind !== 'exercise') return () => undefined;
      const exerciseId = entry.task.item.id;
      takeBack(entry);
      const undo = mark(entry.task.recordKey, exerciseId);
      dispatch({ type: 'hide', exerciseId });
      return undo;
    },
  };

  return { state, entry, facts, isUnsaved, act };
}
