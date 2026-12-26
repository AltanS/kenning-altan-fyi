/** The Turkish words that a person accepted: the rules check their forms, and the list cannot go stale. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { z } from 'zod';

import { conceptSchema } from '../../../content/schema.ts';
import type { Concept } from '../../../app/lib/dictionary/contracts.ts';
import { checkAccepted } from '../../../scripts/content/checks/accepted.ts';
import { ACCEPTED_WORDS } from '../../../scripts/content/zemberek/accepted.ts';
import type { Morphology } from '../../../scripts/content/zemberek/runner.ts';
import { concept } from './harness.ts';

const word = { id: 'print', lemma: 'yazdırmak', reason: 'test' };
const print = (forms: Record<string, string>, lemma = 'yazdırmak'): Concept => concept('print', { tr: { lemma, forms } }, { pos: 'verb' });
const UNKNOWN: Morphology = { analyse: () => new Map(), generate: () => [] };

function findings(value: Concept, morphology: Morphology = UNKNOWN): string[] {
  const found: string[] = [];
  checkAccepted({ concept: value, word, say: (id, message) => found.push(`${id}: ${message}`) }, morphology);
  return found;
}

describe('an accepted Turkish word', () => {
  it('passes with the forms the rules build', () => {
    assert.deepEqual(findings(print({ 'yor.1sg': 'yazdır|ıyorum|', 'past.3sg': 'yazdır|dı|' })), []);
  });

  it('is still checked for a typo', () => {
    assert.match(findings(print({ 'past.3sg': 'yazdır|di|' }))[0] ?? '', /"yazdırdi" is not the past\.3sg form of yazdırmak\. The rules build yazdırdı/u);
  });

  it('is only accepted under its own lemma', () => {
    assert.match(findings(print({}, 'yazdrmak'))[0] ?? '', /the accepted word is "yazdırmak"/u);
  });

  it('is an error once Zemberek knows it', () => {
    const slots = new Map([['yor', 'Verb,Prog1'], ['neg.yor', 'Verb,Neg,Prog1'], ['past', 'Verb,Past']]);
    const persons = new Map([['1sg', 'A1sg'], ['2sg', 'A2sg'], ['3sg', 'A3sg'], ['1pl', 'A1pl'], ['2pl', 'A2pl'], ['3pl', 'A3pl']]);
    const hits = new Map<string, string[]>([['yazdırmak', ['Verb,Inf1,Noun,A3sg']]]);
    const forms = { yor: ['yazdırıyorum', 'yazdırıyorsun', 'yazdırıyor', 'yazdırıyoruz', 'yazdırıyorsunuz', 'yazdırıyorlar'], past: ['yazdırdım', 'yazdırdın', 'yazdırdı', 'yazdırdık', 'yazdırdınız', 'yazdırdılar'] };
    for (const [stem, words] of Object.entries(forms)) {
      for (const [index, ending] of [...persons.values()].entries()) hits.set(words[index] ?? '', [`${slots.get(stem)},${ending}`]);
    }
    hits.set('yazdırmıyor', ['Verb,Neg,Prog1,A3sg']);
    const knows: Morphology = {
      analyse: (words) => new Map(words.map((entry) => [entry, (hits.get(entry) ?? []).map((morphemes) => ({ lemma: 'yazdırmak', pos: 'Verb', morphemes }))])),
      generate: () => [],
    };
    assert.match(findings(print({}), knows)[0] ?? '', /take print off/u);
  });

  it('names a concept of the word list, with its lemma', () => {
    const folder = join(import.meta.dirname, '../../../content/lexicon/concepts');
    const concepts = readdirSync(folder).flatMap((name) => z.array(conceptSchema).parse(JSON.parse(readFileSync(join(folder, name), 'utf8'))));
    for (const accepted of ACCEPTED_WORDS) {
      assert.equal(concepts.find((entry) => entry.id === accepted.id)?.words.tr.lemma, accepted.lemma, accepted.id);
    }
  });
});
