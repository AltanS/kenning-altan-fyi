import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OpenWord } from '#app/components/page/open-word';
import { TextButton } from '#app/components/page/text-button';
import { useEscape } from '#app/components/page/use-escape';
import { useLexicon } from '#app/components/page/use-lexicon';
import type { Lang } from '#app/lib/lang';
import { listedAs, type PageRequest } from '#app/lib/page/request';

export interface AlsoListedProps {
  request: PageRequest;
  entryId: string;
  studied: Lang;
}

/**
 * The phrasebook answered, and the word list has the same text: "Also in the word list: sit down". Its card opens
 * in place, so the sentence stays in view. Only then the word goes into practice.
 */
export function AlsoListed({ request: { text, from, to }, entryId, studied }: AlsoListedProps) {
  const { t } = useTranslation('word');
  const list = useLexicon();
  const [isOpen, setIsOpen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const cardId = useId();
  const headword = list ? listedAs(list, text, from) : null;

  useEscape(area, isOpen, () => {
    setIsOpen(false);
    button.current?.focus();
  });

  if (headword === null) return null;
  return (
    <div ref={area} className="mt-1">
      <TextButton
        ref={button}
        aria-expanded={isOpen}
        aria-controls={isOpen ? cardId : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className="h-auto min-h-11 text-left whitespace-normal"
      >
        <span>
          {t('alsoListed')}: <span lang={from}>{headword}</span>
        </span>
      </TextButton>
      {isOpen && (
        <OpenWord id={cardId} surface={headword} lang={from} into={to} studied={studied} entryId={entryId} isLookup />
      )}
    </div>
  );
}
