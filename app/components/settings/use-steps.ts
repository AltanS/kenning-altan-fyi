/** The steps of a sheet: a stack, so that "All ways" and the place where the learner began are known. Pure but for useSteps. */
import { useState } from 'react';

import { ROLES } from '#app/components/model/device-files';
import type { ConnectionView, Role, Roles } from '#app/lib/ai/model/port';
import { keyProvider, type KeyProvider } from './ai-connection-state';

export type AiStep =
  /** "Who should answer your questions?" */
  | { at: 'first' }
  /** `fresh`: the connection that was just made for it. */
  | { at: 'role'; role: Role; fresh: string | null }
  | { at: 'ways' }
  /** `again`: a connection that is there and needs its key, its setting or its address once more. */
  /** `initialProvider`: whose key the form asks for at first. */
  | { at: 'key'; again: ConnectionView | null; initialProvider?: KeyProvider }
  | { at: 'local'; again: ConnectionView | null }
  | { at: 'address'; again: ConnectionView | null };

export interface Steps {
  isOpen: boolean;
  /** The last one stays while the sheet goes away. null: nothing was opened yet. */
  step: AiStep | null;
  stack: readonly AiStep[];
  /** Starts at the last of these steps. The ones before it are behind its "All ways". */
  open: (...steps: AiStep[]) => void;
  /** Goes on to this step, and opens the sheet when it is closed. */
  push: (step: AiStep) => void;
  /** null: nothing is behind this step. */
  back: (() => void) | null;
  close: () => void;
}

export function useSteps(): Steps {
  const [stack, setStack] = useState<readonly AiStep[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const show = (next: readonly AiStep[]): void => {
    setStack(next);
    setIsOpen(true);
  };
  return {
    isOpen,
    stack,
    step: stack.at(-1) ?? null,
    open: (...steps) => show(steps),
    push: (step) => show(isOpen ? [...stack, step] : [step]),
    back: stack.length > 1 ? () => setStack(stack.slice(0, -1)) : null,
    close: () => setIsOpen(false),
  };
}

/** Straight to the form for a key of Mistral. */
export const MISTRAL_KEY: AiStep = { at: 'key', again: null, initialProvider: 'mistral' };

/** The step in which a connection gets what it lacks. */
export function stepAgain(connection: ConnectionView): AiStep {
  if (keyProvider(connection) !== null) return { at: 'key', again: connection };
  if (connection.place === 'this-computer') return { at: 'local', again: connection };
  return { at: 'address', again: connection };
}

/** Whether the learner came for a tutor. Only then their questions may go to a new connection without another word. */
export function isForTutor(stack: readonly AiStep[]): boolean {
  return stack.some((step) => step.at === 'first' || (step.at === 'role' && step.role === 'tutor'));
}

/** The role that a new connection is for: the one the learner came from, else the first that is empty. null: none. */
export function roleFor(stack: readonly AiStep[], roles: Roles): Role | null {
  if (isForTutor(stack)) return 'tutor';
  const asked = stack.findLast((step) => step.at === 'role');
  return asked?.role ?? ROLES.find((role) => roles[role] === null) ?? null;
}
