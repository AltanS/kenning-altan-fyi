/** What stands under an exercise: the letter for a slip in the spelling, the rule for a mistake. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import { checkAnswer } from '#app/components/practice/session/check-answer';
import type { ExerciseTask } from '#app/components/practice/session/task';
import { VerdictNote } from '#app/components/practice/session/verdict';
import { content, gap, i18n, language, person, unit } from './helpers';

const setup = {
  lang: 'tr',
  glossLang: 'en',
  glossLangs: { tr: 'en', de: 'en', es: 'en', en: 'de' },
  explainIn: 'en',
  profile: language('course'),
  person,
} as const;
const course = unit(1);

function read({ cue, right, typed, lng = 'en' }: { cue: string; right: string; typed: string; lng?: 'en' | 'de' }) {
  const task: ExerciseTask = {
    kind: 'exercise',
    item: gap('g', { cue, accepted: [right], wrong: [] }),
    recordKey: 's:tr:tr.a1.01',
    unit: course,
    word: null,
  };
  const checked = checkAnswer(task, { typed, isNudged: true }, { content: content(), setup });
  assert.ok(checked.kind === 'verdict' && checked.verdict.kind !== 'not-checked', typed);
  const { verdict, feedback, isArticleUnchecked, letters } = checked;
  const shown = {
    kind: verdict.kind === 'miss' ? 'miss' : 'right',
    feedback,
    isArticleUnchecked,
    letters,
    errorTag: null,
    eventId: 'e',
  } as const;
  const view = createElement(VerdictNote, { shown, task, content: content(), setup, readBack: null });
  const html = renderToStaticMarkup(createElement(I18nextProvider, { i18n: i18n.cloneInstance({ lng }) }, view));
  return { html, text: html.replace(/<[^>]+>/gu, '') };
}

describe('the lesson after a miss', () => {
  it('is the letter, marked in the word, when only the spelling slipped', () => {
    const { html, text } = read({ cue: 'büyük', right: 'büyük', typed: 'büyuk' });
    assert.match(text, /büyük.*It is written with ü, not u\.$/u);
    assert.match(html, /büy<b [^>]+>ü<\/b>k/u);
  });

  it('names a letter that is missing and one too many', () => {
    assert.match(read({ cue: 'anahtar', right: 'anahtar', typed: 'anhtar' }).text, /One letter is missing: a\.$/u);
    assert.match(read({ cue: 'kitap', right: 'kitap', typed: 'kittap' }).text, /One letter is too many: t\.$/u);
  });

  it('says a letter once, also when it slipped twice', () => {
    const { text } = read({ cue: 'gürültü', right: 'gürültü', typed: 'gurultü' });
    assert.equal(text.split('It is written with ü, not u.').length, 2);
  });

  it('is said in German too', () => {
    const { text } = read({ cue: 'büyük', right: 'büyük', typed: 'büyuk', lng: 'de' });
    assert.match(text, /mit ü, nicht mit u\.$/u);
  });

  it('is the rule of the unit when the ending is another one', () => {
    const { text } = read({ cue: 'ev', right: 'eve', typed: 'evi' });
    assert.match(text, /You wrote evi\.Correct form: eveThe goal takes .*The rule: Unit title 1$/u);
    assert.doesNotMatch(text, /written with/u);
  });
});
