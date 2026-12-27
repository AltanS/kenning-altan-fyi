import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { MarkedNotesBody } from '#app/components/model/sentence-notes-run';
import { NoteMark } from './tutor-note-view';

/** A sentence note the reader kept. The model wrote the notes, so it says so. */
export function SentenceNotesView({ notes }: { notes: MarkedNotesBody }) {
  const { t } = useTranslation('notebook');
  const parts = notes.notes.filter((note) => note.kind === 'part');
  const examples = notes.notes.filter((note) => note.kind === 'example');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p lang={notes.lang} className="font-mono text-lg whitespace-pre-line wrap-anywhere">
          {notes.sentence}
        </p>
        <p lang={notes.translationLang} className="whitespace-pre-line text-muted-foreground">
          {notes.translation}
        </p>
      </div>
      {parts.length > 0 && (
        <section>
          <h3 className="pb-2 text-sm font-semibold">{t('parts')}</h3>
          <ul className="border-t">
            {parts.map((note) => (
              <li key={`${note.words.join(' ')}:${note.text}`} className="border-b py-3">
                <p lang={notes.lang} className="font-mono text-lg font-semibold wrap-anywhere">
                  {note.words.join(' ')}
                </p>
                <p lang={notes.translationLang} className="text-muted-foreground">
                  {note.text}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {examples.length > 0 && (
        <section>
          <h3 className="pb-2 text-sm font-semibold">{t('examples')}</h3>
          <ul className="border-t">
            {examples.map((note) => (
              <li key={`${note.words.join(' ')}:${note.text}`} className="border-b py-3">
                <p lang={notes.lang} className="font-mono font-semibold wrap-anywhere">
                  {note.words.join(' ')}
                </p>
                <p lang={notes.lang} className="font-mono wrap-anywhere">
                  {note.text}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {notes.mark === undefined && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Cpu className="size-4 shrink-0" aria-hidden="true" />
          {t('writtenOnDevice')}
        </p>
      )}
      {notes.mark !== undefined && (
        <div>
          <NoteMark mark={notes.mark} move="sentence-parts" group="answers" lang={notes.lang} />
        </div>
      )}
    </div>
  );
}
