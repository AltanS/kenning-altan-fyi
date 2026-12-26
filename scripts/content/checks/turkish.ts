/**
 * Turkish, proved by Zemberek: every word of every right sentence, rule example and table parses
 * ('zemberek'), and every keyed form is the form that was asked for ('forms').
 */
import type { Lang } from '#app/lib/lang';
import { plain } from '#app/lib/lang';
import type { ExerciseItem, FormItem, Unit } from '#app/lib/tutor/types';
import { keysOf, rightSentences, wordsOf, type PlacedItem } from '../items';
import type { Corpus } from '../load';
import { collector, type Finding, type Say } from '../report';
import { ACCEPTED_FORMS, ACCEPTED_WORDS } from '../zemberek/accepted';
import { checkAccepted } from './accepted';
import { phraseTexts } from './phrases';
import { formWord, headOfLemma, holds, type Claim } from '../zemberek/claim';
import { holdsQuestion, questionWords } from '../zemberek/question';
import { slotMorphemes, isVerbSlot, questionMorphemes } from '../zemberek/slots';
import type { Morphology } from '../zemberek/runner';

interface Text {
  file: string;
  id: string;
  text: string;
}

const TR: Lang = 'tr';

export function checkTurkish(corpus: Corpus, items: readonly PlacedItem[], morphology: Morphology, into: Finding[]): void {
  const turkish = items.filter((placed) => placed.lang === TR && placed.isTarget);
  checkWords(corpus, turkish, morphology, into);
  checkForms(corpus, turkish, morphology, into);
}

function checkWords(corpus: Corpus, items: readonly PlacedItem[], morphology: Morphology, into: Finding[]): void {
  const texts: Text[] = [
    ...items.flatMap(({ file, item }) => rightSentences(item, TR).map((text) => ({ file, id: item.id, text }))),
    ...corpus.units.filter((unit) => unit.isTarget && unit.value.lang === TR).flatMap(({ file, value }) => ruleTexts(file, value)),
    ...corpus.sentences
      .filter((list) => list.isTarget)
      .flatMap(({ file, value }) => value.filter((row) => row.lang === TR).map((row) => ({ file, id: row.id, text: row.text }))),
    ...corpus.phrases
      .filter((list) => list.isTarget)
      .flatMap(({ file, value }) => value.flatMap((phrase) => phraseTexts(phrase, TR).map((text) => ({ file, id: phrase.id, text })))),
    ...corpus.concepts.filter((list) => list.isTarget).flatMap(({ file, value }) =>
      value.flatMap((concept) => [
        { file, id: concept.id, text: concept.example.tr },
        { file, id: concept.id, text: concept.words.tr.lemma },
        ...Object.values(concept.words.tr.forms).map((form) => ({ file, id: concept.id, text: plain(form ?? '') })),
      ]),
    ),
  ];
  const names = new Set(corpus.names.map((name) => name.toLocaleLowerCase(TR)));
  const analyses = morphology.analyse(texts.flatMap((entry) => wordsOf(entry.text)));
  const accepted = new Set(ACCEPTED_FORMS.map((entry) => entry.form));
  const reported = new Set<string>();
  for (const { file, id, text } of texts) {
    for (const word of wordsOf(text)) {
      const lower = word.toLocaleLowerCase(TR);
      const isRead = (analyses.get(word)?.length ?? 0) > 0;
      const isAccepted = accepted.has(lower);
      // An accepted form is an error once Zemberek reads it, any other word while it does not.
      if (isRead !== isAccepted || names.has(lower) || reported.has(`${id} ${word}`)) continue;
      reported.add(`${id} ${word}`);
      const message = isRead ? `Zemberek reads "${word}" now, take it off scripts/content/zemberek/accepted.ts` : `Zemberek cannot read "${word}" in: ${text}`;
      collector('zemberek', file, into)(id, message);
    }
  }
}

function ruleTexts(file: string, unit: Unit): Text[] {
  const marked = [
    ...unit.rule.examples.map((example) => example.target),
    ...(unit.rule.mix ?? []).map((side) => side.target),
    ...(unit.rule.table?.rows.flat() ?? []),
  ];
  return marked.map((target) => ({ file, id: 'rule', text: plain(target) }));
}

