import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isRemark, isTold, linesThatFit } from '#app/lib/ai/features/talk/card-lines';
import { messagesOf } from '#app/lib/ai/features/talk/prompt';
import { hear, type TalkCard } from '#app/lib/ai/features/talk/state';
import { cardOf, heard } from './talk-helpers';

function remarks(card: TalkCard, learner: string): boolean {
  return isRemark(card, { learner, ...hear(card, heard(card), learner) });
}

const bakery = cardOf('de bakery');

describe('something that the learner tells and the author wrote no reply for', () => {
  const card: TalkCard = {
    ...bakery,
    lines: ['Der Kuchen ist heute frisch.', 'Möchten Sie eine Tüte?'],
    matters: [
      { id: 'job', asks: ['was arbeiten sie'], answers: [{ id: 'told', phrases: ['ich arbeite *'], note: '.' }] },
    ],
  };
  const momentOf = (learner: string) => ({ learner, ...hear(card, heard(card), learner) });

  it('is followed by a question of the scene and by no other line', () => {
    const moment = momentOf('Ich arbeite hier im Krankenhaus.');
    assert.equal(isTold(card, moment), true);
    assert.deepEqual(linesThatFit(card, moment), ['Möchten Sie eine Tüte?']);
  });

  it('is none when the learner also asks', () => {
    assert.equal(isTold(card, momentOf('Ich arbeite hier. Und Sie?')), false);
  });
});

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

  it('is one in two words, and with the hour of the scene in it', () => {
    assert.equal(remarks(cardOf('es bar'), 'Estoy cansado.'), true);
    assert.equal(remarks(bakery, 'Nein, danke.'), false);
    assert.equal(remarks(bakery, 'Zwei, bitte.'), false);
    const evening = { ...cardOf('tr kafe'), lines: ['Film saat sekizde başlıyor.'] };
    assert.equal(remarks(evening, 'Otobüsüm sekize çeyrek kala geliyor.'), true);
  });

  it('is one when the learner says thank you with words of the scene', () => {
    const helped = { ...cardOf('tr kafe'), opening: 'Yardımcı olabilir miyim?' };
    assert.equal(remarks(helped, 'Teşekkürler, çok yardımcı oldunuz!'), true);
    assert.equal(remarks(bakery, 'Danke. Ich nehme zwei Brötchen.'), false);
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
    const hints = { settled: [], sayings: [], lines: [], react: 'remark' as const, refused: null };
    const last = messagesOf({ card: bakery, state, hints }).at(-1);
    assert.equal(
      last?.content,
      `${learner}\n\n(Notiz: Reagiere nur auf diesen Satz, kurz und freundlich. Stell keine Frage und sag nichts aus der Liste oben.)`,
    );
  });
});
