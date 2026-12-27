/** "Explain this sentence" and the second translation: what is asked, what is drawn, and what is kept. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';

import { Help } from '#app/components/model/sentence-help';
import {
  keptRow,
  loadExamples,
  partsState,
  type ExamplesDeps,
  type SentenceAnchor,
} from '#app/components/model/sentence-notes-run';
import { NotesBox, type NotesBoxProps } from '#app/components/model/sentence-notes-view';
import { SecondTranslation, secondState, type SecondState } from '#app/components/model/second-translation';
import { TutorServicesContext } from '#app/components/model/tutor-services';
import type { SentenceNote } from '#app/lib/ai/contracts';
import { infoLine } from '#app/lib/ai/tutor/ask-table';
import type { TutorAnswer, TutorModel } from '#app/lib/ai/tutor/contracts';
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { createMemoryStore } from '#app/lib/store/memory';
import { StoreProvider } from '#app/lib/store/use-live';
import { draw, said } from './draw';
import { GEMMA, markOf, smallTutor, SONNET } from './small-tutor';

const word = (lemma: string): Word => ({ lemma, forms: {} });
const perLang = (text: string) => ({ de: text, en: text, es: text, tr: text }) satisfies Record<Lang, string>;
const CONCEPTS: Concept[] = [
  {
    id: 'jacket',
    topic: 'home',
    band: 2,
    pos: 'noun',
    words: { de: word('Jacke'), en: word('jacket'), es: word('chaqueta'), tr: word('ceket') },
    example: perLang('x'),
    exampleForm: perLang('x'),
  },
];
const ANCHOR: SentenceAnchor = {
  kind: 'sentence',
  lang: 'de',
  text: 'Ich ziehe eine Jacke an.',
  translation: 'I put on a jacket.',
  translationLang: 'en',
  entryId: 'h:1',
};
const PART: SentenceNote = { kind: 'part', words: ['eine Jacke'], text: 'a jacket' };
const EXAMPLE: SentenceNote = { kind: 'example', words: ['Jacke'], text: 'Die Jacke ist neu.' };
const MARK = markOf(SONNET);
const HOSTILE = '<b>x</b>';
const nothing = (): void => undefined;

function inTutor(element: ReactElement): ReactElement {
  const page = createElement(TutorServicesContext, { value: smallTutor().services }, element);
  return createElement(StoreProvider, { value: createMemoryStore() }, page);
}

function depsWith(answer: TutorAnswer<SentenceNote[]>, concepts: Concept[] | null = CONCEPTS) {
  const phrases: string[] = [];
  const deps: ExamplesDeps = {
    concepts: () => Promise.resolve(concepts),
    tutor: {
      moreExamples: (_anchor, { phrase }) => {
        phrases.push(phrase);
        return Promise.resolve(answer);
      },
    },
  };
  return { deps, phrases };
}

describe('new examples', () => {
  const { signal } = new AbortController();
  const ok: TutorAnswer<SentenceNote[]> = { state: 'ok', value: [EXAMPLE], mark: MARK };
  it('are asked for with the phrase of the word list', async () => {
    const { deps, phrases } = depsWith(ok);
    const found = await loadExamples(deps, { anchor: ANCHOR, signal });
    assert.deepEqual(phrases, ['Jacke']);
    assert.deepEqual(found, { phrase: 'Jacke', sentences: ['Die Jacke ist neu.'] });
  });

  it('cost no question when there is no word list or no phrase in it', async () => {
    for (const concepts of [null, []]) {
      const { deps, phrases } = depsWith(ok, concepts);
      assert.equal(await loadExamples(deps, { anchor: ANCHOR, signal }), null);
      assert.deepEqual(phrases, []);
    }
  });

  it('are left out in silence when the model has none', async () => {
    const answers: TutorAnswer<SentenceNote[]>[] = [
      { state: 'refused', failure: 'markup' },
      { state: 'problem', problem: 'no-funds' },
      { state: 'no-model' },
      { ...ok, value: [] },
    ];
    for (const answer of answers) {
      assert.equal(await loadExamples(depsWith(answer).deps, { anchor: ANCHOR, signal }), null);
    }
  });
});

describe('the parts of a sentence', () => {
  it('say so when there is nothing to show, and tell a problem from that', () => {
    assert.deepEqual(partsState({ state: 'ok', value: [], mark: MARK }), { phase: 'none' });
    assert.deepEqual(partsState({ state: 'refused', failure: 'markup' }), { phase: 'none' });
    assert.deepEqual(partsState({ state: 'problem', problem: 'offline' }), { phase: 'problem', problem: 'offline' });
    assert.deepEqual(partsState({ state: 'no-model' }), { phase: 'problem', problem: 'not-connected' });
  });

  const box = (props: Partial<NotesBoxProps>): ReactElement =>
    createElement(NotesBox, {
      lang: 'de',
      translationLang: 'en',
      by: {
        mark: MARK,
        info: infoLine({ results: [], family: 'claude', move: 'sentence-parts', lang: 'de', askHash: '' }),
      },
      parts: [PART],
      examples: null,
      isWriting: false,
      noteId: null,
      onKeep: nothing,
      onDrop: nothing,
      ...props,
    });

  it('name the model, and can be kept or taken off only when they are whole', () => {
    assert.match(said(box({})), /eine Jacke a jacket Claude Sonnet 5\.6 ?At Anthropic\. .* Keep Not right$/);
    const writing = said(box({ isWriting: true }));
    assert.match(writing, /Claude Sonnet 5\.6/);
    assert.doesNotMatch(writing, /Keep|Not right/);
  });

  it('are text and never markup', () => {
    const markup = draw(box({ parts: [{ ...PART, text: HOSTILE }], examples: { phrase: 'x', sentences: [HOSTILE] } }));
    assert.equal(markup.split('&lt;b&gt;x&lt;/b&gt;').length, 3);
    assert.ok(!markup.includes(HOSTILE));
  });

  it('are a note of the entry, with the examples and the whole mark', () => {
    const examples = { phrase: 'Jacke', sentences: ['Die Jacke ist neu.'] };
    const row = keptRow({ id: 'r1', at: 7, anchor: ANCHOR, mark: MARK, parts: [PART], examples });
    assert.equal(row.kind, 'sentence-notes');
    assert.equal(row.title, ANCHOR.text);
    assert.equal(row.entryId, 'h:1');
    assert.equal(row.model, 'Claude Sonnet 5.6');
    assert.deepEqual(row.body, {
      sentence: 'Ich ziehe eine Jacke an.',
      lang: 'de',
      translation: 'I put on a jacket.',
      translationLang: 'en',
      modelId: 'Claude Sonnet 5.6',
      mark: MARK,
      notes: [PART, EXAMPLE],
    });
  });

  it('are kept without an entry too', () => {
    const row = keptRow({
      id: 'r',
      at: 7,
      anchor: { ...ANCHOR, entryId: null },
      mark: MARK,
      parts: [],
      examples: null,
    });
    assert.ok(!('entryId' in row));
  });
});

describe('the second translation', () => {
  const value = { text: 'Ich trage eine Jacke.', isSame: false };

  it('says when it is the same, refused or not there at all', () => {
    assert.deepEqual(secondState({ state: 'ok', value, mark: MARK }), { kind: 'ok', text: value.text, mark: MARK });
    assert.deepEqual(secondState({ state: 'ok', value: { ...value, isSame: true }, mark: MARK }), { kind: 'same' });
    assert.deepEqual(secondState({ state: 'refused', failure: 'markup' }), { kind: 'refused' });
    assert.deepEqual(secondState({ state: 'problem', problem: 'no-funds' }), { kind: 'problem', problem: 'no-funds' });
  });

  const drawn = (state: SecondState): ReactElement =>
    inTutor(
      createElement(SecondTranslation, { second: { state, ask: nothing, close: nothing }, model: SONNET, to: 'de' }),
    );

  it('draws a whole sentence for each way that it can end', () => {
    assert.equal(said(drawn({ kind: 'idle' })), '');
    assert.equal(said(drawn({ kind: 'writing' })), 'Claude Sonnet 5.6 is translating.');
    assert.equal(said(drawn({ kind: 'same' })), 'Claude Sonnet 5.6 gives the same translation.');
    assert.match(said(drawn({ kind: 'refused' })), /The model gave no answer that we can show\./);
    assert.match(said(drawn({ kind: 'problem', problem: 'too-long' })), /^This is too long for Claude Sonnet 5\.6\./);
    // Nobody typed a question here that could stay.
    assert.equal(said(drawn({ kind: 'problem', problem: 'offline' })), 'This device has no connection. Try again');
  });

  it('names the model under its text, in the language of the text and never as markup', () => {
    const state: SecondState = { kind: 'ok', text: HOSTILE, mark: MARK };
    assert.match(said(drawn(state)), /Claude Sonnet 5\.6 ?At Anthropic\./);
    assert.match(draw(drawn(state)), /lang="de"[^>]*>&lt;b&gt;x/);
  });
});

describe('the buttons under a sentence', () => {
  const help = (model: TutorModel, props: Partial<{ text: string; hasSecond: boolean }> = {}): string => {
    const { text = ANCHOR.text, hasSecond = true } = props;
    const second = hasSecond ? ({ text, from: 'de', to: 'en', first: 'x' } as const) : null;
    return said(inTutor(createElement(Help, { anchor: { ...ANCHOR, text }, second, model })));
  };

  it('say before a tap where the sentence goes', () => {
    assert.match(help(SONNET), /^Explain this sentence Translate it with Claude Sonnet 5\.6 too .*Anthropic/);
    assert.match(help(GEMMA), /This runs on your device\. Nothing you write leaves it\./);
  });

  it('are left out where they could not help', () => {
    assert.doesNotMatch(help(SONNET, { hasSecond: false }), /Translate it with/);
    assert.doesNotMatch(help(SONNET, { text: 'a'.repeat(201) }), /Explain this sentence/);
    assert.equal(help(SONNET, { text: 'a'.repeat(201), hasSecond: false }), '');
  });
});
