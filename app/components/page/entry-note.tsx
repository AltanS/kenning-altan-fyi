import { Pencil } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { NoteLeft } from '#app/components/notebook/note-left';
import { noteLength } from '#app/components/notebook/note-length';
import { IconButton } from '#app/components/page/icon-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { Textarea } from '#app/components/ui/textarea';
import { entryNote, entryNoteId } from '#app/lib/page/entry-text';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface EntryNoteProps {
  entryId: string;
  /** The other actions of the entry. The pencil stands among them, and the note above them. */
  before: ReactNode;
  after: ReactNode;
}

/** The reader just asked for this field, so it takes the focus. Once: a new function at every draw would take it again. */
const focusField = (field: HTMLTextAreaElement | null): void => field?.focus();

/** The reader's own line on an entry. It is kept when they leave the field, and an empty one goes away. */
export function EntryNote({ entryId, before, after }: EntryNoteProps) {
  const { t } = useTranslation('translate');
  const store = useStore();
  const attempt = useAttempt();
  const fieldId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const saved = useLive(
    useCallback(async () => (await store.rows.notes.get(entryNoteId(entryId)))?.text ?? '', [store, entryId]),
    '',
  );

  const { left, canSave } = noteLength({ note: draft ?? '', initial: saved });

  const save = async (): Promise<void> => {
    // The field stays open with the whole text, and the line under it says how much is too much.
    if (!canSave) return;
    const text = (draft ?? '').trim();
    setDraft(null);
    if (text === saved) return;
    if (text === '') {
      await store.rows.notes.remove(entryNoteId(entryId));
      return;
    }
    await store.rows.notes.put(entryNote(entryId, text));
    toast.success(t('noteSaved'));
  };

  return (
    <>
      {draft === null && saved !== '' && (
        <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere">
          <span className="text-muted-foreground">{t('yourNote')}</span> {saved}
        </p>
      )}
      {draft !== null && (
        <div className="mt-3">
          <label htmlFor={fieldId} className="text-xs text-muted-foreground">
            {t('yourNote')}
          </label>
          <Textarea
            id={fieldId}
            ref={focusField}
            rows={2}
            className="mt-1"
            value={draft}
            aria-describedby={left === null ? undefined : `${fieldId}-left`}
            aria-invalid={!canSave}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => attempt('save-note', save)}
          />
          <NoteLeft id={`${fieldId}-left`} left={left} />
        </div>
      )}
      <div className="mt-1 -ml-3 flex flex-wrap items-center">
        {before}
        {/* A text that is too long keeps the field open, and the pencil must not write over it. */}
        <IconButton aria-label={t('addNote')} onClick={() => setDraft((open) => open ?? saved)}>
          <Pencil className="size-4.5" aria-hidden="true" />
        </IconButton>
        {after}
      </div>
    </>
  );
}
