import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { withSoundMarks } from '#app/lib/own-course/assemble';
import { doubtsOf, faultsOf, fullSentence, toExercise } from '#app/lib/own-course/check';
import type { ItemDraft } from '#app/lib/own-course/draft';
import { toUnit } from '#app/lib/own-course/to-unit';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';
import { item } from './fixtures';

const faults = (draft: ItemDraft): string =>
  faultsOf({ exercise: toExercise({ id: '1.01', item: draft, explainIn: 'en' }), lang: 'tr', mistakes: ['person'] }).join('. ');

function checksOf(solvedBlind: number) {
  const { checked } = sampleCourse();
  return toUnit(sampleCourse({ checked: { ...checked, solvedBlind } }), samplePart()).unit.checks;
}

describe('what code finds without a model', () => {
  it('faults a mark that is left in an answer or stands in an exercise', () => {
    const gap = item('Ankara');
    assert.equal(faults(gap), '');
    assert.match(faults({ ...gap, type: 'gap', sentence: 'Ali Ankara ___.', hint: null, answers: ['(noch|mal) oturuyor'] }), /mark of a pattern/u);
    assert.match(faults({ ...gap, situation: 'He {sits}.' }), /bars or braces/u);
  });

  it('suspects a repeated sentence, a hint that answers and a chip that shows it comes first', () => {
    const gap = item('Ankara');
    const taken = new Set([fullSentence(gap, 'tr')]);
    assert.deepEqual(doubtsOf({ item: gap, lang: 'tr', taken }), ['this sentence stands in the part already']);
    const hinted = { ...gap, type: 'gap' as const, sentence: 'Ali Ankara ___.', hint: 'oturuyor', answers: ['oturuyor'] };
    assert.deepEqual(doubtsOf({ item: hinted, lang: 'tr', taken: new Set() }), ['the hint gives the answer away']);
    const order: ItemDraft = { ...translated(), type: 'order', chips: ['Evde', 'oturuyor', 'şimdi'], answers: ['Evde şimdi oturuyor.'] };
    assert.equal(doubtsOf({ item: order, lang: 'tr', taken: new Set() }).length, 2);
  });

  it('takes a lone bar or an open brace off a text of the card', () => {
    assert.equal(withSoundMarks('al|mış'), 'almış');
    assert.equal(withSoundMarks('Add {mal here, not {de}.'), 'Add mal here, not de.');
    assert.equal(withSoundMarks('gel|miş| with {mi}'), 'gel|miş| with {mi}');
  });

  it('lets the whole word be typed when a wrong answer does not go on from the hint', () => {
    const gap = { ...sampleItem('ex0001'), type: 'gap' as const, sentence: 'Hava ___.', hint: 'zor', answers: ['zormuş'], wrong: [{ answer: 'zormus', mistake: 'person' }] };
    const modeOf = (wrong: string) => {
      const part = samplePart({ items: [{ ...gap, wrong: [{ answer: wrong, mistake: 'person' }] }, ...samplePart().items.slice(1)] });
      const [exercise] = toUnit(sampleCourse({ parts: [part] }), part).unit.items;
      assert.ok(exercise?.type === 'gap');
      return resolveAnswerMode(exercise, 'tr').mode;
    };
    assert.equal(modeOf('zormus'), 'ending');
    assert.equal(modeOf('zor'), 'whole');
  });

  it('says "solved-once" only when every exercise was solved', () => {
    assert.deepEqual(checksOf(8), ['schema', 'keys', 'solved-once']);
    assert.deepEqual(checksOf(7), ['schema', 'keys']);
  });
});

function translated(): ItemDraft {
  return { type: 'translate', answers: ['Evde.'], before: null, other: [], situation: null, meaning: 'At home.', wrong: [], why: null };
}
