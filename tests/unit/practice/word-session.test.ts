/** The sessions of the Vocabulary section: the words of the learner (`?vocab=1`), and those of a topic (`?topic=food`). */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sessionRequest } from '#app/components/practice/session/request';
import type { Entry } from '#app/components/practice/session/task';
import type { Store } from '#app/lib/store/ports';
import type { TopicId } from '#app/lib/dictionary/contracts';
import { conceptKey, DAY_MS } from '#app/lib/tutor/types';
import { answer, mark } from '../tutor/events';
import { concept, content, NOW, storeWith, TODAY, word, wordKeyOf } from './helpers';
import { realContent } from './real-content';
import { finish, openPage, planPage, solve, solveMany, type OpenPage } from './session-driver';

const VOCAB = sessionRequest(new URLSearchParams('vocab=1'));
const FOOD = sessionRequest(new URLSearchParams('topic=food'));

const many = (topic: TopicId, count: number) =>
  Array.from({ length: count }, (_, at) => concept(`${topic}-${at}`, {}, { topic }));
const from = content({ concepts: [...many('home', 8), ...many('food', 8), ...many('first-words', 8)] });
const listKey = (conceptId: string, direction: 'r' | 'p' = 'p'): string =>
  conceptKey({ conceptId, lang: 'tr', direction });

const kinds = ({ state }: OpenPage): string[] => state.queue.map(({ task }) => task.kind);
const keyOf = ({ step }: Entry): string => step?.itemKey ?? '';
const keys = ({ state }: OpenPage): string[] => state.queue.map(keyOf);
const uniqueKeys = (page: OpenPage): string[] => [...new Set(keys(page))];

async function practised(store: Store, itemKey: string, day: number): Promise<void> {
  await store.reviews.append(answer({ id: `${itemKey}@${day}`, itemKey, day }));
}

/** Every new word is met before it is asked, and never right before. */
function assertMetFirst(page: OpenPage): void {
  const { queue } = page.state;
  for (const [at, entry] of queue.entries()) {
    if (entry.step?.kind !== 'first-recall') continue;
    const metAt = queue.findIndex(({ step }) => step?.kind === 'meet-word' && step.itemKey === entry.step?.itemKey);
    assert.ok(metAt >= 0 && metAt < at - 1, `${keyOf(entry)} is met at ${metAt} and asked at ${at}`);
  }
}