/** Gap items whose wrong tags say which case is asked for. The key must be that case of the cue. */
const CASE_TAGS = new Map([
  ['tr.case.loc-for-dat', 'Dat'],
  ['tr.case.dat-for-loc', 'Loc'],
]);

function gapClaim(file: string, item: ExerciseItem): Claim[] {
  if (item.type !== 'gap' || item.cue === undefined) return [];
  const wanted = item.wrong.map((entry) => CASE_TAGS.get(entry.tag)).find((ending) => ending !== undefined);
  if (wanted === undefined) return [];
  const lemma = item.cue;
  return keysOf(item, TR).map((key) => ({ file, id: item.id, lemma, wanted: [wanted], match: 'case', key }));
}

function formClaims(file: string, item: FormItem, say: Say): Claim[] {
  if (questionMorphemes(item.slot) !== null) return [];
  const wanted = slotMorphemes(item.slot);
  if (wanted === null) {
    say(item.id, `slot ${item.slot} cannot be checked, add it to scripts/content/zemberek/slots.ts`);
    return [];
  }
  return keysOf(item, TR).map((key) => ({ file, id: item.id, lemma: item.lemma, wanted, match: 'exact', key }));
}

function checkForms(corpus: Corpus, items: readonly PlacedItem[], morphology: Morphology, into: Finding[]): void {
  checkQuestions(items, morphology, into);
  const claims: Claim[] = items.flatMap(({ file, item }) =>
    item.type === 'form' ? formClaims(file, item, collector('forms', file, into)) : gapClaim(file, item),
  );
  for (const { file, value, isTarget } of corpus.concepts) {
    if (!isTarget) continue;
    for (const concept of value) {
      const accepted = ACCEPTED_WORDS.find((word) => word.id === concept.id);
      if (accepted !== undefined) {
        checkAccepted({ concept, word: accepted, say: collector('forms', file, into) }, morphology);
        continue;
      }
      for (const [slot, form] of Object.entries(concept.words.tr.forms)) {
        const wanted = slotMorphemes(slot);
        if (wanted === null) collector('forms', file, into)(concept.id, `slot ${slot} cannot be checked`);
        else claims.push({ file, id: concept.id, lemma: concept.words.tr.lemma, wanted, match: 'exact', key: plain(form ?? '') });
      }
    }
  }
  const analyses = morphology.analyse(claims.flatMap((claim) => [formWord(claim), headOfLemma(claim)]));
  const failed = claims.filter((claim) => !holds(claim, analyses.get(formWord(claim)) ?? [], analyses.get(headOfLemma(claim)) ?? []));
  const generated = morphology.generate(failed.map((claim) => ({ lemma: headOfLemma(claim), morphemes: fullMorphemes(claim) })));
  for (const [index, claim] of failed.entries()) {
    const right = generated[index] ?? [];
    const hint = right.length > 0 ? `Zemberek builds ${right.join(' or ')}` : 'Zemberek builds no such form';
    const kind = isVerbSlot(fullMorphemes(claim)) ? 'verb form' : 'form';
    collector('forms', claim.file, into)(claim.id, `"${claim.key}" is not the ${kind} ${fullMorphemes(claim)} of ${claim.lemma}. ${hint}`);
  }
}

function checkQuestions(items: readonly PlacedItem[], morphology: Morphology, into: Finding[]): void {
  const claims = items.flatMap(({ file, item }) => {
    if (item.type !== 'form') return [];
    const particle = questionMorphemes(item.slot);
    return particle === null ? [] : keysOf(item, TR).map((key) => ({ file, id: item.id, lemma: item.lemma, particle, key }));
  });
  if (claims.length === 0) return;
  const analyses = morphology.analyse(claims.flatMap(questionWords));
  for (const claim of claims.filter((entry) => !holdsQuestion(entry, (word) => analyses.get(word) ?? []))) {
    collector('forms', claim.file, into)(claim.id, `"${claim.key}" is not the question form ${claim.particle} of ${claim.lemma}: the word, then the particle, as in "geliyor musun"`);
  }
}

function fullMorphemes({ wanted, match }: Claim): string {
  return match === 'exact' ? (wanted[0] ?? '') : `Noun,A3sg,${wanted[0] ?? ''}`;
}
