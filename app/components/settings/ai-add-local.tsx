/** "A model on this computer": the program, its address, and the one setting that lets this site in. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import type { Connections, ConnectionView } from '#app/lib/ai/model/port';
import { copyText } from '#app/lib/copy-text';
import { LOCAL_PROGRAMS, localBaseUrl, settingOf, usualAddress, type LocalProgram } from './ai-address';
import { AfterCheck, needsPermission } from './ai-after-check';
import { allowAndCheck, connectToAddress, type Connected } from './ai-connect';
import { providerName } from './ai-names';
import { BackRow, Done, FieldLabel, PickField, Warn, WideButton } from './ai-parts';
import { useAttempt } from './use-attempt';

/** A line for the terminal of the learner. */
export function CopyLine({ line }: { line: string }) {
  const { t } = useTranslation('ai');
  const [isCopied, setIsCopied] = useState(false);

  async function copy(): Promise<void> {
    const isDone = await copyText(line);
    setIsCopied(isDone);
    if (!isDone) toast.error(t('translate:copyFailed'));
  }

  return (
    <>
      <div className="mt-2 flex items-center gap-1 rounded-md border bg-muted py-1 pr-1 pl-3">
        <span className="min-w-0 flex-1 py-1.5 font-mono text-sm break-all">{line}</span>
        <Button
          type="button"
          variant="ghost"
          className="size-11 px-0 has-[>svg]:px-0"
          aria-label={t('local.copy')}
          onClick={() => void copy()}
        >
          <Copy aria-hidden="true" className="size-4.5" />
        </Button>
      </div>
      {isCopied && <Done className="mt-2">{t('local.copied')}</Done>}
    </>
  );
}

export function LocalSetting({ program, origin }: { program: LocalProgram; origin: string }) {
  const { t } = useTranslation('ai');
  const { key, line } = settingOf(program, origin);
  return (
    <>
      <p className="text-sm">{t(key)}</p>
      {line !== null && <CopyLine key={line} line={line} />}
    </>
  );
}

export interface AddLocalProps {
  connections: Connections;
  stay: boolean;
  origin: string;
  /** false in Safari: then there is a sentence and no form. */
  canReach: boolean;
  /** The connection whose setting the learner wants to see again. */
  again: ConnectionView | null;
  onBack: (() => void) | null;
  onConnected: (connected: Connected) => void;
}

function programOf(connection: ConnectionView | null): LocalProgram {
  return LOCAL_PROGRAMS.find((program) => program === connection?.provider) ?? 'ollama';
}

export function AddLocal({ canReach, onBack, ...form }: AddLocalProps) {
  const { t } = useTranslation('ai');
  return (
    <>
      {onBack !== null && <BackRow onBack={onBack} />}
      {canReach ? <LocalForm {...form} /> : <p className="text-sm">{t('local.safari')}</p>}
    </>
  );
}

function LocalForm({ connections, stay, origin, again, onConnected }: Omit<AddLocalProps, 'canReach' | 'onBack'>) {
  const { t } = useTranslation('ai');
  const [program, setProgram] = useState<LocalProgram>(() => programOf(again));
  const [address, setAddress] = useState(() => (again?.baseUrl == null ? usualAddress(programOf(again)) : new URL(again.baseUrl).origin));
  const [isNoAddress, setIsNoAddress] = useState(false);
  const { attempt, run, reset } = useAttempt(onConnected);
  const fieldId = useId();
  const name = program === 'custom' ? address.replace(/^https?:\/\//u, '') : providerName(program);
  const options = LOCAL_PROGRAMS.map((value) => ({ value, label: value === 'custom' ? t('local.other') : providerName(value) }));
  const made = attempt.at === 'failed' || attempt.at === 'empty' ? attempt.connection : again;

  function submit(): void {
    if (attempt.at === 'busy') return;
    if (needsPermission(attempt) && attempt.connection !== null) {
      const { connection } = attempt;
      return void run(() => allowAndCheck(connections, connection));
    }
    const baseUrl = localBaseUrl(address);
    setIsNoAddress(baseUrl === null);
    if (baseUrl === null) return;
    void run(() => connectToAddress(connections, { provider: program, baseUrl, key: '', stay, connectionId: made?.id ?? null }));
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <PickField
        label={t('local.program')}
        value={program}
        options={options}
        onChange={(next) => {
          setProgram(next);
          setAddress(usualAddress(next));
          setIsNoAddress(false);
          reset();
        }}
      />
      <FieldLabel htmlFor={fieldId}>{t('local.address')}</FieldLabel>
      <Input
        id={fieldId}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={address}
        aria-invalid={isNoAddress}
        className="h-11 font-mono"
        onChange={(event) => {
          setAddress(event.target.value);
          setIsNoAddress(false);
          if (attempt.at !== 'idle') reset();
        }}
      />
      {isNoAddress && (
        <div className="mt-2">
          <Warn isAlert>{t('local.notHere')}</Warn>
        </div>
      )}
      <FieldLabel>{t('local.setting')}</FieldLabel>
      <LocalSetting program={program} origin={origin} />
      <div className="mt-6">
        {attempt.at === 'failed' || attempt.at === 'empty' ? (
          <AfterCheck attempt={attempt} name={name} provider={program} />
        ) : (
          <p className="text-sm text-muted-foreground">{t('local.asks')}</p>
        )}
      </div>
      <WideButton type="submit" className="mt-3" pending={attempt.at === 'busy'}>
        {t(needsPermission(attempt) ? 'action.allow' : 'local.check')}
      </WideButton>
    </form>
  );
}
