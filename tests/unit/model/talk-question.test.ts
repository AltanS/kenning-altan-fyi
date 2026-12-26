import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

import { asksForSomething, isQuestion, kindOf, type LineKind } from '#app/lib/ai/features/talk/question';
import { hasNegation } from '#app/lib/ai/features/talk/words';
import { LANGS, type Lang } from '#app/lib/lang';

const lineSchema = z.strictObject({
  text: z.string(),
  kind: z.enum(['question', 'refusal', 'remark']),
  /** Only the voice could tell whether it asks. */
  ambiguous: z.literal(true).optional(),
});

const setSchema = z.strictObject({
  /** Lines that the rule reads wrong today. A new miss fails, and so does a fixed one that is still listed. */
  known: z.array(z.string()),
  /** Marked ambiguous, and still read as a question: the accented question word is a clear sign. */
  ambiguousButAsked: z.array(z.string()),
  lines: z.array(lineSchema),
});

const fixture = z
  .record(z.enum(LANGS), setSchema)
  .parse(JSON.parse(readFileSync(new URL('./talk-kinds.fixture.json', import.meta.url), 'utf8')));

describe('the kind of a line, over the collected lines', () => {
  for (const lang of LANGS) {
    const { lines, known, ambiguousButAsked } = fixture[lang];

    it(`misses exactly the known lines (${lang})`, () => {
      const missed = lines.filter((line) => kindOf(line.text, lang) !== line.kind).map((line) => line.text);
      assert.deepEqual([...new Set(missed)], known);
    });

    it(`takes no ambiguous line for a question, but the listed ones (${lang})`, () => {
      const asked = lines.filter((line) => line.ambiguous && kindOf(line.text, lang) === 'question');
      assert.deepEqual(
        asked.map((line) => line.text),
        ambiguousButAsked,
      );
    });
  }
});

const UNMARKED = {
  de: {
    question: ['wo ist hier die toilette', 'kann ich mit karte zahlen', 'ich komme aus polen und du'],
    refusal: ['nein das möchte ich nicht', 'ich esse kein fleisch'],
    remark: ['ich hätte gern zwei brötchen', 'wie nett von dir', 'nein kein problem'],
  },
  en: {
    question: ['where is the fitting room', 'do you have a table for two', 'the test is on tuesday right'],
    refusal: ['i cant eat nuts', 'no i dont want the dessert'],
    remark: ['id like a cheese sandwich please', 'how kind of you', 'no worries'],
  },
  es: {
    question: ['dónde está el baño', 'como te llamas', 'soy de alemania y tu'],
    refusal: ['no quiero postre gracias', 'hoy no puedo ir'],
    remark: ['quiero un bocadillo de queso', 'que aproveche', 'no pasa nada'],
  },
  tr: {
    question: ['eczane nerede', 'kartla ödeyebilir miyim', 'ben izmirliyim ya sen'],
    refusal: ['yok tatlı istemiyorum', 'ben almayayım sağ ol'],
    remark: ['bana bir çay lütfen', 'ne kadar naziksin', 'nerede olduğunu bilmiyorum'],
  },
} satisfies Record<Lang, Record<LineKind, string[]>>;

describe('lines without a question mark', () => {
  for (const lang of LANGS) {
    for (const [kind, lines] of Object.entries(UNMARKED[lang])) {
      it(`reads each of these as a ${kind} (${lang})`, () => {
        for (const line of lines) assert.equal(kindOf(line, lang), kind, line);
      });
    }
  }

  it('never takes an exclamation for a question', () => {
    assert.equal(isQuestion('Gehen wir!', 'de'), false);
  });

  it('counts for the code that asks whether the learner wants to know something', () => {
    assert.equal(asksForSomething('dónde está el baño', 'es'), true);
    assert.equal(asksForSomething('quiero el baño', 'es'), false);
  });
});

describe('words that only look like a no', () => {
  it('are none', () => {
    assert.equal(hasNegation('Komedi film seviyorum.', 'tr'), false);
    assert.equal(hasNegation('No pasa nada.', 'es'), false);
    assert.equal(hasNegation('Ben almayayım.', 'tr'), true);
  });
});
