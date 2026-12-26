/**
 * `/account`: the address, the password, the export, the door out.
 *
 * ANONYMOUS IS A NORMAL STATE HERE, and this screen reports it rather than
 * ending it. Its loader never redirects, which is what lets the shell link to
 * it from every screen.
 *
 * WHAT LEFT THIS SCREEN IN M191. The sign-in name, the device list, the
 * recovery code and the "resume syncing" unlock card were all parts of the
 * encrypted account. There is no key to unlock, no device to revoke and no
 * recovery code to lose: an address and a password replaced all four, and a
 * forgotten password is a mailed link now rather than a dead account.
 *
 * CHANGING THE PASSWORD KEEPS THIS TAB SIGNED IN. `changePassword` moves the
 * session epoch, which refuses every cookie issued before it, this request's
 * included, and hands back a fresh one. Setting that cookie is not optional.
 *
 * DELETING ASKS TWICE, AND THE TWO QUESTIONS ARE DIFFERENT. The password asks
 * whether this is the owner; the `ConfirmAction` dialog that follows asks
 * whether they meant it. The password alone was the whole gate until now, which
 * turned one mis-aimed tap into a deleted account.
 *
 * THE DIALOG ALSO ASKS ABOUT THE WORDS ON THIS DEVICE. They stay unless the
 * reader says otherwise, and then they are in no account.
 */
import { useId, useState, type ReactNode } from 'react';
import { Form, redirect, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { z } from 'zod';

import type { Route } from './+types/account';
import { AUTH_BUTTON_CLASSES, AuthField, AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { ExportDataButton } from '#app/components/account/export-data-button';
import { ConfirmAction } from '#app/components/confirm-action';
import { NeedsConnectionBoundary } from '#app/components/needs-connection-boundary';
import { Button, buttonVariants } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { Link } from '#app/components/link';
import { CONFIG } from '#app/config';
import i18n from '#app/i18n/i18n';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { requestT } from '#app/i18n/request-t';
import { MIN_PASSWORD_LENGTH } from '#app/lib/auth/password-rule';
import { SIGN_IN_PATH, SIGN_UP_PATH } from '#app/lib/auth/paths';
import { reportError } from '#app/lib/report-error';
import type { SignUpMode } from '#app/lib/shell/contract';
import { withToast } from '#app/lib/shell/late-toast';
import { deleteDataOfAccount, keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { changePassword, deleteAccount } from '#app/services/auth.server';
import { resolveUser } from '#app/middleware/auth';
import { redirectWithToast } from '#app/utils/toast.server';

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'account.metaTitle') }];

/** What a post to this screen can report. Each member carries one literal, so each narrows on its own. */
type AccountResult =
  | { status: 'wrong-password' }
  | { status: 'invalid-password' }
  | { status: 'password-mismatch' }
  /**
   * The delete form's refusal, and it is shaped for a FETCHER rather than for
   * this screen's `actionData`. `ConfirmAction` submits the deletion through
   * `useFetcher` and reads `{ success, error }` back, so the sentence is
   * resolved on the server, in the reader's own language, and rendered inside
   * the dialog they are still looking at. It keeps a `status` so every member
   * of this union answers `.status`.
   */
  | { status: 'delete-wrong-password'; success: false; error: string };

/** Where the action sends the reader when it deleted the account, and for no other reason. The client action relies on it. */
const ACCOUNT_DELETED_PATH = '/';

interface AccountData {
  /** Both null when nobody is signed in. */
  userId: number | null;
  email: string | null;
  mode: SignUpMode;
}

/** Anonymous is a NORMAL state here: this screen reports it rather than ending it. */
export async function loader({ request }: Route.LoaderArgs): Promise<AccountData> {
  const user = await resolveUser(request);
  return { userId: user?.id ?? null, email: user?.email ?? null, mode: CONFIG.signUp.mode };
}

export async function action({ request }: Route.ActionArgs): Promise<Response | AccountResult> {
  const user = await resolveUser(request);
  if (user === null) throw redirect(SIGN_IN_PATH);

  const form = await request.formData();

  if (String(form.get('intent') ?? '') === 'delete') {
    const removed = await deleteAccount({ userId: user.id, password: String(form.get('deleteCurrent') ?? '') });
    if (removed.status === 'wrong-password') {
      return { status: 'delete-wrong-password', success: false, error: requestT(request)('account.wrongPassword') };
    }
    // The account is gone, so the cookie names nobody. `/sign-out` would be
    // the tidier destination, but it needs a session to sync one last time and
    // there is nothing left to sync to.
    throw redirect(ACCOUNT_DELETED_PATH);
  }

  const next = String(form.get('next') ?? '');
  if (next !== String(form.get('nextConfirm') ?? '')) return { status: 'password-mismatch' };

  const result = await changePassword({
    userId: user.id,
    current: String(form.get('current') ?? ''),
    next,
    request,
  });
  if (result.status !== 'ok') return { status: result.status };

  // THE CONFIRMATION IS A TOAST, NOT A QUERY FLAG. `?changed=1` said so in the
  // URL, which meant the sentence survived a reload, a share and a bookmark: a
  // reader who came back to that address a week later was told their password
  // had just changed. The flash cookie says it once, to the tab that asked.
  //
  // The fresh cookie is what keeps THIS tab signed in: the change moved the
  // session epoch, so every older cookie, this request's included, is refused
  // from now on. Both cookies ride the same response.
  return redirectWithToast(
    '/account',
    { description: requestT(request)('account.passwordChangedToast'), type: 'success' },
    { headers: { 'Set-Cookie': result.setCookie } },
  );
}

