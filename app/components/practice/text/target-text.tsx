/** Text in the learned language. It always carries its `lang`, so a screen reader says it in the right voice. */
import type { ReactNode } from 'react';

import { markedParts, type Lang, type Marked, type MarkedPart } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { placeParts } from './parts';

export function Target({ lang, className, children }: { lang: Lang; className?: string; children: ReactNode }) {
  return (
    <span lang={lang} className={cn('font-mono', className)}>
      {children}
    </span>
  );
}

/** The part to look at. The dotted line says it to who does not see the blue. */
const INK = 'font-bold text-target underline decoration-dotted decoration-2 underline-offset-4';

export function InkedParts({ parts }: { parts: readonly MarkedPart[] }) {
  return placeParts(parts).map(({ at, part }) =>
    part.inked ?
      <b key={at} className={INK}>
        {part.text}
      </b>
    : part.text,
  );
}

/** "okul|a|" with the ending in ink. */
export function InkedText({ text }: { text: Marked }) {
  return <InkedParts parts={markedParts(text)} />;
}

/** The answer, with the words that differ from what the learner wrote in ink. */
export function DiffText({ parts }: { parts: readonly { text: string; isChanged: boolean }[] }) {
  return placeParts(parts).map(({ at, part }) => (
    <span key={at}>
      {at > 0 && ' '}
      {part.isChanged ?
        <b className={INK}>{part.text}</b>
      : part.text}
    </span>
  ));
}

/** A solved sentence: quiet text around the answer in the mono face. */
export function AnswerLine({ parts, lang }: { parts: readonly MarkedPart[]; lang: Lang }) {
  return (
    <span lang={lang}>
      {placeParts(parts).map(({ at, part }) =>
        part.inked ?
          <b key={at} className="font-mono font-semibold">
            {part.text}
          </b>
        : part.text,
      )}
    </span>
  );
}
