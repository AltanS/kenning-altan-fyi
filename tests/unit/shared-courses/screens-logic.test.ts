/** Which state shows what, which version counts as here, and what goes out when a course is sent. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parsePublicName } from '#app/lib/authorship/public-name';
import type { ShareAnswerOrNot } from '#app/lib/shared-courses/client';
import type { OwnSharedCourse, ShareRequest } from '#app/lib/shared-courses/contract';
import { courseCounts, exerciseChanges, hereOf } from '#app/lib/shared-courses/course-facts';
import { readFilters, withFilter } from '#app/lib/shared-courses/list-filters';
import { sendCourse } from '#app/lib/shared-courses/send-course';
import { sendActionOf, shareStandingOf, sheetViewOf } from '#app/lib/shared-courses/share-state';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const course = sampleCourse();

function entry(state: OwnSharedCourse['state'], version: number, more: Partial<OwnSharedCourse> = {}): OwnSharedCourse {
  const { id, title, lang, level, explainIn } = course;
  return { id, title, lang, level, explainIn, state, version, sharedBy: 'Kenji', reason: null, day: '2026-12-27', ...more };
}

const standing = (versions: OwnSharedCourse[], localVersion = 1) => shareStandingOf({ versions, courseId: course.id, localVersion });

describe('where a course stands in the community', () => {
  it('reads the state from all versions of the course', () => {
    const cases = [
      { versions: [], local: 1, kind: 'none', send: 'share', back: false },
      { versions: [entry('waiting', 1)], local: 1, kind: 'waiting', send: null, back: true },
      { versions: [entry('public', 1)], local: 1, kind: 'public', send: null, back: true },
      { versions: [entry('public', 1)], local: 2, kind: 'changed', send: 'new', back: true },
      { versions: [entry('public', 1), entry('waiting', 2)], local: 2, kind: 'new-waiting', send: null, back: true },
      { versions: [entry('waiting', 1)], local: 2, kind: 'waiting', send: 'newer', back: true },
      { versions: [entry('public', 1), entry('waiting', 2)], local: 3, kind: 'new-waiting', send: 'newer', back: true },
      { versions: [entry('refused', 1, { reason: 'Why.' })], local: 1, kind: 'refused', send: 'again', back: false },
      { versions: [entry('public', 1), entry('refused', 2)], local: 2, kind: 'refused', send: 'again', back: true },
      { versions: [entry('withdrawn', 1)], local: 1, kind: 'withdrawn', send: 'again', back: false },
      { versions: [entry('taken-down', 1)], local: 1, kind: 'taken-down', send: 'again', back: false },
    ] as const;
    for (const { versions, local, kind, send, back } of cases) {
      const got = standing([...versions], local);
      assert.deepEqual([got.state.kind, sendActionOf(got.state), got.canTakeBack], [kind, send, back], kind);
    }
  });

  it('ignores other courses', () => {
    assert.equal(standing([entry('public', 1, { id: 'bbbbbbbbbbbbbbbb' })]).state.kind, 'none');
  });

  it('asks for an account only when the server said that nobody is signed in', () => {
    assert.equal(sheetViewOf({ isOpen: true, userId: 3, meStatus: 'unknown' }), 'form');
    assert.equal(sheetViewOf({ isOpen: true, userId: null, meStatus: 'known' }), 'account');
    assert.equal(sheetViewOf({ isOpen: true, userId: null, meStatus: 'unknown' }), 'unsure');
  });
});

describe('versions', () => {
  it('offers a new one only over an older one', () => {
    assert.equal(hereOf({ local: null, offered: 2 }), 'absent');
    assert.equal(hereOf({ local: 1, offered: 2 }), 'older');
    assert.equal(hereOf({ local: 2, offered: 2 }), 'same');
    assert.equal(hereOf({ local: 3, offered: 2 }), 'same');
  });

  it('counts what changes by the id of the exercise', () => {
    const [part] = course.parts;
    assert.ok(part !== undefined);
    const [first, , ...rest] = part.items;
    assert.ok(first !== undefined);
    const next = sampleCourse({ parts: [samplePart({ items: [{ ...first, meaning: 'Another.' }, ...rest, sampleItem('1.99')] })] });
    assert.deepEqual(exerciseChanges({ from: course, to: next }), { changed: 1, added: 1, removed: 1 });
    assert.equal(courseCounts(course).parts, 1);
  });
});

describe('the filters of the list', () => {
  const learner = { lang: 'tr', explainIn: 'en' } as const;

  it('start as the learner is, and keep a choice of "all"', () => {
    assert.deepEqual(readFilters(new URLSearchParams(), learner), { lang: 'tr', level: undefined, explainIn: 'en', page: 1 });
    assert.deepEqual(readFilters(new URLSearchParams('lang=all&level=B1&explainIn=xx&page=-2'), learner), { lang: undefined, level: 'B1', explainIn: 'en', page: 1 });
  });

  it('go back to the first page when a filter changes', () => {
    assert.equal(withFilter(new URLSearchParams('page=3'), { name: 'level', value: 'A1' }).toString(), 'level=A1');
  });
});

async function sendNamed(name: string, answer: ShareAnswerOrNot, sent: ShareRequest[] = []) {
  const client = {
    share: async ({ request }: { userId: number; request: ShareRequest }) => {
      sent.push(request);
      return answer;
    },
  };
  return sendCourse({ userId: 1, course, licenceId: 'cc0-1.0', name, parseName: parsePublicName, client });
}
describe('sending a course', () => {
  const taken: ShareAnswerOrNot = { ok: true, value: { id: course.id, version: 1, state: 'waiting' } };

  it('sends no name for an empty field', async () => {
    const sent: ShareRequest[] = [];
    assert.deepEqual(await sendNamed('  ', taken, sent), { kind: 'waiting' });
    assert.equal(sent[0]?.publicName, null);  });

  it('stops a name that the server would refuse, before anything leaves', async () => {
    const sent: ShareRequest[] = [];
    assert.deepEqual(await sendNamed('admin', taken, sent), { kind: 'problem', problem: 'invalid-name' });
    assert.equal(sent.length, 0);
  });

  it('counts the faults and names the size', async () => {
    const faults = [{ at: '1.01', says: 'x' }, { at: '1.02', says: 'y' }];
    assert.deepEqual(await sendNamed('Kenji', { ok: false, problem: 'invalid-course', faults }), { kind: 'faults', count: 2 });
    const large = await sendNamed('Kenji', { ok: false, problem: 'course-too-large', faults: [] });
    assert.equal(large.kind, 'too-large');
  });
});
