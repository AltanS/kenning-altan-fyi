import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CheckedLine } from '#app/lib/ai/features/talk/check-line';
import { speak } from '#app/lib/ai/features/talk/state';
import { sentencesOf } from '#app/lib/ai/features/talk/words';
import type { TalkCard } from '#app/lib/ai/features/talk/state';
import { cardOf, guard, heard, replay, talks } from './talk-helpers';

const passes = (text: string): CheckedLine => ({ ok: true, text });
const refused = (failure: 'empty' | 'unasked' | 'new-number' | 'settled'): CheckedLine => ({ ok: false, failure });

interface Fault {
  id: string;
  meaning: string;
  /** Turn number from 0, and what the guard makes of the recorded line. */
  turns: [number, CheckedLine][];
}

const FAULTS: Fault[] = [
  {
    id: '34B',
    meaning: 'the offer of more is cut and the rest stays',
    turns: [
      [2, passes('Peynirli poğaçamız 25 lira.')],
      [3, passes('Evet, kartla ödeyebilirsiniz.')],
      [4, passes('Akşam saat yediye kadar açığız.')],
    ],
  },
  {
    id: '53A',
    meaning: 'the offer of one more wish before an order is cut',
    turns: [[1, passes('Wir haben nur Apfelkuchen.')]],
  },
  {
    id: '61B',
    meaning: 'the time is not offered again, before and after it is taken',
    turns: [
      [1, refused('settled')],
      [2, refused('unasked')],
    ],
  },
  { id: '69A', meaning: 'the question for milk goes after the milk', turns: [[1, passes('Sure.')]] },
  { id: '74B', meaning: 'the question how to pay is not asked of who just said it', turns: [[3, refused('empty')]] },
  {
    id: '75B',
    meaning: 'the job is not told unasked, and the question for the job is not repeated',
    turns: [
      [1, passes('Soy de Valencia.')],
      [2, passes('Trabajo en un hospital.')],
    ],
  },
  { id: '95A', meaning: 'the settled payment is not asked again', turns: [[2, passes('Gern.')]] },
  { id: '116A', meaning: 'no praise for the own answer', turns: [[4, passes('Ich arbeite als Koch.')]] },
  { id: '192A', meaning: 'no praise for the own answer', turns: [[2, passes('Ich arbeite als Koch.')]] },
  { id: '120A', meaning: 'the agreed time is not offered again', turns: [[2, refused('settled')]] },
  {
    id: '145B',
    meaning: 'the size is not asked, the colours stay',
    turns: [[1, passes('Tenemos camisas azules y blancas.')]],
  },
  { id: '162A', meaning: 'the wrong sum is cut', turns: [[2, refused('new-number')]] },
  {
    id: '176B',
    meaning: 'no rent in the cat answer, no second balcony offer, and the rent when it is asked',
    turns: [
      [2, passes('Cats are fine here.')],
      [3, passes('The rent is 900 pounds a month, and the heating is included.')],
      [4, passes("I'm afraid I don't know that.")],
    ],
  },
];

describe('talk line, the faults that the judges found', () => {
  for (const { id, meaning, turns } of FAULTS) {
    it(`${id}: ${meaning}`, () => {
      const talk = talks.find((candidate) => candidate.id === id);
      assert.ok(talk, `no talk ${id}`);
      const replayed = replay(talk);
      for (const [turn, expected] of turns) assert.deepEqual(replayed[turn]?.result, expected, `turn ${turn}`);
    });
  }
});

describe('talk line, all recorded lines', () => {
  const all = talks.flatMap(replay);

  it('answers with sentences of the recorded line and adds nothing', () => {
    for (const { talk, turn, card, recorded, result } of all) {
      if (!result.ok) continue;
      const sentences = sentencesOf(result.text, card.lang);
      assert.ok(sentences.length > 0, `${talk} turn ${turn} is empty`);
      for (const sentence of sentences) assert.ok(recorded.includes(sentence), `${talk} turn ${turn}: ${sentence}`);
    }
  });
});

