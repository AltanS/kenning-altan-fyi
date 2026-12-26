import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { SentenceNote } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { MarkedModel } from './model-mark';
import { QuietButton } from './quiet-button';
import type { Examples } from './sentence-notes-run';

export function ExplainButton({ onExplain }: { onExplain: () => void }) {
  const { t } = useTranslation('explain');
  return (
    <Button type="button" variant="outline" className="min-h-11" onClick={onExplain}>
      <Cpu aria-hidden="true" />
      {t('action')}
    </Button>
  );
}

export type NotesFailure = 'refused' | 'stopped' | 'other-tab';

export function NotesProblem({ failure, onRetry }: { failure: NotesFailure; onRetry: () => void }) {
  const { t } = useTranslation('explain');
  if (failure === 'refused') return <p className="border-t pt-4 text-sm text-muted-foreground">{t('noNotes')}</p>;
  return (
    <div className="border-t pt-4">
      <output className="block text-sm text-muted-foreground">
        {failure === 'stopped' ? t('stopped') : t('otherTab')}
      </output>
      <QuietButton onClick={onRetry}>{t('tryAgain')}</QuietButton>
    </div>
  );
}

export interface NotesBoxProps {
  lang: Lang;
  translationLang: Lang;
  unread: boolean;
  /** The parts that have appeared so far. */
  parts: SentenceNote[];
  examples: Examples | null;
  /** The model is still at work. */
  isWriting: boolean;
  isKept: boolean;
  onKeep: () => void;
  onHide: () => void;
}

export function NotesBox(props: NotesBoxProps) {
  const { lang, translationLang, unread, parts, examples, isWriting, isKept, onKeep, onHide } = props;
  const { t } = useTranslation('explain');
  return (
    <section className="border-t pt-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{t('heading')}</h3>
        <MarkedModel unread={unread} />
      </header>
      {isWriting && <output className="block mt-2 text-sm text-muted-foreground">{t('writing')}</output>}
      {parts.length > 0 && (
        <ol aria-label={t('parts')} className="mt-2 divide-y">
          {parts.map((note) => (
            <li key={note.words.join(' ') + note.text} className="py-3">
              <p lang={lang} className="font-mono text-lg font-semibold">
                {note.words.join(' ')}
              </p>
              <p lang={translationLang} className="mt-1">
                {note.text}
              </p>
            </li>
          ))}
        </ol>
      )}
      {examples !== null && (
        <div className="mt-3">
          <h4 className="text-sm font-semibold">{t('examples', { phrase: examples.phrase })}</h4>
          <ul className="divide-y">
            {examples.sentences.map((sentence) => (
              <li key={sentence} lang={lang} className="py-3 font-mono">
                {sentence}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!isWriting && (
        <div className="mt-2">
          <p className="text-xs text-muted-foreground">{t('foot')}</p>
          <div className="flex flex-wrap items-center gap-x-5">
            {isKept && <output className="flex min-h-11 items-center text-sm">{t('kept')}</output>}
            {!isKept && <QuietButton onClick={onKeep}>{t('keep')}</QuietButton>}
            <QuietButton onClick={onHide}>{t('hide')}</QuietButton>
          </div>
        </div>
      )}
    </section>
  );
}
