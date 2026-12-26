import { Pencil } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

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

  const save = async (): Promise<void> => {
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
            // The reader just asked for this field, so it takes the focus.
            ref={(field) => field?.focus()}
            rows={2}
            className="mt-1"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => attempt('save-note', save)}
          />
        </div>
      )}
      <div className="mt-1 -ml-3 flex flex-wrap items-center">
        {before}
        <IconButton aria-label={t('addNote')} onClick={() => setDraft(saved)}>
          <Pencil className="size-4.5" aria-hidden="true" />
        </IconButton>
        {after}
      </div>
    </>
  );
}
