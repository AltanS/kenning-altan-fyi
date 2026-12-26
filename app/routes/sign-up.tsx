/**
 * `/sign-up`, where somebody asks for an account.
 *
 * THE SWITCH DECIDES WHAT THE PAGE IS. With `SIGN_UP=invite`, which is also what
 * a missing setting means, there is no form at all: the page says that sign-up
 * is closed and that the app works without an account. `requestSignUp` refuses a
 * posted form in that mode too, so the page is not what holds the door.
 *
 * IT SAYS THE SAME SENTENCE WHATEVER THE ADDRESS IS. A new one, one that has an
 * account and one that has had its mail for today all end on "check your inbox".
 * What the page does say apart is about the day, the network or the form itself.
 *
 * NO PASSWORD IS ASKED FOR HERE. It is chosen on the page behind the mailed link,
 * by whoever can read the mail.
 *
 * THE FORM TOKEN COMES FROM A SECOND REQUEST that only a page with a running
 * script makes, `?form` on this same address. The document never carries one, so
 * a robot that posts what it finds in the HTML is refused.
 */
import { useEffect } from 'react';
import { Form, redirect, useFetcher, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';

import type { Route } from './+types/sign-up';
import { AUTH_BUTTON_CLASSES, AuthField, AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { Button, buttonVariants } from '#app/components/ui/button';
import { Link } from '#app/components/link';
import { CONFIG } from '#app/config';
import { resolveRequestLanguage } from '#app/i18n/language-prefs';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { parseEmail } from '#app/lib/auth/email';
import { SIGN_IN_PATH, SIGN_UP_PATH } from '#app/lib/auth/paths';
import type { TitleHandle } from '#app/lib/route-title';
import type { SignUpMode } from '#app/lib/shell/contract';
import { resolveUser } from '#app/middleware/auth';
import { issueFormToken } from '#app/middleware/form-token.server';
import { clientNetwork, spendRequest, tooManyTries, type RefusedTry } from '#app/middleware/rate-limit';
import { requestSignUp, type SignUpAnswer } from '#app/services/auth.server';

/** The mails have their own, stored quota. This only keeps a script from hammering the form. */
const TRIES = { limit: 20, windowMs: 60 * 60 * 1000 };

/** The query parameter with which the page's script asks for a form token. */
const FORM_PARAM = 'form';

/** A name that no browser fills in by itself. */
const TRAP_FIELD = 'leave_empty';

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.createMetaTitle') },
];

export const handle = { titleKey: 'account.createMetaTitle' } satisfies TitleHandle;

/** A form token is for one page and one hour. */
export function headers(): HeadersInit {
  return { 'Cache-Control': 'no-store' };
}

interface SignUpLoaderData {
  mode: SignUpMode;
  formToken: string | null;
}

/** A reader who already holds an account is answering a finished question, so they go to it. */
export async function loader({ request }: Route.LoaderArgs): Promise<SignUpLoaderData> {
  if ((await resolveUser(request)) !== null) throw redirect('/account');

  const { mode } = CONFIG.signUp;
  const wantsForm = mode === 'open' && new URL(request.url).searchParams.has(FORM_PARAM);
  return { mode, formToken: wantsForm ? issueFormToken(new Date()) : null };
}

export async function action({
  request,
}: Route.ActionArgs): Promise<RefusedTry | { status: 'invalid-email' | SignUpAnswer }> {
  const network = clientNetwork(request);
  const wait = spendRequest({ key: `sign-up:${network}`, ...TRIES });
  if (wait !== null) return tooManyTries(wait);

  const form = await request.formData();
  const email = parseEmail(String(form.get('email') ?? ''));
  if (email === null) return { status: 'invalid-email' };

  const status = await requestSignUp({
    email,
    network,
    language: resolveRequestLanguage(request.headers.get('cookie')),
    formToken: String(form.get('formToken') ?? ''),
    trap: String(form.get(TRAP_FIELD) ?? ''),
  });
  return { status };
}

export default function SignUpRoute({ loaderData, actionData }: Route.ComponentProps) {
  if (loaderData.mode === 'invite' || actionData?.status === 'closed') return <SignUpClosed />;
  if (actionData?.status === 'on-its-way') return <CheckInbox />;
  return <AskForLink answer={actionData} />;
}

function SignUpClosed() {
  const { t } = useTranslation();
  return (
    <AuthSheet
      title={t('account.closedTitle')}
      description={t('account.closedBody')}
      footer={<AuthRowLink to={SIGN_IN_PATH} label={t('account.signInAction')} hint={t('account.haveAccountPrompt')} />}
    >
      <Link to="/" className={buttonVariants({ className: AUTH_BUTTON_CLASSES })}>
        {t('account.openApp')}
      </Link>
    </AuthSheet>
  );
}

function CheckInbox() {
  const { t } = useTranslation();
  return (
    <AuthSheet
      title={t('account.checkInboxTitle')}
      description={t('account.checkInboxBody')}
      footer={<AuthRowLink to={SIGN_IN_PATH} label={t('account.signInAction')} hint={t('account.haveAccountPrompt')} />}
    >
      <p className="text-sm">{t('account.checkInboxHint')}</p>
    </AuthSheet>
  );
}

function AskForLink({ answer }: { answer: Route.ComponentProps['actionData'] }) {
  const { t } = useTranslation();
  const isSubmitting = useNavigation().state !== 'idle';
  const { load, data: page } = useFetcher<typeof loader>();

  // Once is enough: the router loads a fetcher again after every answer of the
  // action, so a form that was refused has a fresh token when it is sent again.
  useEffect(() => {
    void load(`${SIGN_UP_PATH}?${FORM_PARAM}`);
  }, [load]);

  return (
    <AuthSheet
      title={t('account.createTitle')}
      description={t('account.createBody')}
      footer={<AuthRowLink to={SIGN_IN_PATH} label={t('account.signInAction')} hint={t('account.haveAccountPrompt')} />}
    >
      <Form method="post" className="flex flex-col gap-5">
        <input type="hidden" name="formToken" value={page?.formToken ?? ''} />
        {/* Off the page rather than `display: none`, which robots look for. */}
        <div aria-hidden="true" className="sr-only">
          <input type="text" name={TRAP_FIELD} tabIndex={-1} autoComplete="off" />
        </div>
        <AuthField name="email" label={t('account.emailLabel')} type="email" autoComplete="email" />
        {answer?.status === 'invalid-email' && <AuthNotice>{t('account.invalidEmail')}</AuthNotice>}
        {answer?.status === 'form-refused' && <AuthNotice>{t('account.formRefused')}</AuthNotice>}
        {answer?.status === 'network-busy' && <AuthNotice>{t('account.networkBusy')}</AuthNotice>}
        {answer?.status === 'closed-today' && <AuthNotice>{t('account.closedToday')}</AuthNotice>}
        {answer?.status === 'too-many-tries' && (
          <AuthNotice>{t('account.tooManyTries', { minutes: answer.minutes })}</AuthNotice>
        )}
        <Button type="submit" pending={isSubmitting} className={AUTH_BUTTON_CLASSES}>
          {isSubmitting ? t('auth.sendingLink') : t('account.forgotSubmit')}
        </Button>
      </Form>
    </AuthSheet>
  );
}
