/** The pages of a talk with a model, drawn once as a reader would find them. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ComponentProps } from 'react';

import { whoOf } from '#app/components/model/model-line';
import { FreeStart } from '#app/components/practice/talk/free-start';
import { SceneStart } from '#app/components/practice/talk/scene-start';
import { Suggestions, SuggestionText } from '#app/components/practice/talk/suggestions';
import { TalkEnd, type TalkEndProps } from '#app/components/practice/talk/talk-end';
import { TalkGoals } from '#app/components/practice/talk/talk-goals';
import { TalkProblem } from '#app/components/practice/talk/talk-problem';
import { TalkScript } from '#app/components/practice/talk/talk-script';
import type { TalkEndActions } from '#app/components/practice/talk/use-talk-end';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { Suggestion } from '#app/lib/ai/tutor/contracts';
import type { Scene } from '#app/lib/tutor/types';
import { draw, said } from '../model/draw';
import { GEMMA, SONNET } from '../model/small-tutor';

const HOSTILE = '<b>x</b>';
const nothing = (): void => undefined;

const UNTESTED: InfoLine = {
  standing: 'untested',
  family: 'claude',
  lang: 'es',
  samples: null,
  wrong: null,
  misfit: null,
  readBy: null,
};
const WEAK: InfoLine = { ...UNTESTED, standing: 'weak', samples: 72, wrong: 8, misfit: 15 };

const text = { en: 'x', de: 'x' };
const SCENE: Scene = {
  schema: 1,
  id: 'es.scene.stairs',
  lang: 'es',
  level: 'A1',
  after: 'es.a1.01',
  title: text,
  setting: text,
  partner: { name: 'Carlos', who: text, address: 'tú' },
  goals: [
    { id: 'name', say: { en: 'Say your name.', de: 'x' }, phrases: ['me llamo *'], model: 'Me llamo Mia.', gloss: {} },
    { id: 'bye', say: { en: 'Say goodbye.', de: 'x' }, phrases: ['adiós'], model: '¡Adiós, Carlos!', gloss: {} },
  ],
  turns: [],
};

const suggestion: Suggestion = {
  id: 's1',
  line: 1,
  said: 'Trabajo en un escuela.',
  better: 'Trabajo en una escuela.',
  note: '{Escuela} is feminine, so it takes {una}.',
  changed: [{ from: 'un', to: 'una' }],
};

const ACTIONS: TalkEndActions = {
  better: null,
  askBetter: nothing,
  closeBetter: nothing,
  keptId: null,
  keepTalk: nothing,
  keepOne: () => Promise.resolve(true),
  practise: () => Promise.resolve(null),
};

describe('before a talk', () => {
  it('says who plays the partner, how good that model is, and keeps the written dialogue one tap away', () => {
    const page = said(
      createElement(SceneStart, {
        partner: 'Carlos',
        language: 'Spanish',
        who: whoOf(GEMMA),
        info: { ...WEAK, wrong: 4, misfit: 23 },
        onStart: nothing,
        onWritten: nothing,
      }),
    );
    assert.match(page, /Talk with Carlos ?Gemma 4 E4B plays the other person\. You write in Spanish/u);
    assert.match(page, /Weak in a talk\. Of 72 Spanish lines in our test, 4 had a mistake and 23 sounded odd\./u);
    assert.match(page, /Start the talk Do the written dialogue instead$/u);
  });

  it('says where the words go before a topic is typed', () => {
    const page = said(
      createElement(FreeStart, { language: 'Spanish', who: whoOf(SONNET), info: UNTESTED, onStart: nothing }),
    );
    assert.match(page, /We have not tested its talks in Spanish\. What you write here goes to Anthropic/u);
    assert.match(page, /What do you want to talk about\?.*My weekend Food I like My work Plans for tomorrow/u);
  });
});

describe('the lines of a talk', () => {
  it('are escaped, in the language of the talk, and the partner carries the sign of a model', () => {
    const entries = [
      { id: 0, kind: 'partner', text: HOSTILE },
      { id: 1, kind: 'learner', text: 'Hola' },
      { id: 2, kind: 'aside', aside: 'language-question' },
    ] as const;
    const view = createElement(TalkScript, {
      entries,
      partner: 'Carlos',
      playedBy: 'Gemma 4 E4B',
      lang: 'es',
      isWaiting: true,
    });
    const markup = draw(view);
    assert.ok(markup.includes('&lt;b&gt;x&lt;/b&gt;') && !markup.includes(HOSTILE));
    assert.ok(markup.includes('<p lang="es"'));
    assert.match(
      said(view),
      /^Carlos \(Gemma 4 E4B\) <b>x<\/b> You Hola Carlos does not answer questions .* Carlos \(Gemma 4 E4B\) Writing\.\.\.$/u,
    );
  });

  it('says in words which goal was said', () => {
    const goals = (used: string[]) =>
      said(createElement(TalkGoals, { scene: SCENE, used, explainIn: 'en', onUse: nothing }));
    assert.match(goals(['name']), /you said it/u);
    assert.doesNotMatch(goals([]), /you said it/u);
  });
});

describe('a talk that stopped', () => {
  const stop = (problem: 'device-failed' | 'no-funds', hasLines: boolean) =>
    said(createElement(TalkProblem, { problem, who: whoOf(SONNET), hasLines, onGoOn: nothing, onFinish: nothing }));

  it('keeps the lines and offers to go on or to end', () => {
    assert.equal(
      stop('device-failed', true),
      'The model stopped in the middle. Your lines are kept, so you can go on or end the talk here. Go on Finish',
    );
  });

  it('names a reason that the learner can put right', () => {
    assert.match(stop('no-funds', true), /^Your account at Anthropic has no credit left\..*Try again.*Finish$/u);
  });

  it('promises no kept lines when there are none, and has nothing to finish', () => {
    assert.doesNotMatch(stop('device-failed', false), /lines are kept|Finish/u);
  });
});

describe('after a talk', () => {
  const end = (more: Partial<TalkEndProps>) =>
    said(
      createElement(TalkEnd, {
        count: 4,
        language: 'German',
        who: whoOf(SONNET),
        hasTalk: true,
        actions: ACTIONS,
        onAgain: nothing,
        ...more,
      }),
    );

  it('counts the lines and says that they go', () => {
    assert.match(end({}), /^You wrote 4 lines in German\. ?The talk is gone when you leave this page\./u);
    assert.match(end({}), /What could I say better\? Keep the talk Talk again$/u);
  });

  it('offers nothing to read or to keep when no line has an answer', () => {
    assert.match(end({ count: 0, hasTalk: false }), /^You wrote 0 lines in German\. ?Talk again$/u);
  });

  it('leads to the note once it is kept, and says no longer that the talk goes', () => {
    const kept = end({ actions: { ...ACTIONS, keptId: 'n1' } });
    assert.match(kept, /The talk is in your notebook\. Open it/u);
    assert.doesNotMatch(kept, /is gone/u);
  });

  it('says when the model has nothing to add, and when it could not answer', () => {
    const { mark } = { mark: { ...SONNET, model: 'x', standing: 'untested' } as const };
    assert.match(end({ actions: { ...ACTIONS, better: { state: 'ok', value: [], mark } } }), /nothing to add/u);
    const refused = { state: 'refused', failure: 'too-far' } as const;
    assert.match(end({ actions: { ...ACTIONS, better: refused } }), /no answer that we can show/u);
  });
});

const suggestionsOf = (info: InfoLine, shown: Suggestion): ComponentProps<typeof Suggestions> => ({
  suggestions: [shown],
  lang: 'es',
  who: whoOf(GEMMA),
  info,
  actions: ACTIONS,
  children: null,
});

describe('another way to say it', () => {
  const view = (info: InfoLine, shown: Suggestion = suggestion) =>
    createElement(Suggestions, suggestionsOf(info, shown));

  it('never calls a line a mistake or a correction', () => {
    const page = said(view(UNTESTED));
    assert.match(page, /You wrote Trabajo en un escuela\. Another way to say it Trabajo en una escuela\./u);
    assert.doesNotMatch(page, /correct|mistake|wrong|error/iu);
  });

  it('has the changed word in ink, in both lines', () => {
    const markup = draw(createElement(SuggestionText, { suggestion, lang: 'es' }));
    assert.match(markup, /en <b [^>]+>un<\/b> escuela/u);
    assert.match(markup, /en <b [^>]+>una<\/b> escuela/u);
  });

  it('puts the numbers of a weak model above the list', () => {
    const page = said(view(WEAK));
    assert.ok(page.indexOf('Weak here. Of 72 Spanish suggestions') < page.indexOf('You wrote'));
  });

  it('offers practice for one changed word, and a note for every line', () => {
    assert.match(said(view(UNTESTED)), /Practise this Keep as a note/u);
    const two = { ...suggestion, changed: [...suggestion.changed, { from: 'Trabajo', to: 'Yo trabajo' }] };
    assert.doesNotMatch(said(view(UNTESTED, two)), /Practise this/u);
    assert.match(said(view(UNTESTED, two)), /Keep as a note/u);
  });
});
