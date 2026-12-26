/** A second version is read faster when the page can say what is new in it, so it must never call a new text old. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { whatIsNew, withReported } from '#app/lib/shared-courses/what-is-new';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const [first, second] = [samplePart(), samplePart({ id: 'p2', title: 'At school' })];
const before = sampleCourse({ parts: [first, second] });

describe('what is new in a version', () => {
  it('is nothing when only the title, the day or the order of the parts is another', () => {
    const now = { ...before, version: 2, title: 'Another title', parts: [second, first] };
    assert.deepEqual(whatIsNew({ now, before }), { parts: [], exercises: [] });
  });

  it('is an exercise with another text, and not one with another number', () => {
    const items = [sampleItem('1.20', 'Ankara'), { ...sampleItem('1.02', 'İzmir'), meaning: 'Ali likes İzmir.' }, sampleItem('1.21', 'Rize')];
    const now = { ...before, parts: [{ ...first, items }, second] };
    assert.deepEqual(whatIsNew({ now, before }), { parts: [], exercises: ['1.02', '1.21'] });
  });

  it('is shown together with what was reported', () => {
    const news = withReported({ parts: [], exercises: ['1.02'] }, [{ exerciseId: '1.05' }, { exerciseId: null }]);
    assert.deepEqual(news, { parts: [], exercises: ['1.02', '1.05'] });
  });

  it('is a part with another rule, mistake, word or line of its dialogue', () => {
    const changed = [
      { rule: { ...first.rule, body: 'Another text.' } },
      { mistakes: [{ id: 'person', say: 'Another sentence.' }] },
      { words: [] },
      { dialogue: null },
    ];
    for (const change of changed) {
      assert.deepEqual(whatIsNew({ now: { ...before, parts: [{ ...first, ...change }, second] }, before }), { parts: ['p1'], exercises: [] });
    }
  });
});
