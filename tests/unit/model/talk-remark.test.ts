import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isRemark } from '#app/lib/ai/features/talk/card-lines';
import { messagesOf } from '#app/lib/ai/features/talk/prompt';
import { hear, type TalkCard } from '#app/lib/ai/features/talk/state';
import { cardOf, heard } from './talk-helpers';

function remarks(card: TalkCard, learner: string): boolean {
  return isRemark(card, { learner, ...hear(card, heard(card), learner) });
}

const bakery = cardOf('de bakery');

describe('a remark that has nothing to do with the scene', () => {
  it('is one in all four languages', () => {
    assert.equal(remarks(bakery, 'Ich bin heute sehr müde.'), true);
    assert.equal(remarks(cardOf('en cafe'), 'My sister is ill today.'), true);
    // The word for the day also stands in a line of the card.
    const market = { ...bakery, lines: ['Die Tomaten sind heute sehr gut.'] };
    assert.equal(remarks(market, 'Ich bin heute sehr müde.'), true);
    assert.equal(remarks(cardOf('es bar'), 'Hoy estoy muy cansado.'), true);
    assert.equal(remarks(cardOf('tr kafe'), 'Bugün çok yorgunum.'), true);
  });

  it('is none when the learner asks, orders, speaks about the scene or only says yes', () => {
    assert.equal(remarks(bakery, 'Wie spät ist es jetzt?'), false);
    assert.equal(remarks(bakery, 'Ich nehme zwei Brötchen.'), false);
    assert.equal(remarks(bakery, 'Ich mag Apfelkuchen sehr.'), false);
    assert.equal(remarks(bakery, 'Ja, bitte.'), false);
  });

  it('reaches the model as a note that asks for a reaction and nothing else', () => {
    const learner = 'Ich bin heute sehr müde.';
    const state = heard(bakery, learner);
    const hints = { settled: [], lines: [], isRemark: true, refused: null };
    const last = messagesOf({ card: bakery, state, hints }).at(-1);
    assert.equal(
      last?.content,
      `${learner}\n\n(Notiz: Reagiere nur auf diesen Satz, kurz und freundlich. Stell keine Frage und sag nichts aus der Liste oben.)`,
    );
  });
});
