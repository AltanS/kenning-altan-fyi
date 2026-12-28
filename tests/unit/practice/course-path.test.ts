/** Which units the page of today shows of a longer course. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { UnitRow, UnitState } from '#app/components/practice/course/unit-states';
import { unitsAround } from '#app/components/practice/plan/course-path';
import { unit } from './helpers';

const COUNT = 12;

/** A course of twelve units with the learner at unit n. */
function courseAt(n: number, state: Extract<UnitState, 'now' | 'start'> = 'now'): UnitRow[] {
  return Array.from({ length: COUNT }, (_, index) => ({
    unit: unit(index + 1),
    n: index + 1,
    state: index + 1 === n ? state : 'later',
  }));
}

const shown = (rows: readonly UnitRow[]): number[] => unitsAround(rows).map((row) => row.n);

describe('the course on the page of today', () => {
  it('begins with unit 1 for a new learner', () => {
    assert.deepEqual(shown(courseAt(1, 'start')), [1, 2, 3, 4, 5, 6]);
  });

  it('keeps the unit before the one of now in sight', () => {
    assert.deepEqual(shown(courseAt(5)), [4, 5, 6, 7, 8, 9]);
  });

  it('shows as many units at the end of the course', () => {
    assert.deepEqual(shown(courseAt(COUNT)), [7, 8, 9, 10, 11, 12]);
  });

  it('shows the whole of a short course', () => {
    assert.deepEqual(shown(courseAt(2).slice(0, 3)), [1, 2, 3]);
  });
});