/** What the delete form says to this device. The server reads the password and the session, and none of this. */
const deletionSchema = z.object({
  intent: z.literal('delete'),
  /** Whose words it is about. The page can show those of somebody else, when the browser keeps no register. */
  userId: z.coerce.number().int().positive(),
  words: z.enum(['keep', 'delete']),
});
type Deletion = z.infer<typeof deletionSchema>;

/**
 * The words stay on this device when the account goes, and from then on they belong to nobody. They go too
 * when the reader has chosen that.
 *
 * ONLY THE SERVER KNOWS THAT THE ACCOUNT IS GONE, and it says so with one redirect. The other ends of a
 * delete look different: a wrong password is data, an ended session leads to the sign-in page, and a lost
 * network is an error without an answer. After those the words still belong to the account.
 */
export async function clientAction({ request, serverAction }: Route.ClientActionArgs) {
  // From a copy, because the server action sends the body.
  const deletion = deletionSchema.safeParse(Object.fromEntries(await request.clone().formData()));
  try {
    return await serverAction();
  } catch (cause) {
    if (deletion.success && saysAccountDeleted(cause)) await releaseDevice(deletion.data);
    throw cause;
  }
}

function saysAccountDeleted(cause: unknown): boolean {
  return cause instanceof Response && cause.headers.get('Location') === ACCOUNT_DELETED_PATH;
}

async function releaseDevice({ userId, words }: Deletion): Promise<void> {
  try {
    if (words === 'keep') await keepDataWithoutAccount({ userId });
    if (words === 'delete') await deleteDataOfAccount({ userId });
  } catch (cause) {
    // The account is gone all the same, so the page goes on. The next one finds out from the server that these
    // words belong to nobody (use-hint-confirmation.ts).
    reportError(cause, { operation: 'delete-account', step: 'release-device' });
    if (words === 'delete') withToast((toast) => toast.error(i18n.t('account.deleteWordsFailed'), { duration: Infinity }));
  }
}

