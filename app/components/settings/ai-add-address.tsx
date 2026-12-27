/** "Another address". It answers while the learner types, and where it cannot work there is no button. */
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '#app/components/ui/input';
import type { Connections, ConnectionView } from '#app/lib/ai/model/port';
import { adviseAddress, type AddressAdvice } from './ai-address';
import { AfterCheck, needsPermission } from './ai-after-check';
import type { AiBrowser } from './ai-browser';
import { allowAndCheck, connectToAddress, type Connected } from './ai-connect';
import { BackRow, FieldLabel, SecretField, Warn, WideButton } from './ai-parts';
import { useAiText } from './use-ai-text';
import { useAttempt } from './use-attempt';

/** The sentence about an address, under the field that it is about. */
export function AdviceLine({ advice }: { advice: AddressAdvice }) {
  const text = useAiText();
  const { words, isWarning, baseUrl } = advice;
  if (words === null) return null;
  if (isWarning) {
    return (
      <div className="mt-2">
        <Warn>{text.words(words)}</Warn>
      </div>
    );
  }
  return <p className={baseUrl === null ? 'mt-2 text-xs text-muted-foreground' : 'mt-2 text-sm'}>{text.words(words)}</p>;
}

export interface AddAddressProps {
  connections: Connections;
  stay: boolean;
  browser: AiBrowser;
  /** The connection that needs its key again. */
  again: ConnectionView | null;
  onBack: (() => void) | null;
  onConnected: (connected: Connected) => void;
}

export function AddAddress({ connections, stay, browser, again, onBack, onConnected }: AddAddressProps) {
  const { t } = useTranslation('ai');
  const [typed, setTyped] = useState(again?.baseUrl ?? '');
  const [hasKey, setHasKey] = useState(false);
  const { attempt, run, reset } = useAttempt(onConnected);
  const field = useRef<HTMLInputElement>(null);
  const addressId = useId();
  const keyId = useId();
  const advice = adviseAddress({ typed, hasKey, browser });
  const { baseUrl, goesTo, isAboutKey, isBad } = advice;
  const hasKeyField = baseUrl !== null || isAboutKey;
  const made = attempt.at === 'failed' || attempt.at === 'empty' ? attempt.connection : again;

  function submit(): void {
    if (attempt.at === 'busy' || baseUrl === null) return;
    if (needsPermission(attempt) && attempt.connection !== null) {
      const { connection } = attempt;
      return void run(() => allowAndCheck(connections, connection));
    }
    const key = field.current?.value.trim() ?? '';
    void run(() => connectToAddress(connections, { provider: 'custom', baseUrl, key, stay, connectionId: made?.id ?? null }));
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {onBack !== null && <BackRow onBack={onBack} />}
      <FieldLabel htmlFor={addressId} isFirst>
        {t('address.label')}
      </FieldLabel>
      <Input
        id={addressId}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={typed}
        aria-invalid={isBad}
        className="h-11 font-mono"
        onChange={(event) => {
          setTyped(event.target.value);
          if (attempt.at !== 'idle') reset();
        }}
      />
      {!isAboutKey && <AdviceLine advice={advice} />}
      {hasKeyField && (
        <>
          <FieldLabel htmlFor={keyId}>{t('address.key')}</FieldLabel>
          <SecretField
            id={keyId}
            fieldRef={field}
            onTyped={() => {
              setHasKey((field.current?.value.trim() ?? '') !== '');
              if (attempt.at !== 'idle') reset();
            }}
          />
          {isAboutKey && <AdviceLine advice={advice} />}
        </>
      )}
      {goesTo !== null && <p className="mt-6 border-t pt-3 text-sm">{t('tutor:where.to-address', { name: goesTo })}</p>}
      <div className="mt-4 empty:hidden">
        <AfterCheck attempt={attempt} name={goesTo ?? typed} provider="custom" />
      </div>
      {baseUrl !== null && (
        <WideButton type="submit" className="mt-4" pending={attempt.at === 'busy'}>
          {t(needsPermission(attempt) ? 'action.allow' : 'address.connect')}
        </WideButton>
      )}
    </form>
  );
}
