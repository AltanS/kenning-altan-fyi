import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildBlind } from '../../../scripts/ai-gates/blind';
import { parseItemFile } from '../../../scripts/ai-gates/items';
import type { RunLine } from '../../../scripts/ai-gates/lines';
import { embed, readerPage, screensOf } from '../../../scripts/ai-gates/read';

const sentences = parseItemFile(
  JSON.stringify({
    feature: 'explain-sentence',
    target: 'de',
    seen: false,
    items: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
      id,
      texts: { de: `Satz ${id}`, en: `Sentence ${id}`, es: 'x', tr: 'y' },
    })),
  }),
  { feature: 'explain-sentence', target: 'de' },
);

const talks = parseItemFile(
  JSON.stringify({
    feature: 'talk',
    target: 'de',
    seen: false,
    items: [
      {
        id: 't',
        scene: {
          id: 't',
          lang: 'de',
          address: 'Sie',
          talk: {
            role: 'Verkäuferin',
            facts: ['Ein Brot kostet 2 Euro.'],
            lines: ['Ja.', 'Gern.', 'Bitte.'],
            unknown: 'Das weiß ich nicht.',
            opening: 'Guten Tag!',
            close: 'Tschüss!',
            maxTurns: 5,
            matters: [{ id: 'm', answers: [], asks: [] }],
          },
        },
        talks: [['Hallo.', 'Wie sagt man das?', 'Ein Brot.']],
      },
    ],
  }),
  { feature: 'talk', target: 'de' },
);

const items = (feature: string) => (feature === 'talk' ? talks : sentences);

function run(modelId: string, shown: (id: string) => string | null): RunLine[] {
  return ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
    tier: modelId.includes('gguf') ? 'd' : 'c',
    modelId,
    feature: 'explain-sentence',
    target: 'de',
    source: 'en',
    itemId: id,
    promptHash: 'p',
    itemsHash: 'i',
    shown: shown(id),
    failure: shown(id) === null ? 'not-in-sentence' : null,
    raw: ['litert said something'],
    tokens: 1,
    ms: 1,
    startedAt: '',
  }));
}

const first = run('gemma-4-E4B-it-web@3904d826', (id) => (id === 'a' ? null : 'same = same'));
const second = run('gemma-4-E4B-it-qat-UD-Q4_K_XL@gguf', () => 'same = same');

describe('blind', () => {
  const { blind, key } = buildBlind({ runs: [first, second], seed: 7, items });

  it('names no model, tier, runtime, file or reason', () => {
    assert.doesNotMatch(JSON.stringify(blind), /gemma|e4b|wllama|litert|tier|gguf|not-in-sentence|run-/i);
  });

  it('keeps both outputs, a refused one as null, and says in the key who is who', () => {
    assert.equal(blind.items.length, 6);
    for (const item of blind.items) {
      const { id, A, B } = key.items[item.n];
      const refusedSide = A.modelId === first[0].modelId ? item.A : item.B;
      assert.equal(refusedSide, id.endsWith('|a') ? null : 'same = same');
      assert.notEqual(A.modelId, B?.modelId);
    }
    assert.equal(
      blind.items.find((item) => key.items[item.n].id.endsWith('|b'))?.given,
      'German: Satz b\nEnglish: Sentence b',
    );
  });

  it('puts items and sides in a random order that the seed repeats', () => {
    const again = buildBlind({ runs: [first, second], seed: 7, items });
    assert.deepEqual(again, buildBlind({ runs: [first, second], seed: 7, items }));
    const sides = Object.values(key.items).map((item) => item.A.tier);
    assert.equal(new Set(sides).size, 2);
    const other = buildBlind({ runs: [first, second], seed: 8, items });
    assert.notDeepEqual(
      Object.values(other.key.items).map((item) => item.id),
      Object.values(key.items).map((item) => item.id),
    );
  });

  it('has only A for one run and leaves out what one run has not made', () => {
    assert.ok(buildBlind({ runs: [first], seed: 1, items }).blind.items.every((item) => item.B === undefined));
    assert.equal(buildBlind({ runs: [first, second.slice(1)], seed: 1, items }).skipped, 1);
  });

  it('numbers from 1, or from the given first item, in the same order', () => {
    assert.deepEqual(buildBlind({ runs: [first, second], seed: 7, first: 1, items }), { blind, key, skipped: 0 });
    const later = buildBlind({ runs: [first, second], seed: 7, first: 101, items });
    assert.deepEqual(
      later.blind.items.map((item) => item.n),
      [101, 102, 103, 104, 105, 106],
    );
    assert.deepEqual(Object.keys(later.key.items), ['101', '102', '103', '104', '105', '106']);
    assert.deepEqual(Object.values(later.key.items), Object.values(key.items));
  });

  it('refuses two runs of one model and tier', () => {
    assert.throws(() => buildBlind({ runs: [first, first], seed: 1, items }), /same model/);
  });
});

const turn = (says: string, line: string | null) => ({ says, line, aside: null, ended: false, by: [], ms: 1 });

describe('a talk', () => {
  const talkRun: RunLine[] = [
    {
      ...first[0],
      feature: 'talk',
      source: null,
      itemId: 't#1',
      shown: null,
      turns: [turn('Hallo.', 'Bitte?'), turn('Wie sagt man das?', null), turn('Ein Brot.', 'Gern.')],
    },
  ];
  const { blind } = buildBlind({ runs: [talkRun], seed: 1, items });

  it('is one item with the card and the dialogue', () => {
    assert.deepEqual(blind.items[0].given, {
      role: 'Verkäuferin',
      facts: ['Ein Brot kostet 2 Euro.'],
      opening: 'Guten Tag!',
    });
    assert.deepEqual(blind.items[0].A, [
      { learner: 'Hallo.', partner: 'Bitte?' },
      { learner: 'Wie sagt man das?', partner: null },
      { learner: 'Ein Brot.', partner: 'Gern.' },
    ]);
  });

  it('gives the reader one screen per partner line, with the silent turn in the dialogue', () => {
    const screens = screensOf(blind, 'de');
    assert.deepEqual(
      screens.map((screen) => [screen.line, screen.output]),
      [
        [0, 'Bitte?'],
        [2, 'Gern.'],
      ],
    );
    assert.match(screens[1].given, /Learner: Wie sagt man das\?\nLearner: Ein Brot\.$/);
    assert.deepEqual(screensOf(blind, 'tr'), []);
  });
});

describe('the reader page', () => {
  const hostile = '</script><img src=x onerror=alert(1)>';

  it('lets no text end its script tag and writes none as markup', () => {
    const screens = [{ n: 1, letter: 'A' as const, help: '', given: hostile, output: hostile }];
    const page = readerPage({ screens, lang: 'de', id: 'x' });
    assert.ok(!page.includes(hostile));
    assert.doesNotMatch(page, /innerHTML|https?:|border-radius/);
    assert.equal(JSON.parse(embed(JSON.stringify(hostile))), hostile);
  });
});