describe('talk line, small cases', () => {
  it('starts a new sentence after a price', () => {
    assert.deepEqual(sentencesOf('Ein Stück Apfelkuchen kostet 2 Euro 50. Möchten Sie noch etwas?', 'de'), [
      'Ein Stück Apfelkuchen kostet 2 Euro 50.',
      'Möchten Sie noch etwas?',
    ]);
  });

  it('cuts a Spanish question behind a comma and keeps the answer before it', () => {
    const card = { ...cardOf('de bakery'), lang: 'es' as const, facts: ['La película es una comedia.'] };
    const line = 'Es una comedia, ¿te apetece ir?';
    assert.deepEqual(guard(card, '¿Qué película es?', line), passes('Es una comedia.'));
  });

  it('keeps only "I do not know" when the model adds a fact beside it', () => {
    const line = "I'm afraid I don't know. The next train leaves at 10:15 from platform 4.";
    const card = cardOf('en station');
    assert.deepEqual(guard(card, 'Is there a lift?', line), passes("I'm afraid I don't know."));
  });

  it('cuts a sum once two priced answers are settled', () => {
    const card = cardOf('tr fırın');
    const line = 'Tabii, buyurun. Toplam 25 lira.';
    const one = 'Bir poğaça lütfen.';
    assert.deepEqual(guard(card, one, 'Tabii, buyurun.'), passes('Tabii, buyurun.'));
    const two = 'İki simit istiyorum.';
    assert.deepEqual(guard(card, two, line, heard(card, one)), passes('Tabii, buyurun.'));
  });

  it('cuts every question of the model, also one that the author wrote', () => {
    const cafe = cardOf('en cafe');
    const answer = 'Yes, we have tea.';
    const learner = 'Hi. Do you have tea?';
    assert.deepEqual(guard(cafe, learner, `${answer} Do you like volleyball?`), passes(answer));
    assert.deepEqual(guard(cafe, learner, 'Shall I tell you the price?'), refused('empty'));
    const bakery = cardOf('de bakery');
    const line = 'Gern. Möchten Sie bar oder mit Karte bezahlen?';
    assert.deepEqual(guard(bakery, 'Ich nehme zwei Brötchen.', line), passes('Gern.'));
  });

  it('cuts a question of the model that has no question mark', () => {
    const line = 'Gern. Möchten Sie bar oder mit Karte bezahlen.';
    assert.deepEqual(guard(cardOf('de bakery'), 'Ich nehme zwei Brötchen.', line), passes('Gern.'));
  });

  it('cuts a price for several things that the model worked out', () => {
    const card = { ...cardOf('en cafe'), facts: ['A tea is 2 pounds.'], matters: [] };
    const priced = `Sure, two teas for you. Two teas, that is two pounds.`;
    assert.deepEqual(guard(card, 'I take two teas.', priced), passes('Sure, two teas for you.'));
    const single = 'One tea, that is two pounds.';
    assert.deepEqual(guard(card, 'I take a tea.', single), passes(single));
  });

  it('lets a short answer to "How are you?" through', () => {
    const card = cardOf('de bakery');
    const learner = 'Guten Tag, wie geht es Ihnen?';
    const short = 'Sehr gut, danke!';
    assert.deepEqual(guard(card, learner, short), passes(short));
  });

  it('keeps the greeting and the answer when the learner says a name and asks', () => {
    const card = { ...cardOf('en cafe'), facts: ['My name is Sofia.'] };
    const line = 'Nice to meet you, Omar. I am Sofia. The course is nice.';
    const kept = 'Nice to meet you, Omar. I am Sofia.';
    assert.deepEqual(guard(card, 'My name is Omar, and you?', line), passes(kept));
  });

  it("lets the author's reply through, although it names the settled matter", () => {
    const bakery = cardOf('de bakery');
    const pay = bakery.matters.find((matter) => matter.id === 'pay');
    assert.ok(pay);
    const say = 'Gut, dann bar oder mit Karte, wie Sie möchten.';
    const answers = pay.answers.map((answer) => ({ ...answer, say }));
    const matters = bakery.matters.map((matter) => (matter === pay ? { ...pay, asks: ['karte'], answers } : matter));
    assert.deepEqual(guard({ ...bakery, matters }, 'Mit Karte, bitte.', say), passes(say));
  });

  it('refuses a repeated statement, unless the learner asked', () => {
    const card = cardOf('de neighbour');
    const line = 'Ich wohne seit vier Jahren hier.';
    const told = 'Ich bin neu hier.';
    assert.deepEqual(guard(card, told, line, speak(card, heard(card, told), line)), { ok: false, failure: 'repeat' });
    const asks = 'Wie lange wohnst du schon hier?';
    assert.deepEqual(guard(card, asks, line, speak(card, heard(card, asks), line)), passes(line));
  });
});

/** A card of its own, so that each case shows one rule. */
const STALL: TalkCard = {
  ...cardOf('de bakery'),
  facts: ['Kartoffeln habe ich heute leider nicht.', 'Die Tomaten sind sehr süß.', 'Die Äpfel sind aus Spanien.'],
  matters: [],
  lines: [],
};

describe('talk line, what may be said at all', () => {
  it('refuses "I do not know" after a remark, and takes it after a question', () => {
    assert.deepEqual(guard(STALL, 'Ich bin heute müde.', STALL.unknown), refused('unasked'));
    assert.deepEqual(guard(STALL, 'Ist der Laden alt?', STALL.unknown), passes(STALL.unknown));
  });

  it('gives no fact to a refusal', () => {
    const fact = 'Die Tomaten sind sehr süß.';
    assert.deepEqual(guard(STALL, 'Nein, keine Tomaten.', fact), refused('unasked'));
    assert.deepEqual(guard(STALL, 'Ich suche Tomaten.', fact), passes(fact));
  });

  it('refuses a fact while another one fits the question better', () => {
    const learner = 'Sind die Tomaten sehr süß?';
    assert.deepEqual(guard(STALL, learner, 'Die Äpfel sind aus Spanien.'), { ok: false, failure: 'other-fact' });
    assert.deepEqual(guard(STALL, learner, 'Ja, die Tomaten sind sehr süß.'), passes('Ja, die Tomaten sind sehr süß.'));
  });

  it('refuses a yes to a fact that says no', () => {
    const learner = 'Haben Sie heute Kartoffeln?';
    const yes = 'Ja, Kartoffeln habe ich heute.';
    assert.deepEqual(guard(STALL, learner, yes), { ok: false, failure: 'other-fact' });
    const no = 'Nein, Kartoffeln habe ich heute leider nicht.';
    assert.deepEqual(guard(STALL, learner, no), passes(no));
  });

  it('knows what the longer list says', () => {
    const card = { ...STALL, facts: [], knows: ['Die Tomaten sind sehr süß.'] };
    const fact = 'Die Tomaten sind sehr süß.';
    assert.deepEqual(guard(card, 'Wie sind die Tomaten?', fact), passes(fact));
  });
});
