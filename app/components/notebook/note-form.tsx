import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { Label } from '#app/components/ui/label';
import { Textarea } from '#app/components/ui/textarea';

export interface NoteFormProps {
  word: string;
  initial: string;
  onSubmit: (note: string) => void;
  onCancel: () => void;
}

/** The note of a saved word, edited in its own row. Saving it empty removes it. */
export function NoteForm({ word, initial, onSubmit, onCancel }: NoteFormProps) {
  const { t } = useTranslation('notebook');
  const [note, setNote] = useState(initial);
  const id = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // The menu that opened this form gives focus back to its button as it closes, so the field takes it one tick later.
  useEffect(() => {
    const timer = setTimeout(() => fieldRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    onSubmit(note);
  }

  return (
    <form className="flex basis-full flex-col gap-1 pb-3" onSubmit={handleSubmit}>
      <Label htmlFor={id}>{t('noteFor', { word })}</Label>
      <Textarea
        ref={fieldRef}
        id={id}
        className="min-h-20"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
      />
      <div className="mt-1 flex gap-2">
        <Button type="submit" className="min-h-11">
          {t('save')}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
          {t('common:common.cancel')}
        </Button>
      </div>
    </form>
  );
}
