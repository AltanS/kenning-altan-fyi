import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { HINT_BOX } from '#app/components/model/hint-box';
import type { MarkedNotesBody } from '#app/components/model/sentence-notes-run';
import { NoteMark } from './tutor-note-view';

/** A sentence note the reader kept. The model wrote the notes, so it says so. */
export function SentenceNotesView({ notes }: { notes: MarkedNotesBody }) {
  const { t } = useTranslation('notebook');
  const parts = notes.notes.filter((note) => note.kind === 'part');
  const examples = notes.notes.filter((note) => note.kind === 'example');

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <p lang={notes.lang} className="font-mono text-lg whitespace-pre-line text-target wrap-anywhere">
          {notes.sentence}
        </p>
        <p lang={notes.translationLang} className="whitespace-pre-line text-muted-foreground">
          {notes.translation}
        </p>
      </div>
      {parts.length > 0 && (
        <section className={HINT_BOX}>
          <h3 className="pb-2 text-sm font-semibold">{t('parts')}</h3>
          <ul className="divide-y divide-hint-border border-t border-hint-border">
            {parts.map((note) => (
              <li key={`${note.words.join(' ')}:${note.text}`} className="py-3 last:pb-0">
                <p lang={notes.lang} className="font-mono text-lg font-semibold text-target wrap-anywhere">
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
        <section className={HINT_BOX}>
          <h3 className="pb-2 text-sm font-semibold">{t('examples')}</h3>
          <ul className="divide-y divide-hint-border border-t border-hint-border">
            {examples.map((note) => (
              <li key={`${note.words.join(' ')}:${note.text}`} className="py-3 last:pb-0">
                <p lang={notes.lang} className="font-mono font-semibold text-target wrap-anywhere">
                  {note.words.join(' ')}
                </p>
                <p lang={notes.lang} className="font-mono text-target wrap-anywhere">
                  {note.text}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {notes.mark === undefined && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground lg:col-span-2">
          <Cpu className="size-4 shrink-0" aria-hidden="true" />
          {t('writtenOnDevice')}
        </p>
      )}
      {notes.mark !== undefined && (
        <div className="lg:col-span-2">
          <NoteMark mark={notes.mark} move="sentence-parts" group="answers" lang={notes.lang} />
        </div>
      )}
    </div>
  );
}
