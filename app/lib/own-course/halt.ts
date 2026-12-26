/**
 * Why the writing stands still, and what the screen says and offers then. One map, and no text of a provider.
 */
import type { MakerProblem } from './problem';
import type { Account, RunView } from './worker/protocol';

export type HaltKind =
  | 'user'
  | 'back'
  | 'gone'
  | 'offline'
  | 'money'
  | 'keyLimit'
  | 'limit'
  | 'key'
  | 'busy'
  | 'noModel'
  | 'failed';

export type HaltAction = 'goFor' | 'go' | 'connect' | 'openRouter' | 'allow' | 'otherModel';

export interface Halt {
  icon: 'square' | 'rotate' | 'offline' | 'warning';
  /** A text of the "own" namespace. */
  title: string;
  body: readonly string[];
  /** The first one is the filled button. */
  actions: readonly HaltAction[];
  /** Whether "Finish with N parts" is offered. */
  canFinish: boolean;
}

export const HALTS = {
  user: { icon: 'square', title: 'haltUser', body: ['haltKept'], actions: ['goFor'], canFinish: true },
  back: { icon: 'rotate', title: 'haltBack', body: ['haltKept', 'haltPaidAgain'], actions: ['go'], canFinish: true },
  gone: { icon: 'rotate', title: 'haltGone', body: ['haltGoneBody', 'haltPaidAgain'], actions: ['connect'], canFinish: true },
  offline: { icon: 'offline', title: 'haltOffline', body: ['haltOfflineBody'], actions: [], canFinish: false },
  money: { icon: 'warning', title: 'haltMoney', body: ['haltMoneyBody'], actions: ['openRouter', 'go'], canFinish: true },
  keyLimit: { icon: 'warning', title: 'haltKeyLimit', body: ['haltKeyLimitBody'], actions: ['connect'], canFinish: false },
  limit: { icon: 'warning', title: 'haltLimit', body: ['haltLimitBody'], actions: ['allow'], canFinish: true },
  key: { icon: 'warning', title: 'haltKey', body: ['haltKeyBody'], actions: ['connect'], canFinish: false },
  busy: { icon: 'warning', title: 'haltModel', body: ['haltModelBody'], actions: ['go', 'otherModel'], canFinish: false },
  noModel: { icon: 'warning', title: 'haltNoModel', body: ['haltNoModelBody'], actions: ['otherModel'], canFinish: false },
  failed: { icon: 'warning', title: 'haltFailed', body: ['haltFailedBody'], actions: ['go', 'otherModel'], canFinish: false },
} satisfies Record<HaltKind, Halt>;

export interface HaltInput {
  problem: MakerProblem | null;
  account: Account;
  /** Why the last thing about the account did not work. */
  accountProblem: MakerProblem | null;
}

/** null for a part that failed: the line of that part has the buttons. */
export function haltOf({ problem, account, accountProblem }: HaltInput): HaltKind | null {
  if (problem === 'part-failed') return null;
  if (!account.connected) {
    if (problem === 'key-ended' || accountProblem === 'key-ended') return 'key';
    if (accountProblem === 'network') return 'offline';
    return 'gone';
  }
  switch (problem) {
    case null:
    case 'not-connected':
    case 'key-ended':
    case 'connect-failed':
      return 'back';
    case 'stopped':
      return 'user';
    case 'network':
      return 'offline';
    case 'no-money':
      return account.leftUsd === 0 ? 'keyLimit' : 'money';
    case 'limit':
      return 'limit';
    case 'busy':
      return 'busy';
    case 'model-unavailable':
      return 'noModel';
    case 'unreadable':
    case 'refused':
    case 'failed':
      return 'failed';
  }
}

/**
 * The model to name. The run does not say which call failed: a part whose text is there and that has nothing
 * solved yet was with the checker.
 */
export function failedTier({ parts }: Pick<RunView, 'parts'>): 'advanced' | 'fast' {
  return parts.some((part) => part.step === 'failed' && part.written > 0 && part.solved === 0) ? 'fast' : 'advanced';
}

/** How much "Allow more" adds. The guess, and never nothing: the run stopped, so something is missing. */
export function allowMoreUsd({ allowUsd }: Pick<RunView, 'allowUsd'>): number {
  return allowUsd !== null && allowUsd > 0 ? allowUsd : 0.5;
}
