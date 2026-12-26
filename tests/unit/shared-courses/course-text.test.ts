/** The owner can only decide about what stands on the page. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { z } from 'zod';

import { CourseText } from '#app/components/shared-courses/course-text';
import { ownCourseSchema, type OwnCourse, type OwnItem } from '#app/lib/own-course/format';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const about = { before: { who: 'Ayşe', text: 'Neredesin?', meaning: 'Where are you?' }, other: [], situation: 'At the door.', why: 'Because of the vowel.', meaning: 'I am at home.' };
const choose: OwnItem = {
  ...about,
  id: 'ex0009',
  type: 'choose',
  sentence: 'Ben ___ değilim.',
  hint: 'okul',
  answers: ['okulda'],
  wrong: [
    { answer: 'okulde', mistake: 'person' },
    { answer: 'okula', mistake: 'person' },
  ],
};
const order: OwnItem = { ...about, id: 'ex0010', type: 'order', chips: ['evdeyim', 'şimdi', 'ben'], answers: ['Ben şimdi evdeyim'], wrong: [] };

const rule = {
  ...samplePart().rule,
  mixUp: { one: { target: 'evde', meaning: 'at home', says: 'It rests.' }, other: { target: 'eve', meaning: 'to home', says: 'It moves.' } },
};
const course = sampleCourse({ parts: [samplePart({ rule, items: [...samplePart().items, choose, order] })] });

function shown(what: OwnCourse): string {
  return renderToStaticMarkup(createElement(CourseText, { course: what }));
}

/** Every text in a value, without the names of the fields. */
function textsIn(value: Pick<OwnCourse, 'parts' | 'dialogue' | 'tags'>): string[] {
  const quoted = JSON.stringify(value).matchAll(/("(?:[^"\\]|\\.)*")(:?)/g);
  return Array.from(quoted).flatMap(([, text = '""', colon]) => (colon === ':' ? [] : [z.string().parse(JSON.parse(text))]));
}

describe('a course on the page of the owner', () => {
  it('stands there with every text it has', () => {
    assert.deepEqual(ownCourseSchema.safeParse(course).error?.issues ?? [], []);
    const text = shown(course).replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&amp;', '&');
    const { goal, name, assumes, madeBy, parts, dialogue, tags } = course;
    const all = [goal, name, ...assumes, madeBy.advanced, madeBy.day, ...textsIn({ parts, dialogue, tags })];
    assert.ok(all.length > 100);
    assert.deepEqual(all.filter((one) => !text.includes(one)), []);
  });

  it('shows a tag as text', () => {
    const page = shown(sampleCourse({ goal: '<img src=x onerror=alert(1)>', parts: [samplePart({ items: [sampleItem('ex0001', '<b>Bursa</b>')] })] }));
    assert.ok(!page.includes('<img') && !page.includes('<b>'));
    assert.ok(page.includes('&lt;img src=x') && page.includes('&lt;b&gt;Bursa&lt;/b&gt;'));
  });
});