describe('a session with the words of the learner', () => {
  it('is never empty, also on the first day without a word', async () => {
    const page = await openPage(await storeWith(), { from, request: VOCAB });
    assert.equal(kinds(page).length, 10);
    assert.deepEqual(new Set(kinds(page)), new Set(['meet', 'recall']));
    // "Hello" and "please" come before the names of things.
    assert.ok(uniqueKeys(page).every((itemKey) => itemKey.startsWith('c:first-words-')));
    assertMetFirst(page);
    assert.deepEqual(page.started.words, { hasMore: true });
  });

  it('is the same with the real word list, for every language', async () => {
    for (const lang of ['de', 'en', 'es'] as const) {
      const store = await storeWith();
      await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: lang, explainIn: 'en', lookupsIn: true });
      const page = await openPage(store, { from: realContent(lang), request: VOCAB });
      assert.equal(kinds(page).length, 10, lang);
    }
  });

  it('asks what is due first, then new own words, and the list only helps out', async () => {
    const store = await storeWith({ words: [word('durak'), word('kitap')] });
    await practised(store, wordKeyOf('durak'), TODAY - 9);
    const page = await openPage(store, { from, request: VOCAB });
    const [first] = page.state.queue;
    assert.equal(first === undefined ? null : keyOf(first), wordKeyOf('durak'));
    assert.deepEqual(first?.reason, { kind: 'due' });
    assert.equal(uniqueKeys(page)[1], wordKeyOf('kitap'));
    assert.equal(kinds(page)[0], 'flip');
    assert.equal(uniqueKeys(page).filter((itemKey) => itemKey.startsWith('c:')).length, 4);
    assert.ok(kinds(page).length <= 12);
    assertMetFirst(page);
  });

  it('holds no word of the list for who has six own words', async () => {
    const lemmas = ['bir', 'iki', 'dört', 'beş', 'altı', 'yedi'];
    const page = await openPage(await storeWith({ words: lemmas.map((lemma) => word(lemma)) }), { from, request: VOCAB });
    assert.equal(uniqueKeys(page).length, 5);
    assert.ok(uniqueKeys(page).every((itemKey) => itemKey.startsWith('w:tr:')));
    assert.deepEqual(page.started.words, { hasMore: true });
  });

  it('keeps to twelve cards when much is due, with the longest wait first', async () => {
    const lemmas = Array.from({ length: 15 }, (_, at) => `kelime${at}`);
    const store = await storeWith({ words: lemmas.map((lemma) => word(lemma)) });
    for (const [at, lemma] of lemmas.entries()) await practised(store, wordKeyOf(lemma), TODAY - 20 - at);
    const page = await openPage(store, { from, request: VOCAB });
    assert.equal(kinds(page).length, 12);
    assert.equal(keys(page)[0], wordKeyOf('kelime14'));
    assert.ok(page.state.queue.every(({ step }) => step?.kind === 'review-word'));
    assert.deepEqual(page.started.words, { hasMore: true });
  });

  it('asks again what was practised today when there is nothing else', async () => {
    const none = content();
    const store = await storeWith({ words: [word('durak')] });
    await practised(store, wordKeyOf('durak'), TODAY);
    const page = await openPage(store, { from: none, request: VOCAB });
    assert.deepEqual(keys(page), [wordKeyOf('durak')]);
    assert.deepEqual(page.started.words, { hasMore: false });
  });

  it('is empty only without a word and without the word list', async () => {
    const page = await openPage(await storeWith(), { from: content(), request: VOCAB });
    assert.deepEqual(page.state.queue, []);
    assert.deepEqual(page.started.words, { hasMore: false });
  });

  it('leaves out what was put away, and what has no meaning in the language of the learner', async () => {
    const gone = wordKeyOf('durak');
    const german = word('kitap', { id: 'x', glossLang: 'de', gloss: 'Buch' });
    const store = await storeWith({ words: [word('durak'), german, word('okul')] });
    await store.reviews.append(mark({ id: 'h', itemKey: gone, ref: gone, day: TODAY - 1, kind: 'hide' }));
    const page = await openPage(store, { from: content(), request: VOCAB });
    assert.deepEqual(uniqueKeys(page), [wordKeyOf('okul')]);
  });
});

