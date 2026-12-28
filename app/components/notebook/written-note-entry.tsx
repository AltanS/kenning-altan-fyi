import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { noteDay } from './notes-model';
import type { WrittenNote } from './written-notes';

/** A note of the reader and the way to its word. It is short, so the whole text stands in the list. */
export function WrittenNoteEntry({ note, onDelete }: { note: WrittenNote; onDelete: () => void }) {
  const { t, i18n } = useTranslation('notebook');
  const label = note.word === null ? t('note') : t('noteFor', { word: note.word });
  const day = noteDay(note.at, i18n.language);
  return (
    <div className="flex min-h-14 items-start gap-2 py-3">
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap wrap-anywhere">{note.text}</p>
        {note.place === null ? (
          <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">
            {label}, {day}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            <Link to={note.place} className="inline-block py-3.5 wrap-anywhere underline underline-offset-4 hover:no-underline">
              {label}
            </Link>
            , {day}
          </p>
        )}
        {note.isKept && <p className="text-xs text-muted-foreground">{t('noteKept')}</p>}
      </div>
      <Button type="button" variant="ghost" size="icon" className="-mt-2.5 -mr-3.5 size-11 shrink-0 text-muted-foreground hover:text-foreground" aria-label={t('deleteNote')} onClick={onDelete}>
        <Trash2 aria-hidden="true" />
      </Button>
    </div>
  );
}
