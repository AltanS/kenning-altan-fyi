import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { languageName } from '../../text/language-name';
import type { Field } from './letter-keys';

/** 'gap' stands inside a sentence, 'line' is one line of the page, 'text' grows with a sentence. */
export type InkKind = 'gap' | 'line' | 'text';

export interface InkFieldProps {
  kind: InkKind;
  lang: Lang;
  value: string;
  onChange: (text: string) => void;
  isLocked: boolean;
  fieldRef: RefObject<Field | null>;
  /** Id of the line that says why the answer was not taken. */
  describedBy?: string;
}

/** Enter checks the sentence, as in the one-line fields. A line break is never part of an answer. */
function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

const INK =
  'rounded-none border-b-2 border-brand-ink bg-transparent font-mono font-semibold outline-none focus:rounded-t-md focus:bg-muted';

/** A field that looks like the line one writes on. The ink line under it is the field at rest and with focus. */
export function InkField({ kind, lang, value, onChange, isLocked, fieldRef, describedBy }: InkFieldProps) {
  const { t, i18n } = useTranslation('session');
  const shared = {
    lang,
    value,
    readOnly: isLocked,
    autoComplete: 'off',
    autoCapitalize: 'off',
    autoCorrect: 'off',
    spellCheck: false,
    enterKeyHint: 'go',
    'aria-label': t('yourAnswer', { language: languageName(lang, i18n.language) }),
    'aria-describedby': describedBy,
  } as const;

  if (kind === 'text') {
    return (
      <textarea
        {...shared}
        ref={(node) => {
          fieldRef.current = node;
        }}
        rows={1}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={submitOnEnter}
        className={cn(
          INK,
          'mt-3 block field-sizing-content min-h-13 w-full resize-none px-1 py-1.5 text-[1.375rem] leading-[1.6]',
        )}
      />
    );
  }

  return (
    <input
      {...shared}
      ref={(node) => {
        fieldRef.current = node;
      }}
      type="text"
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        INK,
        'px-1 py-0.5',
        kind === 'line' ? 'mt-3 block h-13 w-full text-[1.375rem]' : 'field-sizing-content h-10 max-w-full min-w-18',
      )}
    />
  );
}
