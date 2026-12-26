/** After a miss: the learner writes the answer once and is told how it went. They can go on without it. */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { Fill, quote, SLOT } from '../text/fill';
import { InkedText, Target } from '../text/target-text';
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
  const [text, setText] = useState('');
  const [result, setResult] = useState<WrittenOnce | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldRef = useRef<Field | null>(null);
  const noteId = useId();
  const isWritten = result?.kind === 'right';

  /** "Go on" sticks to the end of the screen, so the browser takes what lies behind it for visible. Hence the margins. */
  const reveal = (): void => formRef.current?.scrollIntoView({ block: 'nearest' });

  useEffect(() => {
    if (result !== null) reveal();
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
      className="mt-5 scroll-mt-16 scroll-mb-24 rounded-lg bg-muted p-4 [&_input]:scroll-mt-28 [&_input]:scroll-mb-48"
    >
      <p id={noteId} aria-live="polite" className="text-sm">
        <WriteOnceNote result={result} lang={lang} />
      </p>
      <InkField
        kind="line"
        lang={lang}
        value={text}
        onChange={setText}
        isLocked={isWritten}
        fieldRef={fieldRef}
        describedBy={noteId}
      />
      {/* It keeps its place, so that "Go on" does not move away from the finger. */}
      <div className={cn(isWritten && 'invisible')}>
        <LetterKeys lang={lang} fieldRef={fieldRef} onChange={setText} />
      </div>
    </form>
  );
}
