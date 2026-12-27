/**
 * The password form of `/account`.
 *
 * WHEN IT WORKED, THE FIELDS ARE EMPTY AND THE PAGE SAYS SO, until the reader sends the form again or leaves. A
 * toast said it for a moment, over three fields that still held the old password: a second tap then read "Incorrect
 * current password".
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Form } from 'react-router';

import { MIN_PASSWORD_LENGTH } from '#app/lib/auth/password-rule';
import { AUTH_BUTTON_CLASSES, AuthConfirmation, AuthField, AuthNotice } from '#app/components/account/auth-card';
import { Button } from '#app/components/ui/button';

/** Each member carries one literal, so each narrows on its own. */
export type PasswordResult =
  | { status: 'password-changed' }
  | { status: 'wrong-password' }
  | { status: 'invalid-password' }
  | { status: 'password-mismatch' };

export interface ChangePasswordFormProps {
  /** What became of the last try on this page. */
  result: PasswordResult | undefined;
  isPending: boolean;
}

export function ChangePasswordForm({ result, isPending }: ChangePasswordFormProps) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (result?.status === 'password-changed') form.current?.reset();
  }, [result]);

  return (
    <Form ref={form} method="post" className="flex flex-col gap-5">
      <AuthField name="current" label={t('account.currentPasswordLabel')} type="password" autoComplete="current-password" />
      <AuthField
        name="next"
        label={t('account.newPasswordLabel')}
        type="password"
        autoComplete="new-password"
        hint={t('account.passwordHint')}
      />
      <AuthField name="nextConfirm" label={t('account.passwordConfirmLabel')} type="password" autoComplete="new-password" />
      {result !== undefined && <Outcome result={result} />}
      <Button type="submit" className={AUTH_BUTTON_CLASSES} pending={isPending}>
        {isPending ? t('account.changingPassword') : t('account.changePasswordSubmit')}
      </Button>
    </Form>
  );
}

function Outcome({ result }: { result: PasswordResult }) {
  const { t } = useTranslation();
  switch (result.status) {
    case 'password-changed':
      return <AuthConfirmation>{t('account.passwordChanged')}</AuthConfirmation>;
    case 'wrong-password':
      return <AuthNotice>{t('account.wrongPassword')}</AuthNotice>;
    case 'invalid-password':
      return <AuthNotice>{t('account.passwordTooShort', { min: MIN_PASSWORD_LENGTH })}</AuthNotice>;
    case 'password-mismatch':
      return <AuthNotice>{t('account.passwordMismatch')}</AuthNotice>;
  }
}
