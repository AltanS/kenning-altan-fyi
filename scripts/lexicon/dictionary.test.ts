import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import { articleClaims, askedAs, type Claim, compare, formClaims } from './dictionary-claims.ts';
import { parseReadings } from './dictionary.ts';
import type { InventoryRow } from './source.ts';

/** Lines as LanguageTool 6.6 prints them. */
const KUECHE = '<S> Küche[Küche/SUB:NOM:SIN:FEM,Küche/SUB:AKK:SIN:FEM,</S>,B-NP|NPS]  ';
const KUECHEN = '<S> Küchen[Küche/SUB:NOM:PLU:FEM,Küche/SUB:DAT:PLU:FEM,</S>,B-NP]  ';
const VACA = '<S> sin[sin/SPS00] vaca[vaca/NCFS000,</S>]';
const NEUJAHR = '<S> Neujahr[</S>,O]';

function row(cells: Partial<InventoryRow>): InventoryRow {
  return { id: 'kitchen', topic: 'home', band: 1, pos: 'noun', en: 'kitchen', de: 'die Küche', es: 'la cocina', tr: 'mutfak', 'hint.en': '', 'hint.de': '', 'hint.es': '', 'hint.tr': '', ...cells };
}

function concept(de: Word): Concept {
  const other: Word = { lemma: 'x', forms: {} };
  const text = { en: '', de: '', es: '', tr: '' };
  return { id: 'kitchen', topic: 'home', band: 1, pos: 'noun', words: { en: other, de, es: other, tr: other }, example: text, exampleForm: text };
}

const inGerman = (claims: Claim[]): Claim[] => claims.filter((claim) => claim.lang === 'de');
const slotsOf = (claims: Claim[]): string[] => claims.map((claim) => claim.slot);

describe('the check against the dictionaries', () => {
  it('confirms a right article and reports a wrong one', () => {
    const readings = parseReadings(KUECHE, ['Küche']);
    assert.deepEqual(compare(inGerman(articleClaims(row({}))), readings).differences, []);
    assert.deepEqual(slotsOf(compare(inGerman(articleClaims(row({ de: 'der Küche' }))), readings).differences), ['article']);
  });

  it('reports a wrong plural and a missing accusative in -n', () => {
    const word = (pl: string): Concept => concept({ lemma: 'Küche', article: 'die', gender: 'f', forms: { pl } });
    const readings = parseReadings([KUECHE, KUECHEN].join('\n'), ['Küche', 'Küchen']);
    assert.deepEqual(compare(formClaims(word('Küche|n|')), readings).differences, []);
    assert.deepEqual(slotsOf(compare(formClaims(word('Küche')), readings).differences), ['pl']);
    const student = parseReadings('<S> Student[Student/SUB:NOM:SIN:MAS,</S>]', ['Student']);
    assert.deepEqual(slotsOf(compare(formClaims(concept({ lemma: 'Student', article: 'der', gender: 'm', forms: {} })), student).differences), ['acc.sg is the lemma']);
  });

  it('asks for a Spanish noun with a word in front, and reads the last word', () => {
    const claim = articleClaims(row({ de: 'x', es: 'el vaca' })).find((one) => one.lang === 'es');
    assert.ok(claim);
    assert.equal(askedAs(claim), 'sin vaca');
    assert.equal(compare([claim], parseReadings(VACA, ['sin vaca'])).differences.length, 1);
  });

  it('says that a word is unknown instead of calling it wrong', () => {
    const claims = inGerman(articleClaims(row({ de: 'das Neujahr' })));
    const { differences, unknown } = compare(claims, parseReadings(NEUJAHR, ['Neujahr']));
    assert.equal(differences.length, 0);
    assert.equal(unknown.length, 1);
  });

  it('stops when the tool did not answer for every word', () => {
    assert.throws(() => parseReadings(KUECHE, ['Küche', 'Küchen']), /1 of 2/u);
  });
});