describe('a session with the words of a topic', () => {
  it('shows five new words and then asks each of them', async () => {
    const page = await openPage(await storeWith(), { from, request: FOOD });
    assert.deepEqual(kinds(page), [...Array(3).fill('meet'), ...Array(3).fill('recall'), 'meet', 'meet', 'recall', 'recall']);
    assert.deepEqual(uniqueKeys(page), ['food-0', 'food-1', 'food-2', 'food-3', 'food-4'].map((id) => listKey(id)));
    assert.deepEqual(page.state.queue[0]?.reason, { kind: 'origin', origin: { kind: 'topic', topic: 'food' }, lookups: 0 });
    assertMetFirst(page);
  });

  it('writes to the card of the plan, and goes on with the next words', async () => {
    const store = await storeWith();
    const page = await openPage(store, { from, request: FOOD });
    assert.equal(await store.cards.get(listKey('food-0')), null);
    await finish(store, page, { from });
    const card = await store.cards.get(listKey('food-0'));
    assert.equal(card?.lastDay, TODAY);
    assert.ok(card.dueDay > TODAY);
    const next = await openPage(store, { from, request: FOOD });
    assert.deepEqual(uniqueKeys(next), ['food-5', 'food-6', 'food-7'].map((id) => listKey(id)));
    assert.deepEqual(next.started.words, { hasMore: false });
  });

  it('asks words that were met before without showing them first', async () => {
    const store = await storeWith();
    await practised(store, listKey('food-6'), TODAY - 9);
    await practised(store, listKey('food-7', 'r'), TODAY - 8);
    const page = await openPage(store, { from, request: FOOD });
    assert.deepEqual(
      page.state.queue.slice(0, 2).map((entry) => [entry.task.kind, keyOf(entry), entry.reason]),
      [
        ['recall', listKey('food-6'), { kind: 'due' }],
        // It was learned as a card to turn, so it stays under that key.
        ['flip', listKey('food-7', 'r'), { kind: 'due' }],
      ],
    );
    assert.equal(kinds(page).length, 10);
    assertMetFirst(page);
  });

  it('does not ask a single new word right after it was shown', async () => {
    const store = await storeWith();
    const few = content({ concepts: many('food', 3) });
    await practised(store, listKey('food-0'), TODAY - 9);
    await practised(store, listKey('food-1'), TODAY - 9);
    const page = await openPage(store, { from: few, request: FOOD });
    assert.deepEqual(kinds(page), ['meet', 'recall', 'recall', 'recall']);
    assertMetFirst(page);
  });

  it('asks a word that was looked up as the word of the learner', async () => {
    const lookedUp = word('food-0-tr', { conceptId: 'food-0' });
    const page = await openPage(await storeWith({ words: [lookedUp] }), { from, request: FOOD });
    assert.equal(keys(page)[0], listKey('food-0', 'r'));
    assert.deepEqual(kinds(page).slice(0, 4), ['meet', 'meet', 'meet', 'flip']);
  });

  it('is empty when every word of the topic was put away', async () => {
    const store = await storeWith();
    const one = content({ concepts: many('food', 1) });
    const itemKey = listKey('food-0');
    await store.reviews.append(mark({ id: 'h', itemKey, ref: itemKey, day: TODAY, kind: 'hide' }));
    const page = await openPage(store, { from: one, request: FOOD });
    assert.deepEqual(page.state.queue, []);
  });
});

describe('a session with words beside the plan of the day', () => {
  it('does not declare the day done', async () => {
    const store = await storeWith({ words: ['durak', 'kitap'].map((lemma) => word(lemma)) });
    const page = await openPage(store, { from, request: FOOD });
    assert.equal(page.started.countsForDay, false);
    assert.equal(page.started.startsShort || page.started.startsMore, false);
    await finish(store, page, { from });
    const { today } = await planPage(store, { from });
    assert.notEqual(today.card.state, 'done');
    assert.ok(today.full.steps.length > 0, 'the plan of the day still waits');
  });

  it('leaves a day that is done as it is', async () => {
    const store = await storeWith({ words: ['durak', 'kitap'].map((lemma) => word(lemma)) });
    await finish(store, await openPage(store, { from }), { from });
    assert.equal((await planPage(store, { from })).today.card.state, 'done');
    const words = await openPage(store, { from, request: FOOD });
    await solveMany(store, words, 2);
    assert.equal((await planPage(store, { from })).today.card.state, 'done');
  });

  it('brings a miss back once at the end', async () => {
    const store = await storeWith({ words: [word('durak')] });
    await practised(store, wordKeyOf('durak'), TODAY - 9);
    const page = await openPage(store, { from: content(), request: VOCAB });
    const after = await solve(store, page, { isMiss: true });
    assert.deepEqual(
      after.state.queue.map(({ isRepeat }) => isRepeat),
      [false, true],
    );
  });

  it('finds the words again on the day they are due', async () => {
    const store = await storeWith();
    await finish(store, await openPage(store, { from, request: FOOD }), { from });
    const card = await store.cards.get(listKey('food-0'));
    assert.ok(card !== null);
    const now = NOW + (card.dueDay - TODAY) * DAY_MS;
    const page = await openPage(store, { from, request: FOOD, now });
    assert.equal(page.state.queue[0]?.step?.kind, 'review-word');
    assert.deepEqual(page.state.queue[0]?.reason, { kind: 'due' });
  });
});
