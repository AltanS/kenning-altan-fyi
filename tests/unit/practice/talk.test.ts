import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { saidGoals, sceneEntries } from '#app/components/practice/talk/scene-script';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import { gap } from './helpers';

const text = { en: 'x', de: 'x' };
const goal = (id: string, phrase: string): SceneGoal => ({
  id,
  say: text,
  model: phrase,
  phrases: [phrase],
  gloss: {},
});

const scene: Scene = {
  schema: 1,
  id: 'tr.scene.cafe',
  lang: 'tr',
  level: 'A1',
  after: 'tr.a1.04',
  title: text,
  setting: text,
  partner: { name: 'Emre', who: text, address: 'siz' },
  goals: [goal('two', 'iki kişiyiz'), goal('bill', 'hesap lütfen')],
  turns: [{ id: 't1', partner: 'Merhaba.', gloss: { en: 'Hello.' }, task: gap('g1') }],
};

const said = (spoken: string[], ticks: [string, boolean][] = []) =>
  saidGoals({ scene, spoken, ticks: new Map(ticks) }).map(({ id }) => id);

describe('a written talk', () => {
  it('asks one line for each turn and has no unit or word to grade', () => {
    const [entry] = sceneEntries(scene);
    assert.ok(entry?.task.kind === 'exercise' && entry.task.unit === null && entry.task.word === null);
  });

  it('ticks a goal when its phrase was said, and leaves the others open', () => {
    assert.deepEqual(said(['Merhaba! Biz iki kişiyiz.']), ['two']);
    assert.deepEqual(said([]), []);
  });

  it('does not take a refusal for the goal', () => {
    const paying: Scene = { ...scene, lang: 'de', goals: [goal('card', 'mit karte')] };
    assert.deepEqual(
      saidGoals({ scene: paying, spoken: ['Ich kann nicht mit Karte bezahlen.'], ticks: new Map() }),
      [],
    );
  });

  it('lets the learner tick a goal by hand, and take a tick off', () => {
    assert.deepEqual(said([], [['bill', true]]), ['bill']);
    assert.deepEqual(said(['Biz iki kişiyiz.'], [['two', false]]), []);
  });
});
