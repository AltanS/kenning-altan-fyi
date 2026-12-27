/**
 * The page of a session, as a pure state machine: which line is being written, what stands above it,
 * and what still comes. It writes nothing. The hook around it records the answers.
 */
import { REPLAY_MAX } from '#app/lib/tutor/plan/budget';
import { anotherExercise } from '#app/lib/tutor/today/resume-plan';
import type { Card, ExerciseItem, Feedback, NudgeReason } from '#app/lib/tutor/types';
import type { LetterSlip } from './letter-slip';
import { recordKeyOf, type Entry, type ExerciseTask, type Task } from './task';
import type { WrittenLine } from './written-line';

/** The verdict that stands under the exercise until the learner goes on. */
export interface Shown {
  /** 'revealed': the learner asked for the answer. */
  kind: 'right' | 'miss' | 'revealed' | 'not-checked';
  feedback: Feedback;
  /** The word was right and its article could not be checked. */
  isArticleUnchecked: boolean;
  /** A slip in the spelling, said letter by letter in the place of the rule. */
  letters: LetterSlip | null;
  /** The name of the miss. null when our rules have none for it, and when it was no miss. */
  errorTag: string | null;
  /** null while an unchecked answer waits for the learner's own judgement. */
  eventId: string | null;
}

/** After "Show me" nothing is said about what the learner wrote. */
export const REVEALED = { kind: 'revealed', isArticleUnchecked: false, letters: null, errorTag: null } as const;

export interface SessionState {
  queue: Entry[];
  index: number;
  /** Counts the tries at the current line, so that "let me redo it" starts with an empty field. */
  attempt: number;
  lines: WrittenLine[];
  /** The newest card of each item on the page. "Back in 9 days" is read from here. */
  cards: ReadonlyMap<string, Card>;
  hidden: ReadonlySet<string>;
  /** Exercises that were answered today, before this session. None of them comes back as "another sentence". */
  asked: ReadonlySet<string>;
  /** Second tries that were answered today, before this session. They count against the cap. */
  replayed: number;
  isHinted: boolean;
  nudge: NudgeReason | null;
  /** One nudge per answer. The second time the same answer counts. */
  isNudged: boolean;
  shown: Shown | null;
}

export type SessionAction =
  | { type: 'nudge'; reason: NudgeReason }
  | { type: 'hint' }
  | { type: 'verdict'; shown: Shown }
  | { type: 'advance'; line: WrittenLine | null; comesBack: boolean }
  | { type: 'redo' }
  | { type: 'leave-out'; itemKey: string }
  | { type: 'hide'; exerciseId: string }
  | { type: 'card'; itemKey: string; card: Card | null };

export interface SessionStart {
  queue: Entry[];
  lines: WrittenLine[];
  cards: ReadonlyMap<string, Card>;
  hidden: ReadonlySet<string>;
  asked: ReadonlySet<string>;
  replayed?: number;
}

/** An empty field is no try. An answer that is right, but not the one asked for, may be followed by a near one. */
const countsAsNudge = (reason: NudgeReason): boolean => !(reason instanceof Object) && reason !== 'empty';

const FRESH = { isHinted: false, nudge: null, isNudged: false, shown: null } as const;

export function openSession(start: SessionStart): SessionState {
  return { ...start, replayed: start.replayed ?? 0, index: 0, attempt: 0, ...FRESH };
}

export function currentEntry(state: SessionState): Entry | null {
  return state.queue[state.index] ?? null;
}

/** Another exercise for the same rule, of the same type when there is one. */
function otherExercise(task: ExerciseTask, state: SessionState): ExerciseItem | null {
  const inQueue = state.queue.flatMap(({ task: other }) => (other.kind === 'exercise' ? [other.item.id] : []));
  const used = new Set([...state.asked, ...inQueue]);
  return anotherExercise({ item: task.item, items: task.unit?.items ?? [], used: new Set([...used, ...state.hidden]) });
}

/** What comes back at the end: the same rule with another sentence, or the same word. */
function repeatOf(entry: Entry, state: SessionState): Entry {
  const { task } = entry;
  const other = task.kind === 'exercise' && task.unit !== null ? otherExercise(task, state) : null;
  const again: Task = task.kind === 'exercise' && other !== null ? { ...task, item: other } : task;
  const step = other !== null && entry.step?.kind === 'exercise' ? { ...entry.step, exerciseId: other.id } : entry.step;
  return { id: `${entry.id}r`, task: again, step, reason: entry.reason, isRepeat: true };
}

function queueAfter(state: SessionState, comesBack: boolean): Entry[] {
  const entry = currentEntry(state);
  const repeats = state.replayed + state.queue.filter((other) => other.isRepeat).length;
  if (entry === null || !comesBack || entry.isRepeat || repeats >= REPLAY_MAX) return state.queue;
  return [...state.queue, repeatOf(entry, state)];
}

/** Takes the current line off the page, with every later one that asks the same thing. */
function without(state: SessionState, isSame: (task: Task) => boolean): SessionState {
  const queue = state.queue.filter(
    (entry, index) => index < state.index || (index > state.index && !isSame(entry.task)),
  );
  return { ...state, queue, ...FRESH };
}

/**
 * The page as it goes on after now. An answer under its verdict is given, also when the learner has not tapped
 * "Go on" yet, and an unchecked one is still to be judged.
 */
export function afterAnswer(state: SessionState): SessionState {
  const { shown } = state;
  if (shown === null || shown.eventId === null) return state;
  return sessionReducer(state, { type: 'advance', line: null, comesBack: shown.kind !== 'right' });
}

const wordKeyOf = (task: Task): string | null => (task.kind === 'meet' ? task.word.itemKey : recordKeyOf(task));

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'nudge':
      // An empty field is no answer, so it does not use up the second look.
      return { ...state, nudge: action.reason, isNudged: state.isNudged || countsAsNudge(action.reason) };
    case 'hint':
      return { ...state, isHinted: true, nudge: null };
    case 'verdict':
      return { ...state, shown: action.shown, nudge: null };
    case 'advance':
      return {
        ...state,
        queue: queueAfter(state, action.comesBack),
        lines: action.line === null ? state.lines : [...state.lines, action.line],
        index: state.index + 1,
        attempt: 0,
        ...FRESH,
      };
    case 'redo':
      return { ...state, attempt: state.attempt + 1, ...FRESH };
    case 'leave-out':
      return without(state, (task) => wordKeyOf(task) === action.itemKey);
    case 'hide':
      return without(
        { ...state, hidden: new Set([...state.hidden, action.exerciseId]) },
        (task) => task.kind === 'exercise' && task.item.id === action.exerciseId,
      );
    case 'card': {
      const cards = new Map(state.cards);
      if (action.card !== null) cards.set(action.itemKey, action.card);
      return { ...state, cards };
    }
  }
}
