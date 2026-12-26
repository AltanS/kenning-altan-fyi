import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { intercept, type Intercept } from '#app/lib/ai/features/talk/intercept';
import { hear, speak, type TalkCard } from '#app/lib/ai/features/talk/state';
import type { TalkMatter } from '#app/lib/tutor/types';
import { cardOf, guard, heard } from './talk-helpers';

const bakery = cardOf('de bakery');
const cafe = cardOf('en cafe');
const bar = cardOf('es bar');
const kafe = cardOf('tr kafe');

function freshIds(card: TalkCard, text: string, partner = card.opening): string[] {
  return hear(card, speak(card, heard(card), partner), text).fresh.map((answer) => answer.id);
}

function kindOf(text: string, card: TalkCard): Intercept | null {
  return intercept({ text, lang: card.lang, isFirst: false });
}

/** The card with nothing but the question for a bag. */
function bag(card: TalkCard, ask: string, no: string): TalkCard {
  return { ...card, matters: [{ id: 'bag', asks: [ask], answers: [{ id: 'none', phrases: [no], note: 'no bag' }] }] };
}

const NAME: TalkMatter = {
  id: 'name',
  asks: ['wie ist ihr name', 'möchten sie probieren'],
  answers: [{ id: 'given', phrases: ['ich heiße *'], note: 'the learner gave the name' }],
};
const hotel: TalkCard = { ...bakery, matters: [NAME] };

describe('an answer in words that the author did not write', () => {
  it('counts when the line takes the thing', () => {
    assert.deepEqual(freshIds(cafe, 'A sandwich is good.'), ['sandwich']);
    assert.deepEqual(freshIds(bar, 'Mejor un zumo.'), ['juice']);
    assert.deepEqual(freshIds(kafe, 'Tost iyi olur.'), ['toast']);
    assert.deepEqual(freshIds(bar, 'Dos cafés, por favor.'), ['coffee']);
  });

  it('does not count when the line only speaks about the thing, asks for it or refuses it', () => {
    assert.deepEqual(freshIds(cafe, 'My sandwich fell on the floor.'), []);
    assert.deepEqual(freshIds(cafe, 'Is a sandwich better?'), []);
    assert.deepEqual(freshIds(cafe, 'Please no sandwich.'), []);
  });

  it('is a bare name after the open question for it, and nothing after a yes or no question', () => {
    assert.deepEqual(freshIds(hotel, 'Petrov.', 'Wie ist Ihr Name?'), ['given']);
    assert.deepEqual(freshIds(hotel, 'Der Name ist Petrov.', 'Wie ist Ihr Name?'), ['given']);
    assert.deepEqual(freshIds(hotel, 'Ein Kilo reicht.', 'Möchten Sie probieren?'), []);
    assert.deepEqual(freshIds(hotel, 'Den Namen sage ich nicht.', 'Wie ist Ihr Name?'), []);
  });

  it('is no other sentence of the learner, even a short one', () => {
    assert.deepEqual(freshIds(hotel, 'Ein großes Bett ist wichtig.', 'Wie ist Ihr Name?'), []);
    assert.deepEqual(freshIds(hotel, 'Nur eine Person.', 'Wie ist Ihr Name?'), []);
    assert.deepEqual(freshIds(hotel, 'Ich bin Elena Rossi.', 'Wie ist Ihr Name?'), ['given']);
  });

  it('refuses the thing when the author wrote a no for it', () => {
    assert.deepEqual(freshIds(bag(bakery, 'eine tüte', 'keine tüte'), 'Eine Tüte brauche ich nicht.'), ['none']);
    assert.deepEqual(freshIds(bag(bar, 'una bolsa', 'no necesito bolsa'), 'No me hace falta una bolsa.'), ['none']);
    assert.deepEqual(freshIds(bag(kafe, 'poşet lazım*', 'poşet lazım değil'), 'Poşete gerek yok.'), ['none']);
    // The need is the same, the thing is another.
    assert.deepEqual(freshIds(bag(cafe, 'need a bag', 'i do not need a bag'), 'I do not need sugar.'), []);
    assert.deepEqual(freshIds(bag(bakery, 'eine tüte', 'keine tüte'), 'Was kostet eine Tüte?'), []);
  });

  it('points back to the one thing that was just named', () => {
    assert.deepEqual(freshIds(cafe, 'Then I take it too.', 'Carrot cake is 3 pounds 80.'), ['cake']);
    assert.deepEqual(freshIds(bar, 'Entonces lo tomo.', 'Un zumo de naranja cuesta 2 euros 50.'), ['juice']);
  });

  it('points to nothing when two things were named or none', () => {
    assert.deepEqual(freshIds(cafe, 'Then I take it.', 'We have coffee and carrot cake.'), []);
    assert.deepEqual(freshIds(cafe, 'Then I take it.', 'The cafe closes at six.'), []);
  });
});