export default function AccountRoute({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { userId, email } = loaderData;
  // THREE FORMS, ONE NAVIGATION, SO THE PENDING STATE IS SCOPED BY WHAT WAS
  // POSTED. A bare `state !== 'idle'` would spin the password button while the
  // reader was signing out. The sign-out form posts to another route, so its
  // own `formAction` names it; the password form is this route's only other
  // navigation, and the deletion never appears here at all because
  // `ConfirmAction` submits through a fetcher.
  const navigation = useNavigation();
  const isNavigating = navigation.state !== 'idle';
  const isSigningOut = isNavigating && navigation.formAction?.endsWith('/sign-out') === true;
  const isChangingPassword = isNavigating && !isSigningOut;

  if (userId === null || email === null) return <SignedOut mode={loaderData.mode} />;

  return (
    <div className="mx-auto w-full max-w-md">
      <AccountSection title={email} body={t('account.signedInBody')} />

      <AccountSection title={t('account.changePasswordTitle')} body={t('account.changePasswordBody')}>
        <Form method="post" className="flex flex-col gap-5">
          <AuthField
            name="current"
            label={t('account.currentPasswordLabel')}
            type="password"
            autoComplete="current-password"
          />
          <AuthField
            name="next"
            label={t('account.newPasswordLabel')}
            type="password"
            autoComplete="new-password"
            hint={t('account.passwordHint')}
          />
          <AuthField
            name="nextConfirm"
            label={t('account.passwordConfirmLabel')}
            type="password"
            autoComplete="new-password"
          />
          {actionData?.status === 'password-mismatch' && <AuthNotice>{t('account.passwordMismatch')}</AuthNotice>}
          {actionData?.status === 'wrong-password' && <AuthNotice>{t('account.wrongPassword')}</AuthNotice>}
          {actionData?.status === 'invalid-password' && (
            <AuthNotice>{t('account.passwordTooShort', { min: MIN_PASSWORD_LENGTH })}</AuthNotice>
          )}
          <Button type="submit" className={AUTH_BUTTON_CLASSES} pending={isChangingPassword}>
            {isChangingPassword ? t('account.changingPassword') : t('account.changePasswordSubmit')}
          </Button>
        </Form>
      </AccountSection>

      {/* The export draws its own heading and frame, and Settings shows the same one. */}
      <div className="border-t py-6">
        <ExportDataButton />
      </div>

      <AccountSection title={t('account.signOutTitle')} body={t('account.signOutBody')}>
        {/* Posts to `/sign-out`, which syncs once more and leaves the words on this device. */}
        <Form method="post" action="/sign-out" className="flex flex-col">
          <Button type="submit" variant="outline" className={AUTH_BUTTON_CLASSES} pending={isSigningOut}>
            {isSigningOut ? t('account.signingOut') : t('account.signOutAction')}
          </Button>
        </Form>
      </AccountSection>

      <AccountSection title={t('account.deleteTitle')} body={t('account.deleteBody')}>
        <DeleteAccountForm userId={userId} />
      </AccountSection>
    </div>
  );
}

/**
 * The page for a reader without an account.
 *
 * NO EXPORT HERE. What an account-less reader has is on the device, and Settings
 * exports it. The check that the export runs when it appears also OPENS the
 * local database, which would re-create the one that signing out just deleted.
 */
function SignedOut({ mode }: { mode: SignUpMode }) {
  const { t } = useTranslation();
  return (
    <AuthSheet
      title={t('account.signedOutLabel')}
      headingLevel="h2"
      description={t('account.signedOutBody')}
      footer={
        mode === 'open' ?
          <AuthRowLink to={SIGN_UP_PATH} label={t('account.createAction')} hint={t('account.noAccountPrompt')} />
        : undefined
      }
    >
      <Link to={SIGN_IN_PATH} className={buttonVariants({ className: AUTH_BUTTON_CLASSES })}>
        {t('account.signInAction')}
      </Link>
    </AuthSheet>
  );
}

/** One ruled block of the page. */
function AccountSection({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <section className="border-t py-6 first:border-t-0 first:pt-2">
      <h2 className="break-words font-display text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      {children !== undefined && <div className="mt-5">{children}</div>}
    </section>
  );
}

/**
 * Deleting the account: the password, then a confirmation dialog.
 *
 * TWO GATES, AND THEY ASK DIFFERENT QUESTIONS. The password asks whether this
 * is the owner; the dialog asks whether they meant it. A screen that asks only
 * the first deletes an account on one mis-aimed tap, and `window.confirm` is
 * banned (DESIGN.md section 10), so the dialog is `ConfirmAction`.
 *
 * THE PASSWORD IS CONTROLLED STATE RATHER THAN A FORM FIELD, because
 * `ConfirmAction` submits its own `FormData` through a fetcher and never reads
 * the surrounding form. Holding the value here is what lets the dialog carry it.
 * It is never sent anywhere but this route's own action.
 */
function DeleteAccountForm({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [alsoWords, setAlsoWords] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="deleteCurrent">{t('account.currentPasswordLabel')}</Label>
        <Input
          id="deleteCurrent"
          name="deleteCurrent"
          type="password"
          required
          autoComplete="current-password"
          className="min-h-11 bg-background"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <ConfirmAction
        trigger={
          <Button type="button" variant="destructive" className={AUTH_BUTTON_CLASSES} disabled={password === ''}>
            {t('account.deleteSubmit')}
          </Button>
        }
        title={t('account.deleteConfirmTitle')}
        description={t('account.deleteConfirmBody')}
        formData={{ intent: 'delete', deleteCurrent: password, userId, words: alsoWords ? 'delete' : 'keep' }}
        confirmText={t('account.deleteConfirmAction')}
        confirmPendingText={t('account.deletingAccount')}
        confirmVariant="destructive"
        cancelText={t('favourites.removeCancel')}
      >
        <WordsChoice isChecked={alsoWords} onChange={setAlsoWords} />
      </ConfirmAction>
    </div>
  );
}

/** Whether the words on this device go with the account. Exported for its test. */
export function WordsChoice({ isChecked, onChange }: { isChecked: boolean; onChange: (isChecked: boolean) => void }) {
  const { t } = useTranslation();
  const hintId = useId();
  return (
    <div className="text-sm">
      <label className="relative flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={isChecked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={hintId}
          className="peer size-5 shrink-0 appearance-none rounded-sm border border-brand-ink outline-offset-2"
        />
        <Check aria-hidden="true" className="pointer-events-none invisible absolute left-0.5 size-4 peer-checked:visible" />
        <span>{t('account.deleteWordsToo')}</span>
      </label>
      <p id={hintId} className="pl-8 text-muted-foreground">
        {t('account.deleteWordsHint')}
      </p>
    </div>
  );
}

/**
 * Offline, this screen's loader cannot reach the server, and the default boundary
 * would replace the whole app with a crash page. The shared boundary draws one
 * calm card inside the shell instead, and rethrows every other error.
 */
export function ErrorBoundary() {
  return <NeedsConnectionBoundary />;
}
