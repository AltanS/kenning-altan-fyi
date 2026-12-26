import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import type { Clock } from '#app/components/practice/learner/clock';
import { endSession } from '#app/components/practice/session/end-session';
import { answerEvent, markEvent } from '#app/components/practice/session/review-events';
import { startSession, type SessionRequest, type StartedSession } from '#app/components/practice/session/start-session';
import type { Entry } from '#app/components/practice/session/task';
import type { Store } from '#app/lib/store/ports';
import { bankSentenceId, skillKey } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { content, NOW, plannerFor, storeWith, TODAY, word, wordKeyOf } from './helpers';

const setup = {
  lang: 'tr',
  profile: null,
  person: null,
  explainIn: 'en',
  glossLang: 'en',
  glossLangs: { de: 'en', en: 'de', es: 'en', tr: 'en' },
} as const;
const plan: SessionRequest = { kind: 'plan', isShort: false };
const unconfirmed: Clock = { now: NOW, isConfirmed: false };

interface StartOptions {
  clock?: Clock;
  from?: LanguageContent;
}

const start = (
  store: Store,
  request: SessionRequest = plan,
  { clock = unconfirmed, from = content() }: StartOptions = {},
): Promise<StartedSession> =>
  startSession({ store, planner: plannerFor(store, from), content: from, setup, request, clock });
const place = { day: TODAY, deviceId: 'phone', now: NOW };
const words = ['durak', 'kitap', 'pencere', 'okul', 'ev'].map((lemma) => word(lemma));

async function withDueWords(source: 'own' | 'course'): Promise<Store> {
  const store = await storeWith({ source, words: [...words, word('yeni')] });
  for (const { lemma } of words)
    await store.reviews.append(answer({ id: lemma, itemKey: wordKeyOf(lemma), day: TODAY - 4 }));
  return store;
}

async function storeWithFarAnswer(): Promise<Store> {
  const store = await storeWith({ words: [word('durak')] });
  await store.reviews.append(answer({ id: 'far', itemKey: wordKeyOf('durak'), day: TODAY + 400 }));
  return store;
}

function firstAnswerable({ queue }: StartedSession): Entry {
  const entry = queue.find(({ task }) => task.kind === 'flip');
  assert.ok(entry !== undefined, 'the session asks no word');
  return entry;
}

describe('a session of the plan', () => {
  it('holds no new word and no new rule on a short day', async () => {
    const store = await withDueWords('course');
    const full = await start(store);
    assert.ok(
      full.queue.some(({ task }) => task.kind === 'meet' || task.kind === 'rule'),
      'the full day must hold something new',
    );
    const short = await start(store, { kind: 'plan', isShort: true });
    assert.ok(short.queue.length > 0);
    assert.ok(short.queue.every(({ task }) => task.kind !== 'meet' && task.kind !== 'rule'));
  });

  it('shows what was solved earlier today, and never what was typed', async () => {
    const store = await withDueWords('own');
    await store.reviews.append(
      answer({ id: 'x', itemKey: wordKeyOf('durak'), day: TODAY, at: NOW, exercise: 'flip', rating: 'again' }),
    );
    const { lines } = await start(store);
    assert.deepEqual(
      lines.map(({ status, parts }) => [status, parts.map((part) => part.text).join('')]),
      [['missed', 'durak']],
    );
  });

  it('draws a sentence of the sentence bank again, with its authors, through the word it was asked for', async () => {
    const store = await withDueWords('own');
    const from = content({
      sentencesWith: async (lemma) =>
        lemma === 'kitap' ?
          [
            {
              id: 'b1',
              target: 'Kitap masada.',
              gloss: { en: 'The book is on the table.' },
              credit: { target: { id: '7', author: 'Ada' }, gloss: { en: { id: '8', author: 'Ben' } } },
            },
          ]
        : [],
    });
    const itemKey = wordKeyOf('kitap');
    await store.reviews.append(
      answer({ id: 'x', itemKey, day: TODAY, at: NOW, exercise: 'translate', exerciseId: bankSentenceId('b1') }),
    );
    const { lines } = await start(store, plan, { from });
    assert.deepEqual(
      lines.map(({ parts, authors }) => [parts.map((part) => part.text).join(''), authors.map(({ author }) => author)]),
      [['Kitap masada.', ['Ben', 'Ada']]],
    );
  });
});

describe('an answer that a clock far ahead has written', () => {
  it('is taken back before the plan when the server confirmed this clock', async () => {
    const store = await storeWithFarAnswer();
    const { queue } = await start(store, plan, { clock: { now: NOW, isConfirmed: true } });
    assert.equal(await store.cards.get(wordKeyOf('durak')), null);
    assert.ok(queue.some(({ task }) => task.kind === 'meet'));
  });

  it('stays while it may be this clock that is wrong', async () => {
    const store = await storeWithFarAnswer();
    await start(store);
    assert.notEqual(await store.cards.get(wordKeyOf('durak')), null);
    assert.equal((await store.reviews.recent(10)).length, 1);
  });
});

