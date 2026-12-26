/**
 * Invite command: print a sign-up link for one mail address.
 *
 * DIRECT-DB, like `account` beside it: a link that makes an account must not be
 * something a request can ask for.
 *
 * THE LINK IS PRINTED, NOT MAILED. Whoever invites hands it over themselves, so
 * nothing here touches the mail quota, and it works while sign-up is closed. The
 * link is a secret: whoever opens it first chooses the password.
 */
import { InvalidArgumentError, type Command } from 'commander';

import { DEFAULT_LANGUAGE, isLanguageCode, SUPPORTED_LANGUAGES, type LanguageCode } from '#app/i18n/language-prefs';
import { parseEmail } from '#app/lib/auth/email';
import { inviteToSignUp } from '#app/services/auth.server';
import { printError, printInfo, printSuccess } from '../lib/output';

export function registerInviteCommand(program: Command): void {
  program
    .command('invite <address>')
    .description('Print a sign-up link for one mail address. It works once and for one day')
    .option(
      '-l, --language <code>',
      `Language noted for the reader: ${SUPPORTED_LANGUAGES.join(', ')}`,
      parseLanguage,
      DEFAULT_LANGUAGE,
    )
    .action(async (address: string, options: { language: LanguageCode }) => {
      await inviteCmd({ address, language: options.language });
    });
}

function parseLanguage(value: string): LanguageCode {
  if (!isLanguageCode(value)) throw new InvalidArgumentError(`Use one of: ${SUPPORTED_LANGUAGES.join(', ')}.`);
  return value;
}

async function inviteCmd(input: { address: string; language: LanguageCode }): Promise<void> {
  const email = parseEmail(input.address);
  if (email === null) {
    printError(`"${input.address}" is not a mail address.`);
    process.exitCode = 1;
    return;
  }

  const invitation = await inviteToSignUp({ email, language: input.language });
  if (invitation.status === 'has-account') {
    printError(`"${email}" already has an account. Its reader can sign in, or reset the password.`);
    process.exitCode = 1;
    return;
  }

  printSuccess(`Sign-up link for ${email}. It works once, until ${invitation.expiresAt.toISOString()}.`);
  console.log(invitation.url);
  printInfo('Whoever opens it first chooses the password. Send it only to its reader.');
}
