/** Somebody who shares a course or makes it public can only decide about what stands in the reader. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { z } from 'zod';

import { ReadCourse, ReadExercises, type ReadCourseProps } from '#app/components/own-course/course-reader';
import { itemTexts } from '#app/components/own-course/reader-texts';
import { CATALOGS } from '#app/i18n/catalogs';
import { ownCourseSchema, type OwnCourse, type OwnItem, type OwnPart } from '#app/lib/own-course/format';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const about = { before: { who: 'Ayşe', text: 'Neredesin?', meaning: 'Where are you?' }, other: [], situation: 'At the door.', why: 'Because of {ev}.', meaning: 'I am at home.' };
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
const order: Extract<OwnItem, { type: 'order' }> = { ...about, id: 'ex0010', type: 'order', chips: ['evdeyim', 'şimdi', 'ben'], answers: ['Ben şimdi evdeyim', 'Şimdi ben evdeyim'], wrong: [] };
const translate: OwnItem = { ...about, id: 'ex0011', type: 'translate', answers: ['(Ben) [evdeyim|evimdeyim].'], other: [{ answer: 'Evde duruyorum.', says: 'It says that you {stand} there.' }], wrong: [{ answer: 'Ben evim.', mistake: 'person' }] };

const rule = {
  ...samplePart().rule,
  mixUp: { one: { target: 'ev|de|', meaning: 'at home', says: 'It {rests}.' }, other: { target: 'ev|e|', meaning: 'to home', says: 'It moves.' } },
};
const dialogue = { title: 'On the phone', setting: 'Two friends talk.', lines: [{ who: 'Ali', text: 'Ev|de| misin?', meaning: 'Are you at home?' }, { who: 'Mia', text: 'Evet, ev|de|yim.', meaning: 'Yes, I am at home.' }] };
const course = sampleCourse({ dialogue, parts: [samplePart({ rule, items: [...samplePart().items, choose, order, translate] })] });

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

/** Every text in a value, without the names of the fields. */
function textsIn(value: Omit<OwnPart, 'id' | 'items' | 'mistakes'> | typeof dialogue): string[] {
  const quoted = JSON.stringify(value).matchAll(/("(?:[^"\\]|\\.)*")(:?)/g);
  return Array.from(quoted).flatMap(([, text = '""', colon]) => (colon === ':' ? [] : [z.string().parse(JSON.parse(text))]));
}

function textsOfItem(item: OwnItem): string[] {
  const { solved, alsoRight, mistakes } = itemTexts(item, 'tr');
  const hint = item.type === 'gap' || item.type === 'choose' ? item.hint : null;
  const chips = item.type === 'order' ? item.chips : [];
  const sentence = solved.map((part) => part.text).join('');
  const said = Object.values(item.before ?? {});
  const others = item.other.flatMap(({ answer, says }) => [answer, says]);
  return [...said, ...others, item.id, item.meaning, item.situation, item.why, hint, sentence, ...chips, ...alsoRight, ...mistakes].flatMap((text) => text ?? []);
}

describe('a course in the reader', () => {
  it('stands there with every text it has', () => {
    assert.deepEqual(ownCourseSchema.safeParse(course).error?.issues ?? [], []);
    const page = read(courseText(course));
    const all = [...textsIn(dialogue), ...course.parts.flatMap(({ id: _id, items, mistakes, ...part }) => [...textsIn(part), ...mistakes.map(({ say }) => say), ...items.flatMap(textsOfItem)])];
    assert.ok(all.length > 90, String(all.length));
    assert.deepEqual(all.filter((text) => !page.includes(bare(text))), []);
  });

  it('writes out every answer that an exercise takes, and what counts as a mistake', () => {
    assert.deepEqual(itemTexts(translate, 'tr'), {
      solved: [{ text: 'Evdeyim.', inked: true }],
      alsoRight: ['Evimdeyim.', 'Ben evdeyim.', 'Ben evimdeyim.'],
      mistakes: ['Ben evim.'],
    });
    assert.deepEqual(itemTexts(choose, 'tr').solved.map((part) => part.text), ['Ben ', 'okulda', ' değilim.']);
    const page = read(courseText(course));
    assert.ok(page.includes('Also right: Evimdeyim. / Ben evdeyim. / Ben evimdeyim.'));
    assert.ok(page.includes('Counts as a mistake: okulde, okula'));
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
    assert.ok(drawn(createElement(ReadExercises, { items: [item], lang: 'tr', explainIn: 'en' })).includes('Words to place: ben / $t(own:words) $&amp; {{answers}}'));
  });

  it('shows only the parts and the exercises that are asked for', () => {
    const page = read(courseText(course, { only: { parts: [], exercises: ['ex0009'], isDialogueNew: false } }));
    assert.ok(page.includes('ex0009') && !page.includes('ex0001') && !page.includes('The ending says where.'));
    assert.equal(courseText(course, { only: { parts: [], exercises: [], isDialogueNew: false } }), '');
    assert.ok(read(courseText(course, { only: { parts: ['p1'], exercises: [], isDialogueNew: false } })).includes('The ending says where.'));
    assert.ok(read(courseText(course, { only: { parts: [], exercises: [], isDialogueNew: true } })).includes('Are you at home?'));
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