describe('a session of one unit', () => {
  const unitId = 'tr.a1.03';

  it('starts the course, and does not finish the day', async () => {
    const store = await storeWith();
    const started = await start(store, { kind: 'unit', unitId });
    const profile = await store.rows.profile.get('tr');
    assert.ok(profile?.kind === 'language' && profile.source === 'course' && profile.startUnit === unitId);
    const [first, ...rest] = started.queue;
    assert.ok(first?.task.kind === 'rule' && first.task.form === 'full');
    assert.ok(rest.length > 0 && rest.every(({ task }) => task.kind === 'exercise' && task.unit?.id === unitId));

    await endSession({
      store,
      planner: plannerFor(store),
      content: content(),
      glossLang: 'en',
      day: TODAY,
      countsForDay: started.countsForDay,
      before: started.cards,
      itemKeys: [],
      now: NOW,
    });
    assert.equal(await store.kv.get('lastFinishedDay'), undefined);
  });

  it('writes nothing for a unit that is not in the course', async () => {
    const store = await storeWith();
    const { queue } = await start(store, { kind: 'unit', unitId: 'tr.a1.99' });
    assert.deepEqual(queue, []);
    const profile = await store.rows.profile.get('tr');
    assert.equal(profile?.kind === 'language' ? profile.source : null, 'own');
  });
});

describe('what a session writes', () => {
  const input = {
    verdict: { kind: 'miss', errorTag: 'tr.case.loc-for-dat' },
    isHinted: false,
    self: null,
    askedAt: NOW - 4000,
  } as const;

  it('records the miss with its name and without the typed text', async () => {
    const entry = firstAnswerable(await start(await withDueWords('own')));
    const event = answerEvent({ ...input, entry }, place);
    assert.deepEqual(
      [event.rating, event.verdict, event.errorTag, event.ms],
      ['again', 'miss', 'tr.case.loc-for-dat', 4000],
    );
    assert.ok(!Object.keys(event).some((key) => /typed|given|text/u.test(key)));
  });

  it('gives a slip back: the card is what it was before', async () => {
    const store = await withDueWords('own');
    const entry = firstAnswerable(await start(store));
    const itemKey = entry.task.kind === 'flip' ? entry.task.word.itemKey : '';
    const before = await store.cards.get(itemKey);
    const event = answerEvent({ ...input, entry }, place);
    await store.reviews.append(event);
    assert.notDeepEqual(await store.cards.get(itemKey), before);
    await store.reviews.append(markEvent({ kind: 'void', itemKey, ref: event.id }, { ...place, now: NOW + 1 }));
    assert.deepEqual(await store.cards.get(itemKey), before);
  });

  it('marks a repeat, so that the schedule leaves it out', async () => {
    const store = await withDueWords('own');
    const entry = { ...firstAnswerable(await start(store)), isRepeat: true };
    const itemKey = entry.task.kind === 'flip' ? entry.task.word.itemKey : '';
    const before = await store.cards.get(itemKey);
    await store.reviews.append(answerEvent({ ...input, entry }, place));
    assert.deepEqual(await store.cards.get(itemKey), before);
  });

  it('hides one exercise and keeps the rule in practice', async () => {
    const store = await storeWith({ source: 'course' });
    const itemKey = skillKey('tr', 'tr.a1.01');
    await store.reviews.append(answer({ id: 'a', itemKey, day: TODAY - 3, exercise: 'gap', exerciseId: 'tr.a1.01.1' }));
    await store.reviews.append(markEvent({ kind: 'hide', itemKey, ref: 'tr.a1.01.2' }, place));
    assert.equal((await store.cards.get(itemKey))?.status, 'active');
    const { queue, hidden } = await start(store, { kind: 'unit', unitId: 'tr.a1.01' });
    assert.ok(hidden.has('tr.a1.01.2'));
    assert.ok(queue.every(({ task }) => task.kind !== 'exercise' || task.item.id !== 'tr.a1.01.2'));
  });
});

describe('the end card', () => {
  it('counts only words that became safe in this session, and marks the day', async () => {
    const store = await withDueWords('own');
    const started = await start(store);
    const itemKey = wordKeyOf('durak');
    for (const [index, back] of [40, 25].entries())
      await store.reviews.append(answer({ id: `old${index}`, itemKey, day: TODAY - back, rating: 'easy' }));
    await store.reviews.append(answer({ id: 'now', itemKey, day: TODAY, rating: 'easy' }));
    const facts = await endSession({
      store,
      planner: plannerFor(store),
      content: content(),
      glossLang: 'en',
      day: TODAY,
      countsForDay: true,
      before: started.cards,
      itemKeys: [itemKey, wordKeyOf('kitap')],
      now: NOW,
    });
    assert.equal(facts.safeNow, 1);
    assert.equal(await store.kv.get('lastFinishedDay'), TODAY);

    const card = await store.cards.get(itemKey);
    assert.ok(card !== null);
    const after = new Map([[itemKey, card]]);
    const second = await endSession({
      store,
      planner: plannerFor(store),
      content: content(),
      glossLang: 'en',
      day: TODAY,
      countsForDay: true,
      before: after,
      itemKeys: [itemKey],
      now: NOW,
    });
    assert.equal(second.safeNow, 0);
  });

  it('leads to the page only when the reader has written on it', async () => {
    const store = await storeWith({ source: 'course' });
    const end = {
      store,
      planner: plannerFor(store),
      content: content(),
      glossLang: 'en',
      day: TODAY,
      countsForDay: true,
      before: new Map(),
      itemKeys: [],
      now: NOW,
    } as const;
    assert.equal((await endSession(end)).hasPage, false);
    await store.rows.history.put({
      id: 'h1',
      day: '2026-12-26',
      at: NOW,
      query: 'durak',
      from: 'tr',
      to: 'en',
      headwordId: null,
      translation: 'stop',
      kind: 'word',
      answeredBy: 'list',
    });
    assert.equal((await endSession(end)).hasPage, true);
  });
});
