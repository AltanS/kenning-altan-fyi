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
    assert.deepEqual(whatIsNew({ now, before }), { parts: [], exercises: [], isDialogueNew: false });
  });

  it('is an exercise with another text, and not one with another number', () => {
    const items = [sampleItem('ex0020', 'Ankara'), { ...sampleItem('ex0002', 'İzmir'), meaning: 'Ali likes İzmir.' }, sampleItem('ex0021', 'Rize')];
    const now = { ...before, parts: [{ ...first, items }, second] };
    assert.deepEqual(whatIsNew({ now, before }), { parts: [], exercises: ['ex0002', 'ex0021'], isDialogueNew: false });
  });

  it('is shown together with what was reported', () => {
    const news = withReported({ parts: [], exercises: ['ex0002'], isDialogueNew: false }, [{ exerciseId: 'ex0005' }, { exerciseId: null }]);
    assert.deepEqual(news, { parts: [], exercises: ['ex0002', 'ex0005'], isDialogueNew: false });
  });

  it('is a part with another rule, mistake or word', () => {
    const changed = [
      { rule: { ...first.rule, body: 'Another text.' } },
      { mistakes: [{ id: 'person', say: 'Another sentence.' }] },
      { words: [] },
    ];
    for (const change of changed) {
      assert.deepEqual(whatIsNew({ now: { ...before, parts: [{ ...first, ...change }, second] }, before }), { parts: ['p1'], exercises: [], isDialogueNew: false });
    }
  });

  it('is the dialogue when a line of it is another, and not when it is gone', () => {
    const dialogue = { title: 'On the phone', setting: 'Two friends talk.', lines: [{ who: 'Ali', text: 'Evde misin?', meaning: 'Are you at home?' }] };
    const isNew = (one: typeof dialogue | null, other: typeof dialogue | null): boolean => whatIsNew({ now: { ...before, dialogue: one }, before: { ...before, dialogue: other } }).isDialogueNew;
    assert.deepEqual([isNew(dialogue, null), isNew(dialogue, { ...dialogue, lines: [] }), isNew(dialogue, dialogue), isNew(null, dialogue)], [true, true, false, false]);
  });
});
