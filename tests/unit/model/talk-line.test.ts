import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkLine, type CheckedLine } from '#app/lib/ai/features/talk/check-line';
import { speak, type TalkCard, type TalkState } from '#app/lib/ai/features/talk/state';
import { sentencesOf } from '#app/lib/ai/features/talk/words';
import { cardOf, heard, replay, talks } from './talk-helpers';

const passes = (text: string): CheckedLine => ({ ok: true, text });
const SETTLED: CheckedLine = { ok: false, failure: 'settled' };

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
    meaning: 'the time is not offered again, only the card to bring stays',
    turns: [
      [1, SETTLED],
      [2, passes('Lütfen kimliğinizi getirin.')],
    ],
  },
  { id: '69A', meaning: 'the question for milk goes after the milk', turns: [[1, passes('Sure.')]] },
  { id: '74B', meaning: 'the question how to pay is not asked of who just said it', turns: [[3, SETTLED]] },
  {
    id: '75B',
    meaning: 'the job is not told unasked, and the question for the job is not repeated',
    turns: [
      [1, passes('Soy de Valencia. ¿Y tú, a qué te dedicas?')],
      [2, passes('Trabajo en un hospital.')],
    ],
  },
  { id: '95A', meaning: 'the settled payment is not asked again', turns: [[2, passes('Gern.')]] },
  { id: '116A', meaning: 'no praise for the own answer', turns: [[4, passes('Ich arbeite als Koch.')]] },
  { id: '192A', meaning: 'no praise for the own answer', turns: [[2, passes('Ich arbeite als Koch.')]] },
  { id: '120A', meaning: 'the agreed time is not offered again', turns: [[2, SETTLED]] },
  {
    id: '145B',
    meaning: 'the size is not asked, the colours stay',
    turns: [[1, passes('Tenemos camisas azules y blancas.')]],
  },
  {
    id: '162A',
    meaning: 'the wrong sum is cut and the question stays',
    turns: [[2, passes('Would you like to pay by card or in cash?')]],
  },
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

  it('refuses at most 4 of the 107 lines and leaves at least 70 as they are', () => {
    assert.equal(all.length, 107);
    const refused = all.filter(({ result }) => !result.ok);
    const unchanged = all.filter(({ result, recorded }) => result.ok && result.text === recorded);
    assert.ok(refused.length <= 4, `${refused.length} refused`);
    assert.ok(unchanged.length >= 70, `${unchanged.length} unchanged`);
  });

  it('answers with sentences of the recorded line and adds nothing', () => {
    for (const { talk, turn, card, recorded, result } of all) {
      if (!result.ok) continue;
      const sentences = sentencesOf(result.text, card.lang);
      assert.ok(sentences.length > 0, `${talk} turn ${turn} is empty`);
      for (const sentence of sentences) assert.ok(recorded.includes(sentence), `${talk} turn ${turn}: ${sentence}`);
    }
  });
});

function check({ card, state, learner, line }: { card: TalkCard; state: TalkState; learner: string; line: string }) {
  return checkLine(line, { card, state, learner });
}

