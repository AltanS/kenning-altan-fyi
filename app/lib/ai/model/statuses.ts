/** What this page knows about each connection. Nothing of it is kept: a new page has checked nothing yet. */
import type { AiProblem, ConnectionState } from './port';

/** 'unchecked' is not kept here: it is what a connection is while nothing is known about it (viewOf in connections.ts). */
export type KnownState = Exclude<ConnectionState, { state: 'unchecked' }>;

/** These are about the connection. The others are about one question, one model, or a moment that passes by itself. */
const ABOUT_THE_CONNECTION: ReadonlySet<AiProblem> = new Set(['needs-key', 'key-rejected', 'no-funds', 'unreachable', 'permission-needed', 'permission-denied', 'not-supported', 'not-installed']);

export function isAboutTheConnection(problem: AiProblem): boolean {
  return ABOUT_THE_CONNECTION.has(problem);
}

/** null: a check that was stopped has shown nothing. */
export function stateOf(problem: AiProblem): KnownState | null {
  if (problem === 'needs-key') return { state: 'needs-key' };
  return problem === 'stopped' ? null : { state: 'problem', problem };
}

export interface Statuses {
  /** null: nothing has happened with it on this page. */
  of: (connectionId: string) => KnownState | null;
  /** null: what was known does not count any more. */
  set: (connectionId: string, state: KnownState | null) => void;
  forget: (connectionId: string) => void;
}

export function createStatuses(onChange: () => void): Statuses {
  const states = new Map<string, KnownState | null>();
  return {
    of: (connectionId) => states.get(connectionId) ?? null,
    set: (connectionId, state) => {
      states.set(connectionId, state);
      onChange();
    },
    forget: (connectionId) => void states.delete(connectionId),
  };
}
