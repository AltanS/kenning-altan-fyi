/** The second answer's states and what "Explain this sentence" keeps and asks. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { secondState } from '#app/components/model/second-answer-view';
import { keptRow, loadExamples } from '#app/components/model/sentence-notes-run';
import type { FeatureAnswer } from '#app/lib/ai/features/feature';
import type { MoreExamples } from '#app/lib/ai/features/more-examples';
import type { SentenceNote } from '#app/lib/ai/contracts';
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';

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

function examplesPort(answer: FeatureAnswer<SentenceNote[]>, isOpen = true): MoreExamples {
  return { open: async () => (isOpen ? { unread: false } : null), examples: async () => answer };
}

const OK: FeatureAnswer<SentenceNote[]> = {
  state: 'ok',
  value: [{ kind: 'example', words: ['Jacke'], text: 'Die Jacke ist neu.' }],
  modelId: 'm',
  unread: true,
};

const request = {
  sentence: 'Ich ziehe eine Jacke an.',
  lang: 'de',
  translationLang: 'en',
  signal: new AbortController().signal,
} as const;

describe('new examples', () => {
  it('come with the phrase of the word list', async () => {
    const found = await loadExamples({ more: examplesPort(OK), readConcepts: async () => CONCEPTS }, request);
    assert.deepEqual(found, { phrase: 'Jacke', sentences: ['Die Jacke ist neu.'], unread: true });
  });

  it('are left out in silence: closed gate, no word list, no phrase, a refused answer', async () => {
    const list = async () => CONCEPTS;
    assert.equal(await loadExamples({ more: examplesPort(OK, false), readConcepts: list }, request), null);
    assert.equal(await loadExamples({ more: examplesPort(OK), readConcepts: async () => null }, request), null);
    assert.equal(await loadExamples({ more: examplesPort(OK), readConcepts: async () => [] }, request), null);
    const refused: FeatureAnswer<SentenceNote[]> = { state: 'refused', failure: 'markup' };
    assert.equal(await loadExamples({ more: examplesPort(refused), readConcepts: list }, request), null);
  });
});

describe('a kept note', () => {
  it('is a sentence-notes row of the entry with the parts and the examples', () => {
    const row = keptRow({
      id: 'r1',
      at: 7,
      entryId: 'h:1',
      sentence: 'Ich ziehe eine Jacke an.',
      lang: 'de',
      translation: 'I put on a jacket.',
      translationLang: 'en',
      modelId: 'm',
      parts: [{ kind: 'part', words: ['eine Jacke'], text: 'a jacket' }],
      examples: { phrase: 'Jacke', sentences: ['Die Jacke ist neu.'], unread: false },
    });
    assert.equal(row.kind, 'sentence-notes');
    assert.equal(row.title, 'Ich ziehe eine Jacke an.');
    assert.equal(row.entryId, 'h:1');
    assert.equal(row.model, 'm');
    assert.deepEqual(row.body, {
      sentence: 'Ich ziehe eine Jacke an.',
      lang: 'de',
      translation: 'I put on a jacket.',
      translationLang: 'en',
      modelId: 'm',
      notes: [
        { kind: 'part', words: ['eine Jacke'], text: 'a jacket' },
        { kind: 'example', words: ['Jacke'], text: 'Die Jacke ist neu.' },
      ],
    });
  });
});

describe('the second answer', () => {
  it('leaves the place empty when it is refused or absent', () => {
    assert.deepEqual(secondState({ state: 'refused', failure: 'markup' }), { kind: 'none' });
    assert.deepEqual(secondState({ state: 'absent' }), { kind: 'none' });
    assert.deepEqual(secondState({ state: 'same' }), { kind: 'same' });
  });
});
