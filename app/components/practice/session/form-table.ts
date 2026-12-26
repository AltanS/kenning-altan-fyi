/** The forms of the word behind a form exercise, from the word list. */
import { plain, type Marked } from '#app/lib/lang';
import type { ListWord } from '../content/language-content';

export interface FormRow {
  /** null for the dictionary form itself. */
  slot: string | null;
  form: Marked;
  /** The form the exercise asked for. */
  isAsked: boolean;
}

const MAX_ROWS = 8;
const CASES: ReadonlySet<string> = new Set(['acc', 'dat', 'loc', 'abl', 'gen']);
/** The order of a grammar table. A pack keeps its forms by the letters of their slots. */
const ORDER: readonly string[] = [
  'acc dat loc abl gen',
  'i you he she it we they',
  'ich du er wir ihr sie',
  'yo tu el nosotros vosotros ellos',
  '1sg 2sg 3sg 1pl 2pl 3pl',
].flatMap((row) => row.split(' '));

function placeOf(slot: string): number {
  const parts = slot.split('.');
  return ORDER.findIndex((part) => parts.includes(part));
}

/** Forms that one looks up together: the cases of a noun, or the persons of one tense. */
function isSameTable(a: string, b: string): boolean {
  const [headA = '', ...restA] = a.split('.');
  const [headB = '', ...restB] = b.split('.');
  if (CASES.has(headA)) return CASES.has(headB) && restA.join('.') === restB.join('.');
  return restA.length > 0 && headA === headB && restA.length === restB.length;
}

/** Empty when the word is not in the list or has no other form to compare with. */
export function formTable({
  word,
  slot,
  answer,
}: {
  word: ListWord | null;
  slot: string | null;
  answer: string;
}): FormRow[] {
  if (word === null) return [];
  const forms = Object.entries(word.forms);
  const asked = slot ?? forms.find(([, form]) => plain(form) === answer)?.[0];
  if (asked === undefined) return [];
  const rows = forms
    .filter(([other]) => isSameTable(asked, other))
    .toSorted(([a], [b]) => placeOf(a) - placeOf(b))
    .map(([other, form]): FormRow => ({ slot: other, form, isAsked: other === asked }));
  if (rows.length < 2 || !rows.some((row) => row.isAsked)) return [];
  return [{ slot: null, form: word.lemma, isAsked: false }, ...rows].slice(0, MAX_ROWS);
}
