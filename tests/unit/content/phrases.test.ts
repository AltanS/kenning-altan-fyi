/** The phrasebook: what the checks refuse, what the pack carries, and what a reader sees. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Phrase, PhraseText } from '../../../app/lib/dictionary/contracts.ts';
import { TOPICS } from '../../../content/schema.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { buildContentPacks } from '../../../scripts/content/pack/build.ts';
import { eligible } from '../../../scripts/content/pack/eligible.ts';
import { phraseReviewPage } from '../../../scripts/content/review/page.ts';
import { runChecks, type Tools } from '../../../scripts/content/run.ts';
import { concept, messages, NO_TOOLS, readUnit, writeTree } from './harness.ts';

/** Zemberek reads every word but "xyz". */
const TOOLS: Tools = {
  ...NO_TOOLS,
  morphology: { analyse: (words) => new Map(words.map((word) => [word, word === 'xyz' ? [] : [{ lemma: word, pos: 'Noun', morphemes: 'Noun' }]])), generate: () => [] },
};

const one = (text: string): PhraseText[] => [{ text }];

function phrase(id: string, more: Partial<Phrase['texts']> = {}, also?: Phrase['also']): Phrase {
  const texts = { en: one(`en ${id}`), de: one(`de ${id}`), es: one(`es ${id}`), tr: one(`tr ${id}`), ...more };
  return also === undefined ? { id, topic: 'food', texts } : { id, topic: 'food', texts, also };
}

const tree = (phrases: readonly Phrase[]): string => writeTree(readUnit('tr'), { 'phrases/food.json': JSON.stringify(phrases) });

async function findings(phrases: readonly Phrase[], tools: Tools = TOOLS): Promise<string[]> {
  const { outcomes } = await runChecks(loadCorpus(tree(phrases)), tools);
  return messages(outcomes, 'schema').filter((message) => message.startsWith('p.'));
}

describe('the phrase checks', () => {
  it('refuses a typed sentence that finds two different answers, also through "also" and end marks', async () => {
    const found = await findings([phrase('p.a', { en: one('The bill, please.') }), phrase('p.b', {}, { en: ['the bill please'] })]);
    assert.deepEqual(found.map((message) => message.slice(0, 3)).toSorted(), ['p.a', 'p.b']);
    assert.match(found[0] ?? '', /also finds p\./u);
  });

  it('allows the same sentence when every other language shows the same', async () => {
    const same = { en: one('Hello.'), de: one('Hallo.'), es: one('Hola.'), tr: one('Merhaba.') };
    assert.deepEqual(await findings([phrase('p.a', same), phrase('p.b', same)]), []);
  });

  it('refuses a formal text first, a repeated "also" and an id used twice', async () => {
    const formalFirst: PhraseText[] = [{ text: 'Sie', register: 'formal' }, { text: 'du', register: 'informal' }];
    const found = await findings([phrase('p.a', { de: formalFirst }), phrase('p.b', {}, { en: ['EN p.b!'] }), phrase('p.c'), phrase('p.c')]);
    assert.ok(found.some((message) => message.startsWith('p.a: two texts in de')), found.join('\n'));
    assert.ok(found.some((message) => message.startsWith('p.b: also.en repeats')));
    assert.ok(found.includes('p.c: phrase id used twice'));
  });

  it('refuses a long dash and a text outside the schema', async () => {
    const { outcomes } = await runChecks(loadCorpus(tree([phrase('p.a', { en: one('Yes \u2014 no.') }), phrase('p.b', { en: [] })])), TOOLS);
    assert.ok(messages(outcomes, 'schema').some((message) => message.startsWith('1.texts.en')));
    const dashed = await runChecks(loadCorpus(tree([phrase('p.a', { en: one('Yes \u2014 no.') })])), TOOLS);
    assert.ok(messages(dashed.outcomes, 'schema').includes('0.texts.en.0.text: long dash'));
  });

  it('gives the texts and "also" to LanguageTool and Zemberek, under the phrase id', async () => {
    const seen: string[] = [];
    const tools: Tools = { ...TOOLS, languageTool: (_code, text) => (seen.push(text), []) };
    const { outcomes } = await runChecks(loadCorpus(tree([phrase('p.a', { tr: one('xyz') }, { de: ['noch so'] })])), tools);
    assert.ok(seen.some((text) => text.includes('de p.a') && text.includes('noch so')));
    assert.ok(messages(outcomes, 'zemberek').some((message) => message.startsWith('p.a: Zemberek cannot read "xyz"')));
  });
});

describe('the phrasebook in the pack', () => {
  const concepts = Array.from({ length: 800 }, (_, index) => concept(`c${index}`, {}, { topic: TOPICS[index % 6] ?? 'home' }));
  const many = (count: number): Phrase[] => Array.from({ length: count }, (_, index) => phrase(`p.${String(index).padStart(3, '0')}`));
  const built = (count: number) => buildContentPacks({ units: [], scenes: [], concepts, sentences: [], phrases: many(count), left: [] }, new Map());
  const carried = (count: number): number => JSON.parse(built(count).files[0]?.body ?? '{}').phrases.length;

  it('ships at 200 phrases, and under it the word list ships without them', () => {
    assert.equal(carried(200), 200);
    assert.equal(carried(199), 0);
    assert.ok(built(199).withheld.some((line) => line.startsWith('phrases: under the floor, 199 of 200')));
  });

  it('leaves out a phrase with a finding', async () => {
    const corpus = loadCorpus(tree([phrase('p.a'), phrase('p.b', { tr: one('xyz') })]));
    const content = eligible(corpus, await runChecks(corpus, TOOLS), { allowUnsolved: true });
    assert.deepEqual(content.phrases.map((entry) => entry.id), ['p.a']);
  });
});

describe('a content tree without phrases', () => {
  it('is fine', async () => {
    const corpus = loadCorpus(writeTree(readUnit('tr')));
    assert.deepEqual(corpus.phrases, []);
    assert.deepEqual(eligible(corpus, await runChecks(corpus, TOOLS), { allowUnsolved: true }).phrases, []);
  });
});

describe('the phrase review page', () => {
  it('shows the four languages of each phrase with a mark and a note', () => {
    const page = phraseReviewPage(loadCorpus(tree([phrase('p.a', { de: [{ text: 'du <b>', register: 'informal' }, { text: 'Sie', register: 'formal' }] })])));
    for (const part of ['data-key="p.a"', 'en p.a', 'du &lt;b&gt;', 'es p.a', 'tr p.a', '<textarea', 'data-lang="phrases"']) assert.ok(page.includes(part), part);
  });
});
