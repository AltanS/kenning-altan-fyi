/** A learner reads "Has rough words" before the course is opened, also when the owner marked it and the author did not. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { createRoutesStub } from 'react-router';

import { CourseClaims } from '#app/components/own-course/course-claims';
import { ListRow } from '#app/components/shared-courses/list-row';
import { CATALOGS } from '#app/i18n/catalogs';
import { contentHash } from '#app/lib/own-course/copy';
import type { CourseCard } from '#app/lib/shared-courses/contract';
import { sampleCourse } from '../../fixtures/own-course';

const course = sampleCourse({ rough: false });

async function drawn(element: ReactElement, lng: 'en' | 'de' = 'en'): Promise<string> {
  const i18n = createInstance();
  await i18n.init({ lng, resources: CATALOGS, interpolation: { escapeValue: false } });
  const Page = createRoutesStub([{ path: '/', Component: () => createElement(I18nextProvider, { i18n }, element) }]);
  return renderToStaticMarkup(createElement(Page));
}

function card(rough: boolean): CourseCard {
  const { id, version, lang, level, title, goal, explainIn } = course;
  return { id, version, lang, level, title, goal, explainIn, parts: 1, exercises: 8, sharedBy: null, readBy: null, rough, writer: { via: 'anthropic', model: 'a/writer' }, contentHash: contentHash(course), day: '2026-12-26' };
}

describe('rough words', () => {
  it('stand in the list, in the language of the reader', async () => {
    const row = (rough: boolean) => createElement(ListRow, { card: card(rough), standing: 'absent' });
    assert.ok((await drawn(row(true))).includes('Has rough words.'));
    assert.ok((await drawn(row(true), 'de')).includes('Enthält derbe Wörter.'));
    assert.ok(!(await drawn(row(false))).includes('rough'));
  });

  it('stand on the page of the course as the server says, not as the file says', async () => {
    const claims = (rough: boolean) => createElement(CourseClaims, { course, isMadeHere: false, readBy: null, rough });
    assert.ok((await drawn(claims(true))).includes('Has rough words.'));
    assert.ok(!(await drawn(claims(false))).includes('Has rough words.'));
  });
});
