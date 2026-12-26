/** The rule on the learner's own words, from the table of forms. Nothing is generated. */
import { plain, type Lang, type Marked } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';
import type { Unit } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import type { ShownGloss } from '../learner/learner-setup';

/** What happens to the end of the word, when the ending is not simply added. */
export type StemChange = { kind: 'letter'; from: string; to: string } | { kind: 'inside' };

export interface OwnWordRow {
  id: string;
  lemma: string;
  form: Marked;
  gloss: ShownGloss | null;
  change: StemChange | null;
}

const MAX_ROWS = 6;

export function stemChange(lemma: string, form: Marked): StemChange | null {
  const whole = plain(form);
  if (whole.startsWith(lemma)) return null;
  const last = lemma.length - 1;
  const [from, to] = [lemma[last], whole[last]];
  const isLastLetter = whole.startsWith(lemma.slice(0, last)) && from !== undefined && to !== undefined;
  return isLastLetter ? { kind: 'letter', from, to } : { kind: 'inside' };
}

export interface OwnWordsInput {
  unit: Unit;
  rows: readonly LearnerItem[];
  content: Pick<LanguageContent, 'lang' | 'wordOf'>;
}

function glossOf({ gloss, glossLang }: LearnerItem): ShownGloss | null {
  return gloss === '' ? null : { text: gloss, lang: glossLang };
}

function rowOf(
  item: LearnerItem,
  { slots, content }: { slots: readonly string[]; content: OwnWordsInput['content'] },
): OwnWordRow | null {
  const word = content.wordOf(item.lemma);
  const forms = new Map(Object.entries(word?.forms ?? {}));
  const form = slots.flatMap((slot) => forms.get(slot) ?? [])[0];
  if (word === null || form === undefined || plain(form) === word.lemma) return null;
  return { id: item.id, lemma: word.lemma, form, gloss: glossOf(item), change: stemChange(word.lemma, form) };
}

/** The newest words first. Empty when the rule is not about a form, or no word of the learner has one. */
export function ownWordRows({ unit, rows, content }: OwnWordsInput): OwnWordRow[] {
  const slots = unit.triggers?.slots ?? [];
  const lang: Lang = content.lang;
  const newest = rows.filter((row) => row.lang === lang).toSorted((a, b) => b.lastLookupAt - a.lastLookupAt);
  const found = newest.flatMap((row) => rowOf(row, { slots, content }) ?? []);
  return [...new Map(found.toReversed().map((row) => [row.lemma, row])).values()].toReversed().slice(0, MAX_ROWS);
}
