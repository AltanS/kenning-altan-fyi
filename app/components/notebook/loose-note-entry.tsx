import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { LooseNote } from './loose-notes';
import { noteDay } from './notes-model';

/** A note of the reader with no place of its own. It is short, so the whole text stands in the list. */
export function LooseNoteEntry({ note, onDelete }: { note: LooseNote; onDelete: () => void }) {
  const { t, i18n } = useTranslation('notebook');
  const label = note.word === null ? t('note') : t('noteFor', { word: note.word });
  return (
    <div className="flex min-h-14 items-start gap-2 py-3">
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap wrap-anywhere">{note.text}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {label}, {noteDay(note.at, i18n.language)}
        </p>
        {note.isKept && <p className="text-xs text-muted-foreground">{t('noteKept')}</p>}
      </div>
      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t('deleteNote')} onClick={onDelete}>
        <Trash2 aria-hidden="true" />
      </Button>
    </div>
  );
}
