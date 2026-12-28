/** The field of a question. A line on the page and no box, because the question is written into the page. */
import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { ModelWho } from './model-line';
import { PlaceLine } from './model-line';

/** The tutor takes no longer question (AskOptions). */
export const QUESTION_LENGTH = 300;
/** The count comes only when it gets tight. */
const COUNTED = 40;

export interface AskFieldProps {
  /** "Your question about okul" */
  label: ReactNode;
  /** The question for somebody who has none, offered while the field is empty. */
  standing: string;
  who: ModelWho;
  value: string;
  onChange: (value: string) => void;
  onAsk: (question: string) => void;
  onStanding: () => void;
  onClose: () => void;
}

export function AskField({ label, standing, who, value, onChange, onAsk, onStanding, onClose }: AskFieldProps) {
  const { t } = useTranslation('tutor');
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const left = QUESTION_LENGTH - value.length;
  const isEmpty = value.trim() === '';
  // The menu of a saved word gives focus back to its button as it closes, so the field takes it one tick later.
  useEffect(() => {
    const timer = setTimeout(() => field.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  function ask(event?: FormEvent): void {
    event?.preventDefault();
    if (isEmpty) {
      field.current?.focus();
      return;
    }
    onAsk(value.trim());
  }

  return (
    <form onSubmit={ask} data-asks="">
      <PlaceLine who={who} id={`${id}-place`} />
      <label htmlFor={id} className="mt-4 block font-semibold wrap-anywhere">
        {label}
      </label>
      <textarea
        ref={field}
        id={id}
        rows={1}
        maxLength={QUESTION_LENGTH}
        value={value}
        aria-describedby={`${id}-place ${id}-left`}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          ask();
        }}
        className="mt-1 block field-sizing-content min-h-13 w-full resize-none rounded-none border-0 border-b-2 border-brand-ink bg-transparent px-1 py-1.5 text-lg wrap-anywhere outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button type="submit" variant="outline" className="h-11 min-w-24">
          {t('ask.send')}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={onClose}>
          {t('ask.close')}
        </Button>
        <p id={`${id}-left`} aria-live="polite" className="ml-auto text-xs text-muted-foreground tabular-nums">
          {left <= COUNTED && t('ask.left', { count: left })}
        </p>
      </div>
      {isEmpty && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 h-auto min-h-11 max-w-full rounded-full px-4 py-2 text-left font-normal whitespace-normal"
          onClick={onStanding}
        >
          {standing}
        </Button>
      )}
    </form>
  );
}
