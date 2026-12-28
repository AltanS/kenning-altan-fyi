import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { LETTERS } from './letters';

export type Field = HTMLInputElement | HTMLTextAreaElement;

export interface LetterKeysProps {
  lang: Lang;
  fieldRef: RefObject<Field | null>;
  className?: string;
}

/**
 * The marked letters of the language, one tap away. A press must not take the focus from the field:
 * the keyboard of the phone would close and open again. So the press is stopped and the click types.
 */
export function LetterKeys({ lang, fieldRef, className }: LetterKeysProps) {
  const { t } = useTranslation('session');
  if (LETTERS[lang].length === 0) return null;

  const type = (letter: string): void => {
    const field = fieldRef.current;
    if (field === null) return;
    const end = field.value.length;
    field.setRangeText(letter, field.selectionStart ?? end, field.selectionEnd ?? end, 'end');
    // Without this event React does not know the letter. Erased again, it would still be in the answer.
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  };

  return (
    <fieldset aria-label={t('letters')} className={cn('flex flex-wrap gap-1 sm:gap-1.5', className)}>
      {LETTERS[lang].map((letter) => (
        <button
          key={letter}
          type="button"
          lang={lang}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => type(letter)}
          className="h-11 min-w-11 cursor-pointer rounded-lg border border-border-strong bg-card font-mono text-lg font-semibold shadow-xs outline-none hover:border-target hover:text-target focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {letter}
        </button>
      ))}
    </fieldset>
  );
}
