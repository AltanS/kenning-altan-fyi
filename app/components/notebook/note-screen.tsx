import { ArrowLeft } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { ExplanationBody } from '#app/components/explanation-body';
import { Link } from '#app/components/link';
import { HINT_BOX } from '#app/components/model/hint-box';
import { QuietButton } from '#app/components/model/quiet-button';
import { RoomSections } from '#app/components/rooms/room-sections';
import type { Stored } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EmptyPage } from './empty-page';
import { deleteDocument } from './delete-document';
import { ModelSign, NoteKind } from './note-kind';
import { isFromBeforeTheUpdate, isNoteDocument, noteHead, parseNoteBody, type NoteDocumentRow } from './notes-model';
import { SentenceNotesView } from './sentence-notes-view';
import { TutorNoteView } from './tutor-note-view';
import { runUndoable } from './undo-toast';

/** A kept document, read only. */
function NoteDocument({ doc }: { doc: NoteDocumentRow }) {
  const { t } = useTranslation('notebook');
  const body = parseNoteBody(doc);
  if (body.kind === 'explanation') {
    return (
      <div className={HINT_BOX}>
        <div className="max-w-[65ch]">
          <ExplanationBody answer={body.answer} from={doc.from ?? 'en'} to={doc.to ?? 'en'} variant="page" />
        </div>
      </div>
    );
  }
  if (body.kind === 'sentence-notes') return <SentenceNotesView notes={body.notes} />;
  if (body.kind === 'tutor-note') return <TutorNoteView note={body.note} explain={doc.to ?? 'en'} />;
  if (body.kind === 'unanswered') return <p>{t('noAnswer')}</p>;
  if (body.kind === 'unreadable') return <p>{t('noteUnreadable')}</p>;
  // An old room has no dictionary behind it any more, so no term links anywhere.
  return (
    <RoomSections
      roomId={doc.id}
      content={body.content}
      languages={{ termLanguage: doc.from ?? 'en', glossLanguage: doc.to ?? 'en' }}
      linkableTermIds={[]}
    />
  );
}

/** What a model wrote can be asked for again. The answers from before the update cannot, so they have no such button. */
function canDelete({ kind }: NoteDocumentRow): boolean {
  return kind === 'tutor-note' || kind === 'sentence-notes';
}

function NoteTitle({ doc }: { doc: NoteDocumentRow }) {
  const head = noteHead(doc);
  // A sentence note shows its sentence right below, and a suggestion its line, in the face of the learned language.
  const isShownBelow = doc.kind === 'sentence-notes' || head.kindKey === 'tutor:page.kindBetter';
  return (
    <header>
      <p className="mb-1 flex items-start gap-1.5 text-xs text-muted-foreground">
        <ModelSign />
        <span className="min-w-0 self-center wrap-anywhere">
          <NoteKind head={head} at={doc.at} />
        </span>
      </p>
      {head.title !== '' && (
        <h2 lang={head.titleLang ?? undefined} className={isShownBelow ? 'sr-only' : 'text-xl leading-snug font-semibold tracking-tight wrap-anywhere'}>
          {head.title}
        </h2>
      )}
    </header>
  );
}

export function NoteScreen({ id }: { id: string }) {
  const { t } = useTranslation('notebook');
  const store = useStore();
  const navigate = useNavigate();
  // `undefined` while it loads, `null` when there is no such note.
  const doc = useLive<Stored<NoteDocumentRow> | null | undefined>(
    useCallback(async () => {
      const found = await store.rows.documents.get(id);
      return found !== null && isNoteDocument(found) ? found : null;
    }, [store, id]),
    undefined,
  );

  async function remove(seen: Stored<NoteDocumentRow>): Promise<void> {
    // First away from the page, so that it does not say "This note is not here" for a moment.
    await navigate('/notes', { replace: true });
    await runUndoable(() => deleteDocument({ store, doc: seen }), { done: t('noteDeleted'), undoLabel: t('undo'), failed: t('writeFailed') });
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <Link to="/notes" className="inline-flex min-h-11 items-center gap-2 self-start text-sm underline underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('backToNotes')}
      </Link>
      {doc === null && <EmptyPage title={t('noteMissingTitle')} body={t('noteMissingBody')} />}
      {doc !== null && doc !== undefined && (
        <article className="flex w-full flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <NoteTitle doc={doc} />
          <NoteDocument doc={doc} />
          {isFromBeforeTheUpdate(doc.id) && <p className="text-xs text-muted-foreground">{t('olderAnswer')}</p>}
          {canDelete(doc) && (
            <div className="border-t pt-1">
              <QuietButton onClick={() => void remove(doc)}>{t('deleteNote')}</QuietButton>
            </div>
          )}
        </article>
      )}
    </div>
  );
}
