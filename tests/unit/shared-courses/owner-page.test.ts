/**
 * The page on which the owner decides. It can only be a decision about what stands on the page, so the first case
 * goes through EVERY FIELD of a course, also one that the format gets tomorrow.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { z } from 'zod';

import { CourseFacts } from '#app/components/shared-courses/course-facts';
import { ReportList, ReportsAtExercise } from '#app/components/shared-courses/course-reports';
import { CourseReview } from '#app/components/shared-courses/course-review';
import { CourseVerdict } from '#app/components/shared-courses/course-verdict';
import { CATALOGS } from '#app/i18n/catalogs';
import type { JsonValue } from '#app/lib/json';
import { ownCourseSchema } from '#app/lib/own-course/format';
import { expand } from '#app/lib/tutor/check/expand';
import { GAP_MARK } from '#app/lib/tutor/types';
import type { CourseUnderReview, ReportLine } from '#app/models/course-review.server';
import { fullCourse } from '../../fixtures/own-course';

const course = fullCourse();

const found: CourseUnderReview = {
  courseId: course.id,
  title: course.title,
  course,
  version: 3,
  state: 'waiting',
  day: '2026-12-26',
  changedDay: null,
  check: { total: 11, faults: [{ at: 'ex0002', says: 'it is wrong' }] },
  bytes: 34_500,
  rough: true,
  publicName: 'Kenji',
  reason: null,
  licence: 'test-1',
  publicVersion: 1,
  news: null,
  author: { public: 1, refused: 0, takenDown: 0, accountSince: '2026-10-03' },
  reports: [],
};

const i18n = createInstance();
await i18n.init({ lng: 'en', resources: CATALOGS, interpolation: { escapeValue: false } });

function drawn(element: ReactElement): string {
  // Some of the pieces hold a form, which needs a router around it.
  const Page = createRoutesStub([{ path: '/', Component: () => createElement(I18nextProvider, { i18n }, element) }]);
  return renderToStaticMarkup(createElement(Page));
}

/** What a person reads, without the marks of the format, which the page draws. */
function read(markup: string): string {
  return bare(markup.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
}

function bare(text: string): string {
  return text.replace(/[{}|\u2060]/g, '');
}

interface Leaf {
  /** The names of the fields on the way to it, without the places in a list: "parts.items.wrong.answer". */
  path: string;
  value: string | number | boolean;
}

const leafSchema = z.union([z.string(), z.number(), z.boolean()]);

function leavesOf(value: JsonValue, path: string[] = []): Leaf[] {
  if (value === null) return [];
  const leaf = leafSchema.safeParse(value);
  if (leaf.success) return [{ path: path.join('.'), value: leaf.data }];
  if (Array.isArray(value)) return value.flatMap((entry) => leavesOf(entry, path));
  return Object.entries(value).flatMap(([name, entry]) => leavesOf(entry ?? null, [...path, name]));
}

/** Names that only the code reads. What they stand for is on the page: a place, a sentence, the version, the address. */
const NAMES = new Set([
  'schema',
  'kind',
  'id',
  'parts.id',
  'parts.items.id',
  'parts.mistakes.id',
  'parts.items.wrong.mistake',
]);

/** What the page says instead of the value. A field that is no text must stand here, or the case below fails. */
const IN_OTHER_WORDS: ReadonlyMap<string, string> = new Map([
  ['version 3', '3, waiting since 26 December 2026'],
  ['lang tr', 'Turkish'],
  ['explainIn en', 'explained in English'],
  ['rough true', 'The author says that it has some.'],
  ['from.version 41', 'version 41'],
  ['madeBy.advanced.via openrouter', 'vendor/writer (OpenRouter)'],
  ['madeBy.fast.via openrouter', 'other/reader (OpenRouter)'],
  ['madeBy.how paste', 'Pasted from a chat'],
  ['madeBy.promptVersion 42', 'prompt 42'],
  ['madeBy.day 2026-11-05', '5 November 2026'],
  ['checked.solvedBlind 43', '43 solved without the answers'],
  ['checked.changed 44', '44 changed'],
  ['checked.dropped 45', '45 left out'],
  ['checked.keptAgainst 46', '46 kept against the second model'],
  ['checked.unfinished p2', 'The second look did not finish in: p2.'],
  ['checked.checks code', 'code read every exercise'],
  ['checked.checks solved', 'a second model solved them'],
  ['checked.checks wrong-answers', 'a model read the wrong answers'],
  ['checked.checks read', 'a model read every other sentence'],
  ['parts.items.type choose', 'Choose the word that fits'],
  ['parts.items.type gap', 'Write the missing word'],
  ['parts.items.type order', 'Put the words in order'],
  ['parts.items.type translate', 'Translate into Turkish'],
]);

/** The texts that must stand on the page for one value of the course. */
function textsFor({ path, value }: Leaf): string[] {
  const said = IN_OTHER_WORDS.get(`${path} ${value}`);
  if (said !== undefined) return [said];
  const text = z.string({ error: `"${path}" is no text: say in IN_OTHER_WORDS how the page shows it` }).parse(value);
  if (path.endsWith('.answers') || path.endsWith('.answer')) return expand(text, 'tr');
  // The answer stands in the gap, and a blank line parts two paragraphs.
  return text.split(path.endsWith('.sentence') ? GAP_MARK : '\n\n').map(bare);
}

const schemaNode = z.object({
  properties: z.record(z.string(), z.json()).optional(),
  items: z.json().optional(),
  anyOf: z.array(z.json()).optional(),
  oneOf: z.array(z.json()).optional(),
  type: z.string().optional(),
});

/** The paths of all fields that hold a value, as `leavesOf` writes them. */
function fieldsOf(node: JsonValue, path: string[] = []): string[] {
  const { properties, items, anyOf = [], oneOf = [], type } = schemaNode.parse(node);
  if (type === 'null') return [];
  const inside = [...anyOf, ...oneOf].flatMap((choice) => fieldsOf(choice, path));
  if (properties !== undefined) return Object.entries(properties).flatMap(([name, field]) => fieldsOf(field, [...path, name]));
  if (items !== undefined) return fieldsOf(items, path);
  return inside.length > 0 ? inside : [path.join('.')];
}

describe('the page of the owner', () => {
  it('shows every text and every fact of the whole course', () => {
    assert.deepEqual(ownCourseSchema.safeParse(course).error?.issues ?? [], []);
    const page = read(drawn(createElement(CourseReview, { found, sending: null, problem: null })));
    const leaves = leavesOf(JSON.parse(JSON.stringify(course))).filter(({ path }) => !NAMES.has(path));
    assert.ok(leaves.length > 200, String(leaves.length));
    const missing = leaves.flatMap((leaf) => textsFor(leaf).flatMap((text) => (page.includes(text) ? [] : [`${leaf.path}: ${text}`])));
    assert.deepEqual(missing, []);
  });

  it('hides nothing of the format from that case', () => {
    // A field that is empty in the sample would pass unseen.
    const filled = new Set(leavesOf(JSON.parse(JSON.stringify(course))).map(({ path }) => path));
    const format = z.toJSONSchema(ownCourseSchema, { io: 'input', unrepresentable: 'any' });
    assert.deepEqual(fieldsOf(JSON.parse(JSON.stringify(format))).filter((path) => !filled.has(path)), []);
  });

  it('says the facts about a course, the day in words', () => {
    const page = read(drawn(createElement(CourseFacts, { found, isBusy: false })));
    const facts = [
      'Turkish, B1, explained in English, by Kenji',
      '3, waiting since 26 December 2026. Others see version 1.',
      '10 of 11 exercises pass, 35 of 60 KB.',
      // The checker names the exercise by its id, the page by its place.
      '1.02 it is wrong',
      '1 public, 0 refused, account since 3 October 2026',
    ];
    assert.deepEqual(facts.filter((fact) => !page.includes(fact)), []);
    assert.ok(!page.includes('object'));
  });

  it('says whether learners read "Has rough words", and what the author says', () => {
    const facts = (over: Partial<CourseUnderReview>) => {
      const markup = drawn(createElement(CourseFacts, { found: { ...found, course: { ...course, rough: false }, rough: false, ...over }, isBusy: false }));
      return { markup, text: read(markup) };
    };
    assert.match(facts({}).text, /Not marked\. The author says that it has none\.Mark it: has rough words/);
    assert.match(facts({}).markup, /name="rough" value="yes"/);
    assert.match(facts({ rough: true }).text, /Marked "Has rough words" for learners\. The author says that it has none\.Take the mark off/);
    // The owner cannot deny what the author says, and nobody reads a course that was refused.
    assert.ok(!facts({ rough: true, course }).markup.includes('name="rough"'));
    assert.ok(!facts({ state: 'refused' }).markup.includes('name="rough"'));
  });

  it('says beside a reason that the author can object', () => {
    const page = read(drawn(createElement(CourseFacts, { found: { ...found, state: 'refused', reason: 'It is copied.' }, isBusy: false })));
    assert.match(page, /It is copied\..*can object by mail to the address in the imprint/);
  });

  it('says what the look is for, and asks nobody to vouch for the language', () => {
    const bar = drawn(createElement(CourseVerdict, { found, sending: null, problem: null }));
    assert.match(read(bar), /Look for insults, real people, copied text, addresses\. You do not vouch for the language\./);
    assert.ok(!bar.includes('type="checkbox"') && !bar.includes('readBy'));
    assert.equal(drawn(createElement(CourseVerdict, { found: { ...found, state: 'refused' }, sending: null, problem: null })), '');
  });
});

describe('a report on the page of the owner', () => {
  const report: ReportLine = {
    id: '7a0e6b0e-8f0a-4c1c-9a55-1d1f6f0f0a01',
    courseId: course.id,
    version: 1,
    title: course.title,
    exerciseId: 'ex0002',
    reason: 'language',
    text: 'Nobody says this.',
    answerTo: 3,
    day: '2026-12-26',
  };

  it('stands at its exercise, and one button closes all of them', () => {
    const page = drawn(createElement(ReportsAtExercise, { reports: [report, { ...report, id: '7a0e6b0e-8f0a-4c1c-9a55-1d1f6f0f0a02', text: null }], isBusy: false }));
    assert.match(read(page), /Reported 2 times.*The language in it is wrong: Nobody says this\..*Account 3 wants an answer/);
    assert.equal(page.match(/name="reportId"/g)?.length, 2);
  });

  it('leads there from the top, and stands at the top when there is no such place', () => {
    const list = (places: [string, string][]) => drawn(createElement(ReportList, { reports: [report], isBusy: false, places: new Map(places) }));
    const here = list([['ex0002', '1.02']]);
    assert.ok(here.includes('#exercise-ex0002"') && here.includes('Exercise 1.02 (ex0002)') && !here.includes('<button'));
    assert.ok(list([]).includes('Exercise ex0002, not in this version') && list([]).includes('<button'));
  });
});
