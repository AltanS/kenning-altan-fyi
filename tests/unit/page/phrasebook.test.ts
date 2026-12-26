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
import { readRequest } from '#app/lib/page/request';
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

  it('comes after a word of the list and before one of its forms', () => {
    assert.equal(ask('Good morning', 'en', 'tr').kind, 'word');
    assert.ok(lexicon.forms('Unuttum', 'tr').length > 0);
    assert.deepEqual(ask('Unuttum', 'tr', 'en').written, [{ text: 'I forgot.' }]);
  });
});
