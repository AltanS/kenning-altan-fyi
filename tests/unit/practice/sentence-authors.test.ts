/** The licence of the sentence bank: every one of its texts stands with the name of its author. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { Task } from '#app/components/practice/session/task';
import { authorsOf, writtenLine } from '#app/components/practice/session/written-line';
import { SentenceAuthors } from '#app/components/practice/text/sentence-authors';
import type { SentenceCredit } from '#app/lib/tutor/types';

const CREDIT: SentenceCredit = {
  target: { id: '7', author: 'Ada' },
  gloss: { en: { id: '8', author: 'Ben' }, de: { id: '9', author: 'Cem' } },
};

function task(credit?: SentenceCredit): Task {
  return {
    kind: 'exercise',
    item: { type: 'translate', id: 'x', gloss: { en: 'The house.', de: 'Das Haus.' }, accepted: ['Ev.'], wrong: [] },
    recordKey: 'w:tr:ev:en:r',
    unit: null,
    word: null,
    credit,
  };
}

const names = (isAnswered: boolean, glossLang: 'en' | 'de' = 'en'): string[] =>
  authorsOf(task(CREDIT), { glossLang, isAnswered }).map(({ author }) => author);

describe('the authors of a sentence', () => {
  it('names only the author of the shown text while the question stands', () => {
    assert.deepEqual(names(false), ['Ben']);
    assert.deepEqual(names(false, 'de'), ['Cem']);
  });

  it('names both when the answer stands there, also in the written line', () => {
    assert.deepEqual(names(true), ['Ben', 'Ada']);
    const line = writtenLine({
      id: 'l',
      task: task(CREDIT),
      answer: 'Ev.',
      status: 'right',
      setup: { glossLang: 'en', explainIn: 'en' },
    });
    assert.deepEqual(line?.authors, [CREDIT.gloss.en, CREDIT.target]);
  });

  it('says nothing under a sentence of a course or of the reader', () => {
    assert.deepEqual(authorsOf(task(), { glossLang: 'en', isAnswered: true }), []);
    assert.equal(renderToStaticMarkup(createElement(SentenceAuthors, { authors: [] })), '');
  });

  it('leads to the sentence when the number is one, and is plain text when it is not', () => {
    const html = renderToStaticMarkup(
      createElement(SentenceAuthors, { authors: [CREDIT.target, { id: 'x"', author: 'Dee' }] }),
    );
    assert.match(html, /<a href="https:\/\/tatoeba\.org\/[^"]*7"[^>]*>Tatoeba, Ada<\/a>/);
    assert.match(html, /<span>Tatoeba, Dee<\/span>/);
    assert.equal(html.match(/<a /g)?.length, 1);
  });
});
