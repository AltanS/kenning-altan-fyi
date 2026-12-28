/** "I have a key": whose it is, the field, and three written steps for a learner who has none yet. */
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ExternalLink } from 'lucide-react';

import type { Connections, ConnectionView } from '#app/lib/ai/model/port';
import { connectWithKey, type Connected } from './ai-connect';
import { keyProvider, keyProviderNames, problemLine, PROVIDER_HOSTS, type KeyProvider } from './ai-connection-state';
import { providerName } from './ai-names';
import { BackRow, FieldLabel, PickField, SecretField, Warn, WideButton } from './ai-parts';
import { useAiText } from './use-ai-text';
import { useAttempt, type Attempt } from './use-attempt';

/** The steps of each provider, the last one about the limit. */
const STEPS = {
  anthropic: ['key.anthropic1', 'key.anthropic2', 'key.anthropic3'],
  openai: ['key.openai1', 'key.openai2', 'key.openai3'],
  google: ['key.google1', 'key.google2', 'key.google3'],
  mistral: ['key.mistral1', 'key.mistral2', 'key.mistral3'],
  openrouter: ['key.openrouter1', 'key.openrouter2', 'key.openrouter3'],
} as const satisfies Record<KeyProvider, readonly string[]>;

/** How a key of each one begins, so the learner sees that they copied the right thing. */
const PLACEHOLDERS = {
  anthropic: 'sk-ant-your-key-here',
  openai: 'sk-your-key-here',
  google: 'your-key-here',
  mistral: 'your-key-here',
  openrouter: 'sk-or-v1-your-key-here',
} as const satisfies Record<KeyProvider, string>;

export function KeySteps({ provider }: { provider: KeyProvider }) {
  const { t } = useTranslation('ai');
  const host = PROVIDER_HOSTS[provider];
  return (
    <details open className="group mt-4 rounded-lg border px-3 shadow-sm">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm underline underline-offset-4 [&::-webkit-details-marker]:hidden">
        {t('key.where')}
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ol className="grid gap-2 text-sm">
        {STEPS[provider].map((step, at) => (
          <li key={step} className="grid grid-cols-[1.25rem_1fr]">
            <span className="text-muted-foreground tabular-nums">{at + 1}</span>
            <span className="min-w-0">{t(step)}</span>
          </li>
        ))}
      </ol>
      <a
        href={'https://' + host}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-4 hover:no-underline"
      >
        {t('key.open', { host })}
        <ExternalLink aria-hidden="true" className="size-4" />
      </a>
    </details>
  );
}

function KeyFault({ attempt, provider }: { attempt: Attempt; provider: KeyProvider }) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  if (attempt.at !== 'failed' && attempt.at !== 'empty') return null;
  const isRejected = attempt.at === 'failed' && attempt.problem === 'key-rejected';
  if (isRejected) return <Warn isAlert>{t('key.rejected', { provider: providerName(provider) })}</Warn>;
  if (attempt.at === 'empty') return <Warn isAlert>{t('pick.noModels')}</Warn>;
  const named = attempt.connection ?? { provider, baseUrl: null, label: providerName(provider), place: 'cloud' as const };
  return <Warn isAlert>{text.words(problemLine(named, attempt.problem).words)}</Warn>;
}

export interface AddKeyProps {
  connections: Connections;
  stay: boolean;
  /** The connection that needs its key again. */
  again: ConnectionView | null;
  /** Left out: the one of `again`, else the first of the list. */
  initialProvider?: KeyProvider;
  onBack: (() => void) | null;
  onConnected: (connected: Connected) => void;
}

export function AddKey({ connections, stay, again, initialProvider, onBack, onConnected }: AddKeyProps) {
  const { t } = useTranslation('ai');
  const [provider, setProvider] = useState<KeyProvider>(() => initialProvider ?? (again === null ? null : keyProvider(again)) ?? 'mistral');
  const { attempt, run, reset } = useAttempt(onConnected);
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const name = providerName(provider);
  const isRejected = attempt.at === 'failed' && attempt.problem === 'key-rejected';

  function submit(): void {
    const key = field.current?.value.trim() ?? '';
    if (key === '') return field.current?.focus();
    if (attempt.at === 'busy') return;
    const connectionId = again?.provider === provider ? again.id : null;
    void run(() => connectWithKey(connections, { provider, key, stay, connectionId }));
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {onBack !== null && <BackRow onBack={onBack} />}
      <PickField
        label={t('key.from')}
        value={provider}
        options={keyProviderNames}
        onChange={(next) => {
          setProvider(next);
          reset();
        }}
      />
      {provider === 'google' && (
        <div className="mt-3 border-y py-3">
          <Warn>{t('key.googlePaid')}</Warn>
        </div>
      )}
      <FieldLabel htmlFor={fieldId}>{t('key.label', { provider: name })}</FieldLabel>
      {/* A key of one provider is no key of another, so the field starts empty. */}
      <SecretField
        key={provider}
        id={fieldId}
        fieldRef={field}
        placeholder={PLACEHOLDERS[provider]}
        isBad={isRejected}
        onTyped={() => {
          if (attempt.at !== 'idle') reset();
        }}
      />
      <div className="mt-2 empty:hidden">
        <KeyFault attempt={attempt} provider={provider} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t('key.goes', { provider: name })}</p>
      <KeySteps provider={provider} />
      <p className="mt-4 text-sm">{t('key.limit', { provider: name })}</p>
      <WideButton type="submit" className="mt-4" pending={attempt.at === 'busy'}>
        {t('key.use')}
      </WideButton>
      {attempt.at === 'busy' && <output className="mt-2 block text-sm">{t('key.checking')}</output>}
    </form>
  );
}
