/**
 * What the server refuses about a course that somebody sends, whoever wrote it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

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
  return { ...sampleCourse(), parts: [{ ...part, items: [{ ...sampleItem('1.01'), ...over }, ...part.items.slice(1)] }] };
}

/** The first exercise, with nothing to do but translate. */
function withTranslation(answers: string[]): JsonValue {
  const part = samplePart();
  return { ...sampleCourse(), parts: [{ ...part, items: [translation('1.01', answers), ...part.items.slice(1)] }] };
}

function translation(id: string, answers: string[]): OwnItem {
  const { situation, meaning, why } = sampleItem(id);
  return { id, type: 'translate', situation, meaning, why, answers, wrong: [] };
}

/** As much text as the schema lets into one part. */
function longPart(id: string, number: number): OwnPart {
  return samplePart({
    id,
    rule: Object.assign(samplePart().rule, { body: 'ü'.repeat(2400) }),
    mistakes: ['person', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((mistake) => ({ id: mistake, say: 'ü'.repeat(400) })),
    items: Array.from({ length: 16 }, (_, index) => Object.assign(sampleItem(`${number}.${index}`), { why: 'ü'.repeat(300), situation: 'ü'.repeat(240) })),
  });
}

/** Written out, it stands for two to the power of `choices` texts. */
function pattern(seed: string, choices: number): string {
  return Array.from({ length: choices }, (_, index) => `[${seed}${index}|${seed}x${index}]`).join(' ');
}

describe('a shared course', () => {
  it('is taken when it is good, and never says that a person has read it', async () => {
    const course = sampleCourse({ checked: { solvedBlind: 8, changed: 1, dropped: 2, readBy: 'Prof. Dr. Nobody' } });
    const judged = await judgeCourse(sent(course));
    assert.ok(judged.ok);
    assert.deepEqual(judged.course, { ...course, checked: { solvedBlind: 8, changed: 1, dropped: 2, readBy: null } });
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
    const part = samplePart({ items: Array.from({ length: 10_000 }, (_, index) => sampleItem(`1.${index}`)) });
    assert.match((await faultsIn(sampleCourse({ parts: [part] }))).join(), /parts\.0\.items/);
  });

  it('is at most 60 KB', async () => {
    const parts = [longPart('p1', 1), longPart('p2', 2), longPart('p3', 3), longPart('p4', 4)];
    const judged = await judgeCourse(sent(sampleCourse({ parts })));
    assert.deepEqual(judged, { ok: false, error: 'course-too-large', faults: [] });
  });

  it('has each id once', async () => {
    const twice = samplePart();
    const faults = await faultsIn(sampleCourse({ parts: [twice, samplePart()] }));
    assert.ok(faults.includes('p1: this part id stands there twice'));
    assert.ok(faults.includes('1.01: this exercise id stands there twice'));

    const mistakes = [samplePart().mistakes[0], samplePart().mistakes[0]].flatMap((mistake) => (mistake === undefined ? [] : [mistake]));
    assert.deepEqual(await faultsIn(sampleCourse({ parts: [samplePart({ mistakes })] })), ['person: this mistake id stands there twice']);
  });

  it('has only exercises that the app can judge', async () => {
    const unknown = await faultsIn(withItem({ wrong: [{ answer: 'oturuyorum', mistake: 'tense' }] }));
    assert.deepEqual(unknown, ['1.01: the mistake "tense" is not in the list of mistakes']);
    assert.match((await faultsIn(withItem({ sentence: 'Ali Ankara.' }))).join(), /^1\.01: .*___/);
    assert.match((await faultsIn(withItem({ wrong: [{ answer: 'oturuyor', mistake: 'person' }] }))).join(), /^1\.01: .*counts as right/);
  });

  it('has exercises of every kind', async () => {
    const [first, second, third, ...rest] = samplePart().items;
    assert.ok(first && second && third);
    const { id, situation, meaning, why } = first;
    const items = [
      { id, situation, meaning, why, type: 'choose' as const, sentence: 'Ali evde ___.', hint: null, answers: ['oturuyor'], wrong: [{ answer: 'oturuyorum', mistake: 'person' }, { answer: 'oturuyoruz', mistake: 'person' }] },
      { id: second.id, situation, meaning, why, type: 'order' as const, chips: ['Ali', 'evde', 'oturuyor'], answers: ['Ali evde oturuyor.'], wrong: [] },
      { id: third.id, situation, meaning, why, type: 'translate' as const, answers: ['Ali evde (şimdi) oturuyor.'], wrong: [] },
      ...rest,
    ];
    assert.ok((await judgeCourse(sent(sampleCourse({ parts: [samplePart({ items })] })))).ok);
  });

  it('cannot keep the server busy with answers that stand for many', { timeout: 30_000 }, async () => {
    assert.deepEqual(await faultsIn(withTranslation([pattern('a', 7)])), [
      '1.01: its answers stand for more than 64 texts',
      ': the answers of all exercises stand for more than 700 texts',
    ]);
    // Each answer is small enough alone.
    assert.deepEqual(await faultsIn(withTranslation([pattern('a', 5), pattern('b', 5), 'c'])), ['1.01: its answers stand for more than 64 texts']);

    const items = Array.from({ length: 16 }, (_, index) => translation(`1.${index}`, [pattern('a', 6)]));
    const started = performance.now();
    assert.deepEqual(await faultsIn(sampleCourse({ parts: [samplePart({ items })] })), [': the answers of all exercises stand for more than 700 texts']);
    assert.ok(performance.now() - started < 1_000, 'it was counted, not checked');
  });

  it('is the same course under another id, version, day and model', async () => {
    const course = sampleCourse();
    const hash = await hashOf(course);
    const renamed = { ...course, id: sampleCourse().id, version: 7, madeBy: { ...course.madeBy, advanced: 'else', day: '2027-01-01' }, checked: { ...course.checked, changed: 5 } };
    assert.equal(await hashOf(renamed), hash);
    assert.equal(await hashOf({ ...course, title: `  ${course.title} ` }), hash);
    assert.notEqual(await hashOf({ ...course, goal: 'Say where things are.' }), hash);
  });
});
