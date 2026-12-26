/** What the owner can do on the page of one shared course. The form and the action both read it from here. */
import type { ReportReason } from './contract';

export const INTENT = { PUBLISH: 'publish', REFUSE: 'refuse', TAKE_DOWN: 'take-down', REPORT_DONE: 'report-done', ROUGH: 'rough' } as const;
export type ReasonIntent = typeof INTENT.REFUSE | typeof INTENT.TAKE_DOWN;

/** Why a course was refused or taken down. The author reads this sentence first, and the words of the owner after it. */
export const DECISION_REASONS = {
  language: 'The language in it is wrong.',
  insult: 'It insults or threatens people.',
  advert: 'It is an advert.',
  private: 'It names a private person.',
  copied: 'It is copied.',
  /** Says nothing by itself, so it needs words of the owner. */
  other: '',
} as const;
export const DECISION_REASON_IDS = ['language', 'insult', 'advert', 'private', 'copied', 'other'] as const satisfies readonly (keyof typeof DECISION_REASONS)[];

export const REPORT_WORDS = {
  language: 'The language in it is wrong',
  insult: 'It insults or threatens people',
  copied: 'It is copied from somebody',
  other: 'Something else',
} as const satisfies Record<ReportReason, string>;

/** What the owner looks for. Whoever checks the content of others before it is public can make it their own. */
export const WHAT_TO_LOOK_FOR = 'Look for insults, real people, copied text, addresses. You do not vouch for the language.';

/** Stands beside every reason. The app of the author says the same. */
export const MAY_OBJECT = 'The author reads this, and can object by mail to the address in the imprint.';
