/**
 * After a miss: the learner writes the answer once and is told how it went. They can go on without it, so it stands in
 * a dotted box of its own, with a quieter blank than the one that was asked for.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { Fill, quote, SLOT } from '../text/fill';
import { InkedText, Target } from '../text/target-text';
import { Pill } from '../ui/pill';
import { InkField } from './exercise/ink-field';
import { LetterKeys, type Field } from './exercise/letter-keys';
import { checkWritten, type WrittenOnce } from './written-once';

/** Takes the place of the invitation above the field, so that the page does not move when it comes. */
export function WriteOnceNote({ result, lang }: { result: WrittenOnce | null; lang: Lang }) {
  const { t } = useTranslation('session');
  if (result === null) return t('writeOnce');
  if (result.kind === 'right') {
    return (
      <span className="flex items-start gap-2 font-semibold">
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
        {t('writtenRight')}
      </span>
    );
  }
  const given = quote(t('wrote', { given: SLOT }), result.given);
  const right = quote(t('here', { answer: SLOT }), result.right);
  return (
    <span className="flex items-start gap-2">
      <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        <Fill text={given.text}>
          <Target lang={lang}>{given.answer}</Target>
        </Fill>{' '}
        <Fill text={right.text}>
          <Target lang={lang}>
            <InkedText text={right.answer} />
          </Target>
        </Fill>
      </span>
    </span>
  );
}

export interface WriteOnceProps {
  answer: string;
  lang: Lang;
  /** The learner is through here: the word is written, or they pressed Enter on an empty line. */
  onDone: () => void;
}

export function WriteOnce({ answer, lang, onDone }: WriteOnceProps) {
  const { t } = useTranslation('session');
  const [text, setText] = useState('');
  const [result, setResult] = useState<WrittenOnce | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldRef = useRef<Field | null>(null);
  const noteId = useId();
  const isWritten = result?.kind === 'right';

  useEffect(() => {
    if (result !== null) formRef.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const checked = checkWritten({ typed: text, right: answer, lang });
    if (!isWritten) setResult(checked);
    if (isWritten || checked?.kind !== 'differs') return onDone();
    // The next key replaces the word, so the learner can try again at once.
    fieldRef.current?.select();
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      className="mt-5 scroll-mt-16 scroll-mb-4 rounded-xl border border-dotted border-border-strong bg-surface-subtle p-3.5 sm:p-4 [&_input]:scroll-mt-28 [&_input]:scroll-mb-32"
    >
      <Pill tone="neutral" icon={PenLine} className="border-dotted border-border-strong bg-card">
        {t('optional')}
      </Pill>
      <p id={noteId} aria-live="polite" className="mt-2 text-sm">
        <WriteOnceNote result={result} lang={lang} />
      </p>
      <InkField
        kind="spare"
        lang={lang}
        value={text}
        onChange={setText}
        outcome={isWritten ? 'right' : null}
        fieldRef={fieldRef}
        describedBy={noteId}
      />
      {!isWritten && <LetterKeys lang={lang} fieldRef={fieldRef} className="mt-3" />}
    </form>
  );
}
