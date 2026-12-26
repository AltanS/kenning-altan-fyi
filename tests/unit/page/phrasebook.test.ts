/**
 * The phrasebook as it ships. The content check compares phrases as they are written. Here a sentence is also
 * typed on a keyboard without the marks, and it must still find its own phrase and no other one.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import type { Phrase } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { LANGS, type Lang } from '#app/lib/lang';
import { parseLexicon } from '#app/lib/page/content-packs';
import { listedAs, readRequest } from '#app/lib/page/request';
import { fakeDetect } from './fixtures';

const CONTENT = new URL('../../../content/', import.meta.url);

function readAll(folder: string): unknown[] {
  const files = readdirSync(new URL(folder, CONTENT)).filter((name) => name.endsWith('.json'));
  return files.flatMap((name) => JSON.parse(readFileSync(new URL(folder + name, CONTENT), 'utf8')));
}

const pack = parseLexicon({
  schema: 1,
  version: 'test',
  concepts: JSON.parse(JSON.stringify(readAll('lexicon/concepts/'))),
  phrases: JSON.parse(JSON.stringify(readAll('phrases/'))),
});
const lexicon = createLexicon(pack);

/** What a keyboard without marks makes of a text. Not the code under test: Unicode does it, and ı has no parts. */
function withoutMarks(text: string): string {
  return text.normalize('NFD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i');
}

function answersOf(phrase: Phrase | null, typed: Lang): string {
  return JSON.stringify(LANGS.filter((lang) => lang !== typed).map((lang) => phrase?.texts[lang]));
}

/** The typed sentences whose answer is not the one of their phrase. */
function lost(lang: Lang, write: (text: string) => string): string[] {
  return pack.phrases.flatMap((phrase) =>
    [...phrase.texts[lang].map(({ text }) => text), ...(phrase.also?.[lang] ?? [])].filter(
      (text) => answersOf(lexicon.phrase(write(text), lang), lang) !== answersOf(phrase, lang),
    ),
  );
}

/** What stands first for a text: the word card, or these texts of the phrasebook. */
const FIRST_ANSWERS: [text: string, from: Lang, to: Lang, expected: 'word' | string[]][] = [
  ['How are you?', 'en', 'de', ["Wie geht's dir?", 'Wie geht es Ihnen?']],
  ['How are you?', 'en', 'tr', ['Nasılsın?', 'Nasılsınız?']],
  ['How are you?', 'en', 'es', ['¿Cómo estás?', '¿Cómo está usted?']],
  ['Wie geht es Ihnen?', 'de', 'tr', ['Nasılsın?', 'Nasılsınız?']],
  ['Wie geht es Ihnen?', 'de', 'es', ['¿Cómo estás?', '¿Cómo está usted?']],
  ['Wie geht es Ihnen?', 'de', 'en', 'word'],
  ['Nasılsın?', 'tr', 'de', ["Wie geht's dir?", 'Wie geht es Ihnen?']],
  ['Nasılsın?', 'tr', 'es', ['¿Cómo estás?', '¿Cómo está usted?']],
  ['Nasılsın?', 'tr', 'en', 'word'],
  ['¿Cómo estás?', 'es', 'de', ["Wie geht's dir?", 'Wie geht es Ihnen?']],
  ['¿Cómo estás?', 'es', 'tr', ['Nasılsın?', 'Nasılsınız?']],
  ['¿Cómo estás?', 'es', 'en', 'word'],
  ['Take a seat', 'en', 'de', ['Setz dich doch.', 'Setzen Sie sich bitte.']],
  ['Take a seat', 'en', 'tr', ['Buyur, otur.', 'Buyurun, oturun.']],
  ['Take a seat', 'en', 'es', ['Siéntate, por favor.', 'Siéntese, por favor.']],
  ['Setz dich doch', 'de', 'en', ['Please have a seat.']],
  ['Setz dich doch', 'de', 'tr', ['Buyur, otur.', 'Buyurun, oturun.']],
  ['Setz dich doch', 'de', 'es', ['Siéntate, por favor.', 'Siéntese, por favor.']],
  ['Buyur, otur', 'tr', 'en', ['Please have a seat.']],
  ['Buyur, otur', 'tr', 'de', ['Setz dich doch.', 'Setzen Sie sich bitte.']],
  ['Buyur, otur', 'tr', 'es', ['Siéntate, por favor.', 'Siéntese, por favor.']],
  ['Siéntate, por favor', 'es', 'en', ['Please have a seat.']],
  ['Siéntate, por favor', 'es', 'de', ['Setz dich doch.', 'Setzen Sie sich bitte.']],
  ['Siéntate, por favor', 'es', 'tr', ['Buyur, otur.', 'Buyurun, oturun.']],
  ['Unuttum', 'tr', 'en', ['I forgot.']],
  ['Unuttum', 'tr', 'de', ['Das habe ich vergessen.']],
  ['Unuttum', 'tr', 'es', ['Se me ha olvidado.']],
  ['I forgot', 'en', 'tr', ['Unuttum.']],
  ['Das habe ich vergessen', 'de', 'tr', ['Unuttum.']],
  ['Se me ha olvidado', 'es', 'tr', ['Unuttum.']],
  // Only the word list has these two.
  ...inAllDirections({ en: 'Hello', de: 'Hallo', tr: 'Merhaba', es: 'Hola' }),
  ...inAllDirections({ en: 'Thank you', de: 'Danke', tr: 'Teşekkür ederim', es: 'Gracias' }),
];

