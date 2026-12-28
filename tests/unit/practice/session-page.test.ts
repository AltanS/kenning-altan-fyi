/** What stands around the exercise: the bar above it, the rule beside it, and the meaning in its sentence. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cueInSentence } from '#app/components/practice/session/exercise/cue-in-sentence';
import { progressSegments } from '#app/components/practice/session/progress-segments';
import { railUnit } from '#app/components/practice/session/rail-unit';
import type { Task } from '#app/components/practice/session/task';
import type { LineStatus } from '#app/components/practice/session/written-line';
import { gap, unit } from './helpers';

const first = unit(1);
const second = unit(2);
const rule: Task = { kind: 'rule', unit: first, form: 'full' };
const exercise = (of: typeof first | null): Task => ({
  kind: 'exercise',
  item: gap('g'),
  recordKey: 's:tr:tr.a1.01',
  unit: of,
  word: null,
});

const queueOf = (...tasks: Task[]) => tasks.map((task, at) => ({ id: `${at}`, task }));
const linesOf = (...statuses: LineStatus[]) => statuses.map((status) => ({ status }));

describe('the bar of a session', () => {
  it('gives each answer its own step, also after a rule that leaves no line', () => {
    const queue = queueOf(rule, exercise(first), exercise(first), exercise(first), exercise(first));
    const segments = progressSegments({ before: 0, queue, index: 3, written: linesOf('right', 'missed') });
    assert.deepEqual(
      segments.map(({ state }) => state),
      ['done', 'right', 'missed', 'current', 'open'],
    );
  });

  it('calls no repeat and nothing from an earlier visit right', () => {
    const queue = queueOf(exercise(first), exercise(first));
    const segments = progressSegments({ before: 2, queue, index: 2, written: linesOf('judged', 'repeat') });
    assert.deepEqual(
      segments.map(({ state }) => state),
      ['done', 'done', 'right', 'done'],
    );
    assert.equal(new Set(segments.map(({ id }) => id)).size, 4);
  });
});

describe('the rule beside the exercise', () => {
  it('is the one of the exercise, or else the last one that was met', () => {
    const queue = queueOf(rule, exercise(first), exercise(null), exercise(second));
    assert.equal(railUnit({ queue, index: 1 })?.id, first.id);
    assert.equal(railUnit({ queue, index: 2 })?.id, first.id);
    assert.equal(railUnit({ queue, index: 3 })?.id, second.id);
  });

  it('does not stand beside itself, and gives no rule away before it was met', () => {
    assert.equal(railUnit({ queue: queueOf(rule), index: 0 }), null);
    assert.equal(railUnit({ queue: queueOf(exercise(null), rule), index: 0 }), null);
    assert.equal(railUnit({ queue: queueOf(rule), index: 1 }), null);
  });
});

describe('the asked meaning in the translated sentence', () => {
  it('is found as a whole word, with the letters of the sentence', () => {
    const sentence = 'Bad weather is not badly missed.';
    assert.deepEqual(cueInSentence({ sentence, meaning: 'bad' }), {
      before: '',
      cue: 'Bad',
      after: ' weather is not badly missed.',
    });
    assert.equal(cueInSentence({ sentence: 'He slept badly.', meaning: 'bad' }), null);
  });

  it('is one of several meanings, and any sign in it is only a sign', () => {
    assert.equal(cueInSentence({ sentence: 'An awful film.', meaning: 'bad, awful' })?.cue, 'awful');
    assert.equal(cueInSentence({ sentence: 'Is it here?', meaning: 'here (?' }), null);
  });
});
