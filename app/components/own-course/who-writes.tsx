/** "Who writes it?": the two ways for a learner with no model, and the two links under them. */
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import type { PriceGuess } from '#app/lib/own-course/estimate';
import type { MakerProblem } from '#app/lib/own-course/problem';
import { AccountFault } from './account-fault';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { useMoney } from './use-format';

function Way({ title, body, children }: { title: string; body: string | null; children: ReactNode }) {
  return (
    <div className="border-b py-4 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-x-6">
      <div>
        <p className="font-semibold">{title}</p>
        {body !== null && <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>}
      </div>
      <div className="mt-3 flex sm:mt-0">{children}</div>
    </div>
  );
}

export interface WhoWritesProps {
  price: PriceGuess | null | undefined;
  problem: MakerProblem | 'offline' | null;
  isLeaving: boolean;
  onConnect: () => void;
  onPaste: () => void;
  onFile: (file: File) => void;
}

export function WhoWrites({ price, problem, isLeaving, onConnect, onPaste, onFile }: WhoWritesProps) {
  const { t } = useTranslation(['own', 'settings']);
  const money = useMoney();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <section className="mt-8">
        <h2 className="text-sm font-semibold">{t('waysTitle')}</h2>
        <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{t('waysBody')}</p>
        <div className="mt-3 border-t">
          <Way title={t('wayAccount')} body={price ? t('wayAccountBody', { price: money(price.writerUsd + price.checkerUsd) }) : null}>
            <Button type="button" className={MAIN_BUTTON} disabled={isLeaving} onClick={onConnect}>
              {t('settings:modelConnect')}
            </Button>
          </Way>
          <Way title={t('wayChat')} body={t('wayChatBody')}>
            <Button type="button" variant="outline" className={`${BUTTON} max-sm:flex-1`} onClick={onPaste}>
              {t('wayChatAction')}
            </Button>
          </Way>
        </div>
        <AccountFault problem={problem} />
      </section>
      <div className="mt-3 flex flex-wrap gap-x-6">
        <Link to="/practice/shared" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
          {t('wayOthers')}
        </Link>
        <TextButton onClick={() => fileRef.current?.click()}>{t('wayFile')}</TextButton>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = '';
            if (file !== undefined) onFile(file);
          }}
        />
      </div>
    </>
  );
}
