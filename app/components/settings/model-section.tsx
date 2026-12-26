/** "Your model": the account at OpenRouter, the two models and the limit for one course. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMaker, usePrice } from '#app/components/own-course/use-maker';
import { useChoice, useKeepChoice, type ModelChoice } from '#app/components/own-course/use-choice';
import { useMoney } from '#app/components/own-course/use-format';
import { KEY_LIMIT_USD, DEFAULT_MODELS } from '#app/lib/own-course/model-choice';
import { ModelConnected } from './model-connected';
import { ModelSignedOut } from './model-signed-out';
import { SettingsSection } from './row';

function Body({ choice, isConnecting }: { choice: ModelChoice; isConnecting: boolean }) {
  const { account, accountProblem } = useMaker();
  const { t } = useTranslation('settings');
  const money = useMoney();
  const keep = useKeepChoice();
  const price = usePrice(DEFAULT_MODELS);
  const [isDisconnected, setIsDisconnected] = useState(false);
  if (account === null) return null;
  if (account.connected) {
    return <ModelConnected account={account} choice={choice} keep={keep} onDisconnect={() => setIsDisconnected(true)} />;
  }
  return (
    <>
      <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
        {price ? t('modelBody', { price: money(price.writerUsd + price.checkerUsd) }) : null} {t('modelPrivacy')}
      </p>
      <ModelSignedOut choice={choice} keep={keep} problem={accountProblem} isConnecting={isConnecting} limit={money(KEY_LIMIT_USD)} />
      {isDisconnected && (
        <output className="mt-3 block text-sm">{t('modelDisconnected')}</output>
      )}
    </>
  );
}

export function ModelSection({ isConnecting }: { isConnecting: boolean }) {
  const { t } = useTranslation('settings');
  const choice = useChoice();
  return (
    <SettingsSection id="model" title={t('model')}>
      {choice !== null && <Body choice={choice} isConnecting={isConnecting} />}
    </SettingsSection>
  );
}
