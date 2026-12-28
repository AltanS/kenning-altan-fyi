/** One question and its answer, written into the page. No bubble, no box, and nothing moves while a model writes. */
import { Check, PencilLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import { plain, type Lang } from '#app/lib/lang';
import { ModelLine, type ModelWho } from './model-line';
import { QuietButton } from './quiet-button';

export interface ModelAnswerProps {
  /** The learned language: the words in braces are of it. */
  lang: Lang;
  /** Left out where the screen has asked by a button of its own. */
  question?: string;
  sentences: readonly string[];
  who: ModelWho;
  info: InfoLine;
  /** Above the mark, below the text. */
  children?: ReactNode;
  /** Below the mark: what the model did not write. */
  sources?: ReactNode;
  /** The row of links: WritingLinks, DoneLinks or KeptLinks. */
  links: ReactNode;
  isWriting?: boolean;
}

export function Question({ children }: { children: ReactNode }) {
  return <p className="max-w-[60ch] font-semibold wrap-anywhere">{children}</p>;
}

/** It says that more is coming, and it does not move: the eye is on the sentences above it. */
export function StillWriting({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-sm text-muted-foreground">
      <PencilLine className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** Sentences of the tutor with the words of the learned language in bold. */
export function TutorText({ sentences, lang }: { sentences: readonly string[]; lang: Lang }) {
  return (
    <div className="grid max-w-[60ch] gap-2.5 leading-relaxed">
      {sentences.map((sentence) => (
        <p key={sentence} className="wrap-anywhere">
          <ExplainText text={plain(sentence)} lang={lang} />
        </p>
      ))}
    </div>
  );
}

export function ModelAnswer(props: ModelAnswerProps) {
  const { lang, question, sentences, who, info, children, sources, links, isWriting = false } = props;
  const { t } = useTranslation('tutor');
  return (
    <div>
      {question !== undefined && <Question>{question}</Question>}
      {/* A screen reader hears each sentence once, when it is there. */}
      <div aria-live="polite" className={question === undefined ? undefined : 'mt-2'}>
        <TutorText sentences={sentences} lang={lang} />
        {isWriting && (
          <p className="mt-3">
            <StillWriting>{t('ask.writing')}</StillWriting>
          </p>
        )}
      </div>
      {children}
      <ModelLine who={who} info={info} />
      {sources}
      <div className="mt-1 flex flex-wrap items-center gap-x-5">{links}</div>
    </div>
  );
}

export function WritingLinks({ onStop }: { onStop: () => void }) {
  const { t } = useTranslation('tutor');
  return <QuietButton onClick={onStop}>{t('ask.stop')}</QuietButton>;
}

export interface DoneLinksProps {
  onKeep: () => void;
  /** "Not right": the answer goes off the page. */
  onDrop: () => void;
  /** Left out where there is no field for a next question. */
  onMore?: () => void;
}

export function DoneLinks({ onKeep, onDrop, onMore }: DoneLinksProps) {
  const { t } = useTranslation('tutor');
  return (
    <>
      <QuietButton onClick={onKeep}>{t('ask.keep')}</QuietButton>
      <QuietButton onClick={onDrop}>{t('ask.notRight')}</QuietButton>
      {onMore !== undefined && <QuietButton onClick={onMore}>{t('ask.more')}</QuietButton>}
    </>
  );
}

export function KeptLinks({ noteId, onMore }: { noteId: string; onMore?: () => void }) {
  const { t } = useTranslation('tutor');
  return (
    <>
      <output className="flex min-h-11 items-center gap-1.5 text-sm">
        <Check className="size-4 text-success" aria-hidden="true" />
        {t('ask.kept')}
      </output>
      <Link
        to={`/notes/${encodeURIComponent(noteId)}`}
        className="inline-flex min-h-11 items-center text-sm text-brand-ink underline underline-offset-4 hover:no-underline"
      >
        {t('ask.open')}
      </Link>
      {onMore !== undefined && <QuietButton onClick={onMore}>{t('ask.more')}</QuietButton>}
    </>
  );
}
