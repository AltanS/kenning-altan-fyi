import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { createSeededRandom, shuffled } from '#app/lib/tutor/plan/random';
import { repairFutureEvents, resolveToday } from '#app/lib/tutor/schedule/clock';
import { foldCard, foldDay } from '#app/lib/tutor/schedule/fold';
import { rateAnswer } from '#app/lib/tutor/schedule/rate';
import { learningDay, NEVER, type AnswerEvent, type Rating, type ReviewEvent } from '#app/lib/tutor/types';
import { answer, mark } from './events';

const WORD = 'w:tr:kapı:de:r';
const SKILL = 's:de:de.a1.08';
const DAY = 20_000;
const local = (iso: string): number => Date.parse(`${iso}Z`);

describe('learning day', () => {
  it('starts at 04:00 local time', () => {
    const evening = learningDay(local('2026-03-10T23:00:00'), 0);
    assert.equal(learningDay(local('2026-03-11T00:30:00'), 0), evening);
    assert.equal(learningDay(local('2026-03-11T03:59:59'), 0), evening);
    assert.equal(learningDay(local('2026-03-11T04:00:00'), 0), evening + 1);
    assert.equal(learningDay(local('2026-03-10T02:00:00'), 120), evening);
  });

  it('counts one day across the summer time change', () => {
    const saturday = learningDay(local('2026-03-28T11:00:00'), 60);
    assert.equal(learningDay(local('2026-03-29T10:00:00'), 120), saturday + 1);
  });

  it('never moves the learner back', () => {
    const buildTime = local('2026-03-01T12:00:00');
    const now = local('2026-03-10T12:00:00');
    const today = learningDay(now, 0);
    assert.equal(resolveToday({ now, buildTime, lastEventDay: today + 1, offsetMinutes: 0 }), today + 1, 'flight west');
    assert.equal(resolveToday({ now: 0, buildTime, lastEventDay: null, offsetMinutes: 0 }), learningDay(buildTime, 0), 'flat battery, new learner');
    assert.equal(resolveToday({ now: 0, buildTime, lastEventDay: today, offsetMinutes: 0 }), today, 'flat battery');
    assert.equal(resolveToday({ now, buildTime, lastEventDay: today - 30, offsetMinutes: 0 }), today);
  });

  it('repairs an event from a clock that ran ahead, once', () => {
    const wrong = answer({ id: 'a', itemKey: WORD, day: DAY + 400 });
    const repair = repairFutureEvents({ events: [wrong], today: DAY, isClockConfirmed: true });
    assert.deepEqual(repair.map((event) => event.id), ['fixvoid:a']);
    assert.deepEqual(repairFutureEvents({ events: [wrong, ...repair], today: DAY, isClockConfirmed: true }), []);
    assert.equal(foldCard(WORD, [wrong, ...repair]), null);
  });
});

