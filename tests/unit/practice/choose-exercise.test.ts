/** The options after the check: the right one wins, the wrong pick is marked, and neither looks like a button. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import { ChooseExercise } from '#app/components/practice/session/exercise/choose-exercise';
import type { ChooseItem } from '#app/lib/tutor/types';
import { copy, i18n, language, person } from './helpers';

const item: ChooseItem = {
  id: 'c',
  type: 'choose',
  gloss: { en: 'Two teas, please.' },
  sentence: 'İki ___, lütfen.',
  accepted: ['çay'],
  wrong: [
    { answer: 'çaylar', tag: 'x' },
    { answer: 'çayler', tag: 'x' },
  ],
};

/** The button of each option, by its word. */
function options(picked: string | null): Map<string, string> {
  const view = createElement(ChooseExercise, {
    item,
    lang: 'tr',
    setup: {
      lang: 'tr',
      glossLang: 'en',
      glossLangs: { tr: 'en', de: 'en', es: 'en', en: 'de' },
      explainIn: 'en',
      profile: language('course'),
      person,
    },
    seed: '1',
    picked,
    rightAnswer: 'çay',
    onPick: () => undefined,
    onReveal: () => undefined,
  });
  const html = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, view));
  const buttons = html.match(/<button.*?<\/button>/gsu) ?? [];
  return new Map(
    ['çay', 'çaylar', 'çayler'].map((word) => [word, buttons.find((one) => one.includes(`>${word}<`)) ?? '']),
  );
}

const t = copy('session');
const GOLD = /bg-primary(?!\/)/u;

describe('the options of a question', () => {
  it('are the same before the check', () => {
    const shown = options(null);
    for (const [word, html] of shown) {
      assert.ok(html.includes('<button'), word);
      assert.doesNotMatch(html, /<svg|sr-only/u, word);
    }
  });

  it('say which one is right and which one was picked, with a mark and in words', () => {
    const shown = options('çaylar');
    const [right = '', wrong = '', other = ''] = [shown.get('çay'), shown.get('çaylar'), shown.get('çayler')];
    assert.ok(right.includes(t('optionRight')) && right.includes('lucide-check'));
    assert.ok(wrong.includes(t('optionWrong')) && wrong.includes('lucide-x'));
    assert.doesNotMatch(other, /<svg|sr-only/u);
  });

  it('never wear the colour of the main button after the check', () => {
    for (const picked of ['çay', 'çaylar', '']) {
      for (const [word, html] of options(picked)) assert.doesNotMatch(html, GOLD, `${word} after ${picked}`);
    }
  });

  it('mark only the right one after "Show me"', () => {
    const shown = options('');
    assert.ok(shown.get('çay')?.includes(t('optionRight')));
    assert.ok(![...shown.values()].some((html) => html.includes(t('optionWrong'))));
  });
});
