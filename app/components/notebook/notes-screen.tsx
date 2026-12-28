import { ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EmptyPage } from './empty-page';
import { NotebookViews } from './notebook-views';
import { ModelSign, NoteKind } from './note-kind';
import { isNoteDocument, noteHead, type NoteDocumentRow } from './notes-model';
import { runUndoable } from './undo-toast';
import { WrittenNoteEntry } from './written-note-entry';
import { deleteNote, writtenNotes, type WrittenNote } from './written-notes';

function DocumentEntry({ doc }: { doc: NoteDocumentRow }) {
  const { t } = useTranslation('notebook');
  const head = noteHead(doc);
  return (
    <Link
      to={`/notes/${encodeURIComponent(doc.id)}`}
      className="group -mx-4 flex min-h-14 items-center gap-4 rounded-xl px-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="min-w-0 flex-1">
        <span lang={head.titleLang ?? undefined} className="block font-semibold wrap-anywhere group-hover:underline group-hover:underline-offset-4">
          {head.title === '' ? t('noteUnreadable') : head.title}
        </span>
        <span className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
          <ModelSign />
          <span className="min-w-0 wrap-anywhere">
            <NoteKind head={head} at={doc.at} />
          </span>
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

export function NotesScreen() {
  const { t } = useTranslation('notebook');
  const store = useStore();
  const entries = useLive(
    useCallback(async () => {
      const documents = (await store.rows.documents.list()).filter((doc) => isNoteDocument(doc)).map((doc) => ({ id: `d:${doc.id}`, at: doc.at, doc, note: null }));
      const notes = (await writtenNotes(store)).map((note) => ({ id: `n:${note.id}`, at: note.at, doc: null, note }));
      return [...documents, ...notes].toSorted((a, b) => b.at - a.at);
    }, [store]),
    null,
  );
  const remove = (note: WrittenNote) =>
    void runUndoable(() => deleteNote({ store, note }), { done: t('noteDeleted'), undoLabel: t('undo'), failed: t('writeFailed') });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <NotebookViews current="notes" />
      {entries !== null && entries.length === 0 && <EmptyPage title={t('notesEmptyTitle')} body={t('notesEmptyBody')} />}
      {entries !== null && entries.length > 0 && (
        <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          {entries.map(({ id, doc, note }) => (
            <li key={id} className="min-w-0 rounded-xl border bg-card px-4 shadow-xs hover:border-border-strong">
              {doc !== null && <DocumentEntry doc={doc} />}
              {note !== null && <WrittenNoteEntry note={note} onDelete={() => remove(note)} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
