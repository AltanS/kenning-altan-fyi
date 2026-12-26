/**
 * existing-account.ts, the mail for an address that asks for an account and has one.
 *
 * The form says the same sentence to everybody, so the one place that may tell
 * the owner of the address is the address itself. The twin of
 * `./verify-email.ts`, which carries the reasoning the files share.
 */
import type { RenderedMail } from './verify-email';

/** The blank line between the parts of a plain-text mail. */
const PARAGRAPH_BREAK = '\n\n';

/**
 * Renders the mail.
 *
 * @param t - a translator for the reader's language.
 * @param url - the sign-in page, the only URL in the message.
 * @returns the subject line and the plain-text body.
 */
export function existingAccountTemplate(t: (key: string) => string, { url }: { url: string }): RenderedMail {
  return {
    subject: t('email.existing.subject'),
    text: [
      t('email.existing.greeting'),
      t('email.existing.body'),
      t('email.existing.action'),
      url,
      t('email.existing.ignore'),
      t('email.existing.signoff'),
    ].join(PARAGRAPH_BREAK),
  };
}
