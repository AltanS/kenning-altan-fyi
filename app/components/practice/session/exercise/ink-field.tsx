import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { languageName } from '../../text/language-name';
import type { Field } from './letter-keys';
import type { Outcome } from './outcome';

/** 'gap' stands inside a sentence, 'line' is one line of the page, 'text' grows with a sentence, 'spare' is not asked for. */
export type InkKind = 'gap' | 'line' | 'text' | 'spare';

export interface InkFieldProps {
  kind: InkKind;
  lang: Lang;
  value: string;
  onChange: (text: string) => void;
  /** null while the learner writes. After that the field is locked and shows how it went. */
  outcome: Outcome | null;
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

const BLANK =
  'rounded-lg border-2 px-3 py-1 font-mono font-semibold shadow-xs outline-none placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-muted-foreground';

/** A dashed line on all four sides is a blank to fill. It closes while the learner writes. */
const OPEN = 'border-dashed border-target bg-card text-target focus:border-solid focus:ring-2 focus:ring-target/25';

/** The spare field is the same blank in a quieter ink: nobody has to fill it. */
const OPEN_SPARE =
  'border-dashed border-border-strong bg-card text-foreground focus:border-solid focus:border-target focus:ring-2 focus:ring-target/25';

/** The line and the strike say it too, for who does not see the colour. */
const LOCKED = {
  right: 'border-solid border-success bg-success-subtle text-success',
  miss: 'border-dashed border-miss bg-miss-subtle text-miss line-through',
  quiet: 'border-solid border-border-strong bg-card text-foreground',
} as const satisfies Record<Outcome, string>;

const ONE_LINE = {
  gap: 'mx-0.5 field-sizing-content h-11 max-w-full min-w-28 text-xl',
  line: 'mt-4 block h-14 w-full text-xl',
  spare: 'mt-3 block h-11 w-full text-lg',
} as const satisfies Record<Exclude<InkKind, 'text'>, string>;

function lookOf(kind: InkKind, outcome: Outcome | null): string {
  if (outcome !== null) return LOCKED[outcome];
  return kind === 'spare' ? OPEN_SPARE : OPEN;
}

/** The blank that the learner fills. */
export function InkField({ kind, lang, value, onChange, outcome, fieldRef, describedBy }: InkFieldProps) {
  const { t, i18n } = useTranslation('session');
  const isLocked = outcome !== null;
  const look = lookOf(kind, outcome);
  const shared = {
    lang,
    value,
    readOnly: isLocked,
    autoComplete: 'off',
    autoCapitalize: 'off',
    autoCorrect: 'off',
    spellCheck: false,
    enterKeyHint: 'go',
    // The spare field has its invitation above it.
    placeholder: isLocked || kind === 'spare' ? undefined : t('typeHere'),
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
          BLANK,
          look,
          'mt-4 block field-sizing-content min-h-14 w-full resize-none py-2.5 text-xl leading-[1.6]',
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
      className={cn(BLANK, look, ONE_LINE[kind])}
    />
  );
}
