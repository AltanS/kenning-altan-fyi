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
  | { type: 'send'; text: string }
  | { type: 'retry' }
  | { type: 'replied'; reply: TalkReply; used: string[] }
  | { type: 'finish' };

/** The lines that have their answer, and the one that was still waiting for it when the page was closed. */
export function splitDraft(lines: readonly TalkLine[]): { answered: TalkLine[]; pending: string | null } {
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

export function talkReducer(state: TalkState, action: TalkAction): TalkState {
  switch (action.type) {
    case 'prepare':
      return state.phase === 'preparing' ? { ...state, problem: null } : state;
    case 'prepared':
      return prepared(state, action);
    case 'send': {
      const text = action.text.trim();
      const isFree = state.phase === 'talking' && !state.isWaiting && state.pending === null;
      if (!isFree || text === '') return state;
      const entries = withEntry(state.entries, { kind: 'learner', text });
      return { ...state, entries, pending: text, isWaiting: true, problem: null };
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
