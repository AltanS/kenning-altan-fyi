import { ArrowLeft } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { ExplanationBody } from '#app/components/explanation-body';
import { Link } from '#app/components/link';
import { RoomSections } from '#app/components/rooms/room-sections';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EmptyPage } from './empty-page';
import { isFromBeforeTheUpdate, isNoteDocument, NOTE_KIND_KEYS, noteDay, parseNoteBody, titleLang, type NoteDocumentRow } from './notes-model';
import { SentenceNotesView } from './sentence-notes-view';

/** A kept document, read only. */
function NoteDocument({ doc }: { doc: NoteDocumentRow }) {
  const { t } = useTranslation('notebook');
  const body = parseNoteBody(doc);
  if (body.kind === 'explanation') return <ExplanationBody answer={body.answer} from={doc.from ?? 'en'} to={doc.to ?? 'en'} variant="page" />;
  if (body.kind === 'sentence-notes') return <SentenceNotesView notes={body.notes} />;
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

export function NoteScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation('notebook');
  const store = useStore();
  // `undefined` while it loads, `null` when there is no such note.
  const doc = useLive<NoteDocumentRow | null | undefined>(
    useCallback(async () => {
      const found = await store.rows.documents.get(id);
      return found !== null && isNoteDocument(found) ? found : null;
    }, [store, id]),
    undefined,
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link to="/notes" className="inline-flex min-h-11 items-center gap-2 self-start text-sm underline underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('backToNotes')}
      </Link>
      {doc === null && <EmptyPage title={t('noteMissingTitle')} body={t('noteMissingBody')} />}
      {doc !== null && doc !== undefined && (
        <article className="flex flex-col gap-4">
          <header>
            <p className="text-xs text-muted-foreground">
              {t(NOTE_KIND_KEYS[doc.kind])}, {noteDay(doc.at, i18n.language)}
            </p>
            {/* A sentence note shows its sentence right below, in the face of the learned language. */}
            <h2 lang={titleLang(doc)} className={doc.kind === 'sentence-notes' ? 'sr-only' : 'font-display text-xl font-semibold tracking-tight wrap-anywhere'}>
              {doc.title}
            </h2>
          </header>
          <NoteDocument doc={doc} />
          {isFromBeforeTheUpdate(doc.id) && <p className="text-xs text-muted-foreground">{t('olderAnswer')}</p>}
        </article>
      )}
    </div>
  );
}