describe('ts-fsrs', () => {
  it('is imported in one file, because it changes Date.prototype', () => {
    const root = new URL('../../../app', import.meta.url).pathname;
    const importers = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => /\.tsx?$/u.test(path))
      .filter((path) => /from 'ts-fsrs'|import\(['"]ts-fsrs/u.test(readFileSync(`${root}/${path}`, 'utf8')));
    assert.deepEqual(importers, ['lib/tutor/schedule/fsrs.ts']);
  });
});

describe('fold', () => {
  const history: ReviewEvent[] = [
    answer({ id: 'a', itemKey: WORD, day: DAY }),
    answer({ id: 'b', itemKey: WORD, day: DAY + 3, rating: 'again' }),
    answer({ id: 'c', itemKey: WORD, day: DAY + 3, at: (DAY + 3) * 86_400_000 + 5, retry: true }),
    answer({ id: 'd', itemKey: WORD, day: DAY + 4, rating: 'hard' }),
    mark({ id: 'e', itemKey: WORD, day: DAY + 5, kind: 'void', ref: 'd' }),
    answer({ id: 'f', itemKey: WORD, day: DAY + 6, deviceId: 'laptop' }),
    answer({ id: 'g', itemKey: WORD, day: DAY + 6, at: (DAY + 6) * 86_400_000 + 9, rating: 'again' }),
  ];

  it('gives the same card for any arrival order, and after two devices merge', () => {
    const expected = foldCard(WORD, history);
    for (let seed = 1; seed <= 200; seed += 1) assert.deepEqual(foldCard(WORD, shuffled(history, createSeededRandom(seed))), expected);
    assert.deepEqual(foldCard(WORD, [...history, ...history]), expected);
  });

  it('gives a first good three days, and a first miss one', () => {
    assert.equal(foldCard(WORD, [answer({ id: 'a', itemKey: WORD, day: DAY })])?.dueDay, DAY + 3);
    assert.equal(foldCard(WORD, [answer({ id: 'a', itemKey: WORD, day: DAY, rating: 'again' })])?.dueDay, DAY + 1);
  });

  it('ignores retries and counts the first answer of a word on a day', () => {
    const first = answer({ id: 'a', itemKey: WORD, day: DAY, rating: 'again' });
    const later = answer({ id: 'b', itemKey: WORD, day: DAY, at: first.at + 1 });
    const retry = answer({ id: 'c', itemKey: WORD, day: DAY + 1, retry: true });
    assert.deepEqual(foldCard(WORD, [later, first, retry]), foldCard(WORD, [first]));
  });

  it('takes a slip back: the voided miss leaves no trace', () => {
    const slip = answer({ id: 'a', itemKey: WORD, day: DAY, rating: 'again' });
    const redo = answer({ id: 'b', itemKey: WORD, day: DAY, at: slip.at + 2 });
    const undo = mark({ id: 'c', itemKey: WORD, day: DAY, kind: 'void', ref: 'a' });
    assert.deepEqual(foldCard(WORD, [slip, undo, redo]), foldCard(WORD, [redo]));
  });

  it('hides a word before its first answer, and puts it back', () => {
    const hide = mark({ id: 'h', itemKey: WORD, day: DAY, kind: 'hide', ref: WORD });
    const card = foldCard(WORD, [hide]);
    assert.equal(card?.status, 'hidden');
    assert.equal(card?.dueDay, NEVER);
    assert.equal(foldCard(WORD, [hide, mark({ id: 'v', itemKey: WORD, day: DAY, kind: 'void', ref: 'h' })]), null);
  });

  it('keeps the card when one broken exercise is hidden', () => {
    const solved = answer({ id: 'a', itemKey: SKILL, day: DAY });
    const hide = mark({ id: 'h', itemKey: SKILL, day: DAY + 1, kind: 'hide', ref: 'de.a1.08.g1' });
    assert.deepEqual(foldCard(SKILL, [solved, hide]), foldCard(SKILL, [solved]));
    assert.equal(foldCard(SKILL, [hide]), null);
  });

  it('rates a skill day from all first looks', () => {
    const looks = (...ratings: Rating[]): AnswerEvent[] => ratings.map((rating, index) => answer({ id: `${index}`, itemKey: SKILL, day: DAY, rating }));
    assert.equal(foldDay('skill', looks('good', 'good', 'good')), 'good');
    assert.equal(foldDay('skill', looks('good', 'again', 'good')), 'hard', 'one slip');
    assert.equal(foldDay('skill', looks('again', 'again', 'good')), 'again');
    assert.equal(foldDay('skill', looks('again', 'again', 'good', 'good', 'good', 'good')), 'hard', 'two of six is not more than a third');
  });
});

function rate(verdict: Parameters<typeof rateAnswer>[0]['verdict'], hintUsed = false, self: Rating | null = null): Rating {
  return rateAnswer({ verdict, hintUsed, self });
}

describe('rating', () => {
  it('follows the table', () => {
    assert.equal(rate({ kind: 'correct', slip: null }), 'good');
    assert.equal(rate({ kind: 'correct', slip: 'mark' }), 'good');
    assert.equal(rate({ kind: 'correct', slip: 'letter' }), 'hard');
    assert.equal(rate({ kind: 'correct', slip: 'typo' }), 'hard');
    assert.equal(rate({ kind: 'correct', slip: null }, true), 'hard');
    assert.equal(rate({ kind: 'miss', errorTag: null }), 'again');
    assert.equal(rate({ kind: 'not-checked' }, false, 'good'), 'good');
    assert.equal(rate({ kind: 'correct', slip: null }, false, 'easy'), 'easy');
    assert.throws(() => rate({ kind: 'not-checked' }));
  });
});
