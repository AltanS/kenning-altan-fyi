import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SourceMark } from '#app/components/page/source-mark';
import type { Register } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { ADDRESS } from '#app/lib/page/register';

const FOR_WHOM = { informal: 'forFriend', formal: 'forStranger' } as const satisfies Record<Register, string>;

export interface ForWhomProps {
  register: Register;
  lang: Lang;
  /** Listen and copy, for this text only. */
  actions: ReactNode;
}

/** Who a text of the phrasebook can be said to: "To a friend or a child: sen". */
export function ForWhom({ register, lang, actions }: ForWhomProps) {
  const { t } = useTranslation('translate');
  const address = ADDRESS[lang]?.[register];
  return (
    <div className="-mr-2 flex items-center justify-between gap-2">
      <p className="flex min-w-0 gap-2 text-sm">
        <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {t(FOR_WHOM[register])}
          {address !== undefined && (
            <>
              {': '}
              <b lang={lang} className="font-medium">
                {address}
              </b>
            </>
          )}
        </span>
      </p>
      <div className="flex shrink-0">{actions}</div>
    </div>
  );
}

/** Where the answer comes from, as on the card of a word. */
export function WrittenMark() {
  const { t } = useTranslation('word');
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <SourceMark source="list" isPhrase />
      <span className="text-xs text-muted-foreground">{t('sourcePhrasebookHint')}</span>
    </div>
  );
}
