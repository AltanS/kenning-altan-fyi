/** Text of a rule card or a miss: plain sentences with {words of the learned language} in braces. */
import type { Lang } from '#app/lib/lang';
import { placeParts } from './parts';

const CITED = /\{([^{}]+)\}/u;
const ENDING = /(?<![\p{L}\d])-(?=\p{L})/gu;

/** A browser may end a line after any hyphen. The word joiner keeps "-ler" in one piece, and nobody sees it. */
const keepEndings = (text: string): string => text.replace(ENDING, '-\u2060');

export function ExplainText({ text, lang }: { text: string; lang: Lang }) {
  // Splitting at a pattern with one group gives plain and cited parts in turn.
  const parts = keepEndings(text)
    .split(CITED)
    .map((piece, index) => ({ text: piece, isCited: index % 2 === 1 }));
  return placeParts(parts).map(({ at, part }) =>
    part.isCited ?
      <b key={at} lang={lang} className="font-semibold">
        {part.text}
      </b>
    : part.text,
  );
}

export function ExplainParagraphs({ text, lang }: { text: string; lang: Lang }) {
  return text.split(/\n{2,}/u).map((paragraph) => (
    <p key={paragraph}>
      <ExplainText text={paragraph} lang={lang} />
    </p>
  ));
}
