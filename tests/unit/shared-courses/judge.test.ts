/**
 * What the server refuses about a course that somebody sends, whoever wrote it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import type { JsonObject, JsonValue } from '#app/lib/json';
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';
import { judgeCourse } from '#app/lib/shared-courses/judge.server';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

/** As it arrives: what a request carries went through JSON. */
function sent(course: JsonValue): JsonValue {
  return JSON.parse(JSON.stringify(course));
}

async function faultsIn(course: JsonValue): Promise<string[]> {
  const judged = await judgeCourse(sent(course));
  assert.equal(judged.ok, false, 'the course was taken');
  return judged.ok ? [] : judged.faults.map(({ at, says }) => `${at}: ${says}`);
}

async function hashOf(course: OwnCourse): Promise<string> {
  const judged = await judgeCourse(sent(course));
  assert.ok(judged.ok, 'the course was refused');
  return judged.contentHash;
}

/** One exercise of a good course in another form. */
function withItem(over: JsonObject): JsonValue {
  const part = samplePart();
  return { ...sampleCourse(), parts: [{ ...part, items: [{ ...sampleItem('ex0001'), ...over }, ...part.items.slice(1)] }] };
}

/** The first exercise, with nothing to do but translate. */
function withTranslation(answers: string[]): JsonValue {
  const part = samplePart();
  return { ...sampleCourse(), parts: [{ ...part, items: [translation('ex0001', answers), ...part.items.slice(1)] }] };
}

function translation(id: string, answers: string[]): OwnItem {
  const { before, situation, meaning, why } = sampleItem(id);
  return { id, type: 'translate', before, situation, meaning, why, answers, wrong: [], other: [] };
}

/** As much text as the schema lets into one part. */
function longPart(id: string, number: number): OwnPart {
  return samplePart({
    id,
    rule: Object.assign(samplePart().rule, { body: 'ü'.repeat(2400) }),
    mistakes: ['person', `b${number}`, `c${number}`, `d${number}`, `e${number}`, `f${number}`, `g${number}`, `h${number}`].map((mistake) => ({ id: number > 1 && mistake === 'person' ? `person${number}` : mistake, say: 'ü'.repeat(400) })),
    items: Array.from({ length: 16 }, (_, index) => Object.assign(sampleItem(`p${number}ex${String(index).padStart(2, '0')}`), { why: 'ü'.repeat(300), situation: 'ü'.repeat(240), wrong: [] })),
  });
}

/** Written out, it stands for two to the power of `choices` texts. */
function pattern(seed: string, choices: number): string {
  return Array.from({ length: choices }, (_, index) => `[${seed}${index}|${seed}x${index}]`).join(' ');
}

