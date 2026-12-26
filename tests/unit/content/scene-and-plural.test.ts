/** Words of a scene are checked like those of its unit, and an uncountable noun needs no plural. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Scene, TalkAnswer } from '../../../app/lib/tutor/types.ts';
import { sceneSchema } from '../../../content/schema.ts';
import { concept, messages, NO_TOOLS, outcomesOf, readUnit, writeTree } from './harness.ts';

const unit = readUnit('tr');
const scene: Scene = {
  schema: 1, id: 'tr.scene.test', lang: 'tr', level: 'A1', after: unit.id,
  title: { en: 't', de: 't' }, setting: { en: 's', de: 's' },
  partner: { name: 'Deniz', who: { en: 'w', de: 'w' }, address: 'sen' },
  goals: ['a', 'b', 'c'].map((id) => ({ id, say: { en: id, de: id }, phrases: ['x'], model: 'x', gloss: { en: 'x' } })),
  turns: ['1', '2', '3', '4', '5'].map((id) => ({
    id, partner: id === '2' ? 'Deniz zurnacı.' : 'Deniz.', gloss: { en: 'x' },
    task: { id: `tr.scene.test.${id}`, type: 'translate', gloss: { en: 'x' }, accepted: ['Deniz.'], wrong: [] },
  })),
  talk: { role: 'Deniz', facts: ['Deniz kemancı.'], lines: ['Deniz.', 'Deniz.', 'Deniz.'], unknown: 'Deniz.', opening: 'Deniz.', close: 'Deniz.', maxTurns: 3 },
};

describe('the vocabulary of a scene', () => {
  it('names the partner line and the talk card field with a word the learner does not have', async () => {
    const tree = writeTree(unit, { 'scene.json': JSON.stringify(scene), 'words.json': JSON.stringify([concept('a', {})]) });
    // The lemmas of Turkish come from Zemberek, so this run needs one that answers.
    const tools = { ...NO_TOOLS, morphology: { analyse: () => new Map(), generate: () => [] } };
    const found = messages(await outcomesOf(tree, tools), 'vocabulary');
    assert.ok(found.includes('turn 2 partner: not known after tr.a1.05: zurnacı'), found.join('\n'));
    assert.ok(found.includes('talk.facts: not known after tr.a1.05: kemancı'));
    assert.ok(!found.some((message) => message.startsWith('turn 1 ')), 'the partner name is known');
  });
});

describe('the matters of a talk card', () => {
  const talk = scene.talk;
  assert.ok(talk);
  const broken: Scene = {
    ...scene,
    talk: {
      ...talk,
      total: 'Deniz.',
      totalOf: undefined,
      matters: [
        { id: 'pay', asks: ['x'], after: ['order'], answers: [{ id: 'card', phrases: ['deniz', 'kartla *'], note: 'n', price: 'Beş lira.' }] },
        { id: 'pay', asks: ['x'], answers: [{ id: 'card', phrases: ['Deniz'], note: 'n' }] },
      ],
    },
  };

  it('says which id, price or phrase does not hold', async () => {
    const found = messages(await outcomesOf(writeTree(unit, { 'scene.json': JSON.stringify(broken) })), 'schema');
    for (const part of ['pay: matter id used twice', 'card: answer id used twice', 'pay: after names "order"', 'card: price "Beş lira." is not one of facts', 'card: phrase "kartla *" matches no', 'tr.scene.test: talk.total and talk.totalOf come together']) {
      assert.ok(found.some((message) => message.startsWith(part)), `${part}\n${found.join('\n')}`);
    }
    assert.ok(!found.some((message) => message.includes('phrase "deniz"')), 'a phrase of a turn answer holds');
  });

  it('names a totalOf that is no answer', async () => {
    const wrong: Scene = { ...scene, talk: { ...talk, total: 'Deniz.', totalOf: ['tea'] } };
    const found = messages(await outcomesOf(writeTree(unit, { 'scene.json': JSON.stringify(wrong) })), 'schema');
    assert.ok(found.includes('tea: totalOf names it, and it is no answer of this scene'), found.join('\n'));
  });
});

describe('what the partner also knows, and what a price counts for', () => {
  const answer: TalkAnswer = { id: 'food', phrases: ['x'], note: 'n', price: 'Beş lira.', per: ['night', 'person'] };
  const holds = ({ knows, food = answer }: { knows?: string[]; food?: Omit<TalkAnswer, 'per'> & { per?: string[] } }) => {
    const talk = { ...scene.talk, knows, matters: [{ id: 'm', asks: [], answers: [food] }] };
    return sceneSchema.safeParse({ ...scene, talk }).success;
  };

  it('may be there or not, and is never an empty list', () => {
    assert.equal(sceneSchema.safeParse(scene).success, true);
    assert.equal(holds({ knows: ['Deniz.'] }), true);
    assert.equal(holds({ knows: [] }), false);
    assert.equal(holds({ food: { ...answer, per: [] } }), false);
  });

  it('needs a price, and counts nights and persons only', () => {
    assert.equal(holds({ food: { ...answer, price: undefined } }), false);
    assert.equal(holds({ food: { ...answer, per: ['kilo'] } }), false);
  });
});

describe('plural forms', () => {
  it('are needed unless the noun is uncountable in that language', async () => {
    const milk = concept('milk', { en: { lemma: 'milk', forms: {}, uncountable: true }, es: { lemma: 'leche', forms: {} } }, { pos: 'noun' });
    const found = messages(await outcomesOf(writeTree(unit, { 'words.json': JSON.stringify([milk]) })), 'schema');
    assert.ok(found.some((message) => message.includes('words.es.forms of this noun lacks: pl')), found.join('\n'));
    assert.ok(!found.some((message) => message.includes('words.en.forms')));
  });
});
