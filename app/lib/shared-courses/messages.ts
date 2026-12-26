/** Which sentence says what went wrong. Each names what to do next. */
import type { Problem, TakeBackProblem } from './client';
import type { ShareRefusal } from './contract';

export function reportProblemKey(problem: Problem): 'reportTooFast' | 'reportGone' | 'reportFailed' {
  if (problem === 'too-fast') return 'reportTooFast';
  return problem === 'not-found' ? 'reportGone' : 'reportFailed';
}

export function takeBackProblemKey(problem: TakeBackProblem): 'takeBackDecided' | 'shareOtherAccount' | 'takeBackFailed' {
  if (problem === 'already-decided' || problem === 'not-found') return 'takeBackDecided';
  return problem === 'other-account' ? 'shareOtherAccount' : 'takeBackFailed';
}

/** `invalid-course` has its own sentence with a number, and `course-too-large` one with the size. */
const SHARE_KEYS = {
  offline: 'shareNotSent',
  failed: 'shareServerFailed',
  'not-found': 'shareServerFailed',
  'signed-out': 'shareAccount',
  'other-account': 'shareOtherAccount',
  outdated: 'shareOutdated',
  'too-fast': 'shareTooFast',
  'not-open-yet': 'shareNotOpen',
  'other-licence': 'shareOtherLicence',
  'invalid-name': 'shareBadName',
  'name-taken': 'shareNameTaken',
  'id-taken': 'shareIdTaken',
  'same-content': 'shareContentKnown',
  'old-version': 'shareOldVersion',
  'too-many-waiting': 'shareMany',
} as const satisfies Record<Problem | Exclude<ShareRefusal, 'invalid-course' | 'course-too-large'>, string>;

export function shareProblemKey(problem: keyof typeof SHARE_KEYS): (typeof SHARE_KEYS)[keyof typeof SHARE_KEYS] {
  return SHARE_KEYS[problem];
}
