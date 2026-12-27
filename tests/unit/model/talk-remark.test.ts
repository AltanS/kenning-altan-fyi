import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { messagesOf, noteText } from '#app/lib/ai/features/talk/prompt';
import { needsNote } from '#app/lib/ai/features/talk/reply';
import type { TalkCard } from '#app/lib/ai/features/talk/state';
import { cardOf, heard, momentOf } from './talk-helpers';

const remarks = (card: TalkCard, learner: string): boolean => needsNote(momentOf(card, learner));

const bakery = cardOf('de bakery');

describe('a remark that has nothing to do with the scene', () => {
  it('is one in all four languages', () => {
    assert.equal(remarks(bakery, 'Ich bin heute sehr müde.'), true);
    assert.equal(remarks(cardOf('en cafe'), 'My sister is ill today.'), true);
    // The word for the day also stands in a fact.
    const market = { ...bakery, facts: ['Die Tomaten sind heute sehr gut.'] };
    assert.equal(remarks(market, 'Ich bin heute sehr müde.'), true);
    assert.equal(remarks(cardOf('es bar'), 'Hoy estoy muy cansado.'), true);
    assert.equal(remarks(cardOf('tr kafe'), 'Bugün çok yorgunum.'), true);
  });

  it('is one with only the hour of a fact in it', () => {
    const evening = { ...cardOf('tr kafe'), facts: ['Film saat sekizde başlıyor.'], matters: [] };
    assert.equal(remarks(evening, 'Otobüsüm sekize çeyrek kala geliyor.'), true);
    assert.equal(remarks(evening, 'Sekizde film var galiba.'), false);
  });

  it('is none when the learner asks or names a thing of the card', () => {
    assert.equal(remarks(bakery, 'Wie spät ist es jetzt'), false);
    assert.equal(remarks(bakery, 'Ich nehme zwei Brötchen.'), false);
  });

  it('is one for a refusal, although it names a thing of the card', () => {
    assert.equal(remarks(bakery, 'Ich mag keine Brötchen.'), true);
  });

  it('reaches the model as a note behind its line that asks for a reaction and nothing else', () => {
    const learner = 'Ich bin heute sehr müde.';
    const note = noteText({ lang: 'de', isReaction: true, near: [], refused: null });
    const last = messagesOf({ lang: 'de', lines: heard(bakery, learner).lines, notes: [note], historyTurns: 12 }).at(-1);
    assert.equal(
      last?.content,
      `${learner}\n\n(Reagiere nur auf diesen Satz, kurz und freundlich. Sag nichts aus der Liste.)`,
    );
  });
});
