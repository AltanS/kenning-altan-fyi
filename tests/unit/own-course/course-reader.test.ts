/**
 * Somebody who shares a course or makes it public can only decide about what stands in the reader. That every text of
 * a course stands on the page is held by `../shared-courses/owner-page.test.ts`, over the whole course.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

import { ReadCourse, ReadExercises, type ReadCourseProps } from '#app/components/own-course/course-reader';
import { exercisePlaces } from '#app/components/own-course/exercise-places';
import { itemTexts } from '#app/components/own-course/reader-texts';
import { CATALOGS } from '#app/i18n/catalogs';
import type { OwnCourse, OwnItem } from '#app/lib/own-course/format';
import { fullCourse, sampleCourse, sampleItem, sampleKinds, samplePart } from '../../fixtures/own-course';

const { choose, order, translate } = sampleKinds;
const course = fullCourse();

function drawn(element: ReactElement, lng: 'en' | 'de' = 'en'): string {
  const i18n = createInstance();
  void i18n.init({ lng, resources: CATALOGS, interpolation: { escapeValue: false }, initAsync: false });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));
}

function courseText(what: OwnCourse, props: Omit<ReadCourseProps, 'course'> = {}): string {
  return drawn(createElement(ReadCourse, { course: what, ...props }));
}

function slotOf(name: string): (item: OwnItem) => ReactElement | null {
  return ({ id }) => (id === 'ex0002' ? createElement('i', null, `${name} ${id}`) : null);
}

/** What a person reads. The marks of the format are taken out on both sides, because the page draws them. */
function read(markup: string): string {
  return bare(markup.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
}

function bare(text: string): string {
  return text.replace(/[{}|\u2060]/g, '');
}

describe('a course in the reader', () => {
  it('names an exercise by its place, and keeps the place when only a few are shown', () => {
    assert.deepEqual([...exercisePlaces(course.parts)].filter(([id]) => ['ex0001', 'ex0011', 'two001', 'two008'].includes(id)), [
      ['ex0001', '1.01'],
      ['ex0011', '1.11'],
      ['two001', '2.01'],
      ['two008', '2.08'],
    ]);
    const page = courseText(course, { only: { parts: [], exercises: ['two003'], isDialogueNew: false } });
    assert.ok(read(page).includes('2.03') && page.includes('id="exercise-two003"') && !read(page).includes('two003'));
  });

  it('writes out every answer that an exercise takes, and what counts as a mistake', () => {
    assert.deepEqual(itemTexts(translate, 'tr'), {
      solved: [{ text: 'Evdeyim.', inked: true }],
      alsoRight: ['Evimdeyim.', 'Ben evdeyim.', 'Ben evimdeyim.'],
      mistakes: ['Ben evim.'],
      others: [{ answers: ['Evde duruyorum.', 'Burada duruyorum.'], says: 'It says that you {stand} there.' }],
    });
    assert.deepEqual(itemTexts(choose, 'tr').solved.map((part) => part.text), ['Ben ', 'okulda', ' değilim.']);
    const page = read(courseText(course));
    assert.ok(page.includes('Also right: Evimdeyim. / Ben evdeyim. / Ben evimdeyim.'));
    assert.ok(page.includes('Counts as a mistake: okulde, okula'));
    assert.ok(page.includes('Evde duruyorum. / Burada duruyorum.') && page.includes('It says that you stand there.'));
  });

  it('draws the marks of the format, and never shows them', () => {
    const page = courseText(course);
    assert.ok(!/[{}|]/.test(page.replace(/<[^>]+>/g, '')), 'a mark is on the page');
    assert.ok(!page.includes('___'));
    assert.match(page, /<b lang="tr" class="font-semibold">rests<\/b>/);
    assert.match(page, /ev<b class="[^"]*underline[^"]*">de<\/b>/);
  });

  it('shows a tag as text, and a line as often as the course has it', () => {
    const twice = { ...samplePart().rule, examples: [{ target: '<img src=x>', meaning: 'one' }, { target: '<img src=x>', meaning: 'one' }] };
    const page = courseText(sampleCourse({ parts: [samplePart({ rule: twice, items: [sampleItem('ex0001', '<b>Bursa</b>')] })] }));
    assert.ok(!page.includes('<img') && !page.includes('<b>'));
    assert.equal(page.split('&lt;img src=x&gt;').length, 3);
    assert.ok(page.includes('&lt;b&gt;Bursa&lt;/b&gt;'));
  });

  it('shows an answer that looks like a part of our own copy as it is', () => {
    const strange = '$t(own:words) $& {{answers}}';
    const item: OwnItem = { ...order, answers: ['Ben evdeyim', 'Evdeyim ben'], chips: ['ben', strange] };
    assert.ok(drawn(createElement(ReadExercises, { items: [item], places: new Map(), lang: 'tr', explainIn: 'en' })).includes('Words to place: ben / $t(own:words) $&amp; {{answers}}'));
  });

  it('shows only the parts and the exercises that are asked for', () => {
    const page = read(courseText(course, { only: { parts: [], exercises: ['ex0009'], isDialogueNew: false } }));
    assert.ok(page.includes('1.09') && !page.includes('1.01') && !page.includes('The ending says where.'));
    assert.equal(courseText(course, { only: { parts: [], exercises: [], isDialogueNew: false } }), '');
    assert.ok(read(courseText(course, { only: { parts: ['p1'], exercises: [], isDialogueNew: false } })).includes('The ending says where.'));
    assert.ok(read(courseText(course, { only: { parts: [], exercises: [], isDialogueNew: true } })).includes('Where are you?'));
  });

  it('has a place at the right of an exercise and one below it, and an address', () => {
    const page = courseText(course, { aside: slotOf('right'), below: slotOf('below') });
    const [, line = ''] = page.split('id="exercise-ex0002"');
    assert.ok(line.indexOf('Counts as a mistake') < line.indexOf('<i>right ex0002</i>') && line.indexOf('<i>right ex0002</i>') < line.indexOf('<i>below ex0002</i>'));
    assert.equal(page.split('<i>').length, 3);
  });

  it('speaks the language of the app around a course in another one', () => {
    const page = read(drawn(createElement(ReadCourse, { course }), 'de'));
    for (const text of ['Die Übungen', 'Wähle das passende Wort', 'Übersetze auf Türkisch', 'Gilt als Fehler: okulde, okula', 'Oft verwechselt']) {
      assert.ok(page.includes(text), text);
    }
  });
});
