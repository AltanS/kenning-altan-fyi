/**
 * Why the writing stands still, and what the screen says and offers then. One map, and no text of a provider.
 */
import { isLocal, type Place } from '#app/lib/ai/model/port';
import type { Reach } from './course-models';
import type { RunProblem } from './problem';
import type { RunView } from './worker/protocol';

export type HaltKind =
  | 'user'
  | 'back'
  | 'connected'
  | 'gone'
  | 'noConnection'
  | 'offline'
  | 'lost'
  | 'unreachable'
  | 'blocked'
  | 'money'
  | 'keyLimit'
  | 'limit'
  | 'key'
  | 'busy'
  | 'noModel'
  | 'noLanguage'
  | 'window'
  | 'otherTab'
  | 'notHere'
  | 'deviceFailed'
  | 'failed';

export type HaltAction = 'goFor' | 'go' | 'connect' | 'funds' | 'allow' | 'otherModel' | 'settings';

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
  connected: { icon: 'rotate', title: 'haltConnected', body: ['haltKept'], actions: ['go'], canFinish: true },
  gone: { icon: 'rotate', title: 'haltGone', body: ['haltGoneBody', 'haltPaidAgain'], actions: ['connect'], canFinish: true },
  noConnection: { icon: 'warning', title: 'haltNoConnection', body: ['haltNoConnectionBody'], actions: ['settings'], canFinish: true },
  offline: { icon: 'offline', title: 'haltOffline', body: ['haltOfflineBody'], actions: [], canFinish: false },
  lost: { icon: 'warning', title: 'haltLost', body: ['haltLostBody'], actions: ['goFor', 'otherModel'], canFinish: true },
  unreachable: { icon: 'warning', title: 'haltUnreachable', body: ['haltUnreachableBody'], actions: ['go', 'otherModel'], canFinish: true },
  blocked: { icon: 'warning', title: 'haltBlocked', body: ['haltBlockedBody'], actions: ['settings', 'go'], canFinish: true },
  money: { icon: 'warning', title: 'haltMoney', body: ['haltMoneyBody'], actions: ['funds', 'go'], canFinish: true },
  keyLimit: { icon: 'warning', title: 'haltKeyLimit', body: ['haltKeyLimitBody'], actions: ['connect', 'go'], canFinish: false },
  limit: { icon: 'warning', title: 'haltLimit', body: ['haltLimitBody'], actions: ['allow'], canFinish: true },
  key: { icon: 'warning', title: 'haltKey', body: ['haltKeyBody'], actions: ['connect', 'go'], canFinish: false },
  busy: { icon: 'warning', title: 'haltModel', body: ['haltModelBody'], actions: ['go', 'otherModel'], canFinish: false },
  noModel: { icon: 'warning', title: 'haltNoModel', body: ['haltNoModelBody'], actions: ['otherModel'], canFinish: false },
  noLanguage: { icon: 'warning', title: 'haltNoLanguage', body: ['haltNoModelBody'], actions: ['otherModel'], canFinish: false },
  window: { icon: 'warning', title: 'haltWindow', body: ['haltWindowBody'], actions: ['otherModel', 'go'], canFinish: true },
  otherTab: { icon: 'warning', title: 'haltOtherTab', body: ['haltOtherTabBody'], actions: ['go'], canFinish: true },
  notHere: { icon: 'warning', title: 'haltNotHere', body: ['haltNotHereBody'], actions: ['settings', 'go'], canFinish: true },
  deviceFailed: { icon: 'warning', title: 'haltDevice', body: ['haltDeviceBody'], actions: ['go', 'otherModel'], canFinish: true },
  failed: { icon: 'warning', title: 'haltFailed', body: ['haltFailedBody'], actions: ['go', 'otherModel'], canFinish: false },
} as const satisfies Record<HaltKind, Halt>;

/** For a run whose models can be asked. */
const HALT_OF = {
  // The learner has connected a model since then.
  'not-connected': 'connected',
  'needs-key': 'connected',
  'key-rejected': 'key',
  'no-funds': 'money',
  limit: 'limit',
  'rate-limited': 'busy',
  overloaded: 'busy',
  'model-not-found': 'noModel',
  'no-language': 'noLanguage',
  'too-long': 'window',
  offline: 'offline',
  unreachable: 'unreachable',
  'permission-needed': 'blocked',
  'permission-denied': 'blocked',
  'not-supported': 'blocked',
  'other-tab': 'otherTab',
  'not-installed': 'notHere',
  'device-failed': 'deviceFailed',
  'cut-off': 'failed',
  opaque: 'failed',
  refused: 'failed',
  unreadable: 'failed',
  failed: 'failed',
} as const satisfies Record<Exclude<RunProblem, 'part-failed' | 'stopped'>, HaltKind>;

export interface HaltInput extends Pick<RunView, 'problem' | 'isLost'> {
  /** Of the models that the device uses now. */
  reach: Reach;
  /** Where the model with the problem runs. null: its connection is gone. */
  place: Place | null;
  /** What is left on the key, where the provider says it. */
  leftUsd: number | null;
}

/** null for a part that failed: the line of that part has the buttons. */
export function haltOf({ problem, isLost, reach, place, leftUsd }: HaltInput): HaltKind | null {
  if (problem === 'part-failed') return null;
  if (reach === 'none') return 'noConnection';
  if (reach === 'needs-key') return problem === 'key-rejected' ? 'key' : 'gone';
  if (isLost) return 'lost';
  if (problem === null) return 'back';
  if (problem === 'stopped') return 'user';
  // The learner has taken the connection away and set another model.
  if (place === null) return 'connected';
  if (problem === 'no-funds' && leftUsd === 0) return 'keyLimit';
  // At home a small window cuts an answer without a word.
  if (problem === 'cut-off' && isLocal(place)) return 'window';
  return HALT_OF[problem];
}

/** How much "Allow more" adds. The guess, and never nothing: the run stopped, so something is missing. */
export function allowMoreUsd({ allowUsd }: Pick<RunView, 'allowUsd'>): number {
  return allowUsd !== null && allowUsd > 0 ? allowUsd : 0.5;
}
