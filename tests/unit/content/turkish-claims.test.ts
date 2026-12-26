/** Forms that do not fit "a noun or a verb of one word". The analyses are what Zemberek 0.22.0 says. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formWord, holds, type Claim } from '../../../scripts/content/zemberek/claim.ts';

const claim = (lemma: string, wanted: string, key: string): Claim => ({ file: 'f', id: 'i', lemma, wanted: [wanted], match: 'exact', key });
const hit = (lemma: string, morphemes: string) => ({ lemma, pos: morphemes.split(',')[0] ?? '', morphemes });

describe('a Turkish form claim', () => {
  it('takes the pronoun reading of a pronoun, with its case', () => {
    const lemma = [hit('ben', 'Pron,A1sg')];
    const benim = [hit('ben', 'Noun,A3sg,P1sg'), hit('ben', 'Pron,A1sg,Gen')];
    assert.ok(holds(claim('ben', 'Noun,A3sg,Gen', 'benim'), benim, lemma));
    assert.ok(!holds(claim('ben', 'Noun,A3sg,Dat', 'benim'), benim, lemma));
    assert.ok(holds(claim('onlar', 'Noun,A3sg,Dat', 'onlara'), [hit('o', 'Pron,A3pl,Dat')], [hit('o', 'Pron,A3pl')]));
    assert.ok(holds(claim('kim', 'Noun,A3pl', 'kimler'), [hit('kim', 'Pron,A3pl')], [hit('kim', 'Pron,A3sg')]));
  });

  it('puts the ending on the last word and wants the first words unchanged', () => {
    const verb = [hit('etmek', 'Verb,Prog1,A1sg')];
    assert.ok(holds(claim('yardım etmek', 'Verb,Prog1,A1sg', 'yardım ediyorum'), verb, [hit('etmek', 'Verb,Inf1,Noun,A3sg')]));
    assert.ok(!holds(claim('yardım etmek', 'Verb,Prog1,A1sg', 'davet ediyorum'), verb, [hit('etmek', 'Verb,Inf1,Noun,A3sg')]));
  });

  it('reads a compound through its possessive', () => {
    const lemma = [hit('oda', 'Noun,A3sg,P3sg')];
    assert.ok(holds(claim('yatak odası', 'Noun,A3sg,Acc', 'yatak odasını'), [hit('oda', 'Noun,A3sg,P3sg,Acc')], lemma));
    assert.ok(holds(claim('yatak odası', 'Noun,A3pl', 'yatak odaları'), [hit('oda', 'Noun,A3pl,P3sg')], lemma));
    assert.ok(holds(claim('yatak odası', 'Noun,A3sg,P1sg', 'yatak odam'), [hit('oda', 'Noun,A3sg,P1sg')], lemma));
    assert.ok(!holds(claim('yatak odası', 'Noun,A3sg,Dat', 'yatak odasını'), [hit('oda', 'Noun,A3sg,P3sg,Acc')], lemma));
  });

  it('puts the endings after a derived noun or a number', () => {
    const lemma = [hit('yolcu', 'Noun,A3sg,Ness,Noun,A3sg')];
    assert.ok(holds(claim('yolculuk', 'Noun,A3sg,Dat', 'yolculuğa'), [hit('yolcu', 'Noun,A3sg,Ness,Noun,A3sg,Dat')], lemma));
    assert.ok(!holds(claim('yolculuk', 'Noun,A3sg,Dat', 'yolcuya'), [hit('yolcu', 'Noun,A3sg,Dat')], lemma));
    assert.ok(holds(claim('altı', 'Noun,A3sg,Loc', 'altıda'), [hit('altı', 'Num,Zero,Noun,A3sg,Loc')], [hit('altı', 'Num')]));
  });

  it('reads a hyphenated word as one, and a circumflex as optional', () => {
    assert.ok(holds(claim('e-posta', 'Noun,A3pl', 'e-postalar'), [hit('e-posta', 'Noun,A3pl')], [hit('e-posta', 'Noun,A3sg')]));
    assert.ok(holds(claim('ilaç', 'Noun,A3sg,Loc', 'ilaçta'), [hit('ilâç', 'Noun,A3sg,Loc')], [hit('ilâç', 'Noun,A3sg')]));
  });

  it('reads the case on the last word of a key that goes on from its cue', () => {
    const work: Claim = { file: 'f', id: 'i', lemma: 'iş', wanted: ['Dat'], match: 'case', key: 'iş yerine' };
    assert.equal(formWord(work), 'yerine');
    assert.ok(holds(work, [hit('yer', 'Noun,A3sg,P3sg,Dat')], [hit('iş', 'Noun,A3sg')]));
    assert.ok(!holds(work, [hit('yer', 'Noun,A3sg,P3sg,Loc')], [hit('iş', 'Noun,A3sg')]));
  });

  it('keeps a plural lemma plural, and leaves a single noun strict', () => {
    const people = [hit('insan', 'Noun,A3pl')];
    assert.ok(holds(claim('insanlar', 'Noun,A3sg,Loc', 'insanlarda'), [hit('insan', 'Noun,A3pl,Loc')], people));
    assert.ok(!holds(claim('oda', 'Noun,A3sg,Acc', 'odasını'), [hit('oda', 'Noun,A3sg,P3sg,Acc')], [hit('oda', 'Noun,A3sg')]));
  });
});
