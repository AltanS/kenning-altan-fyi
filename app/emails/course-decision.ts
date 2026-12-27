/**
 * The mail that tells an author what was decided about a course that they shared. It reads its words from
 * `email.course*`, like the other mails, see `verify-email.ts` for why it takes `t`.
 *
 * The reason is the one that the owner wrote, in the language that the owner wrote it in.
 */
import type { RenderedMail } from './verify-email';

export type CourseDecision = 'public' | 'refused' | 'takenDown';

/** Written out, so that the test of the catalogs finds every key. */
const KEYS = {
  public: { subject: 'email.coursePublic.subject', body: 'email.coursePublic.body' },
  refused: { subject: 'email.courseRefused.subject', body: 'email.courseRefused.body' },
  takenDown: { subject: 'email.courseTakenDown.subject', body: 'email.courseTakenDown.body' },
} as const satisfies Record<CourseDecision, { subject: string; body: string }>;

export interface CourseDecisionMail {
  decision: CourseDecision;
  title: string;
  /** `null` for a course that became public. */
  reason: string | null;
  /** The page that lists what the account has shared. */
  url: string;
  /** Where to object. */
  address: string;
}

export function courseDecisionTemplate(t: (key: string, values?: Record<string, string>) => string, mail: CourseDecisionMail): RenderedMail {
  const { decision, title, reason, url, address } = mail;
  const why = reason === null ? [] : [t('email.courseDecision.reason'), reason, t('email.courseDecision.object', { address })];
  return {
    subject: t(KEYS[decision].subject),
    text: [
      t('email.courseDecision.greeting'),
      t(KEYS[decision].body, { title }),
      ...why,
      t('email.courseDecision.action'),
      url,
      t('email.courseDecision.signoff'),
    ].join('\n\n'),
  };
}
