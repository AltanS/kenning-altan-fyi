import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { detectLanguage } from '#app/lib/ai/detect';
import { LANGS, type Lang } from '#app/lib/lang';
import inputs from './fixtures/detect-inputs.json';

function measure(group: Record<Lang, string[]>) {
  const found = LANGS.flatMap((lang) => group[lang].map((text) => ({ lang, text, result: detectLanguage(text) })));
  return {
    total: found.length,
    right: found.filter(({ lang, result }) => result.lang === lang).length,
    sureWrong: found.filter(({ lang, result }) => result.sure && result.lang !== lang).map(({ text }) => text),
  };
}

/** The counts of design/O5/DESIGN.md section 7. */
const GROUPS = [
  { name: 'correct sentences', group: inputs.sentences, total: 128, right: 128 },
  { name: 'sentences with mistakes', group: inputs.mistakes, total: 80, right: 79 },
  { name: 'two or three words', group: inputs.short, total: 40, right: 33 },
  { name: 'single words', group: inputs.single, total: 32, right: 11 },
];

describe('detectLanguage', () => {
  for (const { name, group, total, right } of GROUPS) {
    it(`gets at least ${right} of ${total} ${name} and is never sure and wrong`, () => {
      const measured = measure(group);
      assert.equal(measured.total, total);
      assert.ok(measured.right >= right, `right: ${measured.right}`);
      assert.deepEqual(measured.sureWrong, []);
    });
  }

  it('reads a Turkish question with "su" as Turkish', () => {
    assert.equal(detectLanguage('Biraz su içebilir miyim?').lang, 'tr');
  });

  it('counts a hit in the word list', () => {
    const result = detectLanguage('Brief', { hits: { de: 1 } });
    assert.equal(result.lang, 'de');
    assert.equal(result.sure, true);
  });

  it('gives a tie to the language that is not the one of the interface', () => {
    assert.equal(detectLanguage('', { ui: 'en' }).lang, 'de');
    assert.equal(detectLanguage('', { ui: 'de' }).lang, 'en');
    assert.equal(detectLanguage('').sure, false);
  });
});
