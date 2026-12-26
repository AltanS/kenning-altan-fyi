import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { SentenceAnswer } from '#app/lib/page/translate-run';

/** The two ways to speak to one person. English has only "you", so the English step loses the difference. */
const ADDRESS = {
  de: { informal: 'du', formal: 'Sie' },
  tr: { informal: 'sen', formal: 'siz' },
  es: { informal: 'tú', formal: 'usted' },
  en: null,
} satisfies Record<Lang, { informal: string; formal: string } | null>;

function Caution({ children }: { children: string }) {
  return (
    <p className="mt-2 flex gap-2 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      {children}
    </p>
  );
}

/** What the reader must know about the answer above: the English step, and what can be wrong because of it. */
export function PivotLine({ answer, to }: { answer: SentenceAnswer; to: Lang }) {
  const { t } = useTranslation('translate');
  const address = ADDRESS[to];
  const isRegisterUnknown = answer.isRegisterUnknown && address !== null;
  if (answer.pivot === null && !answer.isWeak && !isRegisterUnknown) return null;
  return (
    <div className="mt-2 mb-1">
      {answer.pivot !== null && (
        <>
          <p className="text-xs text-muted-foreground">{t('viaEnglish')}</p>
          <p lang="en" className="mt-0.5">
            {answer.pivot}
          </p>
        </>
      )}
      {isRegisterUnknown && <Caution>{t('register', address)}</Caution>}
      {/* One caution is enough. The one about "you" says what to look at, the other one only that something may be wrong. */}
      {answer.isWeak && !isRegisterUnknown && <Caution>{t('weakPair')}</Caution>}
    </div>
  );
}
