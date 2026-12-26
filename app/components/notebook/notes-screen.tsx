import { ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EmptyPage } from './empty-page';
import { NotebookViews } from './notebook-views';
import { NOTE_KIND_KEYS, noteDay, titleLang } from './notes-model';

export function NotesScreen() {
  const { t, i18n } = useTranslation('notebook');
  const store = useStore();
  const documents = useLive(
    useCallback(async () => (await store.rows.documents.list()).toSorted((a, b) => b.at - a.at), [store]),
    null,
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <NotebookViews current="notes" />
      {documents !== null && documents.length === 0 && <EmptyPage title={t('notesEmptyTitle')} body={t('notesEmptyBody')} />}
      {documents !== null && documents.length > 0 && (
        <ul className="mt-2 border-t">
          {documents.map((doc) => (
            <li key={doc.id} className="border-b">
              <Link
                to={`/notes/${encodeURIComponent(doc.id)}`}
                className="group flex min-h-14 items-center gap-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <span className="min-w-0 flex-1">
                  <span lang={titleLang(doc)} className="block font-semibold wrap-anywhere group-hover:underline group-hover:underline-offset-4">
                    {doc.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t(NOTE_KIND_KEYS[doc.kind])}, {noteDay(doc.at, i18n.language)}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