describe('a shared course', () => {
  it('is taken when it is good, and is stored as it was sent', async () => {
    const course = sampleCourse({ checked: { solvedBlind: 8, changed: 1, dropped: 2, checks: ['code'], keptAgainst: 0, unfinished: [] } });
    const judged = await judgeCourse(sent(course));
    assert.ok(judged.ok);
    assert.deepEqual(judged.course, course);
    assert.equal(judged.bytes, Buffer.byteLength(JSON.stringify(judged.course)));
  });

  it('is no course when it is something else', async () => {
    for (const other of [null, 1, 'x', [], {}, { ...sampleCourse(), kind: 'own-program' }, { ...sampleCourse(), wish: 'private' }]) {
      const judged = await judgeCourse(JSON.parse(JSON.stringify(other)));
      assert.equal(judged.ok, false, JSON.stringify(other).slice(0, 40));
    }
  });

  it('keeps a tag as the text that it is', async () => {
    const title = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const judged = await judgeCourse(sent(sampleCourse({ title })));
    assert.ok(judged.ok);
    assert.equal(judged.course.title, title);
  });

  it('holds no address of another site', async () => {
    for (const title of ['See https://example.com', 'HTTP://example.com', 'go to www.example.com now']) {
      assert.match((await faultsIn(sampleCourse({ title }))).join(), /^title: /);
    }
  });

  it('holds no character that nobody sees', async () => {
    const unseen = { 'right to left': '\u202e', 'zero width': '\u200b', nul: '\u0000', bell: '\u0007', 'soft hyphen': '\u00ad' };
    for (const [name, letter] of Object.entries(unseen)) {
      assert.match((await faultsIn(sampleCourse({ goal: `Say${letter} it.` }))).join(), /^goal: /, name);
    }
  });

  it('holds no half of a character, which Postgres would refuse', async () => {
    const faults = await faultsIn(sampleCourse({ title: 'half \ud83d of it' }));
    assert.equal(faults.length, 1);
    // A person may still write about it, and a whole one is welcome.
    assert.ok((await judgeCourse(sent(sampleCourse({ title: 'a \\ud83d and \u{1f600}' })))).ok);
  });

  it('is refused fast when it is deep or long', { timeout: 5_000 }, async () => {
    const deep = JSON.parse(`${'['.repeat(20_000)}${']'.repeat(20_000)}`);
    assert.equal((await judgeCourse(deep)).ok, false);
    assert.equal((await judgeCourse({ ...Object.assign({}, sampleCourse()), parts: deep })).ok, false);
    const part = samplePart({ items: Array.from({ length: 10_000 }, (_, index) => sampleItem(`e${String(index).padStart(5, '0')}`)) });
    assert.match((await faultsIn(sampleCourse({ parts: [part] }))).join(), /parts\.0\.items/);
  });

  it('is at most 60 KB', async () => {
    const parts = [longPart('p1', 1), longPart('p2', 2), longPart('p3', 3), longPart('p4', 4)];
    const judged = await judgeCourse(sent(sampleCourse({ parts })));
    assert.deepEqual(judged, { ok: false, error: 'course-too-large', faults: [] });
  });

  it('has each id once', async () => {
    const faults = await faultsIn(sampleCourse({ parts: [samplePart(), samplePart()] }));
    assert.deepEqual(faults, [': two parts have one id', ': two exercises have one id', ': two mistakes have one id']);
  });

  it('has only exercises that the app can judge', async () => {
    const unknown = await faultsIn(withItem({ wrong: [{ answer: 'oturuyorum', mistake: 'tense' }] }));
    assert.deepEqual(unknown, ['ex0001: the mistake "tense" is not in the list of mistakes']);
    assert.match((await faultsIn(withItem({ sentence: 'Ali Ankara.' }))).join(), /^ex0001: .*___/);
    assert.match((await faultsIn(withItem({ wrong: [{ answer: 'oturuyor', mistake: 'person' }] }))).join(), /^ex0001: .*counts as right/);
  });

  it('has exercises of every kind', async () => {
    const [first, second, third, ...rest] = samplePart().items;
    assert.ok(first && second && third);
    const { id, before, situation, meaning, why } = first;
    
    const items = [
      { id, before, other: [], situation, meaning, why, type: 'choose' as const, sentence: 'Ali evde ___.', hint: null, answers: ['oturuyor'], wrong: [{ answer: 'oturuyorum', mistake: 'person' }, { answer: 'oturuyoruz', mistake: 'person' }] },
      { id: second.id, before, other: [], situation, meaning, why, type: 'order' as const, chips: ['Ali', 'evde', 'oturuyor'], answers: ['Ali evde oturuyor.'], wrong: [] },
      { id: third.id, before, other: [], situation, meaning, why, type: 'translate' as const, answers: ['Ali evde (şimdi) oturuyor.'], wrong: [] },
      ...rest,
    ];
    assert.ok((await judgeCourse(sent(sampleCourse({ parts: [samplePart({ items })] })))).ok);
  });

  it('cannot keep the server busy with answers that stand for many', { timeout: 30_000 }, async () => {
    assert.match((await faultsIn(withTranslation([pattern('a', 7)]))).join(), /answers: more than 64 answers written out/);
    // Each answer is small enough alone.
    assert.match((await faultsIn(withTranslation([pattern('a', 5), pattern('b', 5), 'c']))).join(), /more than 64 answers written out/);

    const items = Array.from({ length: 16 }, (_, index) => translation(`tr${String(index).padStart(4, '0')}`, [pattern('a', 6)]));
    const started = performance.now();
    assert.deepEqual(await faultsIn(sampleCourse({ parts: [samplePart({ items })] })), [': more than 700 answers written out']);
    assert.ok(performance.now() - started < 1_000, 'it was counted, not checked');
  });

  it('lets others go first between two answers, because a full course takes seconds', async () => {
    const short = samplePart().items.slice(1);
    const parts = [samplePart({ items: [translation('ex0001', [pattern('a', 6)]), ...short] })];
    // 64 answers of the first exercise, and one right and one wrong answer in each of the others.
    const answers = 64 + 2 * short.length;
    let isDone = false;
    const judging = judgeCourse(sent(sampleCourse({ parts }))).finally(() => {
      isDone = true;
    });
    for (let turn = 0; turn < answers; turn += 1) {
      assert.ok(!isDone, `it left only ${turn} turns to others`);
      await setImmediate();
    }
    assert.ok((await judging).ok);
  });

  it('is the same course under another id, version, day and model', async () => {
    const course = sampleCourse();
    const hash = await hashOf(course);
    const renamed = { ...course, id: sampleCourse().id, version: 7, madeBy: { ...course.madeBy, advanced: { via: null, model: 'else' }, day: '2027-01-01' }, checked: { ...course.checked, changed: 5 } };
    assert.equal(await hashOf(renamed), hash);
    assert.equal(await hashOf({ ...course, title: `  ${course.title} ` }), hash);
    assert.notEqual(await hashOf({ ...course, goal: 'Say where things are.' }), hash);
  });
});
