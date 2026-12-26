import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ownCourseSchema, ownItemSchema, type OwnItem } from '#app/lib/own-course/format';
import { toUnit } from '#app/lib/own-course/to-unit';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const gap = sampleItem('ex0001');
const context = { lang: 'tr', knownForms: new Set<string>(), nudged: false } as const;
const takes = (item: OwnItem): boolean => ownItemSchema.safeParse(item).success;

describe('the file of an own course', () => {
  it('takes letters of the course language only as composed Latin', () => {
    assert.equal(takes({ ...gap, answers: ['oturuyor', 'gidiyor'] }), true);
    // A Cyrillic "o" and a "g" with a loose breve: neither can be typed.
    assert.equal(takes({ ...gap, answers: ['\u043Eturuyor'] }), false);
    assert.equal(takes({ ...gap, answers: ['g\u0306it'] }), false);
  });

  it('holds no address, also without "http"', () => {
    for (const meaning of ['see t.me/abc', 'write @somebody', '#tag', 'call 123456789', 'half \uD83D']) {
      assert.equal(takes({ ...gap, meaning }), false, meaning);
    }
  });

  it('has no third kind of option in a "choose"', () => {
    const choose = { ...gap, type: 'choose' as const, sentence: 'Ali evde ___.', hint: null, answers: ['oturuyor'], wrong: [{ answer: 'oturdu', mistake: 'person' }, { answer: 'oturur', mistake: 'person' }], other: [] };
    assert.equal(takes(choose), true);
    assert.equal(takes({ ...choose, other: [{ answer: 'oturmakta', says: 'More formal.' }] }), false);
  });

  it('answers "other" with a nudge and what it says, never with a miss', () => {
    const part = samplePart({ items: [{ ...gap, other: [{ answer: 'oturmakta', says: 'More formal.' }] }, ...samplePart().items.slice(1)] });
    const course = ownCourseSchema.parse(sampleCourse({ parts: [part] }));
    const [exercise] = toUnit(course, course.parts[0] ?? part).unit.items;
    assert.ok(exercise);

    assert.equal(exercise.id, `own:${course.id}:ex0001`);
    assert.deepEqual(checkItem(exercise, 'oturmakta', context), { kind: 'nudge', reason: { says: { en: 'More formal.', de: 'More formal.' } } });
    // Also the second time.
    assert.equal(checkItem(exercise, 'oturmakta', { ...context, nudged: true }).kind, 'nudge');
  });
});
