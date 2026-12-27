/** What a talk has said so far. The tutor owns the talk, this owns what the screen shows of it. */
import type { TalkLine } from '#app/lib/ai/contracts';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { TalkTurn } from '#app/lib/ai/tutor/contracts';

type Aside = NonNullable<TalkTurn['aside']>;
type NewEntry = { kind: TalkLine['who']; text: string } | { kind: 'aside'; aside: Aside };
export type TalkEntry = NewEntry & { id: number };

export type TalkReply = { state: 'ok'; turn: TalkTurn } | { state: 'problem'; problem: AiProblem };

export interface TalkState {
  phase: 'preparing' | 'talking' | 'ended';
  entries: TalkEntry[];
  /** What stands in the field. */
  line: string;
  /** Lines of the learner that the partner answered. An aside does not count. */
  turns: number;
  isWaiting: boolean;
  /** The line that has no answer yet, to send again. */
  pending: string | null;
  problem: AiProblem | null;
  /** Ids of the goals of the scene whose phrase was said. */
  used: string[];
}

export type TalkAction =
  | { type: 'prepare' }
  | { type: 'prepared'; result: 'ready' | AiProblem; opening: string; used: string[] }
  | { type: 'write'; line: string }
  | { type: 'send' }
  | { type: 'retry' }
  | { type: 'replied'; reply: TalkReply; used: string[] }
  | { type: 'finish' };

/** Another try with the same words would end the same way, so the line goes back into the field. */
export const NEEDS_OTHER_WORDS: ReadonlySet<AiProblem> = new Set(['refused', 'too-long']);

export interface DraftLines {
  answered: TalkLine[];
  /** The line that was still waiting for its answer when the page was closed. */
  pending: string | null;
}

export function splitDraft(lines: readonly TalkLine[]): DraftLines {
  const last = lines.at(-1);
  if (last?.who !== 'learner') return { answered: [...lines], pending: null };
  return { answered: lines.slice(0, -1), pending: last.text };
}

/** A new talk, or one that goes on after a reload. */
export function firstState(lines: readonly TalkLine[]): TalkState {
  const { answered, pending } = splitDraft(lines);
  return {
    phase: 'preparing',
    entries: lines.map(({ who, text }, id) => ({ id, kind: who, text })),
    line: '',
    turns: answered.filter(({ who }) => who === 'learner').length,
    isWaiting: false,
    pending,
    problem: null,
    used: [],
  };
}

function withEntry(entries: readonly TalkEntry[], entry: NewEntry): TalkEntry[] {
  return [...entries, { ...entry, id: entries.length }];
}

function prepared(state: TalkState, { result, opening, used }: Extract<TalkAction, { type: 'prepared' }>): TalkState {
  if (state.phase !== 'preparing') return state;
  if (result !== 'ready') return { ...state, problem: result };
  const talking = { ...state, phase: 'talking', used } as const;
  if (state.entries.length === 0) return { ...talking, entries: withEntry([], { kind: 'partner', text: opening }) };
  // The page was closed before the answer came. A tap asks for it, and not the reload.
  return { ...talking, problem: state.pending === null ? null : 'stopped' };
}

function replied(state: TalkState, { reply, used }: Extract<TalkAction, { type: 'replied' }>): TalkState {
  if (!state.isWaiting) return state;
  const rest = { ...state, isWaiting: false, used };
  if (reply.state !== 'ok' && NEEDS_OTHER_WORDS.has(reply.problem)) {
    // The line that waits is always the last one.
    return {
      ...rest,
      problem: reply.problem,
      entries: state.entries.slice(0, -1),
      line: state.pending ?? '',
      pending: null,
    };
  }
  if (reply.state !== 'ok') return { ...rest, problem: reply.problem };
  const { line, aside, ended } = reply.turn;
  const withAside = aside === null ? state.entries : withEntry(state.entries, { kind: 'aside', aside });
  return {
    ...rest,
    entries: line === null ? withAside : withEntry(withAside, { kind: 'partner', text: line }),
    pending: null,
    turns: aside === null ? state.turns + 1 : state.turns,
    phase: ended ? 'ended' : state.phase,
  };
}

/**
 * What the draft of a talk holds after an answer. null: there is nothing to keep, because the talk is over or no line
 * of the learner is in it. 'as-it-is': the line still waits for its answer, and so does the one in the draft.
 */
export function draftAfter(reply: TalkReply, lines: readonly TalkLine[]): readonly TalkLine[] | 'as-it-is' | null {
  if (reply.state === 'problem' && !NEEDS_OTHER_WORDS.has(reply.problem)) return 'as-it-is';
  if (reply.state === 'ok' && reply.turn.ended) return null;
  return lines.some(({ who }) => who === 'learner') ? lines : null;
}

export function canSend({ phase, isWaiting, pending, line }: TalkState): boolean {
  return phase === 'talking' && !isWaiting && pending === null && line.trim() !== '';
}

export function talkReducer(state: TalkState, action: TalkAction): TalkState {
  switch (action.type) {
    case 'prepare':
      return state.phase === 'preparing' ? { ...state, problem: null } : state;
    case 'prepared':
      return prepared(state, action);
    case 'write':
      return { ...state, line: action.line };
    case 'send': {
      const text = state.line.trim();
      if (!canSend(state)) return state;
      const entries = withEntry(state.entries, { kind: 'learner', text });
      return { ...state, entries, line: '', pending: text, isWaiting: true, problem: null };
    }
    case 'retry':
      if (state.phase !== 'talking' || state.isWaiting || state.pending === null) return state;
      return { ...state, isWaiting: true, problem: null };
    case 'replied':
      return replied(state, action);
    case 'finish':
      return { ...state, phase: 'ended', isWaiting: false, pending: null, problem: null };
  }
}
