import { useTranslation } from 'react-i18next';

import type { SentenceNote } from '#app/lib/ai/contracts';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { ModelMark } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { HINT_BOX } from './hint-box';
import { DoneLinks, KeptLinks, StillWriting } from './model-answer';
import { ModelLine } from './model-line';
import type { Examples } from './sentence-notes-run';

export interface NotesBoxProps {
  lang: Lang;
  translationLang: Lang;
  /** null until the first part is there. */
  by: { mark: ModelMark; info: InfoLine } | null;
  /** The parts that have appeared so far. */
  parts: SentenceNote[];
  examples: Examples | null;
  /** The model is still at work. */
  isWriting: boolean;
  noteId: string | null;
  onKeep: () => void;
  onDrop: () => void;
}

export function NotesBox(props: NotesBoxProps) {
  const { lang, translationLang, by, parts, examples, isWriting, noteId, onKeep, onDrop } = props;
  const { t } = useTranslation('explain');
  return (
    <section className={cn(HINT_BOX, '@container')}>
      <h3 className="text-base font-semibold">{t('heading')}</h3>
      {parts.length > 0 && (
        <ol aria-label={t('parts')} className="mt-2 divide-y divide-hint-border/60">
          {parts.map((note) => (
            <li
              key={note.words.join(' ') + note.text}
              className="py-3 @2xl:grid @2xl:grid-cols-[minmax(0,16rem)_1fr] @2xl:gap-6"
            >
              <p lang={lang} className="font-mono text-lg font-semibold wrap-anywhere text-target">
                {note.words.join(' ')}
              </p>
              <p lang={translationLang} className="mt-1 max-w-[60ch] leading-relaxed wrap-anywhere @2xl:mt-0">
                {note.text}
              </p>
            </li>
          ))}
        </ol>
      )}
      {examples !== null && (
        <div className="mt-3">
          <h4 className="text-sm font-semibold">{t('examples', { phrase: examples.phrase })}</h4>
          <ul className="divide-y divide-hint-border/60">
            {examples.sentences.map((sentence) => (
              <li key={sentence} lang={lang} className="py-3 font-mono font-semibold wrap-anywhere text-target">
                {sentence}
              </li>
            ))}
          </ul>
        </div>
      )}
      {isWriting && (
        <output className="mt-3 mb-3 block">
          <StillWriting>{t('writing')}</StillWriting>
        </output>
      )}
      {by !== null && <ModelLine who={by.mark} info={by.info} />}
      {!isWriting && (
        <div className="mt-1 flex flex-wrap items-center gap-x-5">
          {noteId === null ?
            <DoneLinks onKeep={onKeep} onDrop={onDrop} />
          : <KeptLinks noteId={noteId} />}
        </div>
      )}
    </section>
  );
}