function inAllDirections(texts: Record<Lang, string>): [string, Lang, Lang, 'word'][] {
  return LANGS.flatMap((from) =>
    LANGS.filter((to) => to !== from).map((to): [string, Lang, Lang, 'word'] => [texts[from], from, to, 'word']),
  );
}

describe('the word list as it ships', () => {
  it('gives "please" first for "bitte"', () => {
    assert.equal(lexicon.words('bitte', 'de')[0]?.concept.id, 'please');
  });
});

describe('the phrasebook that ships', () => {
  it('is read as a whole', () => {
    assert.ok(pack.phrases.length >= 400, `${pack.phrases.length} phrases`);
  });

  for (const lang of LANGS) {
    it(`finds the phrase of every sentence in ${lang}, as written and without its marks`, () => {
      assert.deepEqual(
        lost(lang, (text) => text),
        [],
      );
      assert.deepEqual(lost(lang, withoutMarks), []);
    });
  }

  const ask = (text: string, from: Lang, to: Lang) =>
    readRequest({ text, pair: { from, to }, ui: 'en', lexicon, detect: fakeDetect });

  it('answers the sentence that the engine got wrong', () => {
    const asked = ask('Could I have the bill, please?', 'en', 'tr');
    assert.deepEqual(asked.written, [{ text: 'Hesabı alabilir miyim?' }]);
    assert.equal(asked.needsEngine, false);
  });

  it('gives a text with two registers itself, and leaves other texts to the word list', () => {
    for (const [text, from, to, expected] of FIRST_ANSWERS) {
      const { kind, written, needsEngine } = ask(text, from, to);
      const name = `${text}, ${from} to ${to}`;
      assert.deepEqual(written?.map((line) => line.text) ?? 'word', expected, name);
      assert.equal(kind, expected === 'word' ? 'word' : 'sentence', name);
      assert.equal(needsEngine, false, name);
    }
  });

  it('says for whom in every direction in which a phrase has two texts', () => {
    const silent = pack.phrases.flatMap(({ id, texts, also }) =>
      LANGS.flatMap((from) =>
        LANGS.filter((to) => to !== from && texts[to].length > 1).flatMap((to) =>
          [...texts[from].map(({ text }) => text), ...(also?.[from] ?? [])]
            .filter(
              (text) =>
                ask(text, from, to)
                  .written?.map((line) => line.register)
                  .join() !== 'informal,formal',
            )
            .map((text) => `${id}: ${text}, ${from} to ${to}`),
        ),
      ),
    );
    assert.deepEqual(silent, []);
  });

  it('knows the word that the list has for the same text', () => {
    assert.equal(listedAs(lexicon, 'How are you?', 'en'), 'how are you?');
    assert.equal(listedAs(lexicon, 'Take a seat', 'en'), 'sit down');
    assert.equal(listedAs(lexicon, 'Unuttum', 'tr'), 'unutmak');
    assert.equal(listedAs(lexicon, 'Could I have the bill, please?', 'en'), null);
  });
});
