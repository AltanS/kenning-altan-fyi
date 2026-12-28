/** What only one language does with a word, "In Turkish mostly an ending: doktorum". On the page and on the practice card. */
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { LangNote } from '#app/lib/dictionary/contracts';

export function LangNotes({ notes }: { notes: readonly LangNote[] | undefined }) {
  return notes?.map(({ lang, text }) => (
    // Dots and violet, as every other line that explains a rule.
    <span
      key={lang}
      className="mt-1.5 block w-fit max-w-full rounded-lg border border-dotted border-hint-border bg-hint-subtle px-2.5 py-1 text-sm"
    >
      <ExplainText text={text} lang={lang} />
    </span>
  ));
}
