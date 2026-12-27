/** The talk, what follows it, and the guards, wired into the tutor as the app wires them. The model is a script. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { styleOf } from '#app/lib/ai/tutor/ask-table';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { checkText } from '#app/lib/ai/tutor/guards';
import { createReadLearnerCard } from '#app/lib/ai/tutor/learner-card';
import { infoOf } from '#app/lib/ai/tutor/results';
import { createTalk } from '#app/lib/ai/tutor/talk/open-talk';
import { createTutor } from '#app/lib/ai/tutor/tutor';
import { createReadWeek } from '#app/lib/ai/tutor/week';
import { skillKey, type Scene } from '#app/lib/tutor/types';
import { createFakeModelPort, FAKE_MODELS, type FakeAsk, type FakeReply } from '../../support/fake-model-port';
import { NOW, storeWith, unit, word } from '../practice/helpers';

type FakeClass = keyof typeof FAKE_MODELS;

const UNIT = unit(1);
const CAFE: Scene = {
  schema: 1,
  id: 'de.cafe',
  lang: 'de',
  level: 'A1',
  after: UNIT.id,
  title: { en: 'At the café', de: 'Im Café' },
  setting: { en: 'x', de: 'x' },
  partner: { name: 'Anna', who: { en: 'x', de: 'x' }, address: 'Sie' },
  goals: [{ id: 'order', say: { en: 'x', de: 'x' }, phrases: ['einen kaffee'], model: 'x', gloss: { en: 'x', de: 'x' } }],
  turns: [],
  talk: {
    role: 'Kellnerin in einem Café',
    facts: ['Ein Kaffee kostet 3 Euro.', 'Das WLAN ist kostenlos.'],
    lines: ['Gern, einen Moment bitte.', 'Das mache ich.', 'Schön, dass Sie da sind.'],
    unknown: 'Das weiß ich leider nicht.',
    matters: [{ id: 'drink', answers: [{ id: 'coffee', phrases: ['einen kaffee'], note: 'Die andere Person nimmt einen Kaffee.', say: 'Gern, einen Kaffee.' }], asks: ['was möchten sie trinken'] }],
    opening: 'Guten Tag! Was möchten Sie trinken?',
    close: 'Auf Wiedersehen!',
    maxTurns: 6,
  },
};
const FREE = { kind: 'free', lang: 'de', topic: 'Mein Wochenende' } as const;
const SCENE = { kind: 'scene', lang: 'de', sceneId: CAFE.id } as const;
const MISS = { kind: 'miss', lang: 'tr', itemKey: skillKey('tr', UNIT.id), exerciseId: UNIT.id + '.1', typed: 'Evde', right: 'Eve', errorTag: null } as const;

const modelOf = (cls: FakeClass): TutorModel => {
  const { ref, connection } = FAKE_MODELS[cls];
  return { ref, provider: connection.provider, place: connection.place, name: connection.label, maker: null, label: 'The label', cls, family: cls };
};

async function tutorWith(cls: FakeClass, script: (ask: FakeAsk) => FakeReply) {
  const port = createFakeModelPort(script);
  const store = await storeWith({ words: [word('ev', { gloss: 'house' })] });
  const content = { units: async () => ({ units: [UNIT], tags: [] }), scenes: async () => [CAFE], lexicon: async () => null };
  const model = async () => modelOf(cls);
  const readCard = createReadLearnerCard({ store, content, readWeek: createReadWeek({ store, content }) });
  const tutor = createTutor({
    store,
    content,
    port,
    model,
    check: checkText,
    info: infoOf,
    talk: createTalk({ port, model, readCard, content, now: () => NOW }),
    slotText: ({ key }) => key,
    wishText: ({ key }) => key,
    now: () => NOW,
  });
  return { tutor, port };
}

const purposeOf = ({ request }: FakeAsk): string => request.purpose;

describe('a talk through the tutor', () => {
  for (const cls of ['small', 'middle', 'capable'] as const) {
    it('plays a scene and suggests another way to say a line, ' + cls, async () => {
      const better = 'Ich möchte einen Kaffee.';
      const list = JSON.stringify({ suggestions: [{ number: 1, why: 'The verb is “möchte”.', better }] });
      const { tutor, port } = await tutorWith(cls, (ask) => {
        if (purposeOf(ask) !== 'tutor:corrections') return { text: 'Sehr gern, kommt sofort.' };
        return { text: ask.request.json === undefined ? better : list };
      });
      const talk = await tutor.openTalk(SCENE);
      assert.ok(talk);
      assert.equal(talk.opening, CAFE.talk?.opening);
      assert.equal(await talk.prepare(), 'ready');
      const said = await talk.say('Ich möchten einen Kaffee.');
      assert.equal(said.state === 'ok' && said.turn.line !== null, true);
      assert.deepEqual([...talk.usedGoals()], ['order']);
      const answer = await talk.corrections();
      assert.ok(answer.state === 'ok');
      assert.deepEqual(
        answer.value.map(({ said: own, better: other, changed }) => ({ own, other, changed })),
        [{ own: 'Ich möchten einen Kaffee.', other: better, changed: [{ from: 'möchten', to: 'möchte' }] }],
      );
      assert.equal(answer.mark.model, 'The label');
      const asked = port.asked.length;
      await talk.corrections();
      assert.equal(port.asked.length, asked, 'the list is paid for once');
    });
  }

  it('lets the model begin a free talk, and goes on from kept lines without a new opening', async () => {
    const { tutor, port } = await tutorWith('middle', () => ({ text: 'Was hast du am Wochenende gemacht?' }));
    const talk = await tutor.openTalk(FREE);
    assert.ok(talk);
    assert.equal(await talk.prepare(), 'ready');
    assert.equal(talk.opening, 'Was hast du am Wochenende gemacht?');
    const again = await tutor.openTalk(FREE, { lines: [...talk.lines(), { who: 'learner', text: 'Ich war im Park.' }, { who: 'partner', text: 'Schön!' }] });
    assert.ok(again);
    const asked = port.asked.length;
    assert.equal(await again.prepare(), 'ready');
    assert.equal(port.asked.length, asked);
    assert.equal(again.lines().length, 3);
  });

  it('says in which languages each question is, because not every model knows them all', async () => {
    const { tutor, port } = await tutorWith('small', (ask) => ({ text: purposeOf(ask) === 'tutor:second-look' ? 'Eve' : 'Sehr gern.' }));
    const talk = await tutor.openTalk(SCENE);
    assert.ok(talk);
    await talk.prepare();
    await talk.say('Ich möchten einen Kaffee.');
    await talk.corrections();
    await tutor.secondLook(MISS);
    const seen = new Map(port.asked.map((ask) => [purposeOf(ask), ask.request.langs]));
    assert.deepEqual([...seen], [['tutor:talk-scene', ['de']], ['tutor:corrections', ['de', 'en']], ['tutor:second-look', ['tr', 'en']]]);
  });

  it('keeps the talk where it was after a problem, and gives null for a scene that is not there', async () => {
    const { tutor } = await tutorWith('capable', () => ({ problem: 'offline' }));
    const talk = await tutor.openTalk(SCENE);
    assert.ok(talk);
    assert.deepEqual(await talk.say('Einen Kaffee, bitte.'), { state: 'problem', problem: 'offline' });
    assert.equal(talk.lines().length, 1);
    assert.equal(await tutor.openTalk({ ...SCENE, sceneId: 'de.none' }), null);
  });
});

const rightAnd = (isSame: boolean) => () => ({ text: JSON.stringify({ note: 'Both take “-e”.', isCorrect: true, isSame }) });

describe('could mine be right too', () => {
  it('asks a small model about the word in its sentence, in two short questions, and code writes the note', async () => {
    const { tutor, port } = await tutorWith('small', () => ({ text: 'Eve gidiyorum.' }));
    const fault = await tutor.secondLook(MISS);
    assert.deepEqual(fault.state === 'ok' && fault.value, { couldBeRight: false, note: '{Evde} → {Eve}' });
    assert.equal(port.asked.length, 1);

    const right = await tutorWith('small', ({ request }) => ({ text: request.system.startsWith('Two sentences') ? 'YES' : 'OK' }));
    const same = await right.tutor.secondLook({ ...MISS, typed: 'Okula' });
    assert.deepEqual(same.state === 'ok' && same.value, { couldBeRight: true, note: '{Okula gidiyorum.} = {Eve gidiyorum.}' });
    assert.equal(right.port.asked.length, 2);
    // Only an ending is different, and code called it a miss.
    assert.deepEqual(await right.tutor.secondLook({ ...MISS, typed: 'Evime' }), { state: 'refused', failure: 'against-verdict' });
  });

  it('does not show a form of a small model that stands in neither answer', async () => {
    const { tutor } = await tutorWith('small', () => ({ text: 'Evden gidiyorum.' }));
    assert.deepEqual(await tutor.secondLook(MISS), { state: 'refused', failure: 'unknown-form' });
  });

  it('takes the yes of a middle model without its reason, and the no with it', async () => {
    const yes = await (await tutorWith('middle', rightAnd(true))).tutor.secondLook({ ...MISS, typed: 'Okula' });
    assert.deepEqual(yes.state === 'ok' && yes.value, { couldBeRight: true, note: '{Okula gidiyorum.} = {Eve gidiyorum.}' });
    const no = await (await tutorWith('middle', rightAnd(false))).tutor.secondLook({ ...MISS, typed: 'Okula' });
    assert.deepEqual(no.state === 'ok' && no.value, { couldBeRight: false, note: 'Both take {-e}.' });
  });

  it('asks a bigger model once, and stays quiet about an answer that it cannot read', async () => {
    const { tutor } = await tutorWith('capable', () => ({ text: JSON.stringify({ note: 'Movement takes “den”.', isCorrect: false, isSame: true }) }));
    const answer = await tutor.secondLook(MISS);
    assert.deepEqual(answer.state === 'ok' && answer.value, { couldBeRight: false, note: 'Movement takes {den}.' });
    const broken = await tutorWith('capable', () => ({ text: 'no list' }));
    assert.deepEqual(await broken.tutor.secondLook(MISS), { state: 'problem', problem: 'unreadable' });
  });
});

describe('the guards of a written answer', () => {
  const { guards } = styleOf('explain-miss', { model: 'gemma-4-E4B', place: 'device' });
  const input = { move: 'explain-miss', guards, sentence: '', lang: 'de', explainIn: 'en', facts: ['Exercise: Ich gehe in ___ Park.', 'Right answer: den'] } as const;

  it('stops a text that calls the miss right, one in another language, and one with markup', () => {
    assert.equal(checkText({ ...input, text: 'Your answer is also correct here.' }), 'against-verdict');
    assert.equal(checkText({ ...input, text: 'Hier steht der Akkusativ, weil sich die Person in den Park bewegt und nicht schon dort ist.' }), 'wrong-language');
    assert.equal(checkText({ ...input, text: '## The rule' }), 'markup');
  });

  it('lets the rule in other words pass, with words of the learned language in quotes', () => {
    assert.equal(checkText({ ...input, text: 'You move into the park, so the place takes the accusative: "in den Park".' }), null);
  });

  it('knows every guard of every row of a written move', () => {
    for (const cls of ['small', 'middle', 'capable'] as const) {
      for (const move of ['ask-word', 'ask-sentence', 'ask-rule', 'explain-miss', 'week-lesson'] as const) {
        const row = styleOf(move, { model: 'x', place: 'cloud', override: cls });
        assert.equal(checkText({ ...input, move, guards: row.guards, text: 'A noun after "in" takes a case.' }), null, move + ' ' + cls);
      }
    }
  });
});
