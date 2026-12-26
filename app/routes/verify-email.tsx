/**
 * `/verify-email?token=`, where a sign-up link lands: choose a password, and the
 * account exists.
 *
 * THE LOADER CHANGES NOTHING. Mail programs and scanners open links on their own,
 * and a page that confirmed on a GET made accounts for people who never came.
 * The link is used by the post, together with a password that only a person
 * types.
 *
 * THE LINKS OF THE OLD SIGN-UP LAND HERE TOO, and they are dead: they were kept in
 * another table that nothing reads any more.
 *
 * USED, EXPIRED AND UNKNOWN ARE ONE ANSWER. The server cannot tell them apart
 * without telling an attacker apart too, so the page says that the link does not
 * work and what to do next.
 */
import { Form, redirectDocument, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';

import type { Route } from './+types/verify-email';
import { AUTH_BUTTON_CLASSES, AuthField, AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { Button } from '#app/components/ui/button';
import { CONFIG } from '#app/config';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { MIN_PASSWORD_LENGTH } from '#app/lib/auth/password-rule';
import { SIGN_IN_PATH, SIGN_UP_PATH } from '#app/lib/auth/paths';
import type { TitleHandle } from '#app/lib/route-title';
import type { SignUpMode } from '#app/lib/shell/contract';
import { clientNetwork, spendRequest, tooManyTries, type RefusedTry } from '#app/middleware/rate-limit';
import { completeSignUp, readSignUpLink } from '#app/services/auth.server';

const TRIES = { limit: 20, windowMs: 60 * 60 * 1000 };

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.verifyMetaTitle') },
];

export const handle = { titleKey: 'account.verifyMetaTitle' } satisfies TitleHandle;

/** The page carries the token and the address it belongs to. */
export function headers(): HeadersInit {
  return { 'Cache-Control': 'no-store' };
}

interface VerifyLoaderData {
  mode: SignUpMode;
  token: string;
  /** The address the link was made for, or `null` when the link does not work. */
  email: string | null;
}

export async function loader({ request }: Route.LoaderArgs): Promise<VerifyLoaderData> {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  return { mode: CONFIG.signUp.mode, token, email: await readSignUpLink(token) };
}

type VerifyResult = { status: 'invalid-token' | 'invalid-password' | 'password-mismatch' };

export async function action({ request }: Route.ActionArgs): Promise<Response | RefusedTry | VerifyResult> {
  const wait = spendRequest({ key: `verify-email:${clientNetwork(request)}`, ...TRIES });
  if (wait !== null) return tooManyTries(wait);

  const form = await request.formData();
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('passwordConfirm') ?? '')) return { status: 'password-mismatch' };

  const result = await completeSignUp({ rawToken: String(form.get('token') ?? ''), password, request });
  if (result.status !== 'ok') return { status: result.status };

  // A new document, because everything the open page knows was read signed out.
  return redirectDocument('/', { headers: { 'Set-Cookie': result.setCookie } });
}

export default function VerifyEmailRoute({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const isSubmitting = useNavigation().state !== 'idle';

  if (loaderData.email === null || actionData?.status === 'invalid-token') return <DeadLink mode={loaderData.mode} />;

  return (
    <AuthSheet title={t('account.choosePasswordTitle')} description={t('account.choosePasswordBody')}>
      <Form method="post" className="flex flex-col gap-5">
        <input type="hidden" name="token" value={loaderData.token} />
        <AuthField
          name="email"
          label={t('account.emailLabel')}
          type="email"
          autoComplete="username"
          defaultValue={loaderData.email}
          readOnly
        />
        <AuthField
          name="password"
          label={t('account.passwordLabel')}
          type="password"
          autoComplete="new-password"
          hint={t('account.passwordHint')}
        />
        <AuthField
          name="passwordConfirm"
          label={t('account.passwordConfirmLabel')}
          type="password"
          autoComplete="new-password"
        />
        {actionData?.status === 'password-mismatch' && <AuthNotice>{t('account.passwordMismatch')}</AuthNotice>}
        {actionData?.status === 'invalid-password' && (
          <AuthNotice>{t('account.passwordTooShort', { min: MIN_PASSWORD_LENGTH })}</AuthNotice>
        )}
        {actionData?.status === 'too-many-tries' && (
          <AuthNotice>{t('account.tooManyTries', { minutes: actionData.minutes })}</AuthNotice>
        )}
        <Button type="submit" pending={isSubmitting} className={AUTH_BUTTON_CLASSES}>
          {isSubmitting ? t('auth.creatingAccount') : t('account.createAction')}
        </Button>
      </Form>
    </AuthSheet>
  );
}

/** What is left to do depends on who hands out links right now: the form, or a person. */
function DeadLink({ mode }: { mode: SignUpMode }) {
  const { t } = useTranslation();
  const isOpen = mode === 'open';
  return (
    <AuthSheet
      title={t('account.verifyInvalidTitle')}
      description={t('account.verifyInvalidBody')}
      footer={
        <>
          <AuthRowLink to={SIGN_IN_PATH} label={t('account.signInAction')} />
          {isOpen && <AuthRowLink to={SIGN_UP_PATH} label={t('account.askForNewLink')} />}
        </>
      }
    >
      {isOpen ? undefined : <p className="text-sm">{t('account.askWhoInvited')}</p>}
    </AuthSheet>
  );
}
