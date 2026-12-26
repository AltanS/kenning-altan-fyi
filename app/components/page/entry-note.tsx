import { Pencil } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { NoteLeft } from '#app/components/notebook/note-left';
import { noteLength } from '#app/components/notebook/note-length';
import { IconButton } from '#app/components/page/icon-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { Textarea } from '#app/components/ui/textarea';
import { noteOnLookup, writeEntryNote } from '#app/lib/page/entry-notes';
import type { NoteRow, Stored } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface EntryNoteProps {
  entryId: string;
  /** The other actions of the entry. The pencil stands among them. Alone it stands beside the note. */
  actions?: { before: ReactNode; after: ReactNode };
}

/** An open field. A sync or another tab can change the note under it, so it keeps the one that it was opened with. */
interface Draft {
  text: string;
  found: Stored<NoteRow> | null;
}

/** The reader just asked for this field, so it takes the focus. Once: a new function at every draw would take it again. */
const focusField = (field: HTMLTextAreaElement | null): void => field?.focus();

/** The reader's own line on an entry. It is kept when they leave the field, and an empty one goes away. */
export function EntryNote({ entryId, actions }: EntryNoteProps) {
  const { t } = useTranslation(['translate', 'notebook']);
  const store = useStore();
  const attempt = useAttempt();
  const fieldId = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const found = useLive(
    useCallback(() => noteOnLookup(store, entryId), [store, entryId]),
    null,
  );
  const saved = found?.text ?? '';

  const { left, canSave } = noteLength({ note: draft?.text ?? '', initial: draft?.found?.text ?? '' });

  const save = async (): Promise<void> => {
    // The field stays open with the whole text, and the line under it says how much is too much.
    if (draft === null || !canSave) return;
    const text = draft.text.trim();
    setDraft(null);
    if (text === (draft.found?.text ?? '')) return;
    await writeEntryNote(store, { entryId, found: draft.found, text });
    if (text !== '') toast.success(t('noteSaved'));
  };

  const pencil = (
    // A text that is too long keeps the field open, and the pencil must not write over it.
    <IconButton
      aria-label={t(saved === '' ? 'addNote' : 'notebook:editNote')}
      onClick={() => setDraft((open) => open ?? { text: saved, found })}
    >
      <Pencil className="size-4.5" aria-hidden="true" />
    </IconButton>
  );
  return (
    <>
      {draft === null && saved !== '' && (
        <div className="flex items-start gap-1">
          <p className="mt-2.5 min-w-0 flex-1 text-sm whitespace-pre-wrap wrap-anywhere">
            <span className="text-muted-foreground">{t('yourNote')}:</span> {saved}
          </p>
          {actions === undefined && pencil}
        </div>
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
            value={draft.text}
            aria-describedby={left === null ? undefined : `${fieldId}-left`}
            aria-invalid={!canSave}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            onBlur={() => attempt('save-note', save)}
          />
          <NoteLeft id={`${fieldId}-left`} left={left} />
        </div>
      )}
      {actions !== undefined && (
        <div className="mt-1 -ml-3 flex flex-wrap items-center">
          {actions.before}
          {pencil}
          {actions.after}
        </div>
      )}
    </>
  );
}
