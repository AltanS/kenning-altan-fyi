/** The forms of the accepted Turkish words, compared with the rules instead of Zemberek. */
import type { Concept } from '#app/lib/dictionary/contracts';
import { plain } from '#app/lib/lang';
import { turkishNoun, turkishVerb } from '../../lexicon/turkish.ts';
import type { Say } from '../report';
import type { AcceptedWord } from '../zemberek/accepted';
import { formWord, headOfLemma, holds, type Claim } from '../zemberek/claim';
import type { Morphology } from '../zemberek/runner';
import { slotMorphemes } from '../zemberek/slots';

export interface AcceptedConcept {
  concept: Concept;
  word: AcceptedWord;
  say: Say;
}

function rulesFor({ concept, word }: AcceptedConcept): Map<string, string> {
  if (concept.pos !== 'noun' && concept.pos !== 'verb') throw new Error(`${word.id}: only a noun or a verb can be accepted`);
  const build = concept.pos === 'verb' ? turkishVerb : turkishNoun;
  return new Map(Object.entries(build(word.lemma)).map(([slot, form]) => [slot, plain(form)]));
}

/** True when Zemberek proves every form that the rules build. */
function isKnown({ word }: AcceptedConcept, built: ReadonlyMap<string, string>, morphology: Morphology): boolean {
  const claims: Claim[] = [...built].map(([slot, key]) => ({ file: '', id: word.id, lemma: word.lemma, wanted: slotMorphemes(slot) ?? [], match: 'exact', key }));
  const analyses = morphology.analyse(claims.flatMap((claim) => [formWord(claim), headOfLemma(claim)]));
  return claims.every((claim) => holds(claim, analyses.get(formWord(claim)) ?? [], analyses.get(headOfLemma(claim)) ?? []));
}

export function checkAccepted(entry: AcceptedConcept, morphology: Morphology): void {
  const { concept, word, say } = entry;
  const { lemma, forms } = concept.words.tr;
  if (lemma !== word.lemma) {
    say(concept.id, `the accepted word is "${word.lemma}", the word list has "${lemma}": see scripts/content/zemberek/accepted.ts`);
    return;
  }
  const built = rulesFor(entry);
  if (isKnown(entry, built, morphology)) {
    say(concept.id, `Zemberek knows the forms of ${lemma}, take ${word.id} off scripts/content/zemberek/accepted.ts`);
    return;
  }
  for (const [slot, marked] of Object.entries(forms)) {
    const form = plain(marked ?? '');
    const right = built.get(slot);
    if (form !== right) say(concept.id, `"${form}" is not the ${slot} form of ${lemma}. ${right === undefined ? 'The rules build no such form' : `The rules build ${right}`}`);
  }
}
