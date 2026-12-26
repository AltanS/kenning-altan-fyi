import type { RateAnswer } from '#app/lib/tutor/types';

/** The table of design/O3/ENGINE.md section 4, with O1's miss: there is no second try. */
export const rateAnswer: RateAnswer = ({ verdict, hintUsed, self }) => {
  if (self !== null) return self;
  if (verdict.kind === 'not-checked') throw new Error('An unchecked answer is rated by the learner, and no grade was given');
  if (verdict.kind === 'miss') return 'again';
  if (hintUsed || verdict.slip === 'letter' || verdict.slip === 'typo') return 'hard';
  return 'good';
};
