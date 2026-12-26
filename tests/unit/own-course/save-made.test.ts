/** A finished course goes from the maker to the shelf. The run is thrown away right after, so nothing may be lost here. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { OwnCourse } from '#app/lib/own-course/format';
import { createSaveMade, type SaveMade } from '#app/lib/own-course/save-made';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { createMemoryStore } from '#app/lib/store/memory';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { NOW } from '../store/fixtures';
import { aCourse, aPart, COURSE_ID } from './courses';

let shelf: Shelf;
let saveMade: SaveMade;

beforeEach(() => {
  shelf = createShelf({ store: createMemoryStore({ fold: foldCard, now: () => NOW }), now: () => NOW });
  saveMade = createSaveMade(shelf);
});

const how = (value: OwnCourse['madeBy']['how']): Pick<OwnCourse, 'madeBy'> => ({ madeBy: { ...aCourse().madeBy, how: value } });

/** The same part with exercises of its own, as after "Write this part again". */
const writtenAgain = (id: string) => {
  const part = aPart(id);
  return { ...part, items: part.items.map((item, index) => Object.assign(item, { id: `new${id}${index}`.slice(0, 6) })) };
};
const idsOf = (course: OwnCourse | undefined, at: number): string[] => (course?.parts[at]?.items ?? []).map(({ id }) => id);
/** One exercise more than a part needs, so that one can be taken out. */
const roomy = (id: string) => {
  const part = aPart(id);
  return { ...part, items: [...part.items, ...aPart(id).items.slice(0, 1).map((item) => Object.assign(item, { id: `${id}more` }))] };
};

const full = async (): Promise<never> => {
  throw new Error('The disk is full.');
};

describe('saving a finished course', () => {
  it('puts a new one on the shelf, and says where it came from', async () => {
    for (const [index, [made, from]] of ([['run', 'made'], ['paste', 'pasted'], ['file', 'file']] as const).entries()) {
      const id = `${index}`.padStart(16, 'a');
      await saveMade(aCourse({ id, ...how(made) }));
      assert.deepEqual((await shelf.get(id))?.origin, { from });
    }
  });

  it('puts the version with the new part in the place of the old one, and the origin stays', async () => {
    await shelf.save({ course: aCourse({ parts: [aPart('p1'), aPart('p2')] }), origin: { from: 'file' } });
    const next = aCourse({ version: 2, parts: [aPart('p1'), writtenAgain('p2')] });
    await saveMade(next);
    assert.deepEqual(await shelf.get(COURSE_ID), { course: next, origin: { from: 'file' }, addedAt: NOW });
  });

  it('keeps the new part and what was taken out meanwhile', async () => {
    const [first, second] = [roomy('p1'), aPart('p2')];
    await shelf.save({ course: aCourse({ parts: [first, second] }), origin: { from: 'made' } });
    // The run reads version 1. While it writes, the learner takes one exercise out, which is version 2 as well.
    await shelf.replace({ course: aCourse({ version: 2, parts: [{ ...first, items: first.items.slice(1) }, second] }) });
    await saveMade(aCourse({ version: 2, parts: [first, writtenAgain('p2')] }));
    const course = (await shelf.get(COURSE_ID))?.course;
    assert.equal(course?.version, 3);
    assert.deepEqual(idsOf(course, 0), first.items.slice(1).map(({ id }) => id));
    assert.deepEqual(idsOf(course, 1), writtenAgain('p2').items.map(({ id }) => id));
  });

  it('writes nothing the second time', async () => {
    const course = aCourse({ parts: [roomy('p1')] });
    await saveMade(course);
    await saveMade(course);
    assert.equal((await shelf.get(COURSE_ID))?.course.version, 1);
    // And it does not bring back what was taken out after the first save.
    const without = aCourse({ version: 2, parts: [{ ...roomy('p1'), items: roomy('p1').items.slice(1) }] });
    await shelf.replace({ course: without });
    await saveMade(course);
    assert.deepEqual((await shelf.get(COURSE_ID))?.course, without);
  });

  it('fails when the row could not be written, so that the run stays', async () => {
    await assert.rejects(createSaveMade({ ...shelf, save: full })(aCourse()), /full/u);
    await shelf.save({ course: aCourse(), origin: { from: 'made' } });
    await assert.rejects(createSaveMade({ ...shelf, replace: full })(aCourse({ version: 2, parts: [writtenAgain('p1')] })), /full/u);
    assert.equal((await shelf.get(COURSE_ID))?.course.version, 1);
  });
});
