/** What our own runs say about a model: one line of information, for the way of asking of today only. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { askHashOf } from '#app/lib/ai/tutor/ask-hash';
import { rowOf, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { infoIn, infoOf, type InfoAsked } from '#app/lib/ai/tutor/results';
import resultsFile from '#app/lib/ai/tutor/results.json';
import { resultsSchema } from '#app/lib/ai/tutor/results-schema';
import { itemsHash } from '../../../scripts/ai-gates/hash';
import { listItemFiles } from '../../../scripts/ai-gates/items';
import { readResults } from '../../../scripts/ai-gates/results-file';
import { learnerLinesHash } from '../../../scripts/tutor-bench/learner-lines';

const E4B = { family: 'gemma-4-e4b', cls: 'small' } as const;
const ASKED: InfoAsked = { ...E4B, move: 'talk-scene', lang: 'de' };

function run(over: Partial<TestResult> = {}): TestResult {
  return {
    family: E4B.family,
    modelId: 'gemma-4-E4B-it-web@3904d826',
    via: 'device',
    move: 'talk-scene',
    lang: 'de',
    source: null,
    samples: 60,
    wrong: 1,
    misfit: 6,
    askHash: askHashOf(ASKED),
    itemsHash: 'b'.repeat(64),
    judges: ['a', 'b'],
    readBy: '',
    readAt: '',
    ...over,
  };
}

const standing = (...runs: TestResult[]): string => infoIn(runs, ASKED).standing;

describe('what the app says about a tested model', () => {
  it('is that the judges found it good enough, up to 1 wrong in 60 and 3 in 100, and 10 odd in 100', () => {
    assert.deepEqual(infoIn([run()], ASKED), {
      standing: 'judged',
      family: E4B.family,
      lang: 'de',
      samples: 60,
      wrong: 1,
      misfit: 6,
      readBy: null,
    });
    assert.equal(standing(run({ samples: 100, wrong: 3, misfit: 10 })), 'judged');
  });

  it('is that it is weak above a limit, with the numbers', () => {
    for (const over of [{ wrong: 2 }, { misfit: 7 }, { samples: 100, wrong: 4 }, { samples: 100, misfit: 11 }])
      assert.equal(standing(run(over)), 'weak', JSON.stringify(over));
    assert.equal(infoIn([run({ wrong: 2 })], ASKED).wrong, 2);
  });

  it('is who has read it, when a person has', () => {
    const line = infoIn([run({ readBy: 'Ada', readAt: '2026-12-26' })], ASKED);
    assert.deepEqual([line.standing, line.readBy], ['read', 'Ada']);
  });

  it('is nothing without a run, with too few lines, or for another way of asking', () => {
    const silent = {
      standing: 'untested',
      family: E4B.family,
      lang: 'de',
      samples: null,
      wrong: null,
      misfit: null,
      readBy: null,
    };
    for (const runs of [
      [],
      [run({ samples: 59 })],
      [run({ askHash: 'c'.repeat(64) })],
      [run({ lang: 'tr' })],
      [run({ move: 'talk-free' })],
      [run({ family: 'other' })],
    ]) {
      assert.deepEqual(infoIn(runs, ASKED), silent);
    }
    // The learner chose another class in the settings, so the model is asked in a way that nobody has tested with it.
    assert.equal(infoIn([run()], { ...ASKED, cls: 'capable' }).standing, 'untested');
  });

  it('adds up the runs of a family, and names a reader only when a person has read each of them', () => {
    const parts = [
      run({ samples: 30, wrong: 1, misfit: 2, readBy: 'Ada' }),
      run({ modelId: 'gemma4:e4b', via: 'ollama', samples: 40, wrong: 0, misfit: 3, readBy: 'Ada' }),
    ];
    const line = infoIn(parts, ASKED);
    assert.deepEqual([line.standing, line.samples, line.wrong, line.misfit], ['read', 70, 1, 5]);
    assert.equal(standing(...parts, run({ source: 'en', wrong: 0, misfit: 0 })), 'judged');
    assert.equal(standing(...parts, run({ source: 'en', askHash: 'c'.repeat(64), wrong: 60 })), 'read');
  });

  it('is that the talk of the second round on the device was weak (docs/ai-models.md)', () => {
    const round = [
      ['de', 216, 7, 66],
      ['en', 216, 9, 52],
      ['es', 214, 12, 67],
      ['tr', 216, 5, 72],
    ] as const;
    for (const [lang, samples, wrong, misfit] of round)
      assert.equal(infoIn([run({ lang, samples, wrong, misfit })], { ...ASKED, lang }).standing, 'weak', lang);
  });
});

/** The fingerprints of the test items of today. scripts/ai-gates has translations of its own for two languages. */
function itemsOf({ move, lang }: TestResult): string[] {
  switch (move) {
    case 'talk-scene':
      return [itemsHash('talk', lang)];
    case 'sentence-parts':
      return [itemsHash('explain-sentence', lang)];
    case 'more-examples':
      return [itemsHash('more-examples', lang)];
    case 'second-translation':
      return [
        itemsHash('explain-sentence', lang),
        ...listItemFiles({ feature: 'translate', target: lang }).map(() => itemsHash('translate', lang)),
      ];
    case 'corrections':
    case 'second-look':
      return [learnerLinesHash(lang)];
    default:
      throw new Error('No script tests ' + move);
  }
}

describe('the results that the app carries', () => {
  const results = resultsSchema.parse(resultsFile);

  it('are of the ways of asking and the test items of today, each by two judges', () => {
    for (const result of results) {
      const name = [result.move, result.modelId, result.lang].join(' ');
      const { family, cls } = rowOf(result.modelId, result.via === 'device' ? 'device' : 'cloud');
      assert.equal(result.family, family, name);
      assert.equal(
        result.askHash,
        askHashOf({ family, cls, move: result.move }),
        name + ': run the bench again, then results.ts',
      );
      assert.ok(itemsOf(result).includes(result.itemsHash), name + ': other items');
      assert.ok(result.judges.length >= 2, name);
    }
  });

  it('are the ones that the app shows', () => {
    assert.ok(results.length > 0);
    assert.deepEqual(readResults(), results);
    for (const { family, modelId, via, move, lang } of results) {
      const { cls } = rowOf(modelId, via === 'device' ? 'device' : 'cloud');
      assert.equal(infoOf({ family, cls, move, lang }).family, family);
    }
  });
});
