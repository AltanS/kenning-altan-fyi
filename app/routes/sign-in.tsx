/**
 * `/sign-in`, where every gated redirect lands.
 *
 * ONE REFUSAL FOR EVERY CAUSE. An unknown address, a wrong password and an
 * address nobody ever confirmed read identically, so this form is not a list of
 * who holds an account. `signIn` decides that (`app/services/auth.server.ts`);
 * this screen only renders the answer.
 *
 * TWO COUNTERS, SO THAT ONE PERSON CANNOT LOCK OUT THE NEXT. Behind one address
 * there is a household or an office. Ten tries a minute belong to one account
 * tried from one network, thirty to the whole network. Whoever mistypes uses up
 * their own ten. When the thirty are gone, everybody there reads how long to
 * wait.
 *
 * `?next=` ROUND TRIPS, AND ONLY AS A PATH. `authMiddleware` puts the refused
 * path in the query string, this form carries it through as a hidden field, and
 * `safeNext` refuses anything that is not a same-site path. An absolute URL
 * here would let a crafted link bounce a reader onto somebody else's site with
 * a fresh session in their browser.
 */
import { Form, redirect, redirectDocument, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';

import type { Route } from './+types/sign-in';
import { AUTH_BUTTON_CLASSES, AuthField, AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { DeviceDataKeptNotice } from '#app/components/account/device-data-kept-notice';
import { GuestWordsNotice } from '#app/components/account/guest-words-notice';
import { Button } from '#app/components/ui/button';
import { CONFIG } from '#app/config';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { parseEmail } from '#app/lib/auth/email';
import { SIGN_UP_PATH } from '#app/lib/auth/paths';
import { safeNext } from '#app/lib/auth/safe-next';
import type { TitleHandle } from '#app/lib/route-title';
import type { SignUpMode } from '#app/lib/shell/contract';
import { resolveUser } from '#app/middleware/auth';
import { clientNetwork, spendRequest, tooManyTries, type RefusedTry } from '#app/middleware/rate-limit';
import { signIn } from '#app/services/auth.server';
import { commitUserSession } from '#app/services/session.server';

const MINUTE_MS = 60 * 1000;
/** Fast enough for a mistyped password, slow enough that a list is not worth walking. */
const TRIES_PER_ACCOUNT = 10;
const TRIES_PER_NETWORK = 30;

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.signInMetaTitle') },
];

export const handle = { titleKey: 'account.signInMetaTitle' } satisfies TitleHandle;

interface SignInLoaderData {
  next: string;
  mode: SignUpMode;
}

/** A reader who is already signed in has nothing to do on a sign-in form. */
export async function loader({ request }: Route.LoaderArgs): Promise<SignInLoaderData> {
  if ((await resolveUser(request)) !== null) throw redirect('/account');
  return { next: safeNext(new URL(request.url).searchParams.get('next')), mode: CONFIG.signUp.mode };
}

export async function action({
  request,
}: Route.ActionArgs): Promise<Response | RefusedTry | { status: 'invalid-email' | 'failed' }> {
  const form = await request.formData();
  const email = parseEmail(String(form.get('email') ?? ''));
  if (email === null) return { status: 'invalid-email' };

  const wait = spendSignInTry({ network: clientNetwork(request), email });
  if (wait !== null) return tooManyTries(wait);

  const attempt = await signIn({ email, password: String(form.get('password') ?? '') });
  if (attempt.status === 'refused') return { status: 'failed' };

  // A new document, because everything the open page knows was read signed out.
  return redirectDocument(safeNext(String(form.get('next') ?? '')), {
    headers: { 'Set-Cookie': await commitUserSession({ request, userId: attempt.user.id }) },
  });
}

/** The narrow counter first, so that somebody who has used it up takes nothing more from the wide one. */
function spendSignInTry({ network, email }: { network: string; email: string }): number | null {
  return (
    spendRequest({ key: `sign-in:${network}:${email}`, limit: TRIES_PER_ACCOUNT, windowMs: MINUTE_MS }) ??
    spendRequest({ key: `sign-in:${network}`, limit: TRIES_PER_NETWORK, windowMs: MINUTE_MS })
  );
}

export default function SignInRoute({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const isSubmitting = useNavigation().state !== 'idle';

  return (
    <AuthSheet
      title={t('account.signInTitle')}
      footer={
        <>
          <AuthRowLink to="/forgot-password" label={t('account.forgotAction')} />
          {loaderData.mode === 'open' && (
            <AuthRowLink to={SIGN_UP_PATH} label={t('account.createAction')} hint={t('account.noAccountPrompt')} />
          )}
        </>
      }
    >
      <DeviceDataKeptNotice />
      <GuestWordsNotice />
      <Form method="post" className="flex flex-col gap-5">
        <input type="hidden" name="next" value={loaderData.next} />
        <AuthField name="email" label={t('account.emailLabel')} type="email" autoComplete="username" />
        <AuthField name="password" label={t('account.passwordLabel')} type="password" autoComplete="current-password" />
        {actionData?.status === 'invalid-email' && <AuthNotice>{t('account.invalidEmail')}</AuthNotice>}
        {actionData?.status === 'failed' && <AuthNotice>{t('account.signInFailed')}</AuthNotice>}
        {actionData?.status === 'too-many-tries' && (
          <AuthNotice>{t('account.tooManyTries', { minutes: actionData.minutes })}</AuthNotice>
        )}
        <Button type="submit" pending={isSubmitting} className={AUTH_BUTTON_CLASSES}>
          {isSubmitting ? t('auth.signingIn') : t('account.signInAction')}
        </Button>
      </Form>
    </AuthSheet>
  );
}
