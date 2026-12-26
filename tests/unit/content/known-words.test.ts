/** A word is known in any of its forms, and an unknown word stays unknown. Lemmas as the tools give them. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseTagged } from '../../../scripts/content/checks/languagetool.ts';
import { unlisted, withoutKnownLemma } from '../../../scripts/content/known.ts';
import { holdsQuestion } from '../../../scripts/content/zemberek/question.ts';
import { questionMorphemes } from '../../../scripts/content/zemberek/slots.ts';
import type { Analysis } from '../../../scripts/content/zemberek/runner.ts';

const hit = (lemma: string, morphemes: string): Analysis => ({ lemma, pos: morphemes.split(',')[0] ?? '', morphemes });

describe('a known word', () => {
  const known = new Set(['yorgun', 'gelmek']);
  const names = new Set(['ali', 'anna']);

  it('is a listed form, a name with an ending, or has a listed lemma', () => {
    assert.deepEqual(unlisted({ lang: 'tr', words: ['Yorgun', "Ali'nin", "İzmir'de", 'yorgunum'], known, names }), ["İzmir'de", 'yorgunum']);
    assert.deepEqual(unlisted({ lang: 'de', words: ['Annas', 'Autos'], known, names }), ['Autos']);
    const lemmas = new Map([['yorgunum', ['yorgun']], ["İzmir'de", ['İzmir']]]);
    assert.deepEqual(withoutKnownLemma('tr', ['yorgunum', "İzmir'de", 'zurnacı'], known, lemmas), ["İzmir'de", 'zurnacı']);
  });

  it('takes a Spanish infinitive or gerund with a pronoun on it, by the lemma the tagger gives', () => {
    const output = ['<S> comprarlo[comprar/VMN0000:PP3MSA00,</S>comprarlo/complement]  ', '<S> leyéndola[leer/VMG0000:PP3FSA00,</S>]  '].join('\n');
    const words = ['comprarlo', 'leyéndola'];
    const lemmas = new Map(parseTagged(output).map((found, index) => [words[index] ?? '', found]));
    assert.deepEqual(withoutKnownLemma('es', words, new Set(['comprar', 'leer']), lemmas), []);
    assert.deepEqual(withoutKnownLemma('es', ['levantarme'], new Set(['levantarse']), new Map([['levantarme', ['levantar']]])), []);
  });

  it('reads the lemmas of the tagger output, one line per word', () => {
    const output = [
      'Working on x...',
      '<S> gegangen[gegangen/PA2:PRD:GRU:VER,gehen/VER:PA2:NON,</S>,O]  ',
      "<S> Ali[Ali/NNP,B-NP-plural|E-NP-plural]'s['s/POS,B-NP-plural]</S>  ",
      '<S> xyz[</S>,O]  ',
    ].join('\n');
    assert.deepEqual(parseTagged(output), [['gegangen', 'gehen'], ['Ali'], []]);
  });
});

describe('a question form', () => {
  const hits = new Map([
    ['geliyor', [hit('gelmek', 'Verb,Prog1,A3sg')]],
    ['musun', [hit('mu', 'Ques,Pres,A2sg')]],
    ['misin', [hit('mi', 'Ques,Pres,A2sg')]],
    ['mu', [hit('mu', 'Ques,Pres,A3sg')]],
  ]);
  const holdsFor = (lemma: string, slot: string, key: string): boolean =>
    holdsQuestion({ lemma, particle: questionMorphemes(slot) ?? '', key }, (word) => hits.get(word) ?? []);

  it('wants the word, then the particle of that person in its vowel', () => {
    assert.ok(holdsFor('gelmek', 'question.2sg', 'geliyor musun?'));
    assert.ok(holdsFor('yorgun', 'question.2sg', 'yorgun musun'));
    assert.ok(!holdsFor('gelmek', 'question.2sg', 'geliyor misin'), 'vowel');
    assert.ok(!holdsFor('gelmek', 'question.2sg', 'geliyor mu'), 'person');
    assert.ok(!holdsFor('gitmek', 'question.2sg', 'geliyor musun'), 'verb');
    assert.ok(!holdsFor('gelmek', 'question.2sg', 'geliyor'), 'no particle');
  });
});
