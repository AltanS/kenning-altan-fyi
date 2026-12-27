/** What a learner reads about the reading for wrong forms: on the way, in the list of changes, and on the finished course. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import { CourseClaims } from '#app/components/own-course/course-claims';
import { PartLine } from '#app/components/own-course/part-line';
import { CATALOGS } from '#app/i18n/catalogs';
import { NOT_STARTED } from '#app/lib/own-course/run';
import type { PartView } from '#app/lib/own-course/worker/protocol';
import { sampleCourse } from '../../fixtures/own-course';
import { MODELS } from './fixtures';

const i18n = createInstance();
await i18n.init({ lng: 'en', resources: CATALOGS, interpolation: { escapeValue: false } });
const drawn = (element: ReactElement): string => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));

const part: PartView = { ...NOT_STARTED, title: 'At home', written: 14, solved: 14 };
const line = (patch: Partial<PartView>, state: 'checking' | 'ready'): string => drawn(createElement(PartLine, { n: 1, part: { ...part, ...patch }, state, models: MODELS, lang: 'tr' }));

describe('the line of a part', () => {
  it('says that forms are looked at when every exercise was solved', () => {
    const ruling = line({ step: 'ruling' }, 'checking');

    assert.match(ruling, /Some forms can be wrong\./u);
    assert.doesNotMatch(ruling, /0 answers/u);
    assert.match(line({ step: 'ruling', solved: 12 }, 'checking'), /2 answers differ\./u);
  });

  it('shows what a text said and what it says now', () => {
    const changes: PartView['changes'] = [{ given: 'Arabadayız.', key: 'Arabadeyız.', reason: 'The vowel before it is a.', isLeftOut: false, isText: true }];

    assert.match(line({ changes }, 'ready'), /It said Arabadeyız\., and now it says Arabadayız\./u);
  });
});

describe('a finished course', () => {
  const { checked, ...course } = sampleCourse({});
  const claims = (checks: typeof checked.checks): string => drawn(createElement(CourseClaims, { course: { ...course, checked: { ...checked, checks } }, isMadeHere: true, rough: false }));

  it('says that its other texts were read only when they were', () => {
    assert.match(claims(['code', 'solved', 'read']), /were read once more to find wrong forms/u);
    assert.doesNotMatch(claims(['code', 'solved']), /were read once more/u);
  });
});
