/** Not connected: whether the key stays, the sign-in, a pasted key, and the way without an account. */
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountFault } from '#app/components/own-course/account-fault';
import { BUTTON } from '#app/components/own-course/buttons';
import type { ModelChoice, useKeepChoice } from '#app/components/own-course/use-choice';
import { useConnect } from '#app/components/own-course/use-connect';
import { Link } from '#app/components/link';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { MAKE_PATH } from '#app/lib/own-course/addresses';
import { maker } from '#app/lib/own-course/client';
import type { MakerProblem } from '#app/lib/own-course/problem';
import { Loader2 } from 'lucide-react';
import { SwitchRow } from './row';

function KeyForm({ stay, problem, onConnect }: { stay: boolean; problem: MakerProblem | null; onConnect: () => void }) {
  const { t } = useTranslation('settings');
  const [key, setKey] = useState('');
  const fieldId = useId();
  const isBad = problem === 'key-ended';

  function use(event: FormEvent): void {
    event.preventDefault();
    if (key.trim() !== '') maker.send({ type: 'paste-key', key, stay });
  }

  return (
    <form className="mt-4" onSubmit={use}>
      <label htmlFor={fieldId} className="mb-1.5 block text-sm">
        {t('modelKey')}
      </label>
      <Input
        id={fieldId}
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="sk-or-v1-your-key-here"
        className="h-11 font-mono"
        aria-invalid={isBad}
        value={key}
        onChange={(event) => setKey(event.target.value)}
      />
      {isBad && (
        <p role="alert" className="mt-2 text-sm">
          {t('modelKeyBad')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5">
        <Button type="submit" className={BUTTON}>
          {t('modelKeyUse')}
        </Button>
        <TextButton onClick={onConnect}>{t('modelConnect')}</TextButton>
      </div>
    </form>
  );
}

export interface SignedOutProps {
  choice: ModelChoice;
  keep: ReturnType<typeof useKeepChoice>;
  problem: MakerProblem | null;
  isConnecting: boolean;
  /** What we suggest that the key may spend, as money. */
  limit: string;
}

export function ModelSignedOut({ choice, keep, problem, isConnecting, limit }: SignedOutProps) {
  const { t } = useTranslation(['settings', 'own']);
  const { connect, failed, isLeaving } = useConnect({ back: '/settings', stay: choice.stay });
  const [isPasting, setIsPasting] = useState(false);

  return (
    <>
      <div className="mt-3 border-y">
        <SwitchRow label={t('modelStay')} hint={t('modelStayHint')} checked={choice.stay} onChange={(stay) => keep('makerStay', stay)} />
      </div>
      {isConnecting && (
        <Button type="button" className={`mt-4 ${BUTTON}`} disabled>
          <Loader2 aria-hidden="true" className="animate-spin" />
          {t('modelConnecting')}
        </Button>
      )}
      {!isConnecting && isPasting && <KeyForm stay={choice.stay} problem={problem} onConnect={connect} />}
      {!isConnecting && !isPasting && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
            <Button type="button" className={BUTTON} disabled={isLeaving} onClick={connect}>
              {t('modelConnect')}
            </Button>
            <TextButton onClick={() => setIsPasting(true)}>{t('modelPaste')}</TextButton>
          </div>
          <p className="mt-2 max-w-[60ch] text-xs text-muted-foreground">{t('modelConnectHint', { limit })}</p>
        </>
      )}
      {/* A refused key is said under its field. */}
      <AccountFault problem={failed ?? (problem === 'key-ended' ? null : problem)} />
      <div className="mt-4 border-t pt-2">
        <p className="pt-2 text-sm">{t('modelNone')}</p>
        <Link to={MAKE_PATH} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
          {t('own:make')}
        </Link>
      </div>
    </>
  );
}