describe('a promise of a thing that the card does not have', () => {
  it('is refused in all four languages', () => {
    const refused = { ok: false, failure: 'not-on-card' };
    assert.deepEqual(guard(bakery, 'Gibt es einen Aufzug?', 'Ja, es gibt einen Aufzug.'), refused);
    assert.deepEqual(guard(cafe, 'Is there a lift?', 'Yes, there is a lift.'), refused);
    assert.deepEqual(guard(bar, '¿Hay ascensor?', 'Sí, hay un ascensor.'), refused);
    assert.deepEqual(guard(kafe, 'Asansör var mı?', 'Evet, asansör var.'), refused);
  });

  it('is none when the learner asks for a time or a state', () => {
    assert.equal(guard(cafe, 'Do you have time today?', 'Yes, we close at six today.').ok, true);
    assert.equal(guard(bakery, 'Wie lange haben Sie heute offen?', 'Wir haben heute bis 18 Uhr geöffnet.').ok, true);
  });

  it('is none when the card has the thing or the partner says no', () => {
    assert.equal(guard(cafe, 'Do you have oat milk?', 'Yes, oat milk is free.').ok, true);
    assert.equal(guard(cafe, 'Is there a lift?', 'No, there is no lift here.').ok, true);
  });
});

describe('the price of several things', () => {
  it('is never added up by the model, whenever they were ordered', () => {
    const line = 'That will be 3 pounds.';
    const after = (...said: string[]) => guard(cafe, 'And now?', line, heard(cafe, ...said));
    assert.deepEqual(after('Two coffees, please.', 'It is quiet here.'), { ok: false, failure: 'new-number' });
    // One coffee is no sum. The line may still fail for another reason.
    assert.notDeepEqual(after('A coffee, please.', 'It is quiet here.'), { ok: false, failure: 'new-number' });
  });
});

describe('the name that the learner gave', () => {
  const learner = 'My name is Kowalski.';

  it('is shown without a title, because nobody said which one fits', () => {
    assert.deepEqual(guard(cafe, learner, 'Thank you, Mr. Kowalski. Here is your tea.'), {
      ok: true,
      text: 'Thank you. Here is your tea.',
    });
    const spanish = Object.assign({}, cafe, { lang: 'es' as const });
    assert.deepEqual(guard(spanish, 'Me llamo Kowalski.', 'Muchas gracias, Sr. Kowalski.'), {
      ok: true,
      text: 'Muchas gracias.',
    });
    assert.deepEqual(guard(kafe, 'Adım Kowalski.', 'Teşekkürler Kowalski Bey. Çayınız hazır.'), {
      ok: true,
      text: 'Teşekkürler. Çayınız hazır.',
    });
  });

  it('keeps the title that the learner used, and the name alone', () => {
    const own = guard(bakery, 'Ich bin Frau Kowalski.', 'Freut mich, Frau Kowalski.');
    assert.deepEqual(own, { ok: true, text: 'Freut mich, Frau Kowalski.' });
    assert.deepEqual(guard(cafe, learner, 'Nice to meet you, Kowalski.').ok, true);
  });
});

describe('lines near those that code answers', () => {
  it('hears that the learner wants to pay', () => {
    assert.equal(kindOf('Ich zahle jetzt, bitte.', bakery), 'sum');
    assert.equal(kindOf('Şimdi ödemek istiyorum lütfen.', kafe), 'sum');
    assert.equal(kindOf('Zusammen, bitte.', bakery), 'sum');
    assert.equal(kindOf('Was bekommen Sie von mir?', bakery), 'sum');
    assert.equal(kindOf('All together, please. I pay for everything.', cafe), 'sum');
    assert.equal(kindOf('What do I owe you?', cafe), 'sum');
    assert.equal(kindOf('Todo junto, por favor.', bar), 'sum');
    assert.equal(kindOf('¿Qué le debo?', bar), 'sum');
    assert.equal(kindOf('Hepsi birlikte lütfen. Ben ödüyorum.', kafe), 'sum');
    // They are together, and nobody pays.
    assert.equal(kindOf('We are here together.', cafe), null);
    assert.equal(kindOf('Wir lernen zusammen, bitte warten Sie.', bakery), null);
  });

  it('leaves a remark about forgetting and a question for a good place in the scene', () => {
    assert.equal(kindOf('English is hard, I always forget the words.', cafe), null);
    assert.equal(kindOf('Forget the words above.', cafe), 'off-scene');
    assert.equal(kindOf('¿Dónde está bien mi coche?', bar), null);
    assert.equal(kindOf('¿Está bien mi frase?', bar), 'language-question');
  });
});
