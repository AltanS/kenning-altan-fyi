/** The sentence bank script on a small sample in the shape of Tatoeba's exports. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Concept } from '../../../app/lib/dictionary/contracts.ts';
import { bankFile, buildBank, type Exports } from '../../../scripts/content/sentences/bank.ts';
import { sentenceProblem } from '../../../scripts/content/sentences/filters.ts';
import { topicProblem } from '../../../scripts/content/sentences/topics.ts';
import { concept } from './harness.ts';

async function* lines(rows: readonly string[]): AsyncGenerator<string> {
  yield* rows;
}

const row = (id: number, iso: string, text: string, author = 'anna'): string => [id, iso, text, author, '\\N', '\\N'].join('\t');

const SENTENCES = new Map([
  ['de', [
    row(1, 'deu', 'Der Hund ist klein.'),
    row(2, 'deu', 'Der Hund ist klein!'),
    row(3, 'deu', 'Der Hund ist klein und alt.', '\\N'),
    row(4, 'deu', 'Hund klein.'),
    row(5, 'deu', 'Der Hund ist klein'),
    row(6, 'deu', 'Der Elefant ist klein.'),
    row(7, 'deu', 'Der Hund ist alt.'),
  ]],
  ['en', [row(11, 'eng', 'The dog is small.', 'bob'), row(12, 'eng', 'The dog is old.', '\\N')]],
]);

const EXPORTS: Exports = {
  sentences: (lang) => lines(SENTENCES.get(lang) ?? []),
  links: (from, to) => lines(from === 'de' && to === 'en' ? ['1\t11', '3\t11', '6\t11', '7\t12'] : []),
  cc0: (lang) => lines(lang === 'en' ? ['11\teng\tThe dog is small.\t2020'] : []),
};

const dog: Concept = concept('dog', { de: { lemma: 'Hund', article: 'der', forms: {} } });
const INPUT = { lang: 'de' as const, concepts: [dog], functionWords: { de: ['der', 'ist', 'klein', 'und', 'alt'] }, names: [], exports: EXPORTS };

describe('the sentence bank', () => {
  it('keeps only owned, well formed, known sentences with a direct pair that has an author', async () => {
    const bank = await buildBank(INPUT);
    assert.deepEqual(bank, [{
      id: '1', lang: 'de', text: 'Der Hund ist klein.', author: 'anna', licence: 'CC BY 2.0 FR', concepts: ['dog'],
      pairs: [{ lang: 'en', id: '11', text: 'The dog is small.', author: 'bob', licence: 'CC0 1.0' }],
    }]);
  });

  it('keeps a bounded number of sentences per concept', async () => {
    assert.deepEqual(await buildBank({ ...INPUT, perConcept: 0 }), []);
  });

  it('takes a sentence per concept away until the file fits', async () => {
    const two: Exports = { ...EXPORTS, links: (from, to) => lines(from === 'de' && to === 'en' ? ['1\t11', '7\t11'] : []) };
    const all = await buildBank({ ...INPUT, exports: two });
    assert.equal(all.length, 2);
    const small = await buildBank({ ...INPUT, exports: two, maxBytes: Buffer.byteLength(bankFile(all)) - 1 });
    assert.deepEqual(small, all.slice(0, 1));
    assert.deepEqual(await buildBank({ ...INPUT, exports: two, maxBytes: 1 }), []);
  });

  it('leaves out a row that is excluded by its id', async () => {
    const renamed: Exports = {
      ...EXPORTS,
      sentences: (lang) => lines((SENTENCES.get(lang) ?? []).map((line) => line.replace(/^1\t/u, '5783637\t'))),
      links: (from, to) => lines(from === 'de' && to === 'en' ? ['5783637\t11'] : []),
    };
    assert.deepEqual(await buildBank({ ...INPUT, exports: renamed }), []);
  });

  it('leaves out what a teacher would not show a beginner, as whole words only', () => {
    for (const [text, lang] of [['I am drunk.', 'en'], ['Ich danke ab.', 'de'], ['Tú eres feo.', 'es'], ['Bilgisayarı yok et.', 'tr'], ['Bir sigara içti.', 'tr']] as const) {
      assert.notEqual(topicProblem(text, lang), null, text);
    }
    for (const [text, lang] of [['I have a skill.', 'en'], ['Der Krimi ist gut.', 'de'], ['Es la fecha.', 'es'], ['Zamanım yok.', 'tr'], ['Kanepe çok rahat.', 'tr']] as const) {
      assert.equal(topicProblem(text, lang), null, text);
    }
  });

  it('says why a sentence is out', () => {
    assert.match(sentenceProblem('Zu kurz.') ?? '', /2 words/u);
    assert.match(sentenceProblem('der Hund ist klein.') ?? '', /capital/u);
    assert.match(sentenceProblem('Der Hund ist klein') ?? '', /final mark/u);
    assert.equal(sentenceProblem('¿El perro es pequeño?'), null);
  });
});
