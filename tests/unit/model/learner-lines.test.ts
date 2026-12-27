/** The learner lines with a known key. A mistake in this file would count as a mistake of every model. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalise } from '#app/lib/tutor/check/normalise';
import { LANGS } from '#app/lib/lang';
import { keyedAs, pairsOf, readLearnerLines, talksOf } from '../../../scripts/tutor-bench/learner-lines';

/**
 * Their key says the same with other marks, so they test nothing. A changed file makes every result of its language old,
 * so they are replaced together with the next run of the bench.
 */
const TEST_NOTHING = new Set([
  "I've been learning English for two years.",
  'Köpekten korkuyor musunuz ben korkuyorum.',
]);

describe('the learner lines', () => {
  for (const lang of LANGS) {
    const file = readLearnerLines(lang);
    const plain = (text: string): string => normalise(text, lang);

    it('are 90 with a fault, 40 right ones and 10 about something else, and none stands twice: ' + lang, () => {
      assert.deepEqual([file.faulty.length, file.right.length, file.other.length], [90, 40, 10]);
      const lines = [
        ...file.faulty.map(([line]) => line),
        ...file.right.map(([line]) => line),
        ...file.other.map(([line]) => line),
      ].map(plain);
      assert.deepEqual(
        lines.filter((line, at) => lines.indexOf(line) !== at),
        [],
      );
    });

    it('have keys that differ from the line in more than marks and capital letters: ' + lang, () => {
      const same = [...file.faulty, ...file.right, ...file.other].filter(([line, ...keys]) =>
        keys.map(plain).includes(plain(line)),
      );
      assert.deepEqual(
        same.map(([line]) => line).filter((line) => !TEST_NOTHING.has(line)),
        [],
      );
    });

    it('make 18 talks with every faulty line, and 80 pairs, half of them right: ' + lang, () => {
      const talks = talksOf(file);
      const said = new Set(
        talks.flatMap(({ lines }) => lines.filter(({ who }) => who === 'learner').map(({ text }) => text)),
      );
      assert.equal(talks.length, 18);
      assert.ok(file.faulty.every(([line]) => said.has(line)));
      const pairs = pairsOf(file);
      assert.deepEqual(
        [pairs.length, pairs.filter(({ isRight }) => isRight).length, new Set(pairs.map(({ id }) => id)).size],
        [80, 40, 80],
      );
    });
  }

  it('say of a suggestion whether the key knows it', () => {
    const file = readLearnerLines('de');
    const [[faulty = '', key = ''] = []] = file.faulty;
    const [[right = '', other = ''] = []] = file.right;
    assert.equal(keyedAs(file, { said: faulty, better: key.toUpperCase() }), 'fixed');
    assert.equal(keyedAs(file, { said: faulty, better: 'Etwas anderes.' }), 'open');
    assert.equal(keyedAs(file, { said: right, better: other }), 'not-needed');
  });
});
