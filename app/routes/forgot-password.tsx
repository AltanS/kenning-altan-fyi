/**
 * `/forgot-password`, the first half of a password reset.
 *
 * IT ANSWERS THE SAME SENTENCE TO EVERYBODY, AND EQUALLY FAST. An address on
 * file, an address that never confirmed, and an address nobody has ever used all
 * end on the same screen, and the server looks the address up only after it has
 * answered. The one refusal this page gives for an address is a malformed one,
 * which is a fact about the reader's own typing.
 *
 * WHAT GOES OUT IS COUNTED ELSEWHERE, per address and per day, in the database
 * (`app/models/mail-quota.server.ts`). The counter here is per network and only
 * keeps a script from hammering the form.
 */
import { Form, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';

import type { Route } from './+types/forgot-password';
import { AUTH_BUTTON_CLASSES, AuthField, AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { Button } from '#app/components/ui/button';
import { resolveRequestLanguage } from '#app/i18n/language-prefs';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { parseEmail } from '#app/lib/auth/email';
import { SIGN_IN_PATH } from '#app/lib/auth/paths';
import type { TitleHandle } from '#app/lib/route-title';
import { clientNetwork, spendRequest, tooManyTries, type RefusedTry } from '#app/middleware/rate-limit';
import { requestPasswordReset } from '#app/services/auth.server';

const TRIES = { limit: 10, windowMs: 60 * 60 * 1000 };

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.forgotMetaTitle') },
];

export const handle = { titleKey: 'account.forgotMetaTitle' } satisfies TitleHandle;

export async function action({
  request,
}: Route.ActionArgs): Promise<RefusedTry | { status: 'mailed' | 'invalid-email' }> {
  const wait = spendRequest({ key: `forgot-password:${clientNetwork(request)}`, ...TRIES });
  if (wait !== null) return tooManyTries(wait);

  const email = parseEmail(String((await request.formData()).get('email') ?? ''));
  if (email === null) return { status: 'invalid-email' };

  requestPasswordReset({ email, language: resolveRequestLanguage(request.headers.get('cookie')) });
  return { status: 'mailed' };
}

export default function ForgotPasswordRoute({ actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const isSubmitting = useNavigation().state !== 'idle';
  const footer = <AuthRowLink to={SIGN_IN_PATH} label={t('account.signInAction')} />;

  if (actionData?.status === 'mailed') {
    return <AuthSheet title={t('account.forgotSentTitle')} description={t('account.forgotSentBody')} footer={footer} />;
  }

  return (
    <AuthSheet title={t('account.forgotTitle')} description={t('account.forgotBody')} footer={footer}>
      <Form method="post" className="flex flex-col gap-5">
        <AuthField name="email" label={t('account.emailLabel')} type="email" autoComplete="username" />
        {actionData?.status === 'invalid-email' && <AuthNotice>{t('account.invalidEmail')}</AuthNotice>}
        {actionData?.status === 'too-many-tries' && (
          <AuthNotice>{t('account.tooManyTries', { minutes: actionData.minutes })}</AuthNotice>
        )}
        <Button type="submit" pending={isSubmitting} className={AUTH_BUTTON_CLASSES}>
          {isSubmitting ? t('auth.sendingLink') : t('account.forgotSubmit')}
        </Button>
      </Form>
    </AuthSheet>
  );
}
