/**
 * Words that are correct Turkish and that Zemberek 0.22.0 does not know as the word list means them. A model
 * chose them, each with its reason. No fluent Turkish speaker has checked the list. Their forms follow the
 * regular rules, so the check compares them with what scripts/lexicon/turkish.ts builds, and a typo is still
 * found. A word that Zemberek learns makes the check red, so the list cannot go stale.
 */
export interface AcceptedWord {
  /** Concept id in the word list. */
  id: string;
  /** The Turkish lemma that was accepted. Another lemma under the same id is not accepted. */
  lemma: string;
  reason: string;
}

const CAUSATIVE = 'a causative that Zemberek has no dictionary entry for, forms like any regular verb';

/** A form in running text (a phrase, a sentence) that Zemberek does not read at all. */
export interface AcceptedForm {
  /** As Turkish writes it in lower case. */
  form: string;
  reason: string;
}

export const ACCEPTED_FORMS: readonly AcceptedForm[] = [
  { form: 'sıcakladım', reason: 'everyday "I got hot" from sıcaklamak, which Zemberek has no dictionary entry for' },
  { form: 'ebilmek', reason: 'the ending -ebilmek, the lemma of "can". Zemberek reads it only on a verb' },
];

export const ACCEPTED_WORDS: readonly AcceptedWord[] = [
  { id: 'book.verb', lemma: 'ayırtmak', reason: CAUSATIVE },
  {
    id: 'brush-teeth',
    lemma: 'dişlerini fırçalamak',
    reason: 'the teeth go with the person (dişlerimi fırçalıyorum), and the check wants the first word of the lemma unchanged',
  },
  { id: 'exchange.goods', lemma: 'değiştirmek', reason: CAUSATIVE },
  { id: 'hug.verb', lemma: 'sarılmak', reason: 'a reflexive that Zemberek has no dictionary entry for, forms like any regular verb' },
  { id: 'introduce', lemma: 'tanıştırmak', reason: CAUSATIVE },
  { id: 'patient.person', lemma: 'hasta', reason: 'Zemberek knows the adjective, not the noun for a person, forms like any regular noun' },
  { id: 'print', lemma: 'yazdırmak', reason: CAUSATIVE },
  { id: 'save.money', lemma: 'para biriktirmek', reason: CAUSATIVE },
  { id: 'teenager', lemma: 'ergen', reason: 'Zemberek knows the adjective, not the noun for a person, forms like any regular noun' },
];
