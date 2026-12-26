/** What a talk has said so far. The session owns the scene, this owns what the screen shows. */
import type { TalkReply, TalkTurn } from '#app/lib/ai/features/talk';

export type TalkProblem = 'stopped' | 'other-tab';

export type TalkEntry =
  | { id: number; kind: 'partner' | 'learner'; text: string }
  | { id: number; kind: 'aside'; aside: NonNullable<TalkTurn['aside']> };

export interface TalkState {
  phase: 'offer' | 'preparing' | 'talking' | 'ended' | 'written';
  entries: TalkEntry[];
  /** Lines of the learner that the partner answered in the scene. An aside does not count. */
  turns: number;
  isWaiting: boolean;
  /** The line that has no answer yet, to send again. */
  pending: string | null;
  problem: TalkProblem | null;
  used: string[];
}

export type TalkAction =
  | { type: 'start' }
  | { type: 'prepared'; result: 'ready' | TalkProblem; opening: string }
  | { type: 'written' }
  | { type: 'send'; text: string }
  | { type: 'retry' }
  | { type: 'replied'; reply: TalkReply; used: string[] }
  | { type: 'finish' };

export const INITIAL_TALK: TalkState = {
  phase: 'offer',
  entries: [],
  turns: 0,
  isWaiting: false,
  pending: null,
  problem: null,
  used: [],
};

type NewEntry =
  { kind: 'partner' | 'learner'; text: string } | { kind: 'aside'; aside: NonNullable<TalkTurn['aside']> };

function withEntry(state: TalkState, entry: NewEntry): TalkEntry[] {
  return [...state.entries, { ...entry, id: state.entries.length }];
}

function replied(state: TalkState, reply: TalkReply, used: string[]): TalkState {
  if (!state.isWaiting) return state;
  const rest = { ...state, isWaiting: false, used };
  if (reply.state !== 'ok') return { ...rest, problem: reply.state };
  const { line, aside, ended } = reply.turn;
  let entries = state.entries;
  if (aside !== null) entries = withEntry(state, { kind: 'aside', aside });
  if (line !== null) entries = withEntry({ ...state, entries }, { kind: 'partner', text: line });
  return {
    ...rest,
    entries,
    pending: null,
    turns: aside === null ? state.turns + 1 : state.turns,
    phase: ended ? 'ended' : state.phase,
  };
}

export function talkReducer(state: TalkState, action: TalkAction): TalkState {
  switch (action.type) {
    case 'start':
      // Besides the offer, only a model that did not start may be started again.
      if (state.phase !== 'offer' && !(state.phase === 'preparing' && state.problem !== null)) return state;
      return { ...state, phase: 'preparing', problem: null };
    case 'prepared':
      if (state.phase !== 'preparing') return state;
      if (action.result !== 'ready') return { ...state, problem: action.result };
      return { ...state, phase: 'talking', entries: withEntry(state, { kind: 'partner', text: action.opening }) };
    case 'written':
      return { ...state, phase: 'written' };
    case 'send': {
      const text = action.text.trim();
      if (state.phase !== 'talking' || state.isWaiting || text === '') return state;
      const entries = withEntry(state, { kind: 'learner', text });
      return { ...state, entries, pending: text, isWaiting: true, problem: null };
    }
    case 'retry':
      if (state.phase !== 'talking' || state.isWaiting || state.pending === null) return state;
      return { ...state, isWaiting: true, problem: null };
    case 'replied':
      return replied(state, action.reply, action.used);
    case 'finish':
      if (state.phase !== 'talking') return state;
      return { ...state, phase: 'ended', isWaiting: false, problem: null };
  }
}
