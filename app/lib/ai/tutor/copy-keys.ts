/** The keys of the copy that code chooses: where the words go, the mark, the test line and the problem. */
import type { AiProblem, Place } from '#app/lib/ai/model/port';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { WhereKey } from '#app/lib/ai/tutor/contracts';

/** For a kept note: the sentence of the field would be wrong a month later. */
export const WENT_KEYS = {
  'where.on-device': 'tutor:went.on-device',
  'where.in-browser': 'tutor:went.in-browser',
  'where.on-computer': 'tutor:went.on-computer',
  'where.on-network': 'tutor:went.on-network',
  'where.to-address': 'tutor:went.to-address',
  'where.to-provider': 'tutor:went.to-provider',
} as const satisfies Record<WhereKey, string>;

export const MARK_KEYS = {
  device: 'tutor:mark.device',
  browser: 'tutor:mark.browser',
  'this-computer': 'tutor:mark.computer',
  'home-network': 'tutor:mark.network',
  address: 'tutor:mark.address',
  cloud: 'tutor:mark.cloud',
} as const satisfies Record<Place, string>;

const INFO_KEYS = {
  answers: {
    read: 'tutor:info.answers.read',
    judged: 'tutor:info.answers.judged',
    weak: 'tutor:info.answers.weak',
    odd: 'tutor:info.answers.odd',
    untested: 'tutor:info.answers.untested',
  },
  lines: {
    read: 'tutor:info.lines.read',
    judged: 'tutor:info.lines.judged',
    weak: 'tutor:info.lines.weak',
    odd: 'tutor:info.lines.odd',
    untested: 'tutor:info.lines.untested',
  },
  suggestions: {
    read: 'tutor:info.suggestions.read',
    judged: 'tutor:info.suggestions.judged',
    weak: 'tutor:info.suggestions.weak',
    odd: 'tutor:info.suggestions.odd',
    untested: 'tutor:info.suggestions.untested',
  },
} as const;

/** The two short lines under a model in Settings. */
export const MODEL_LINE_KEYS = { talk: 'tutor:info.talk', none: 'tutor:info.none' } as const;

export type TestedThing = keyof typeof INFO_KEYS;

/** 'weak' is over the limit of wrong ones. When only the odd ones are over, the line does not call it weak. */
export function infoKeyOf(thing: TestedThing, { standing, wrong, samples }: Pick<InfoLine, 'standing' | 'wrong' | 'samples'>) {
  const isOnlyOdd = standing === 'weak' && wrong !== null && samples !== null && wrong * 100 <= samples * 3;
  return INFO_KEYS[thing][isOnlyOdd ? 'odd' : standing];
}

export interface ProblemLine {
  key: (typeof PROBLEM_KEYS)[AiProblem];
  /** What the line offers: the settings, or the same question again. */
  action: 'settings' | 'again' | null;
}

const PROBLEM_KEYS = {
  'not-connected': 'tutor:problem.stopped',
  'needs-key': 'tutor:problem.key',
  'key-rejected': 'tutor:problem.key',
  'no-funds': 'tutor:problem.noFunds',
  'rate-limited': 'tutor:problem.busy',
  overloaded: 'tutor:problem.busy',
  'model-not-found': 'tutor:problem.gone',
  refused: 'tutor:problem.declined',
  'cut-off': 'tutor:problem.stopped',
  unreadable: 'tutor:problem.refused',
  'too-long': 'tutor:problem.tooLong',
  offline: 'tutor:problem.offline',
  unreachable: 'tutor:problem.unreachable',
  'permission-needed': 'tutor:problem.unreachable',
  'permission-denied': 'tutor:problem.unreachable',
  opaque: 'tutor:problem.refused',
  'not-supported': 'tutor:problem.unreachable',
  'no-language': 'tutor:problem.noLanguage',
  'other-tab': 'tutor:problem.stopped',
  'not-installed': 'tutor:problem.gone',
  'device-failed': 'tutor:problem.stopped',
  stopped: 'tutor:problem.stopped',
  failed: 'tutor:problem.stopped',
} as const satisfies Record<AiProblem, string>;

const SETTINGS_PROBLEMS = new Set<AiProblem>(['not-connected', 'needs-key', 'key-rejected', 'no-funds', 'model-not-found', 'permission-needed', 'permission-denied', 'no-language', 'not-installed']);
const FINAL_PROBLEMS = new Set<AiProblem>(['refused', 'too-long', 'not-supported']);

export function problemLineOf(problem: AiProblem): ProblemLine {
  const again = FINAL_PROBLEMS.has(problem) ? null : 'again';
  return { key: PROBLEM_KEYS[problem], action: SETTINGS_PROBLEMS.has(problem) ? 'settings' : again };
}

export const PROBLEM_ACTION_KEYS = { settings: 'tutor:problem.settings', again: 'tutor:problem.again' } as const;
