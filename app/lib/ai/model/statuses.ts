/** What this page knows about each connection. Nothing of it is kept: a new page has checked nothing yet. */
import type { AiProblem, ConnectionState } from './port';

/** These are about the connection. The others are about one question, one model, or a moment that passes by itself. */
const ABOUT_THE_CONNECTION: ReadonlySet<AiProblem> = new Set(['needs-key', 'key-rejected', 'no-funds', 'unreachable', 'permission-needed', 'permission-denied', 'not-supported', 'not-installed']);

export function isAboutTheConnection(problem: AiProblem): boolean {
  return ABOUT_THE_CONNECTION.has(problem);
}

export function stateOf(problem: AiProblem): ConnectionState {
  if (problem === 'needs-key') return { state: 'needs-key' };
  return problem === 'stopped' ? { state: 'unchecked' } : { state: 'problem', problem };
}

export interface Statuses {
  /** null: nothing has happened with it on this page. */
  of: (connectionId: string) => ConnectionState | null;
  set: (connectionId: string, state: ConnectionState) => void;
  forget: (connectionId: string) => void;
}

export function createStatuses(onChange: () => void): Statuses {
  const states = new Map<string, ConnectionState>();
  return {
    of: (connectionId) => states.get(connectionId) ?? null,
    set: (connectionId, state) => {
      states.set(connectionId, state);
      onChange();
    },
    forget: (connectionId) => void states.delete(connectionId),
  };
}