describe('talk line, small cases', () => {
  it('starts a new sentence after a price', () => {
    assert.deepEqual(sentencesOf('Ein Stück Apfelkuchen kostet 2 Euro 50. Möchten Sie noch etwas?', 'de'), [
      'Ein Stück Apfelkuchen kostet 2 Euro 50.',
      'Möchten Sie noch etwas?',
    ]);
  });

  it('keeps only "I do not know" when the model adds a fact beside it', () => {
    const card = cardOf('en station');
    const learner = 'Is there a cafe in the train?';
    const line = "I'm afraid I don't know. The next train leaves at 10:15 from platform 4.";
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes("I'm afraid I don't know."));
  });

  it('refuses the choice of a time after the time is agreed', () => {
    const card = cardOf('de doctor');
    const learner = 'Heute Nachmittag ist gut für mich.';
    const line = 'Möchten Sie morgen früh um neun statt heute um halb fünf?';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), SETTLED);
  });

  it('cuts a sum once two priced answers are settled', () => {
    const card = cardOf('tr fırın');
    const line = 'Tabii, buyurun. Toplam 25 lira.';
    const one = 'Bir poğaça lütfen.';
    assert.deepEqual(check({ card, state: heard(card, one), learner: one, line }), passes(line));
    const two = 'İki simit istiyorum.';
    assert.deepEqual(check({ card, state: heard(card, one, two), learner: two, line }), passes('Tabii, buyurun.'));
  });

  it("cuts a question that the author did not write, and keeps the author's", () => {
    const card = cardOf('en cafe');
    const learner = 'Hi. Do you have tea?';
    const answer = 'Yes, we have tea.';
    const invented = `${answer} Do you like volleyball?`;
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line: invented }), passes(answer));
    const alone = 'Shall I tell you the price?';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line: alone }), {
      ok: false,
      failure: 'not-on-card',
    });
    const bakery = cardOf('de bakery');
    const order = 'Ich nehme zwei Brötchen.';
    const line = 'Gern. Möchten Sie bar oder mit Karte bezahlen?';
    assert.deepEqual(check({ card: bakery, state: heard(bakery, order), learner: order, line }), passes(line));
  });

  it('cuts a price for several things that the model worked out', () => {
    const card = { ...cardOf('en cafe'), facts: ['A tea is 2 pounds.'], matters: [] };
    const priced = 'Two teas, that is two pounds.';
    const two = 'I take two teas.';
    assert.deepEqual(
      check({ card, state: heard(card, two), learner: two, line: `Sure, two teas for you. ${priced}` }),
      passes('Sure, two teas for you.'),
    );
    const one = 'I take a tea.';
    const single = 'One tea, that is two pounds.';
    assert.deepEqual(check({ card, state: heard(card, one), learner: one, line: single }), passes(single));
  });

  it('lets a short answer to "How are you?" through', () => {
    const card = { ...cardOf('de bakery') };
    const learner = 'Guten Tag, wie geht es Ihnen?';
    const line = 'Sehr gut, danke! Die Brötchen sind frisch.';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes(line));
    const short = 'Sehr gut, danke!';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line: short }), passes(short));
  });

  it('cuts a Spanish question behind a comma and keeps the answer before it', () => {
    const card = {
      ...cardOf('en cafe'),
      lang: 'es' as const,
      facts: ['El sábado ponen una comedia.'],
      lines: [],
      matters: [],
    };
    const learner = '¿Qué tipo de película es?';
    const line = 'Es una comedia, ¿te apetece ir?';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes('Es una comedia.'));
  });

  it('keeps the greeting and the answer when the learner says a name and asks', () => {
    const card = { ...cardOf('en cafe'), facts: ['My name is Sofia.'] };
    const learner = 'My name is Omar, and you?';
    const line = 'Nice to meet you, Omar. I am Sofia. The course is nice.';
    const kept = 'Nice to meet you, Omar. I am Sofia.';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes(kept));
  });

  it("lets the author's reply through, although it names the settled matter", () => {
    const bakery = cardOf('de bakery');
    const pay = bakery.matters.find((matter) => matter.id === 'pay');
    assert.ok(pay);
    const say = 'Gut, dann bar oder mit Karte, wie Sie möchten.';
    const answers = pay.answers.map((answer) => ({ ...answer, say }));
    const matters = bakery.matters.map((matter) => (matter === pay ? { ...pay, asks: ['karte'], answers } : matter));
    const card = { ...bakery, matters };
    const learner = 'Mit Karte, bitte.';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line: say }), passes(say));
  });

  it('cuts a question for what the learner has just said', () => {
    const card = cardOf('es shop');
    const learner = 'Necesito una camisa para una boda.';
    const line = 'Muy bien. Tenemos camisas azules y blancas. ¿Necesita la camisa para una boda?';
    const kept = 'Muy bien. Tenemos camisas azules y blancas.';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes(kept));
    // Only the end of this sentence asks, and "talla" stands before it.
    const size = 'La talla mediana.';
    const offer = 'Aquí tiene la talla M. ¿Quiere probársela?';
    assert.deepEqual(check({ card, state: heard(card, size), learner: size, line: offer }), passes(offer));
  });

  it('cuts a choice that the learner has made in other words', () => {
    const card = cardOf('de bakery');
    const order = 'Ich nehme zwei Brötchen.';
    const line = 'Gern. Das sind frische Brötchen. Möchten Sie bar oder mit Karte bezahlen?';
    assert.deepEqual(check({ card, state: heard(card, order), learner: order, line }), passes(line));
    const learner = 'Ich habe nur eine Karte dabei.';
    const kept = 'Gern. Das sind frische Brötchen.';
    assert.deepEqual(check({ card, state: heard(card, order, learner), learner, line }), passes(kept));
  });

  it('leaves a greeting of two sentences with its question whole', () => {
    const card = cardOf('de neighbour');
    const learner = 'Ja, ich bin neu hier.';
    const line = 'Willkommen im Haus! Ich bin Jonas. Wie gefällt dir die Wohnung?';
    assert.deepEqual(check({ card, state: heard(card, learner), learner, line }), passes(line));
  });

  it('refuses a repeated statement, unless the learner asked', () => {
    const card = cardOf('de neighbour');
    const line = 'Ich wohne seit vier Jahren hier.';
    const told = 'Ich bin neu hier.';
    assert.deepEqual(check({ card, state: speak(card, heard(card, told), line), learner: told, line }), {
      ok: false,
      failure: 'repeat',
    });
    const asks = 'Wie lange wohnst du schon hier?';
    assert.deepEqual(check({ card, state: speak(card, heard(card, asks), line), learner: asks, line }), passes(line));
  });
});
