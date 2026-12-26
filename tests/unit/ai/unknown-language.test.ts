import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { conceptSchema } from '../../../content/schema.ts';
import { LEXICON } from '../page/fixtures';
import { detectLanguage } from '#app/lib/ai/detect';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { LANGS } from '#app/lib/lang';
import inputs from './fixtures/detect-inputs.json';

const OTHERS = [
  "Bonjour, je voudrais une baguette, s'il vous plaît.",
  'Où est la gare la plus proche ?',
  'Il fait très beau aujourd’hui.',
  'Vorrei un caffè, per favore.',
  'Dove si trova la stazione dei treni?',
  'Onde fica a estação de comboios?',
  'Ik wil graag een kopje koffie.',
  'Gdzie jest najbliższy dworzec kolejowy?',
  'Jag skulle vilja ha en kopp kaffe.',
  'Где находится вокзал?',
  '駅はどこですか',
];

const withoutMarks = (text: string): string =>
  text.normalize('NFD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i').replaceAll('ß', 'ss');

const folder = 'content/lexicon/concepts';
const concepts = readdirSync(folder).flatMap((name) =>
  z.array(conceptSchema).parse(JSON.parse(readFileSync(`${folder}/${name}`, 'utf8'))),
);
const lexicon = createLexicon({ ...LEXICON, concepts, phrases: [] });
const isKnown = (text: string): boolean => detectLanguage(text, { hits: lexicon.hits(text) }).known;

describe('a language Kenning does not know', () => {
  it('is named as unknown', () => {
    for (const text of OTHERS) assert.equal(detectLanguage(text).known, false, text);
  });

  it('is never claimed of a sentence in one of the four', () => {
    const sentences = [inputs.sentences, inputs.mistakes, inputs.short, inputs.single].flatMap((group) =>
      LANGS.flatMap((lang) => group[lang]),
    );
    for (const text of sentences) assert.equal(detectLanguage(text).known, true, text);
  });

  /** The whole bank, with the hits of the word list, as the app asks. */
  it('is claimed of at most 2 in 1,000 sentences of the bank, with and without marks', () => {
    for (const lang of LANGS) {
      const bank = readFileSync(`content/sentences/${lang}.jsonl`, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => z.object({ text: z.string() }).parse(JSON.parse(line)).text);
      for (const spelled of [bank, bank.map(withoutMarks)]) {
        const refused = spelled.filter((text) => !isKnown(text));
        assert.ok(refused.length <= (2 * spelled.length) / 1000, `${lang}: ${refused.join(' | ')}`);
      }
    }
  });

  it('is not claimed of short sentences with no telling word', () => {
    for (const text of ['Go sit down.', 'Tom mag Eis.', 'Tom hâlâ evli.', 'Birds lay eggs.', 'Ali cay icti.']) {
      assert.equal(isKnown(text), true, text);
    }
  });

  it('is not claimed of one or two words', () => {
    for (const text of ['Bonjour', 'Merci beaucoup', 'xqzt']) assert.equal(detectLanguage(text).known, true, text);
  });

  it('is not claimed of words that say nothing for any language', () => {
    assert.equal(detectLanguage('xqzt vrrp blk').known, true);
  });
});
