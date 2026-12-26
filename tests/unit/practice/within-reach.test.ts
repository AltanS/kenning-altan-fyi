import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Concept, TopicId } from '#app/lib/dictionary/contracts';
import type { Lang, Marked } from '#app/lib/lang';
import { createLearning } from '#app/lib/page/learning';
import { createReach } from '#app/lib/page/within-reach';
import { answer } from '../tutor/events';
import { NOW, storeWith, TODAY, word, wordKeyOf } from './helpers';
import type { BankSentence } from '#app/lib/tutor/today/ports';

interface Seed {
  lemma: string;
  forms?: Record<string, Marked>;
  also?: string[];
  topic?: TopicId;
}

function listed(lang: Lang, { lemma, forms = {}, also, topic = 'home' }: Seed): Concept {
  const other = { lemma: `x ${lemma}`, forms: {} };
  return {
    id: lemma,
    topic,
    band: 1,
    pos: 'noun',
    words: { en: other, tr: other, es: other, de: other, [lang]: { lemma, forms, also } },
    example: { en: '', de: '', tr: '', es: '' },
    exampleForm: { en: '', de: '', tr: '', es: '' },
  };
}

const german = (seed: Seed): Concept => listed('de', seed);

const isWithinReach = createReach(
  [
    german({ lemma: 'guten Morgen', also: ['Morgen'], topic: 'first-words' }),
    german({ lemma: 'sein', forms: { 'pres.er': 'ist' }, topic: 'first-words' }),
    german({ lemma: 'mein', topic: 'first-words' }),
    german({ lemma: 'wo', topic: 'first-words' }),
    german({ lemma: 'Schlüssel' }),
    german({ lemma: 'Haus', forms: { pl: 'Häus|er|' } }),
    german({ lemma: 'einschalten', also: ['anmachen'] }),
  ],
  'de',
);

const sentence = (target: string, en: string): BankSentence => ({
  id: target,
  target,
  gloss: { en },
  credit: { target: { id: '1', author: 'Ada' }, gloss: {} },
});

const reaches = (lemma: string, target: string, en: string): boolean => isWithinReach(lemma, sentence(target, en));

describe("a sentence for one of the learner's words", () => {
  it('has the word in one of its forms, and first words around it', () => {
    assert.ok(reaches('Schlüssel', 'Wo ist mein Schlüssel?', 'Where is my key?'));
    assert.ok(reaches('Haus', 'Wo ist Häuser?', 'x'));
  });

  it('is not one with another word that nobody has taught', () => {
    assert.equal(
      reaches('Schlüssel', 'Der Nachbar sucht seinen Schlüssel.', 'The neighbour is looking for his key.'),
      false,
    );
  });

  it('is not one that only the bank takes for it', () => {
    assert.equal(reaches('guten Morgen', 'Sie kann morgen abfahren.', 'She can leave tomorrow.'), false);
    assert.equal(reaches('guten Morgen', 'Wo ist morgen?', 'x'), false);
    assert.equal(reaches('einschalten', 'Wo ist anmachen?', 'x'), false);
  });

  it('may have a name in it', () => {
    assert.ok(reaches('guten Morgen', 'Guten Morgen, Tom.', 'Good morning, Tom.'));
  });
});

/** The bank sentences that the plan of today asks for, on the day after the first answer. */
async function askedToday(targets: readonly string[]): Promise<string[]> {
  const store = await storeWith({ words: [word('ev')] });
  await store.reviews.append(answer({ id: 'y', itemKey: wordKeyOf('durak'), day: TODAY - 1 }));
  const concepts = [listed('tr', { lemma: 'ev' }), listed('tr', { lemma: 'bu', topic: 'first-words' })];
  const { planner } = createLearning({
    store,
    buildTime: NOW,
    content: {
      lexiconPack: async () => ({ schema: 1, version: '1', concepts, phrases: [] }),
      isLexiconComing: () => false,
      course: async () => null,
      planner: {
        course: async () => null,
        topicWords: async () => [],
        lemmaOf: async () => null,
        bankSentences: async () => targets.map((target) => sentence(target, 'x')),
      },
    },
  });
  const { full } = await planner.planToday(NOW);
  return full.steps.flatMap((step) => {
    const item = step.kind === 'exercise' ? planner.resolveExercise(step)?.item : undefined;
    return item?.type === 'translate' ? item.accepted : [];
  });
}

describe('the sentence of the plan', () => {
  it('is one within reach, and none when the bank has only others', async () => {
    assert.deepEqual(await askedToday(['Komşunun evi satılık.', 'Bu ev.']), ['Bu ev.']);
    assert.deepEqual(await askedToday(['Komşunun evi satılık.']), []);
  });
});
