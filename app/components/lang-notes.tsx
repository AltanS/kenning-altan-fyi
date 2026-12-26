/** What only one language does with a word, "In Turkish mostly an ending: doktorum". On the page and on the practice card. */
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { LangNote } from '#app/lib/dictionary/contracts';

export function LangNotes({ notes }: { notes: readonly LangNote[] | undefined }) {
  return notes?.map(({ lang, text }) => (
    <span key={lang} className="block text-sm text-muted-foreground">
      <ExplainText text={text} lang={lang} />
    </span>
  ));
}
