import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { unitSchema } from '../../../content/schema.ts';
import { readPasted } from '#app/lib/own-course/paste';
import { toUnit } from '#app/lib/own-course/to-unit';
import { PART, PLAN, WISH } from './fixtures';

describe('a part as a unit', () => {
  it('reads as a unit of a course, with its situation and its own ids', () => {
    const items = PART.items.map((item) => ({ ...item, situation: 'You saw it yourself.' }));
    const pasted = readPasted(JSON.stringify({ ...PLAN, parts: [{ ...PART, items, title: 't', goal: 'g' }] }), {
      wish: WISH,
      courseId: 'abcdefgh12345678',
      day: '2026-12-26',
    });
    assert.ok(pasted.ok);
    const [part] = pasted.course.parts;
    assert.ok(part);

    const { unit, tags } = toUnit(pasted.course, part);

    unitSchema.parse(unit);
    assert.equal(unit.id, 'own:abcdefgh12345678:p1');
    assert.equal(unit.items[0]?.situation?.en, 'You saw it yourself.');
    assert.equal(unit.items[0]?.wrong[0]?.tag, tags[0]?.id);
  });
});
