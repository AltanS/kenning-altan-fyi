/** The facts and the reports beside a course that waits for the owner. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';

import { CourseFacts } from '#app/components/shared-courses/course-facts';
import { ReportList, ReportsAtExercise } from '#app/components/shared-courses/course-reports';
import { CourseVerdict } from '#app/components/shared-courses/course-verdict';
import type { CourseUnderReview, ReportLine } from '#app/models/course-review.server';
import { sampleCourse } from '../../fixtures/own-course';

const course = sampleCourse();

const found: CourseUnderReview = {
  courseId: course.id,
  title: course.title,
  course,
  version: 2,
  state: 'waiting',
  day: '2026-12-26',
  check: { total: 11, faults: [{ at: '1.02', says: 'it is wrong' }] },
  bytes: 34_500,
  publicName: 'Kenji',
  reason: null,
  licence: 'test-1',
  publicVersion: 1,
  news: null,
  author: { public: 1, refused: 0, takenDown: 0, accountSince: '2026-10-03' },
  reports: [],
};

function drawn(element: ReactElement): string {
  // Some of the pieces hold a form, which needs a router around it.
  const Page = createRoutesStub([{ path: '/', Component: () => element }]);
  return renderToStaticMarkup(createElement(Page));
}

function read(markup: string): string {
  return markup.replace(/<[^>]+>/g, '');
}

describe('the page of the owner', () => {
  it('says the facts about a course, the day in words', () => {
    const page = read(drawn(createElement(CourseFacts, { found })));
    const facts = [
      'Turkish, A1, explained in English, by Kenji',
      '2, waiting since 26 December 2026. Others see version 1.',
      '10 of 11 exercises pass, 35 of 60 KB.',
      '1.02 it is wrong',
      '1 public, 0 refused, account since 3 October 2026',
      course.name,
      ...course.assumes,
      course.madeBy.advanced,
    ];
    assert.deepEqual(facts.filter((fact) => !page.includes(fact)), []);
    assert.ok(!page.includes('object'));
  });

  it('says beside a reason that the author can object', () => {
    const page = read(drawn(createElement(CourseFacts, { found: { ...found, state: 'refused', reason: 'It is copied.' } })));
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
    exerciseId: '1.02',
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
    const list = (exerciseIds: string[]) => drawn(createElement(ReportList, { reports: [report], isBusy: false, exerciseIds: new Set(exerciseIds) }));
    const anchor = '1.02';
    assert.ok(list([anchor]).includes(`#exercise-${anchor}"`) && !list([anchor]).includes('<button'));
    assert.ok(list([]).includes('not in this version') && list([]).includes('<button'));
  });
});
